import "server-only"

import { calendarSyncWindow } from "./calendar-sync-constants.ts"
import { createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId, type OutlookCalendarAdapter } from "./outlook-calendar-adapter.ts"
import {
  lockOutlookConnection, prepareOutlookSync, type OutlookConnectionKey,
  OUTLOOK_EXPORT_BUDGET_MS, OUTLOOK_EXPORT_CLAIM_MS, OUTLOOK_EXPORT_CREATE_STARTING as CREATE_STARTING,
  OUTLOOK_EXPORT_RECREATE_MISSING as RECREATE_MISSING, OUTLOOK_EXPORT_WRITE_STARTING as WRITE_STARTING,
} from "./outlook-calendar-connection.ts"
import { prisma } from "./prisma.ts"

const EXPORT_BATCH_SIZE = 15
const RECOVERY_LOOKUP_BUDGET_MS = 10_000
const CREATE_UNCERTAIN = "CREATE_UNCERTAIN"
const CREATE_RECONCILIATION = "CREATE_RECONCILIATION_REQUIRED"

function canHaveUnacknowledgedCreate(lastErrorCode: string | null) {
  return lastErrorCode === CREATE_STARTING || lastErrorCode === CREATE_UNCERTAIN || lastErrorCode === CREATE_RECONCILIATION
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
        AND (l."providerEventId" IS NOT NULL OR l."lastErrorCode" IN (${CREATE_STARTING}, ${CREATE_UNCERTAIN}, ${CREATE_RECONCILIATION}, ${RECREATE_MISSING})
          OR (e."endsAt" > ${now} AND e."startsAt" < ${calendarSyncWindow(now).endsAt}))
        AND (l."lastPushedAt" IS NULL OR l."lastPushedAt" < e."updatedAt")
      ) OR (
        l.id IS NOT NULL AND (e.status = 'CANCELLED' OR a.status = 'CANCELLED'
          OR e."ownerUserId" IS DISTINCT FROM ${key.userId} OR a."therapistId" <> ${key.userId})
      ))
      ORDER BY (l."lastErrorCode" IS NOT DISTINCT FROM ${CREATE_RECONCILIATION}), COALESCE(l."updatedAt", e."updatedAt"), e.id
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
    const next = candidates[batch.length]
    const unselectedReconciliation = next?.lastErrorCode === CREATE_RECONCILIATION
    return {
      batch: batch.map((row) => {
        const mappingId = row.linkId ?? newIds.get(row.id)
        if (!mappingId) throw new Error("The Outlook export mapping is missing.")
        return { ...row, mappingId }
      }),
      more: Boolean(next && !unselectedReconciliation),
      unselectedReconciliation,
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

  const signal = AbortSignal.timeout(OUTLOOK_EXPORT_BUDGET_MS)
  const request = { accessToken, calendarId, signal }
  const calendars = await adapter.listCalendars(request)
  if (!calendars.some(({ id, canExport }) => id === calendarId && canExport)) {
    throw new Error("The chosen Outlook export calendar is no longer writable.")
  }
  const { batch, more, unselectedReconciliation } = await reserveExportBatch(key, calendarId, now)
  const transactionFor = (mappingId: string) => outlookEventTransactionId(connection.id, calendarId, mappingId)
  const needsLookup = ({ providerEventId, lastErrorCode }: (typeof batch)[number]) => !providerEventId && canHaveUnacknowledgedCreate(lastErrorCode)
  const uncertain = batch.filter(needsLookup)
  let incomplete = false
  let reconciliationRequired = unselectedReconciliation
  const result = () => ({ more, incomplete, ...(reconciliationRequired && { reconciliationRequired }) })

  const syncBatch = async (candidates: typeof batch, recovered?: Map<string, string>) => {
    for (const candidate of candidates) {
      if (signal.aborted) {
        incomplete = true
        return
      }
      const transactionId = transactionFor(candidate.mappingId)
      const scope = {
        key, calendarId, eventId: candidate.id, mappingId: candidate.mappingId, request, adapter,
        transactionId, recoveredEventId: recovered?.get(transactionId),
        checkedRevision: recovered ? candidate.linkUpdatedAt : null,
      }
      const exported = await syncExport(scope)
      if (exported === "reconciliation") reconciliationRequired = true
      else if (!exported) incomplete = true
    }
  }

  // Send unrelated exports before scanning potentially large history for lost POSTs.
  await syncBatch(batch.filter((candidate) => !needsLookup(candidate)))
  if (!uncertain.length) return result()
  if (signal.aborted) {
    incomplete = true
    return result()
  }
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
  return result()
}

