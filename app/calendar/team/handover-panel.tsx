import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { hasUnassignedPracticeBilling } from "@/lib/practice-handover"
import { prisma } from "@/lib/prisma"
import { updatePracticeHandoverAction } from "./handover-actions"

const statuses: Record<string, string> = {
  offered: "Handover offered. The nominated member needs to accept it.",
  accepted: "Handover accepted.",
  revoked: "Handover closed.",
  unavailable: "This handover is unavailable. Check the current team and billing permissions.",
  "already-offered": "A handover is already awaiting a decision.",
}

const scopeLabels = {
  ADMINISTRATION: "Workspace administration",
  BILLING: "Supporter sponsorship billing",
  BOTH: "Workspace administration and Supporter sponsorship billing",
}

/** Display only this workspace's handover to its current Owner and the two named members. */
export async function PracticeHandoverPanel({ practiceId, actorId, isOwner, canBill, isVerified, status }: {
  practiceId: string; actorId: string; isOwner: boolean; canBill: boolean; isVerified: boolean; status?: string
}) {
  const pending = await prisma.practiceHandover.findFirst({
    where: {
      practiceId, acceptedAt: null, revokedAt: null,
      ...(isOwner ? {} : { OR: [{ offeredByUserId: actorId }, { successorUserId: actorId }] }),
    },
    select: { id: true, offeredByUserId: true, successorUserId: true, scope: true },
  })
  if (!isOwner && !canBill && !pending && !status) return null
  const candidates = !pending && isVerified && (isOwner || canBill) ? await prisma.practiceMembership.findMany({
    where: { practiceId, userId: { not: actorId }, user: { emailVerified: { not: null } } },
    select: { userId: true, role: true, user: { select: { name: true, email: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  }) : []
  const canRecoverBilling = candidates.length > 0 && isOwner && !canBill && await hasUnassignedPracticeBilling(prisma, practiceId)
  const canNominateBiller = canBill || canRecoverBilling
  const names = pending ? await prisma.practiceMembership.findMany({
    where: { practiceId, userId: { in: [pending.offeredByUserId, pending.successorUserId] } },
    select: { userId: true, user: { select: { name: true, email: true } } },
  }) : []
  const label = (id: string) => {
    const user = names.find((member) => member.userId === id)?.user
    return user?.name || user?.email || "Practice member"
  }
  return (
    <AppSurface title="Practice handover">
      {status && Object.hasOwn(statuses, status) && <p role="status">{statuses[status]}</p>}
      {pending && (
        <form action={updatePracticeHandoverAction} className="grid max-w-md gap-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="offerId" value={pending.id} />
          <p>{scopeLabels[pending.scope]} offered by {label(pending.offeredByUserId)} to {label(pending.successorUserId)}.</p>
          {pending.scope !== "BILLING" && <p className="text-sm">The current Owner will stay on the team as a Therapist.</p>}
          {pending.scope !== "ADMINISTRATION" && <p className="text-sm">Existing paid coverage stays in place. Each new recurring charge requires separate authorization on the sponsorship page.</p>}
          <div className="flex gap-2">
            {pending.successorUserId === actorId && <Button name="operation" value="accept">Accept handover</Button>}
            <Button name="operation" value="revoke" variant="outline">{pending.successorUserId === actorId ? "Decline" : "Revoke offer"}</Button>
          </div>
        </form>
      )}
      {candidates.length > 0 && (
        <form action={updatePracticeHandoverAction} className="grid max-w-md gap-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <label className="grid gap-1">Successor
            <select name="successorId" className="rounded-md border bg-background p-2" defaultValue="" required>
              <option value="" disabled>Choose a verified member</option>
              {candidates.map(({ userId, user, role }) => <option key={userId} value={userId}>{user.name || user.email || role}</option>)}
            </select>
          </label>
          <label className="grid gap-1">Responsibility to hand over
            <select name="scope" className="rounded-md border bg-background p-2" defaultValue="" required>
              <option value="" disabled>Choose responsibilities</option>
              {isOwner && <option value="ADMINISTRATION">{scopeLabels.ADMINISTRATION}</option>}
              {canNominateBiller && <option value="BILLING">{canRecoverBilling ? "Assign vacant sponsorship billing" : scopeLabels.BILLING}</option>}
              {isOwner && canNominateBiller && <option value="BOTH">{scopeLabels.BOTH}</option>}
            </select>
          </label>
          <Button name="operation" value="offer">Offer handover</Button>
        </form>
      )}
      {status === "accepted" && isOwner && <Link className="underline" href={calendarPracticeHref("/calendar/booking", practiceId)}>Edit practice booking settings</Link>}
    </AppSurface>
  )
}
