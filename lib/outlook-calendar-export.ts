import "server-only"

import { calendarSyncWindow } from "./calendar-sync-constants.ts"
import { createOutlookCalendarAdapter, outlookEventTransactionId, type OutlookCalendarAdapter } from "./outlook-calendar-adapter.ts"
import { lockOutlookConnection, prepareOutlookSync, type OutlookConnectionKey } from "./outlook-calendar-connection.ts"
import { prisma } from "./prisma.ts"

const EXPORT_BATCH_SIZE = 15

/** Reserve one durable mapping per appointment before a Graph POST can be sent. */
async function reserveExportBatch(key: OutlookConnectionKey, calendarId: string, now: Date) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== calendarId) throw new Error("The Outlook export calendar changed.")
    const candidates = await tx.$queryRaw<Array<{ id: string; linkId: string | null; providerEventId: string | null }>>`
      SELECT e.id, l.id AS "linkId", l."providerEventId"
      FROM "CalendarEvent" e
      JOIN "Appointment" a ON a."eventId" = e.id
      LEFT JOIN "ExternalCalendarEventLink" l
        ON l."calendarEventId" = e.id AND l."connectionId" = ${key.connectionId}
      WHERE (
        e."ownerUserId" = ${key.userId} AND a."therapistId" = ${key.userId}
        AND e.status = 'CONFIRMED' AND a.status = 'CONFIRMED'
        AND e."endsAt" > ${now} AND e."startsAt" < ${calendarSyncWindow(now).endsAt}
        AND (l."lastPushedAt" IS NULL OR l."lastPushedAt" < e."updatedAt")
      ) OR (
        l.id IS NOT NULL AND (e.status = 'CANCELLED' OR a.status = 'CANCELLED'
          OR e."ownerUserId" IS DISTINCT FROM ${key.userId} OR a."therapistId" <> ${key.userId})
      )
      ORDER BY COALESCE(l."updatedAt", e."updatedAt"), e.id
      LIMIT ${EXPORT_BATCH_SIZE + 1}
    `
    const batch = candidates.slice(0, EXPORT_BATCH_SIZE)
    const newLinks = batch.filter(({ linkId }) => !linkId).map(({ id }) => ({
      connectionId: connection.id, calendarEventId: id, provider: "OUTLOOK" as const, providerCalendarId: calendarId,
    }))
    const inserted = newLinks.length
      ? await tx.externalCalendarEventLink.createManyAndReturn({ data: newLinks, select: { id: true, calendarEventId: true } })
      : []
    const newIds = new Map(inserted.map(({ calendarEventId, id }) => [calendarEventId, id]))
    return {
      batch: batch.map((row) => {
        const mappingId = row.linkId ?? newIds.get(row.id)
        if (!mappingId) throw new Error("The Outlook export mapping is missing.")
        return { ...row, mappingId }
      }),
      more: candidates.length > batch.length,
    }
  })
}

/** Reconcile a bounded batch of confirmed appointments, updates, cancellations and reassignments. */
export async function exportOutlookAppointments({
  key, adapter = createOutlookCalendarAdapter(), now = new Date(),
}: { key: OutlookConnectionKey; adapter?: OutlookCalendarAdapter; now?: Date }) {
  const { connection, accessToken } = await prepareOutlookSync(key, adapter)
  const calendarId = connection.dedicatedCalendarId
  if (!calendarId) return { more: false, incomplete: false }

  const signal = AbortSignal.timeout(30_000)
  const request = { accessToken, calendarId, signal }
  const calendars = await adapter.listCalendars(request)
  if (!calendars.some(({ id, canExport }) => id === calendarId && canExport)) {
    throw new Error("The chosen Outlook export calendar is no longer writable.")
  }
  const { batch, more } = await reserveExportBatch(key, calendarId, now)
  const transactionFor = (mappingId: string) => outlookEventTransactionId(connection.id, calendarId, mappingId)
  const uncertain = batch.filter(({ linkId, providerEventId }) => linkId && !providerEventId)
  // Before replaying a lost POST, look for its opaque transaction ID on this exact calendar.
  const recovered = uncertain.length
    ? await adapter.findExportIds({ ...request, transactionIds: new Set(uncertain.map(({ mappingId }) => transactionFor(mappingId))) })
    : new Map<string, string>()

  let incomplete = false
  for (const candidate of batch) {
    if (signal.aborted) return { more, incomplete: true }
    const transactionId = transactionFor(candidate.mappingId)
    const exported = await syncExport({
      key, calendarId, eventId: candidate.id, mappingId: candidate.mappingId, request, adapter,
      transactionId, recoveredEventId: recovered.get(transactionId),
    })
    if (!exported) incomplete = true
  }
  return { more, incomplete }
}

async function syncExport({
  key, calendarId, eventId, mappingId, request, adapter, transactionId, recoveredEventId,
}: {
  key: OutlookConnectionKey
  calendarId: string
  eventId: string
  mappingId: string
  request: { accessToken: string; calendarId: string; signal: AbortSignal }
  adapter: OutlookCalendarAdapter
  transactionId: string
  recoveredEventId?: string
}) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== calendarId) throw new Error("The Outlook export calendar changed.")
    // The connection lock fences parallel sync and disconnect. The event lock
    // prevents the export from racing a scheduling change between read and dispatch.
    await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${eventId} FOR UPDATE`
    const event = await tx.calendarEvent.findUnique({
      where: { id: eventId },
      select: {
        ownerUserId: true, status: true, startsAt: true, endsAt: true, updatedAt: true,
        appointment: { select: { status: true, therapistId: true } },
        externalCalendarLinks: { where: { connectionId: connection.id }, take: 1 },
      },
    })
    const link = event?.externalCalendarLinks[0]
    if (!event?.appointment || !link || link.id !== mappingId) return true
    if (link.provider !== "OUTLOOK" || link.providerCalendarId !== calendarId) throw new Error("The Outlook event belongs to a different calendar.")

    const existingId = link.providerEventId ?? recoveredEventId
    try {
      const retired = event.status === "CANCELLED" || event.appointment.status === "CANCELLED"
        || event.ownerUserId !== key.userId || event.appointment.therapistId !== key.userId
      if (retired) {
        if (!existingId) {
          // A lost response can still materialize on the provider. Keep the existing
          // intent for a later selected-calendar lookup and never POST a retired event.
          throw new Error("Pending Outlook deletion.")
        }
        await adapter.deleteEvent({ ...request, eventId: existingId })
        await tx.externalCalendarEventLink.delete({ where: { id: link.id } })
        return true
      }
      if (event.status !== "CONFIRMED" || event.appointment.status !== "CONFIRMED"
        || (link.lastPushedAt && link.lastPushedAt >= event.updatedAt)) return true

      const times = { startsAt: event.startsAt, endsAt: event.endsAt }
      let providerEventId = existingId
      if (providerEventId) {
        await adapter.updateEvent({ ...request, eventId: providerEventId, ...times })
      } else {
        providerEventId = await adapter.createEvent({ ...request, transactionId, ...times })
      }
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        data: { providerEventId, lastPushedAt: new Date(), lastErrorCode: null, lastErrorMessage: null },
      })
      return true
    } catch {
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        data: { lastErrorCode: "SYNC_FAILED", lastErrorMessage: "Outlook appointment sync did not finish." },
      })
      return false
    }
  }, { timeout: 33_000 })
}
