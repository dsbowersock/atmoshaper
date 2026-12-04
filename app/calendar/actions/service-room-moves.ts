import "server-only"

import type { Prisma } from "@prisma/client"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import { fieldString } from "./access"

function parseChoice(value: string) {
  const [kind, id, extra] = value.split(":")
  if (!id || extra !== undefined || (kind !== "room" && kind !== "pool")) {
    throw new ServiceCatalogSaveError("Choose a first and second room or room pool.")
  }
  return { roomId: kind === "room" ? id : null, poolId: kind === "pool" ? id : null }
}

/**
 * Validate catalog ownership against the current practice and keep the phase
 * setup in the same transaction as the ordered variants and their resources.
 */
export async function saveServiceRoomMove(
  tx: Prisma.TransactionClient,
  practiceId: string,
  serviceTypeId: string,
  formData: FormData,
  variants: { durationMinutes: number; active: boolean }[],
  availability: { classEligible: boolean; couplesBooking: boolean },
) {
  const mode = fieldString(formData, "roomMoveMode")
  if (!mode) return
  if (mode === "none") {
    await tx.serviceTypeRoomMove.deleteMany({ where: { serviceTypeId } })
    return
  }
  if (mode !== "release" && mode !== "retain") throw new ServiceCatalogSaveError("Choose what to do with the first room.")

  const minutesAfterStart = Number(fieldString(formData, "roomMoveMinutes"))
  if (!Number.isSafeInteger(minutesAfterStart) || minutesAfterStart <= 0
    || variants.some(({ durationMinutes, active }) => active && minutesAfterStart >= durationMinutes)) {
    throw new ServiceCatalogSaveError("Move rooms after the start and before the end of each active variant.")
  }
  if (availability.classEligible || availability.couplesBooking) {
    throw new ServiceCatalogSaveError("Use a separate service for classes or couples visits that use one room.")
  }

  const first = parseChoice(fieldString(formData, "firstRoom"))
  const second = parseChoice(fieldString(formData, "secondRoom"))
  const roomIds = [...new Set([first.roomId, second.roomId].filter((id): id is string => Boolean(id)))]
  const poolIds = [...new Set([first.poolId, second.poolId].filter((id): id is string => Boolean(id)))]
  const [rooms, pools] = await Promise.all([
    tx.calendarResource.count({ where: { id: { in: roomIds }, practiceId, active: true } }),
    tx.calendarResourcePool.count({ where: { id: { in: poolIds }, practiceId } }),
  ])
  if (rooms !== roomIds.length || pools !== poolIds.length) {
    throw new ServiceCatalogSaveError("Choose active rooms or room pools from this practice.")
  }
  const data = {
    minutesAfterStart, retainFirstRoom: mode === "retain",
    firstRoomId: first.roomId, secondRoomId: second.roomId,
    firstPoolId: first.poolId, secondPoolId: second.poolId,
  }
  await tx.serviceTypeRoomMove.upsert({ where: { serviceTypeId }, create: { serviceTypeId, ...data }, update: data })
}
