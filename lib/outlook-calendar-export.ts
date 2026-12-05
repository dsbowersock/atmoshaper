import "server-only"

import { Prisma } from "@prisma/client"
import { calendarSyncWindow } from "./calendar-sync-constants.ts"
import { createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId, type OutlookCalendarAdapter, type OutlookExportLookup } from "./outlook-calendar-adapter.ts"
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
const SYNC_FAILED = "SYNC_FAILED"

type FirstExportWindow = { startsAt: Date; endsAt: Date }

function canHaveUnacknowledgedCreate(lastErrorCode: string | null) {
  return lastErrorCode === CREATE_STARTING || lastErrorCode === CREATE_UNCERTAIN || lastErrorCode === CREATE_RECONCILIATION
}

/** Reserve one mapping per appointment, using the current target for a first export. */
async function reserveExportBatch(key: OutlookConnectionKey, pinnedCalendarId: string, writableCalendarIds: string[], firstExportWindow: FirstExportWindow) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== pinnedCalendarId) throw new Error("The Outlook export calendar changed.")
    const canCreateNew = writableCalendarIds.includes(pinnedCalendarId)
    const candidates = await tx.$queryRaw<Array<{
      id: string; linkId: string | null; providerCalendarId: string | null; providerEventId: string | null;
      lastErrorCode: string | null; linkUpdatedAt: Date | null; writable: boolean; usesSelectedCalendar: boolean
    }>>`
      WITH eligible AS NOT MATERIALIZED (
        SELECT e.id, l.id AS "linkId", l."providerCalendarId", l."providerEventId", l."lastErrorCode",
          l."updatedAt" AS "linkUpdatedAt", COALESCE(l."updatedAt", e."updatedAt") AS "eligibleSince",
          (l."lastErrorCode" IS NOT DISTINCT FROM ${CREATE_RECONCILIATION}) AS reconciliation,
          mapping."usesSelectedCalendar",
          CASE WHEN mapping."usesSelectedCalendar" THEN ${canCreateNew}
            ELSE l."providerCalendarId" IN (${Prisma.join(writableCalendarIds)}) END AS writable,
          (e.status = 'CANCELLED' OR a.status = 'CANCELLED' OR e."ownerUserId" IS DISTINCT FROM ${key.userId}
            OR a."therapistId" <> ${key.userId}) AS retired
        FROM "CalendarEvent" e
        JOIN "Appointment" a ON a."eventId" = e.id
        LEFT JOIN "ExternalCalendarEventLink" l
          ON l."calendarEventId" = e.id AND l."connectionId" = ${key.connectionId}
        CROSS JOIN LATERAL (
          SELECT (l."providerEventId" IS NULL AND l."lastPushedAt" IS NULL
            AND (l."lastErrorCode" IS NULL OR l."lastErrorCode" = ${SYNC_FAILED})) AS "usesSelectedCalendar"
        ) mapping
        WHERE (l.id IS NULL OR l.provider = 'OUTLOOK') AND ((
          e."ownerUserId" = ${key.userId} AND a."therapistId" = ${key.userId}
          AND e.status = 'CONFIRMED' AND a.status = 'CONFIRMED'
          AND (l."providerEventId" IS NOT NULL OR l."lastErrorCode" IN (${CREATE_STARTING}, ${CREATE_UNCERTAIN}, ${CREATE_RECONCILIATION}, ${RECREATE_MISSING})
            OR (e."endsAt" > ${firstExportWindow.startsAt} AND e."startsAt" < ${firstExportWindow.endsAt}))
          AND (l."lastPushedAt" IS NULL OR l."lastPushedAt" < e."updatedAt")
        ) OR (
          l.id IS NOT NULL AND (e.status = 'CANCELLED' OR a.status = 'CANCELLED'
            OR e."ownerUserId" IS DISTINCT FROM ${key.userId} OR a."therapistId" <> ${key.userId})
        ))
      )
      SELECT id, "linkId", "providerCalendarId", "providerEventId", "lastErrorCode", "linkUpdatedAt", writable, "usesSelectedCalendar"
      FROM (
        (SELECT * FROM eligible WHERE writable ORDER BY reconciliation, "eligibleSince", id LIMIT ${EXPORT_BATCH_SIZE + 1})
        UNION ALL
        -- A blocked receipt stays on its original calendar and cannot take a slot from writable work.
        (SELECT * FROM eligible WHERE NOT writable AND "linkId" IS NOT NULL
          AND (NOT retired OR "providerEventId" IS NOT NULL OR "lastErrorCode" IN (${CREATE_STARTING}, ${CREATE_UNCERTAIN}, ${CREATE_RECONCILIATION}))
          LIMIT 1)
      ) pending
      ORDER BY reconciliation, "eligibleSince", id
    `
    const writable = candidates.filter((candidate) => candidate.writable)
    const blocked = writable.length < candidates.length
    const batch = writable.slice(0, EXPORT_BATCH_SIZE)
    // A prior calendar may have returned to the catalog. Only mappings with no
    // accepted or possibly dispatched create can follow the selected target.
    const reboundIds = batch.flatMap(({ linkId, providerCalendarId, usesSelectedCalendar }) =>
      linkId && usesSelectedCalendar && providerCalendarId !== pinnedCalendarId ? [linkId] : [])
    if (reboundIds.length) {
      await tx.externalCalendarEventLink.updateMany({
        where: { id: { in: reboundIds } },
        data: { providerCalendarId: pinnedCalendarId },
      })
    }
    const newLinks = batch.filter(({ linkId }) => !linkId).map(({ id }) => ({
      connectionId: connection.id, calendarEventId: id, provider: "OUTLOOK" as const, providerCalendarId: pinnedCalendarId,
    }))
    const inserted = newLinks.length
      ? await tx.externalCalendarEventLink.createManyAndReturn({ data: newLinks, select: { id: true, calendarEventId: true } })
      : []
    const newIds = new Map(inserted.map(({ calendarEventId, id }) => [calendarEventId, id]))
    const next = writable[batch.length]
    const unselectedReconciliation = next?.lastErrorCode === CREATE_RECONCILIATION
    return {
      batch: batch.map((row) => {
        const mappingId = row.linkId ?? newIds.get(row.id)
        const calendarId = row.usesSelectedCalendar ? pinnedCalendarId : row.providerCalendarId
        if (!mappingId || !calendarId) throw new Error("The Outlook export mapping is missing.")
        return { ...row, mappingId, calendarId }
      }),
      more: Boolean(next && !unselectedReconciliation),
      blocked,
      unselectedReconciliation,
    }
  })
}

