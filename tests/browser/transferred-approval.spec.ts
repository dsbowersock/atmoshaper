import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

const cases = [
  { name: "prep", minutesFromStart: [-10, -5], approved: false },
  { name: "cleanup", minutesFromStart: [65, 75], approved: false },
  { name: "boundary", minutesFromStart: [90, 105], approved: true },
]

test("transferred approval checks prep and cleanup and allows an adjacent reservation", async ({ page, browser, baseURL }) => {
  const authorized = isBrowserQaDatabaseTargetAuthorized()
  if (!authorized && process.env.ATMO_TRANSFERRED_APPROVAL_LOOPBACK === "1") {
    throw new Error("The transferred approval CI fixture did not authorize its disposable database.")
  }
  test.skip(!authorized, "Requires disposable Browser-QA PostgreSQL.")
  if (!baseURL) throw new Error("Transferred approval browser QA needs a base URL.")
  const run = `transferred-approval-${randomUUID()}`
  const sourceId = `${run}-source`
  const destinationId = `${run}-destination`
  const practiceIds = [sourceId, destinationId]
  const identities = ["practitioner", "client"].map((role) => ({
    id: `${run}-${role}`, name: `Synthetic ${role}`, email: `${run}-${role}@example.invalid`, authSessionVersion: 0,
  }))
  const [practitioner, client] = identities
  const userIds = identities.map(({ id }) => id)
  const contexts: BrowserContext[] = []
  const morning = new Date(Date.now() + 3 * 86_400_000)
  morning.setUTCHours(10, 0, 0, 0)
  const handoffs = cases.map((entry, index) => {
    const at = (offset: number) => new Date(+morning + (index * 180 + offset) * 60_000)
    return {
      ...entry, id: `${run}-${entry.name}`, startsAt: at(0), endsAt: at(60), reserveStartsAt: at(-15), reserveEndsAt: at(90),
      blockerStartsAt: at(entry.minutesFromStart[0]), blockerEndsAt: at(entry.minutesFromStart[1]),
    }
  })

  await withBrowserFixtureCleanup(async () => {
    await prisma.$transaction(async (tx) => {
      for (const identity of identities) {
        await tx.user.create({ data: {
          ...identity, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
            documentKey: key, documentVersion: version,
          })) },
        } })
      }
      const source = await tx.practice.create({ data: {
        id: sourceId, slug: sourceId, name: "Synthetic source practice", timezone: "UTC",
        clients: { create: { userId: client.id } },
        serviceTypes: { create: { name: "Handoff test service", durationMinutes: 60, clientVisible: false } },
      }, include: { clients: true, serviceTypes: true } })
      await tx.practice.create({ data: {
        id: destinationId, slug: destinationId, name: "Synthetic destination practice", timezone: "UTC",
        independentOwnerId: practitioner.id, memberships: { create: { userId: practitioner.id, role: "OWNER" } },
      } })

      for (const handoff of handoffs) {
        const { id, name, startsAt, endsAt, reserveStartsAt, reserveEndsAt, blockerStartsAt, blockerEndsAt } = handoff
        const event = await tx.calendarEvent.create({ data: {
          practiceId: sourceId, ownerUserId: practitioner.id, kind: "APPOINTMENT", title: name, timezone: "UTC",
          startsAt: reserveStartsAt, endsAt: reserveEndsAt, status: "REQUESTED", visibility: "PRIVATE",
        } })
        await tx.appointment.create({ data: {
          practiceId: sourceId, therapistId: practitioner.id, practiceClientId: source.clients[0].id,
          serviceTypeId: source.serviceTypes[0].id, eventId: event.id, bookingOwnership: "PRACTITIONER", startsAt, endsAt,
          serviceBufferBeforeMinutes: 15, serviceBufferAfterMinutes: 30,
          departures: { create: {
            id, practitionerId: practitioner.id, independentPracticeId: destinationId, clientUserId: client.id,
            state: "TRANSFERRED", serviceName: name, originalStartsAt: startsAt, originalEndsAt: endsAt,
            proposedStartsAt: startsAt, proposedEndsAt: endsAt,
            notices: { create: { revision: 1, state: "TRANSFERRED" } },
          } },
        } })

        if (handoff.approved) {
          await tx.calendarEvent.create({ data: {
            practiceId: destinationId, ownerUserId: practitioner.id, kind: "PERSONAL", title: "Adjacent event",
            startsAt: blockerStartsAt, endsAt: blockerEndsAt, status: "ACTIVE", visibility: "PRIVATE", timezone: "UTC",
          } })
        } else {
          // PostgreSQL prevents overlapping active calendar events. A timed hold can coexist and blocks approval.
          await tx.bookingWaitlistEntry.create({ data: {
            practiceId: sourceId, practiceClientId: source.clients[0].id, requestedPressureLevel: 3, emailNotices: false,
            openingNotices: { create: {
              releaseEventId: id, recipientEmail: client.email, startsAt: blockerStartsAt, optionKey: name,
              providerUserId: practitioner.id, emailSelected: false,
              timedOffer: { create: {
                practiceId: sourceId, recipientUserId: client.id, expiresAt: new Date(Date.now() + 30 * 60_000),
                reservations: { create: {
                  sortOrder: 0, ownerUserId: practitioner.id, startsAt: blockerStartsAt, endsAt: blockerEndsAt, resourceIds: [],
                } },
              } },
            } },
          } })
        }
      }
    })

    await installSignedInSessionCookie(page.context(), baseURL, practitioner)
    const destination = `/calendar/handoffs?practice=${destinationId}`
    for (const { id, approved } of handoffs) {
      await page.goto(destination)
      await page.getByRole("main").locator(`#${id}`).getByRole("button", { name: "Approve request", exact: true }).click()
      const outcome = approved ? "appointment-approved" : "appointment-time-unavailable"
      await expect(page).toHaveURL(new RegExp(`[?&]status=${outcome}(?:&|$)`))
      await expect(page.getByText(approved
        ? "Appointment request approved." : "The practitioner is no longer available at the original time.", { exact: true })).toBeVisible()

      const saved = await prisma.practiceAppointmentDeparture.findUniqueOrThrow({
        where: { id },
        select: { state: true, revision: true,
          notices: { orderBy: { revision: "asc" }, select: { revision: true, state: true } },
          appointment: {
          select: { status: true, event: { select: { status: true } } },
        } },
      })
      const status = approved ? "CONFIRMED" : "REQUESTED"
      const revision = approved ? 2 : 1
      expect(saved).toEqual({
        state: "TRANSFERRED", revision,
        notices: Array.from({ length: revision }, (_, index) => ({ revision: index + 1, state: "TRANSFERRED" })),
        appointment: { status, event: { status } },
      })
    }

    const clientContext = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(clientContext)
    await installSignedInSessionCookie(clientContext, baseURL, client)
    const inbox = await clientContext.newPage()
    await inbox.goto("/calendar/handoffs")
    const confirmedId = handoffs.find(({ approved }) => approved)?.id
    await expect(inbox.getByRole("main").locator(`#${confirmedId}`).getByText("Appointment confirmed.", { exact: true })).toBeVisible()
  }, () => contexts, async () => {
    await prisma.$transaction([
      prisma.appointment.deleteMany({ where: { practiceId: sourceId, therapistId: practitioner.id } }),
      prisma.practice.deleteMany({ where: { id: { in: practiceIds } } }),
      prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ])
  })
})
