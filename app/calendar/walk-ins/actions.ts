"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { STAFF_ROLES, assertCalendarLocationChange, currentUserId, fieldString, lockCalendarOperatorAccess } from "../actions/access"
import { getWalkInForChange, WalkInQueueError } from "./queue"

type WalkInActionState = { error?: string; added?: true }

/** Number inputs can submit equivalent whole-minute values such as 10.0. */
function countdownEnd(minutes: string) {
  if (!minutes) return null
  const amount = Number(minutes)
  if (!Number.isInteger(amount) || amount < 1 || amount > 240) {
    throw new WalkInQueueError("Choose a countdown from 1 to 240 minutes.")
  }
  return new Date(Date.now() + amount * 60_000)
}

/** Every queue write uses the same practice lock as permission changes and booking. */
async function mutateQueue(formData: FormData, operation: "add" | "update"): Promise<WalkInActionState> {
  try {
    const userId = await currentUserId()
    await assertCalendarDatabaseReady()
    const practiceId = fieldString(formData, "practiceId")
    await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)

      if (operation === "add") {
        const clientName = fieldString(formData, "clientName")
        if (!clientName || clientName.length > 80 || /\p{Cc}/u.test(clientName)) {
          throw new WalkInQueueError("Enter a client name of 1 to 80 characters.")
        }
        const fixedLocationId = fieldString(formData, "fixedLocationId") || null
        await assertCalendarLocationChange(tx, practiceId, userId, fixedLocationId)
        if (fixedLocationId && !await tx.practiceFixedLocation.findFirst({
          where: { id: fixedLocationId, practiceId }, select: { id: true },
        })) throw new WalkInQueueError("Choose a location in this practice.")

        await tx.practiceWalkIn.create({
          data: { practiceId, clientName, fixedLocationId, countdownEndsAt: countdownEnd(fieldString(formData, "countdownMinutes")) },
        })
        return
      }

      const walkInId = fieldString(formData, "walkInId")
      const arrival = await getWalkInForChange(tx, practiceId, userId, walkInId)
      if (arrival.status !== "WAITING") throw new WalkInQueueError("This walk-in is no longer waiting.")
      const command = fieldString(formData, "operation")
      const minutes = fieldString(formData, "countdownMinutes")
      if (command === "set-countdown" && !minutes) throw new WalkInQueueError("Enter the countdown in minutes.")
      if (command !== "set-countdown" && command !== "clear-countdown" && command !== "left") {
        throw new WalkInQueueError("Choose a walk-in action.")
      }

      await tx.practiceWalkIn.update({
        where: { id: arrival.id },
        data: command === "left" ? { status: "LEFT" } : { countdownEndsAt: countdownEnd(command === "clear-countdown" ? "" : minutes) },
      })
    })
    revalidatePath("/calendar/walk-ins")
    return {}
  } catch (error) {
    unstable_rethrow(error)
    return { error: error instanceof WalkInQueueError ? error.message : "The walk-in queue could not be updated. Check your practice and location access." }
  }
}

export async function addWalkIn(_state: WalkInActionState, formData: FormData): Promise<WalkInActionState> {
  const result = await mutateQueue(formData, "add")
  return result.error ? result : { added: true }
}

export async function updateWalkIn(_state: WalkInActionState, formData: FormData) {
  return mutateQueue(formData, "update")
}
