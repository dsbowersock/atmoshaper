import type { Prisma } from "@prisma/client"
import { appointmentMatchesWaitlistRequirements, openWaitlistEntryWhere, waitlistLocationId } from "./booking-waitlist.ts"

const appointmentSelection = {
  id: true, practiceId: true, practiceClientId: true, createdById: true, attendeeKind: true,
  bookingGroupId: true, therapistId: true, source: true, status: true, serviceVariantId: true,
  startsAt: true, endsAt: true, bookingLocation: true, fixedLocationId: true, mobileVisitAddress: true,
  event: { select: { status: true } },
  serviceType: { select: { categoryId: true } },
  serviceItems: { orderBy: { sortOrder: "asc" }, select: { serviceVariantId: true } },
} satisfies Prisma.AppointmentSelect

/** Resolve eligible entries in the booking transaction only after the complete visit is confirmed. */
export async function closeConfirmedBookingWaitlistEntries(
  tx: Prisma.TransactionClient,
  appointmentId: string,
  { staffBooking = false } = {},
) {
  const selected = await tx.appointment.findUnique({
    where: { id: appointmentId },
    select: { ...appointmentSelection, practice: { select: { id: true, publicLocationLabel: true } } },
  })
  // The practice waitlist matches the client's own in-office visits.
  if (!selected || selected.mobileVisitAddress || selected.attendeeKind) return
  const { practice, ...anchor } = selected

  let appointments = [anchor]
  let creator = anchor.createdById
  let verifiedGuestEntryIds: string[] = []
  let couplesBooking = false
  let claimedEntryId: string | undefined
  let replacementEntryId: string | undefined
  if (anchor.bookingGroupId) {
    // Different providers may confirm different parts of a sequence concurrently.
    // Serialize the complete-group read without taking locks on other appointments.
    await tx.$queryRaw`SELECT id FROM "BookingGroup" WHERE id = ${anchor.bookingGroupId} FOR NO KEY UPDATE`
    const group = await tx.bookingGroup.findUnique({
      where: { id: anchor.bookingGroupId },
      select: { practiceId: true, practiceClientId: true, createdById: true, verifiedGuestWaitlistEntryIds: true, couplesBooking: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true,
        waitlistOpeningClaim: { select: { entryId: true } },
        replacement: { select: { bookingGroupId: true } },
        appointments: { orderBy: [{ bookingGroupOrder: "asc" }, { id: "asc" }], select: appointmentSelection },
      },
    })
    if (!group || group.practiceId !== anchor.practiceId || group.practiceClientId !== anchor.practiceClientId) return
    // The appointment waitlist stores one primary service and its add-ons.
    if (group.successiveVisitOptionKey || group.concurrentPackageOptionKey) return
    appointments = group.appointments
    couplesBooking = group.couplesBooking
    creator = group.createdById
    // A successfully linked first-come notice already proved ownership of its exact entry.
    verifiedGuestEntryIds = [...group.verifiedGuestWaitlistEntryIds]
    claimedEntryId = group.waitlistOpeningClaim?.entryId
    if (claimedEntryId) verifiedGuestEntryIds.push(claimedEntryId)
    if (group.replacement) replacementEntryId = group.waitlistOpeningClaim?.entryId
  }

  const primary = appointments[0]
  if (!primary?.serviceVariantId || appointments.some((appointment) => (
    appointment.mobileVisitAddress || (!couplesBooking && appointment.attendeeKind)
    || appointment.practiceId !== anchor.practiceId || appointment.practiceClientId !== anchor.practiceClientId
    || appointment.status !== "CONFIRMED" || appointment.event.status !== "CONFIRMED"
  ))) return

  // The companion's service belongs to the linked visit, not the purchaser's individual waitlist selection.
  const variantIds = (couplesBooking ? [primary] : appointments).flatMap((appointment) => appointment.serviceItems.length
    ? appointment.serviceItems.map(({ serviceVariantId }) => serviceVariantId)
    : [appointment.serviceVariantId])
  if (variantIds[0] !== primary.serviceVariantId || variantIds.some((id) => !id)) return
  const addOnVariantIds = variantIds.slice(1).sort()
  const endsAt = new Date(Math.max(...appointments.map((appointment) => +appointment.endsAt)))
  const now = new Date()
  if (endsAt <= now) return
  const isStaffBooking = staffBooking || primary.source === "THERAPIST_CREATED"
  if (!isStaffBooking && !creator && !verifiedGuestEntryIds.length) return
  const clientScope = creator
    ? {
      practiceClient: { userId: creator },
      // Staff can create an entry on the account's behalf. The verified claim
      // supplies authority to close that exact entry after the move confirms.
      ...(replacementEntryId
        ? { OR: [{ createdById: creator }, { id: replacementEntryId, createdById: null }] }
        : { createdById: creator }),
    }
    : { id: { in: verifiedGuestEntryIds }, createdById: null, practiceClient: { userId: null } }
  const scope: Prisma.BookingWaitlistEntryWhereInput = {
    practiceId: anchor.practiceId,
    practiceClientId: anchor.practiceClientId,
    AND: [
      openWaitlistEntryWhere(now),
      { OR: [
        { primaryServiceVariantId: primary.serviceVariantId },
        ...(primary.serviceType.categoryId ? [{ requestedCategoryId: primary.serviceType.categoryId }] : []),
        // The linked offer records the category decision even if the practice later edits its catalog.
        ...(claimedEntryId ? [{ id: claimedEntryId, requestedCategoryId: { not: null } }] : []),
      ] },
      ...(!isStaffBooking ? [clientScope] : []),
    ],
  }

  const candidates = await tx.bookingWaitlistEntry.findMany({ where: scope, select: {
    id: true, addOnServiceVariantIds: true, preferredProviderId: true, providerPreference: true,
    preferredLocationId: true, locationPreference: true, requestWindows: true,
  } })
  // A saved generic venue still identifies the practice if its public label changes before confirmation.
  const locationId = waitlistLocationId(primary.fixedLocationId, {
    ...practice,
    publicLocationLabel: primary.bookingLocation || practice.publicLocationLabel,
  })
  const matchingIds = candidates.filter((entry) => entry.addOnServiceVariantIds.length === addOnVariantIds.length
    && [...entry.addOnServiceVariantIds].sort().every((id, index) => id === addOnVariantIds[index])
    && appointmentMatchesWaitlistRequirements(entry, {
      startsAt: primary.startsAt.toISOString(), endsAt: endsAt.toISOString(), providerId: primary.therapistId,
      locationId,
    })).map(({ id }) => id)
  if (!matchingIds.length) return

  // Recheck openness in the write. Another booking or a concurrent leave may win.
  await tx.bookingWaitlistEntry.updateMany({
    where: { AND: [scope, { id: { in: matchingIds } }] }, data: { status: "BOOKED" },
  })
}
