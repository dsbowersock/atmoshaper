import "server-only"

import { calendarSyncWindow } from "./calendar-sync-constants.ts"
import { createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId, type OutlookCalendarAdapter } from "./outlook-calendar-adapter.ts"
import { lockOutlookConnection, prepareOutlookSync, type OutlookConnectionKey } from "./outlook-calendar-connection.ts"
import { prisma } from "./prisma.ts"

const EXPORT_BATCH_SIZE = 15
const EXPORT_BUDGET_MS = 30_000
const RECOVERY_LOOKUP_BUDGET_MS = 10_000
const EXPORT_TRANSACTION_TIMEOUT_MS = 33_000
const CREATE_STARTING = "CREATE_STARTING"
const CREATE_UNCERTAIN = "CREATE_UNCERTAIN"

function canHaveUnacknowledgedCreate(lastErrorCode: string | null) {
  return lastErrorCode === CREATE_STARTING || lastErrorCode === CREATE_UNCERTAIN
}

/** Reserve one durable mapping per appointment before a Graph POST can be sent. */
async function reserveExportBatch(key: OutlookConnectionKey, calendarId: string, now: Date) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== calendarId) throw new Error("The Outlook export calendar changed.")
    const candidates = await tx.$queryRaw<Array<{
      id: string; linkId: string | null; providerEventId: string | null; lastErrorCode: string | null; linkUpdatedAt: Date | null
    }>>`
      SELECT e.id, l.id AS "linkId", l."providerEventId", l."lastErrorCode", l."updatedAt" AS "linkUpdatedAt"
      FROM "CalendarEvent" e
      JOIN "Appointment" a ON a."eventId" = e.id
      LEFT JOIN "ExternalCalendarEventLink" l
        ON l."calendarEventId" = e.id AND l."connectionId" = ${key.connectionId}
      -- Receipts on a former target still own their appointment identity.
      WHERE (l.id IS NULL OR l."providerCalendarId" = ${calendarId}) AND ((
        e."ownerUserId" = ${key.userId} AND a."therapistId" = ${key.userId}
        AND e.status = 'CONFIRMED' AND a.status = 'CONFIRMED'
        AND (l."providerEventId" IS NOT NULL OR l."lastErrorCode" IN (${CREATE_STARTING}, ${CREATE_UNCERTAIN})
          OR (e."endsAt" > ${now} AND e."startsAt" < ${calendarSyncWindow(now).endsAt}))
        AND (l."lastPushedAt" IS NULL OR l."lastPushedAt" < e."updatedAt")
      ) OR (
        l.id IS NOT NULL AND (e.status = 'CANCELLED' OR a.status = 'CANCELLED'
          OR e."ownerUserId" IS DISTINCT FROM ${key.userId} OR a."therapistId" <> ${key.userId})
      ))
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

  const signal = AbortSignal.timeout(EXPORT_BUDGET_MS)
  const request = { accessToken, calendarId, signal }
  const calendars = await adapter.listCalendars(request)
  if (!calendars.some(({ id, canExport }) => id === calendarId && canExport)) {
    throw new Error("The chosen Outlook export calendar is no longer writable.")
  }
  const { batch, more } = await reserveExportBatch(key, calendarId, now)
  const transactionFor = (mappingId: string) => outlookEventTransactionId(connection.id, calendarId, mappingId)
  const needsLookup = ({ providerEventId, lastErrorCode }: (typeof batch)[number]) => !providerEventId && canHaveUnacknowledgedCreate(lastErrorCode)
  const uncertain = batch.filter(needsLookup)
  let incomplete = false

  const syncBatch = async (candidates: typeof batch, recovered?: Map<string, string>) => {
    for (const candidate of candidates) {
      if (signal.aborted) {
        incomplete = true
        return
      }
      const transactionId = transactionFor(candidate.mappingId)
      const input = {
        key, calendarId, eventId: candidate.id, mappingId: candidate.mappingId, request, adapter,
        transactionId, recoveredEventId: recovered?.get(transactionId),
        checkedRevision: recovered ? candidate.linkUpdatedAt : null,
      }
      const receipt = await syncExport(input)
      const exported = typeof receipt === "boolean" ? receipt : await syncExport({ ...input, dispatchReceipt: receipt })
      if (!exported) incomplete = true
    }
  }

  // Send unrelated exports before scanning potentially large history for lost POSTs.
  await syncBatch(batch.filter((candidate) => !needsLookup(candidate)))
  if (!uncertain.length) return { more, incomplete }
  if (signal.aborted) return { more, incomplete: true }
  let recovered: Map<string, string> | undefined
  try {
    recovered = await adapter.findExportIds({
      ...request,
      signal: AbortSignal.any([signal, AbortSignal.timeout(RECOVERY_LOOKUP_BUDGET_MS)]),
      transactionIds: new Set(uncertain.map(({ mappingId }) => transactionFor(mappingId))),
    })
  } catch {
    // An incomplete scan yields no safe replay evidence.
    incomplete = true
  }
  await syncBatch(uncertain, recovered)
  return { more, incomplete }
}

async function syncExport({
  key, calendarId, eventId, mappingId, request, adapter, transactionId, recoveredEventId, checkedRevision, dispatchReceipt,
}: {
  key: OutlookConnectionKey
  calendarId: string
  eventId: string
  mappingId: string
  request: { accessToken: string; calendarId: string; signal: AbortSignal }
  adapter: OutlookCalendarAdapter
  transactionId: string
  recoveredEventId?: string
  checkedRevision: Date | null
  dispatchReceipt?: Date
}): Promise<boolean | Date> {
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
    const uncertainCreate = canHaveUnacknowledgedCreate(link.lastErrorCode)
    const firstDispatch = link.lastErrorCode === CREATE_STARTING && link.updatedAt.getTime() === dispatchReceipt?.getTime()
    // The receipt timestamp belongs to the first dispatcher for the duration of its request.
    if (link.lastErrorCode === CREATE_STARTING && !firstDispatch
      && Date.now() - link.updatedAt.getTime() < EXPORT_TRANSACTION_TIMEOUT_MS) return false

    let dispatchAttempted = false
    try {
      const retired = event.status === "CANCELLED" || event.appointment.status === "CANCELLED"
        || event.ownerUserId !== key.userId || event.appointment.therapistId !== key.userId
      if (!existingId && uncertainCreate && !firstDispatch
        && (retired || checkedRevision?.getTime() !== link.updatedAt.getTime())) {
        // Preserve the exact mapping and rotate it behind other work. A negative
        // lookup only permits a replay if it observed the current locked revision.
        await tx.externalCalendarEventLink.update({
          where: { id: link.id },
          data: { lastErrorCode: CREATE_UNCERTAIN },
        })
        return false
      }
      if (retired) {
        if (existingId) await adapter.deleteEvent({ ...request, eventId: existingId })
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
        if (!uncertainCreate) {
          // Commit the dispatch receipt before Graph can accept the write. A
          // crash between the provider response and local commit stays recoverable.
          const intent = await tx.externalCalendarEventLink.update({
            where: { id: link.id },
            data: { lastErrorCode: CREATE_STARTING, lastErrorMessage: null },
            select: { updatedAt: true },
          })
          return intent.updatedAt
        }
        request.signal.throwIfAborted()
        dispatchAttempted = true
        providerEventId = await adapter.createEvent({ ...request, transactionId, ...times })
      }
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        // Record the revision actually sent so a later scheduling write still qualifies for export.
        data: { providerEventId, lastPushedAt: event.updatedAt, lastErrorCode: null, lastErrorMessage: null },
      })
      return true
    } catch (error) {
      // A later rejected retry cannot rule out an older POST with a lost response.
      const definiteFailure = firstDispatch && (!dispatchAttempted || (error instanceof OutlookCalendarRequestError
        && [400, 401, 403, 404, 415, 422].includes(error.status)))
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        data: {
          ...(existingId && { providerEventId: existingId }),
          lastErrorCode: existingId || definiteFailure || !uncertainCreate ? "SYNC_FAILED" : CREATE_UNCERTAIN,
          lastErrorMessage: "Outlook appointment sync did not finish.",
        },
      })
      return false
    }
  }, { timeout: EXPORT_TRANSACTION_TIMEOUT_MS })
}
