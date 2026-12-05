"use server"

import { revalidatePath } from "next/cache"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { allocateCalendarResources, allocateConcurrentResourceWindows, serviceResourceWindowRequirements } from "@/lib/calendar-resource-allocation"
import { prisma } from "@/lib/prisma"
import { normalizeConcurrentPackageVariants } from "@/lib/public-booking-sequences"
import { isServiceProviderEligible, serviceVariantBookableMinutes } from "@/lib/service-catalog"
import { currentUserId, fieldString, lockCalendarOperatorAccess, STAFF_ROLES } from "../../actions/access"
import { lockServiceResourceCatalog } from "../../actions/resource-allocation"

type PackageState = { error?: string; saved?: string }
class PackageSaveError extends Error {}

/** Publish only complete catalog combinations that can have separate providers and resources. */
export async function saveConcurrentPackage(_state: PackageState, data: FormData): Promise<PackageState> {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(data, "practiceId")
  const leadId = fieldString(data, "leadVariantId")
  const name = fieldString(data, "packageName")
  const withdraw = data.get("intent") === "withdraw"
  const version = fieldString(data, "editorVersion")
  let companionIds: string[] = []
  try {
    if (!practiceId || !leadId || leadId.length > 191 || (!withdraw && (!name || name.length > 100))) {
      throw new PackageSaveError("Choose a lead service and enter a package name.")
    }
    if (!withdraw) {
      companionIds = normalizeConcurrentPackageVariants(data.getAll("companionVariantId").filter(Boolean), leadId) ?? []
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Choose valid package services." }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      const ids = [leadId, ...companionIds]
      // The parent service and pools serialize this definition against catalog edits.
      const variants = await lockServiceResourceCatalog(tx, practiceId, ids)
      const lead = withdraw ? await tx.serviceVariant.findFirst({
        where: { id: leadId, serviceType: { practiceId } },
        select: { updatedAt: true, concurrentPackageName: true },
      }) : variants.find(({ id }) => id === leadId)
      if (!lead || (lead.concurrentPackageName && version !== lead.updatedAt.toISOString())
        || (!lead.concurrentPackageName && (withdraw || version))) {
        throw new PackageSaveError("The package changed. Reopen it before saving.")
      }

      if (!withdraw) {
        if (variants.length !== ids.length || variants.some((variant) => !variant.clientVisible
          || !variant.serviceType.clientVisible || variant.serviceType.bookingRole !== "PRIMARY")) {
          throw new PackageSaveError("Choose active primary services that clients can book.")
        }
        const practice = await tx.practice.findUniqueOrThrow({
          where: { id: practiceId }, select: {
            bookingPolicy: { select: { publicRosterConfigured: true } },
            memberships: { where: { role: { in: ["OWNER", "THERAPIST"] } }, select: { userId: true } },
            providerBookingPolicies: { select: { providerUserId: true, publiclyBookable: true, practitionerSlug: true } },
          },
        })
        const policies = new Map(practice.providerBookingPolicies.map((policy) => [policy.providerUserId, policy]))
        const providers = practice.memberships.map(({ userId }) => userId).filter((providerId) =>
          isPublicBookingProvider(practice.bookingPolicy?.publicRosterConfigured ?? false, policies.get(providerId)))
        const eligible = variants.map((variant) => providers.filter((id) =>
          isServiceProviderEligible(id, variant.serviceType.eligibleProviderIds, variant.eligibleProviderIds)))
        if (!allocateCalendarResources(eligible, () => true)) {
          throw new PackageSaveError("Each simultaneous service needs a different eligible public provider.")
        }

        const clientStartsAt = new Date(0)
        const windows = variants.map((variant) => {
          const startsAt = new Date(-variant.bufferBeforeMinutes * 60_000)
          const endsAt = new Date(+startsAt + serviceVariantBookableMinutes(variant) * 60_000)
          return serviceResourceWindowRequirements(variant, practiceId, { startsAt, endsAt, clientStartsAt })
        })
        if (!allocateConcurrentResourceWindows(windows, () => true)) {
          throw new PackageSaveError("The simultaneous services need a compatible combination of resources.")
        }
      }

      // Update only the package columns when Catalog edits race with withdrawal.
      const updated = await tx.serviceVariant.updateMany({
        where: { id: leadId, updatedAt: lead.updatedAt, serviceType: { practiceId } },
        data: { concurrentPackageName: withdraw ? null : name, concurrentPackageVariantIds: companionIds },
      })
      if (!updated.count) throw new PackageSaveError("The package changed. Reopen it before saving.")
      // The public fallback cache includes the practice revision.
      await tx.practice.update({ where: { id: practiceId }, data: { updatedAt: new Date() } })
    })
  } catch (error) {
    return { error: error instanceof PackageSaveError ? error.message : "The package could not be saved. Reopen Services and try again." }
  }

  revalidatePath("/calendar/services/packages")
  return { saved: withdraw ? "Package withdrawn." : "Concurrent package published." }
}
