import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { sequenceOptionKey } from "../../lib/public-booking-picker.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"

test("a full batch of unavailable first-come openings does not block a later notice", async ({ request }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const sweepSecret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !sweepSecret, "Requires a disposable database, loopback SMTP and a local scheduler credential.")
  if (!mailbox || !sweepSecret) throw new Error("Waitlist recovery fixture is incomplete.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `recovery-${run}`
  const ownerId = `recovery-owner-${run}`
  const staleStart = new Date(Date.now() + 2 * 86_400_000)
  staleStart.setUTCHours(10, 0, 0, 0)
  const slotMinutes = 30 * 60_000
  const laterStart = new Date(+staleStart + 8 * slotMinutes)
  const entries = Array.from({ length: 9 }, (_, index) => ({
    id: randomUUID(), releaseEventId: randomUUID(), email: `recovery-${index}-${run}@example.invalid`,
    startsAt: index === 8 ? laterStart : staleStart,
  }))
  const later = entries[8]
  const sweep = async () => {
    const response = await request.post("/api/appointments/waitlist/advance-offers", {
      headers: { authorization: `Bearer ${sweepSecret}` },
    })
    expect(response.ok()).toBeTruthy()
  }
  const delivered = async () => (await readFile(mailbox, "utf8")).split("\n").filter(Boolean)
    .map((line) => JSON.parse(line) as { recipient: string; data: string })
    .filter(({ recipient }) => recipient.includes(run))

  try {
    await prisma.user.create({ data: { id: ownerId, name: "Synthetic waitlist provider", email: `recovery-owner-${run}@example.invalid` } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic waitlist recovery", timezone: "UTC", publicLocationLabel: "Studio A",
      bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true } },
      memberships: { create: { userId: ownerId, role: "OWNER" } },
      availabilityRules: { create: { therapistId: ownerId, dayOfWeek: staleStart.getUTCDay(), startMinute: 9 * 60, endMinute: 16 * 60, timezone: "UTC" } },
      providerBookingPolicies: { create: { providerUserId: ownerId, displayLabel: "Synthetic waitlist provider", practitionerSlug: ownerId } },
    } })
    await prisma.membershipSubscription.create({ data: {
      userId: ownerId, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
    } })
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic massage", durationMinutes: 30,
      variants: { create: { name: "Standard", durationMinutes: 30 } },
    }, include: { variants: true } })
    const serviceVariantId = service.variants[0].id
    const block = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: ownerId, title: "Unavailable due to a staff block", kind: "PERSONAL", status: "ACTIVE",
      timezone: "UTC", blocksAvailability: true, startsAt: staleStart, endsAt: new Date(+staleStart + slotMinutes),
    } })

    // The application has already committed the releases and their intents, but has not reached SMTP.
    for (const { id, releaseEventId, email, startsAt } of entries) {
      const start = startsAt.toISOString()
      const endsAt = new Date(+startsAt + slotMinutes)
      const client = await prisma.practiceClient.create({ data: { practiceId, displayName: "Synthetic guest", email } })
      const entry = await prisma.bookingWaitlistEntry.create({ data: {
        practiceId, practiceClientId: client.id, primaryServiceVariantId: serviceVariantId, requestedPressureLevel: 3,
        requestWindows: [{ startsAt: start, endsAt: endsAt.toISOString() }], requestTimeZone: "UTC", expiresAt: endsAt,
      } })
      await prisma.bookingWaitlistCancellationRelease.create({ data: {
        id: releaseEventId, practiceId, reservations: [], expiresAt: startsAt, processedAt: new Date(),
      } })
      await prisma.bookingWaitlistOpeningNotice.create({ data: {
        id, entryId: entry.id, releaseEventId, recipientEmail: email, startsAt, providerUserId: ownerId,
        optionKey: sequenceOptionKey({ startsAt: start, items: [{
          providerUserId: ownerId, serviceVariantId, startsAt: start, endsAt: endsAt.toISOString(),
        }] }),
      } })
    }

    await sweep()
    expect(await delivered()).toEqual([])

    await sweep()
    expect(await delivered()).toEqual([{
      recipient: later.email, data: expect.stringContaining(`/appointment-waitlist/openings/${later.id}`),
    }])

    await sweep()
    expect((await delivered()).map(({ recipient }) => recipient)).toEqual([later.email])

    // The opening becomes available again. A prior SMTP attempt without a receipt must stay fenced.
    const [recovered, ambiguous] = entries
    const due = new Date(Date.now() - 1_000)
    await prisma.calendarEvent.delete({ where: { id: block.id } })
    await prisma.$transaction([
      prisma.bookingWaitlistOpeningNotice.update({ where: { id: recovered.id }, data: { deliveryRetryAt: due } }),
      prisma.bookingWaitlistOpeningNotice.update({ where: { id: ambiguous.id }, data: { deliveryRetryAt: due, deliveryAttemptedAt: due } }),
    ])
    await sweep()
    expect((await delivered()).map(({ recipient }) => recipient)).toEqual([later.email, recovered.email])
  } finally {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: ownerId } })
    await prisma.user.deleteMany({ where: { id: ownerId } })
  }
})
