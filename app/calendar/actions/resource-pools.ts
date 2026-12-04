"use server"

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { resourceNameKey } from "@/lib/calendar-resource-name"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import { currentUserId, fieldString, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"
import { assertServiceResourceRequirements, resolveServiceResources } from "./service-resources"

type FormStatus = { error?: string; saved?: boolean }

/** Pool membership changes apply to future allocation. Existing Calendar reservations keep their item IDs. */
export async function saveResourcePool(_: FormStatus, data: FormData): Promise<FormStatus> {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(data, "practiceId")
  const poolId = fieldString(data, "poolId")
  const name = fieldString(data, "name")
  const nameKey = resourceNameKey(name)
  if (!nameKey || name.length > 120) return { error: "Enter a pool name of up to 120 characters." }

  // The pool editor reuses the named-resource identity and normalization rules.
  const resourcesForm = new FormData()
  for (const id of data.getAll("memberId")) resourcesForm.append("requiredResourceId", id)
  const newName = fieldString(data, "newMemberName")
  if (newName) resourcesForm.append("newRequiredResourceName", newName)
  try {
    await runCommerceTransaction(prisma, async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      const { selected, inactiveSelected } = await resolveServiceResources(tx, practiceId, resourcesForm)
      if (inactiveSelected || !selected.length || selected.length > 50) {
        throw new ServiceCatalogSaveError("Choose between 1 and 50 active resources.")
      }
      if (!poolId) {
        await tx.calendarResourcePool.create({ data: {
          practiceId, name, nameKey, members: { createMany: { data: selected.map((resourceId) => ({ resourceId })) } },
        } })
        return
      }
      // Updating the parent locks the membership set against booking allocation.
      const updated = await tx.calendarResourcePool.updateMany({ where: { id: poolId, practiceId }, data: { name, nameKey } })
      if (updated.count !== 1) throw new ServiceCatalogSaveError("Choose a resource pool from this practice.")
      await tx.calendarResourcePoolMember.deleteMany({ where: { poolId, resourceId: { notIn: selected } } })
      await tx.calendarResourcePoolMember.createMany({
        data: selected.map((resourceId) => ({ poolId, resourceId })), skipDuplicates: true,
      })
      const services = await tx.serviceType.findMany({
        where: {
          practiceId, active: true, OR: [
            { variants: { some: { active: true, resourcePoolRequirements: { some: { poolId } } } } },
            { roomMove: { firstPoolId: poolId } }, { roomMove: { secondPoolId: poolId } },
          ],
        },
        select: { id: true, couplesBooking: true },
      })
      for (const service of services) await assertServiceResourceRequirements(tx, service.id, practiceId, service.couplesBooking)
      // The public availability fallback reads this revision during a rate limiter outage.
      await tx.practice.update({ where: { id: practiceId }, data: { updatedAt: new Date() } })
    })
  } catch (error) {
    if (error instanceof ServiceCatalogSaveError) return { error: error.message }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "A resource pool with this name already exists." }
    throw error
  }
  revalidatePath("/calendar/services")
  revalidatePath("/calendar/services/resource-pools")
  return { saved: true }
}