/** Reconcile a bounded batch of confirmed appointments, updates, cancellations and reassignments. */
export async function exportOutlookAppointments({
  key, adapter = createOutlookCalendarAdapter(), now = new Date(),
}: { key: OutlookConnectionKey; adapter?: OutlookCalendarAdapter; now?: Date }) {
  const { connection, accessToken } = await prepareOutlookSync(key, adapter)
  const pinnedCalendarId = connection.dedicatedCalendarId
  if (!pinnedCalendarId) return { more: false, incomplete: false }

  const signal = AbortSignal.timeout(OUTLOOK_EXPORT_BUDGET_MS)
  const request = { accessToken, signal }
  const calendars = await adapter.listCalendars(request)
  const writableCalendarIds = calendars.filter(({ canExport }) => canExport).map(({ id }) => id)
  if (!writableCalendarIds.length) {
    throw new Error("The chosen Outlook export calendar is no longer writable.")
  }
  const firstExportWindow = { startsAt: now, endsAt: calendarSyncWindow(now).endsAt }
  const { batch, more, blocked, unselectedReconciliation } = await reserveExportBatch(key, pinnedCalendarId, writableCalendarIds, firstExportWindow)
  const transactionFor = ({ calendarId, mappingId }: (typeof batch)[number]) => outlookEventTransactionId(connection.id, calendarId, mappingId)
  const needsLookup = ({ providerEventId, lastErrorCode }: (typeof batch)[number]) => !providerEventId && canHaveUnacknowledgedCreate(lastErrorCode)
  const uncertain = batch.filter(needsLookup)
  let incomplete = blocked || !writableCalendarIds.includes(pinnedCalendarId)
  let reconciliationRequired = unselectedReconciliation
  const result = () => ({ more, incomplete, ...(reconciliationRequired && { reconciliationRequired }) })

  const syncBatch = async (candidates: typeof batch, recovered?: OutlookExportLookup) => {
    for (const candidate of candidates) {
      if (signal.aborted) {
        incomplete = true
        return
      }
      const { calendarId } = candidate
      const transactionId = transactionFor(candidate)
      const scope = {
        key, pinnedCalendarId, calendarId, eventId: candidate.id, mappingId: candidate.mappingId, request: { ...request, calendarId }, adapter,
        transactionId, firstExportWindow, recoveredEventId: recovered?.matches.get(transactionId),
        checkedRevision: recovered?.complete ? candidate.linkUpdatedAt : null,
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
  const lookupSignal = AbortSignal.any([signal, AbortSignal.timeout(RECOVERY_LOOKUP_BUDGET_MS)])
  // The batch bounds concurrent reads. Every selected calendar gets the same wall-clock budget.
  const byCalendar = Map.groupBy(uncertain, ({ calendarId }) => calendarId)
  const lookups = await Promise.all(Array.from(byCalendar, async ([calendarId, candidates]) => {
    let recovered: OutlookExportLookup | undefined
    try {
      recovered = await adapter.findExportIds({
        ...request, calendarId, signal: lookupSignal, transactionIds: new Set(candidates.map(transactionFor)),
      })
    } catch {
      // A failed read yields neither a positive match nor safe replay evidence.
    }
    return { candidates, recovered }
  }))
  for (const { candidates, recovered } of lookups) {
    if (!recovered) incomplete = true
    await syncBatch(candidates, recovered)
  }
  return result()
}

type ExportScope = {
  key: OutlookConnectionKey
  pinnedCalendarId: string
  calendarId: string
  eventId: string
  mappingId: string
  request: { accessToken: string; calendarId: string; signal: AbortSignal }
  adapter: OutlookCalendarAdapter
  transactionId: string
  firstExportWindow: FirstExportWindow
  recoveredEventId?: string
  checkedRevision: Date | null
}

type ExportTimes = { startsAt: Date; endsAt: Date; eventRevision: Date }
type ExportClaim = { claimedAt: Date } & (
  | ({ operation: "create"; mayHaveDispatched: boolean; recreateMissing: boolean } & ExportTimes)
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
  key, pinnedCalendarId, calendarId, eventId, mappingId, firstExportWindow, recoveredEventId, checkedRevision,
}: ExportScope): Promise<boolean | "reconciliation" | ExportClaim> {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== pinnedCalendarId) throw new Error("The Outlook export calendar changed.")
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

    // A move can cross the first-export boundary after reservation. Previously
    // exported or possibly dispatched events still need exact reconciliation.
    const recreateMissing = link.lastErrorCode === RECREATE_MISSING
    if (!providerEventId && !mayHaveDispatched && !recreateMissing
      && (event.endsAt <= firstExportWindow.startsAt || event.startsAt >= firstExportWindow.endsAt)) return true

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
    return { operation: "create", mayHaveDispatched, recreateMissing, ...times, claimedAt }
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
    const { matches, complete } = await adapter.findExportIds({ ...limited, transactionIds: new Set([transactionId]) })
    const recovered = matches.get(transactionId)
    if (recovered) return { status: "relocated", providerEventId: recovered }
    return { status: complete ? "missing" : "failed" }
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
async function settleExport({ key, pinnedCalendarId, calendarId, eventId, mappingId }: ExportScope, claim: ExportClaim, outcome: ExportOutcome) {
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.dedicatedCalendarId !== pinnedCalendarId) return false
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
      // Keep the revision sent to Outlook so the next sync can repair a move or
      // retirement that committed while the provider write was in flight.
      const current = await tx.calendarEvent.findUnique({
        where: { id: eventId },
        select: { updatedAt: true, ownerUserId: true, status: true, appointment: { select: { therapistId: true, status: true } } },
      })
      return current?.updatedAt.getTime() === outcome.eventRevision.getTime()
        && current.ownerUserId === key.userId && current.status === "CONFIRMED"
        && current.appointment?.therapistId === key.userId && current.appointment.status === "CONFIRMED"
    }
    let lastErrorCode = SYNC_FAILED
    if (outcome.status === "failed" && claim.operation === "create") {
      if (outcome.uncertainCreate) lastErrorCode = CREATE_UNCERTAIN
      // A definitive rejection leaves the same established export eligible even
      // after the appointment has moved past the initial export window.
      else if (claim.recreateMissing) lastErrorCode = RECREATE_MISSING
    }
    await tx.externalCalendarEventLink.update({
      where: { id: link.id },
      data: {
        ...(outcome.status === "relocated" && { providerEventId: outcome.providerEventId }),
        lastErrorCode,
        lastErrorMessage: "Outlook appointment sync did not finish.",
        updatedAt,
      },
    })
    return false
  })
}
