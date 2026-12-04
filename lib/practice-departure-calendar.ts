import type { Prisma } from "@prisma/client"

/** Calendar receives only settled projections for this practitioner's own current independent workspace. */
export function listTransferredPracticeCalendarAppointments(
  tx: Pick<Prisma.TransactionClient, "practiceAppointmentDeparture">,
  { practiceId, practitionerId, windowStart, windowEnd }: {
    practiceId: string
    practitionerId: string
    windowStart: Date
    windowEnd: Date
  },
) {
  return tx.practiceAppointmentDeparture.findMany({
    where: {
      practitionerId,
      independentPracticeId: practiceId,
      state: "TRANSFERRED",
      independentPractice: { independentOwnerId: practitionerId, memberships: { some: { userId: practitionerId, role: "OWNER" } } },
      proposedStartsAt: { lt: windowEnd },
      proposedEndsAt: { gt: windowStart },
      appointment: { therapistId: practitionerId, status: { in: ["REQUESTED", "CONFIRMED"] },
        OR: [{ bookingGroupId: null }, { bookingGroup: { couplesBooking: false, concurrentPackageOptionKey: null } }] },
    },
    select: {
      id: true, practitionerId: true, serviceName: true, clientName: true, proposedStartsAt: true, proposedEndsAt: true,
      appointment: { select: { eventId: true, status: true } },
    },
    orderBy: [{ proposedStartsAt: "asc" }, { id: "asc" }],
    take: 501,
  })
}