type ExportScope = {
  key: OutlookConnectionKey
  calendarId: string
  eventId: string
  mappingId: string
  request: { accessToken: string; calendarId: string; signal: AbortSignal }
  adapter: OutlookCalendarAdapter
  transactionId: string
  recoveredEventId?: string
  checkedRevision: Date | null
}

type ExportTimes = { startsAt: Date; endsAt: Date; eventRevision: Date }
type ExportClaim = { claimedAt: Date } & (
  | ({ operation: "create"; mayHaveDispatched: boolean } & ExportTimes)
  | ({ operation: "update"; providerEventId: string } & ExportTimes)
  | { operation: "delete"; providerEventId: string }
)

type ExportOutcome =
  | { status: "sent"; providerEventId: string; eventRevision: Date }
  | { status: "deleted" }
  | { status: "relocated"; providerEventId: string }
  | { status: "missing" }
  | { status: "failed"; uncertainCreate?: boolean }

function nextMappingRevision(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1))
}

async function syncExport(scope: ExportScope) {
  const claim = await claimExport(scope)
  if (typeof claim !== "object") return claim
  const outcome = await dispatchExport(scope, claim)
  return settleExport(scope, claim, outcome)
}

/** Freeze one owned write and its exact appointment revision before contacting Graph. */
async function claimExport({
  key, calendarId, eventId, mappingId, recoveredEventId, checkedRevision,
}: ExportScope): Promise<boolean | "reconciliation" | ExportClaim> {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== calendarId) throw new Error("The Outlook export calendar changed.")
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
    if ((link.lastErrorCode === CREATE_STARTING || link.lastErrorCode === WRITE_STARTING)
      && Date.now() - link.updatedAt.getTime() < OUTLOOK_EXPORT_CLAIM_MS) return false

    const providerEventId = link.providerEventId ?? recoveredEventId
    const mayHaveDispatched = canHaveUnacknowledgedCreate(link.lastErrorCode)
    const retired = event.status === "CANCELLED" || event.appointment.status === "CANCELLED"
      || event.ownerUserId !== key.userId || event.appointment.therapistId !== key.userId
    const checkedCurrentRevision = checkedRevision?.getTime() === link.updatedAt.getTime()
    const claimedAt = nextMappingRevision(link.updatedAt)
    if (!providerEventId && mayHaveDispatched && (retired || !checkedCurrentRevision)) {
      // An unacknowledged POST stays fenced even after a completed negative scan
      // for a retirement. Keep it out of ordinary work until a later explicit sync
      // finds the exact remote receipt. An older scan cannot justify a replay.
      const requiresReconciliation = retired && (checkedCurrentRevision || link.lastErrorCode === CREATE_RECONCILIATION)
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        data: { lastErrorCode: requiresReconciliation ? CREATE_RECONCILIATION : CREATE_UNCERTAIN, updatedAt: claimedAt },
      })
      return requiresReconciliation ? "reconciliation" : false
    }
    if (retired && !providerEventId) {
      await tx.externalCalendarEventLink.delete({ where: { id: link.id } })
      return true
    }
    if (!retired && (event.status !== "CONFIRMED" || event.appointment.status !== "CONFIRMED"
      || (link.lastPushedAt && link.lastPushedAt >= event.updatedAt))) return true

    const times = { startsAt: event.startsAt, endsAt: event.endsAt, eventRevision: event.updatedAt }
    await tx.externalCalendarEventLink.update({
      where: { id: link.id },
      data: {
        providerEventId, updatedAt: claimedAt, lastErrorMessage: null,
        lastErrorCode: providerEventId ? WRITE_STARTING : CREATE_STARTING,
      },
    })
    if (retired && providerEventId) return { operation: "delete", providerEventId, claimedAt }
    if (providerEventId) return { operation: "update", providerEventId, ...times, claimedAt }
    return { operation: "create", mayHaveDispatched, ...times, claimedAt }
  })
}

/** A failed update alone cannot distinguish a missing event from a missing target. */
async function reconcileMissingExport({ adapter, request, transactionId }: ExportScope, providerEventId: string): Promise<ExportOutcome> {
  const limited = { ...request, signal: AbortSignal.any([request.signal, AbortSignal.timeout(RECOVERY_LOOKUP_BUDGET_MS)]) }
  try {
    const [present, calendars] = await Promise.all([
      adapter.hasEvent({ ...limited, eventId: providerEventId }),
      adapter.listCalendars(limited),
    ])
    if (present || !calendars.some(({ id, canExport }) => id === request.calendarId && canExport)) {
      return { status: "failed" }
    }
    const recovered = (await adapter.findExportIds({ ...limited, transactionIds: new Set([transactionId]) })).get(transactionId)
    return recovered ? { status: "relocated", providerEventId: recovered } : { status: "missing" }
  } catch {
    return { status: "failed" }
  }
}

async function dispatchExport(scope: ExportScope, claim: ExportClaim): Promise<ExportOutcome> {
  const { adapter, request, transactionId } = scope
  let dispatchAttempted = false
  try {
    request.signal.throwIfAborted()
    dispatchAttempted = true
    if (claim.operation === "delete") {
      await adapter.deleteEvent({ ...request, eventId: claim.providerEventId })
      return { status: "deleted" }
    }
    const times = { startsAt: claim.startsAt, endsAt: claim.endsAt }
    if (claim.operation === "update") {
      await adapter.updateEvent({ ...request, eventId: claim.providerEventId, ...times })
      return { status: "sent", providerEventId: claim.providerEventId, eventRevision: claim.eventRevision }
    }
    const providerEventId = await adapter.createEvent({ ...request, transactionId, ...times })
    return { status: "sent", providerEventId, eventRevision: claim.eventRevision }
  } catch (error) {
    if (claim.operation === "update" && error instanceof OutlookCalendarRequestError && error.status === 404) {
      return reconcileMissingExport(scope, claim.providerEventId)
    }
    if (claim.operation !== "create") return { status: "failed" }
    // A rejected replay says nothing about an earlier POST whose reply was lost.
    const rejected = !dispatchAttempted || (error instanceof OutlookCalendarRequestError
      && [400, 401, 403, 404, 415, 422].includes(error.status))
    return { status: "failed", uncertainCreate: claim.mayHaveDispatched || !rejected }
  }
}

/** Commit only the exact receipt, leaving any later appointment edit eligible for sync. */
async function settleExport({ key, calendarId, eventId, mappingId }: ExportScope, claim: ExportClaim, outcome: ExportOutcome) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== calendarId) return false
    const link = await tx.externalCalendarEventLink.findUnique({ where: { id: mappingId } })
    if (!link || link.connectionId !== key.connectionId || link.calendarEventId !== eventId
      || link.provider !== "OUTLOOK" || link.providerCalendarId !== calendarId
      || link.updatedAt.getTime() !== claim.claimedAt.getTime()) return false

    if (outcome.status === "deleted" || outcome.status === "missing") {
      await tx.externalCalendarEventLink.delete({ where: { id: link.id } })
      if (outcome.status === "deleted") return true
      // A proven absence starts a new Graph transaction identity. Preserve the
      // mapping's established eligibility even beyond the initial booking window.
      await tx.externalCalendarEventLink.create({
        data: {
          connectionId: key.connectionId, calendarEventId: eventId, provider: "OUTLOOK",
          providerCalendarId: calendarId, lastErrorCode: RECREATE_MISSING,
        },
      })
      return false
    }

    const updatedAt = nextMappingRevision(link.updatedAt)
    if (outcome.status === "sent") {
      await tx.externalCalendarEventLink.update({
        where: { id: link.id },
        data: { providerEventId: outcome.providerEventId, lastPushedAt: outcome.eventRevision, lastErrorCode: null, lastErrorMessage: null, updatedAt },
      })
      return true
    }
    await tx.externalCalendarEventLink.update({
      where: { id: link.id },
      data: {
        ...(outcome.status === "relocated" && { providerEventId: outcome.providerEventId }),
        lastErrorCode: outcome.status === "failed" && outcome.uncertainCreate ? CREATE_UNCERTAIN : "SYNC_FAILED",
        lastErrorMessage: "Outlook appointment sync did not finish.",
        updatedAt,
      },
    })
    return false
  })
}
