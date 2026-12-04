import "server-only"

import type { Prisma } from "@prisma/client"
import { calendarSyncWindow } from "./calendar-sync-constants.ts"
import { decryptCalendarSyncSecret, encryptCalendarSyncSecret } from "./calendar-sync-secrets.ts"
import { createOutlookCalendarAdapter, type OutlookBusyInterval, type OutlookCalendar, type OutlookCalendarAdapter, type OutlookToken } from "./outlook-calendar-adapter.ts"
import { getOutlookCalendarConfig } from "./outlook-calendar-config.ts"
import { lockPractitionerCalendar } from "./practitioner-calendar-lock.ts"
import { prisma } from "./prisma.ts"

export type OutlookConnectionKey = { userId: string; connectionId: string }
const MAX_BUSY_SOURCES = 8

/** Scoped fence shared by refresh, settings, busy publication, outbound writes and disconnect. */
export async function lockOutlookConnection(tx: Prisma.TransactionClient, { userId, connectionId }: OutlookConnectionKey) {
  const [matched] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "CalendarConnection"
    WHERE id = ${connectionId} AND "userId" = ${userId} AND provider = 'OUTLOOK' AND status = 'ACTIVE'
    FOR UPDATE
  `
  if (!matched) throw new Error("Choose an active Outlook Calendar connection.")
  return tx.calendarConnection.findUniqueOrThrow({
    where: { id: matched.id },
    include: { sources: true },
  })
}

function encryptedTokenPatch(token: OutlookToken) {
  return {
    encryptedAccessToken: encryptCalendarSyncSecret(token.accessToken),
    ...(token.refreshToken && { encryptedRefreshToken: encryptCalendarSyncSecret(token.refreshToken) }),
    accessTokenExpiresAt: token.expiresAt,
    grantedScopes: token.grantedScopes,
  }
}

async function saveCalendarCatalog(tx: Prisma.TransactionClient, connectionId: string, calendars: OutlookCalendar[]) {
  await tx.externalCalendarSource.deleteMany({
    where: { connectionId, providerCalendarId: { notIn: calendars.map(({ id }) => id) } },
  })
  for (const calendar of calendars) {
    const metadata = {
      // Calendar names are visible only to the provider managing this connection.
      label: calendar.label ? encryptCalendarSyncSecret(calendar.label) : null,
      outboundEligible: calendar.canExport,
    }
    await tx.externalCalendarSource.upsert({
      where: { connectionId_providerCalendarId: { connectionId, providerCalendarId: calendar.id } },
      create: { connectionId, providerCalendarId: calendar.id, ...metadata },
      update: metadata,
    })
  }
}

// A refresh begun against older selections cannot publish after a newer settings write.
function nextOutlookRevision(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1))
}

/** Stores verified mailbox credentials encrypted and leaves source/target selection to the owner. */
export async function connectOutlookCalendar({
  userId, token, adapter = createOutlookCalendarAdapter(),
}: { userId: string; token: OutlookToken; adapter?: OutlookCalendarAdapter }) {
  if (!getOutlookCalendarConfig() || !token.refreshToken) throw new Error("Outlook Calendar authorization was incomplete.")
  const { refreshToken } = token
  const request = { accessToken: token.accessToken, signal: AbortSignal.timeout(15_000) }
  const [providerAccountId, calendars] = await Promise.all([adapter.accountId(request), adapter.listCalendars(request)])
  return prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [userId])
    const active = await tx.calendarConnection.findFirst({ where: { userId, provider: "OUTLOOK", status: "ACTIVE" } })
    if (active && active.providerAccountId !== providerAccountId) {
      throw new Error("Disconnect the current Outlook account before connecting another.")
    }
    if (active) await lockOutlookConnection(tx, { userId, connectionId: active.id })
    const tokenPatch = {
      ...encryptedTokenPatch(token),
      encryptedRefreshToken: encryptCalendarSyncSecret(refreshToken),
    }
    const connection = await tx.calendarConnection.upsert({
      where: { userId_provider_providerAccountId: { userId, provider: "OUTLOOK", providerAccountId } },
      create: { userId, provider: "OUTLOOK", providerAccountId, ...tokenPatch },
      update: { ...tokenPatch, status: "ACTIVE", statusReason: null, ...(active && { updatedAt: nextOutlookRevision(active.updatedAt) }) },
    })
    await saveCalendarCatalog(tx, connection.id, calendars)
    return connection.id
  })
}

/** Rotate the refresh token under the owned connection lock and verify the refreshed mailbox identity. */
export async function prepareOutlookSync(key: OutlookConnectionKey, adapter: OutlookCalendarAdapter) {
  const config = getOutlookCalendarConfig()
  if (!config) throw new Error("Outlook Calendar is unavailable.")
  return prisma.$transaction(async (tx) => {
    const connection = await lockOutlookConnection(tx, key)
    if (connection.encryptedAccessToken && connection.accessTokenExpiresAt
      && connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
      return { connection, accessToken: decryptCalendarSyncSecret(connection.encryptedAccessToken) }
    }
    const token = await adapter.refreshToken(config, decryptCalendarSyncSecret(connection.encryptedRefreshToken))
    if (await adapter.accountId({ accessToken: token.accessToken }) !== connection.providerAccountId) {
      throw new Error("Outlook Calendar account could not be verified.")
    }
    const updated = await tx.calendarConnection.update({
      where: { id: connection.id },
      data: encryptedTokenPatch(token),
      include: { sources: true },
    })
    return { connection: updated, accessToken: token.accessToken }
  }, { timeout: 22_000 })
}

/** Pin a verified dedicated calendar. Replace it only after the owned catalog no longer lists it. */
export async function saveOutlookCalendarSettings({
  key, sourceIds, targetSourceId, adapter = createOutlookCalendarAdapter(),
}: { key: OutlookConnectionKey; sourceIds: string[]; targetSourceId?: string; adapter?: OutlookCalendarAdapter }) {
  const selected = new Set(sourceIds)
  if (selected.size > MAX_BUSY_SOURCES) throw new Error("Choose up to eight Outlook calendars.")
  const { connection, accessToken } = await prepareOutlookSync(key, adapter)
  const catalog = await adapter.listCalendars({ accessToken, signal: AbortSignal.timeout(15_000) })
  await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [key.userId])
    const current = await lockOutlookConnection(tx, key)
    if (current.updatedAt.getTime() !== connection.updatedAt.getTime()) throw new Error("Refresh Outlook Calendar settings and try again.")
    const activeIds = new Set(catalog.map(({ id }) => id))
    const sources = current.sources.filter((source) => activeIds.has(source.providerCalendarId))
    if ([...selected].some((sourceId) => !sources.some(({ id }) => id === sourceId))) {
      throw new Error("Choose blocking calendars from this Outlook account.")
    }
    const targetSource = sources.find(({ id }) => id === targetSourceId)
    const target = catalog.find(({ id }) => id === targetSource?.providerCalendarId)
    const previousTarget = current.dedicatedCalendarId
    const pinnedTarget = previousTarget && activeIds.has(previousTarget) ? previousTarget : null
    if (targetSourceId && (!target?.canExport || (pinnedTarget && target.id !== pinnedTarget))) {
      throw new Error("Choose a writable, dedicated Outlook Calendar.")
    }
    const dedicatedCalendarId = target?.id ?? previousTarget
    if (target && previousTarget && target.id !== previousTarget) {
      // A missing calendar may still hold appointments. Keep exact receipts unless
      // the provider never accepted the create, so a replacement cannot duplicate it.
      await tx.externalCalendarEventLink.deleteMany({
        where: { connectionId: current.id, provider: "OUTLOOK", providerCalendarId: previousTarget, providerEventId: null,
          OR: [{ lastErrorCode: null }, { lastErrorCode: "SYNC_FAILED" }] },
      })
    }
    const exportCalendars = new Set([dedicatedCalendarId, ...(await tx.externalCalendarEventLink.findMany({
      where: { connectionId: current.id, provider: "OUTLOOK" },
      select: { providerCalendarId: true },
      distinct: ["providerCalendarId"],
    })).map(({ providerCalendarId }) => providerCalendarId)])
    if (sources.some(({ id, providerCalendarId }) => selected.has(id) && exportCalendars.has(providerCalendarId))) {
      throw new Error("Choose separate calendars for busy time and exports.")
    }

    await saveCalendarCatalog(tx, current.id, catalog)
    const removed = sources.filter(({ id, selectedForBusySync }) => selectedForBusySync && !selected.has(id))
    await tx.externalCalendarBusyBlock.deleteMany({ where: { connectionId: current.id, sourceId: { in: removed.map(({ id }) => id) } } })
    await tx.externalCalendarSource.updateMany({
      where: { connectionId: current.id },
      data: { selectedForBusySync: false },
    })
    await tx.externalCalendarSource.updateMany({
      where: { connectionId: current.id, id: { in: [...selected] } },
      data: { selectedForBusySync: true },
    })
    await tx.calendarConnection.update({
      where: { id: current.id },
      data: { dedicatedCalendarId, updatedAt: nextOutlookRevision(current.updatedAt) },
    })
  })
}

/** Publish a complete busy snapshot under the same Calendar lock used by booking writes. */
export async function refreshOutlookBusyTime({
  key, adapter = createOutlookCalendarAdapter(), now = new Date(),
}: { key: OutlookConnectionKey; adapter?: OutlookCalendarAdapter; now?: Date }) {
  const { connection, accessToken } = await prepareOutlookSync(key, adapter)
  const window = calendarSyncWindow(now)
  const signal = AbortSignal.timeout(25_000)
  const selectedSources = connection.sources.filter(({ providerCalendarId, selectedForBusySync }) =>
    selectedForBusySync && providerCalendarId !== connection.dedicatedCalendarId)
  const [catalog, results] = await Promise.all([
    adapter.listCalendars({ accessToken, signal }),
    Promise.all(selectedSources.map(async (source) => ({
      source,
      intervals: await adapter.listBusy({ accessToken, calendarId: source.providerCalendarId, ...window, signal }),
    }))),
  ])
  await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [key.userId])
    const current = await lockOutlookConnection(tx, key)
    if (current.updatedAt.getTime() !== connection.updatedAt.getTime()) throw new Error("Outlook Calendar settings changed. Sync again.")
    if (results.some(({ source }) => !catalog.some(({ id }) => id === source.providerCalendarId))) {
      throw new Error("Outlook busy calendars changed. Review the selections and try again.")
    }
    await saveCalendarCatalog(tx, current.id, catalog)
    for (const { source, intervals } of results) {
      await replaceBusyIntervals(tx, key, source, intervals)
    }
    await tx.calendarConnection.update({
      where: { id: current.id },
      data: { lastSyncedAt: new Date(), updatedAt: nextOutlookRevision(current.updatedAt) },
    })
  }, { timeout: 15_000 })
}

async function replaceBusyIntervals(
  tx: Prisma.TransactionClient,
  { connectionId, userId }: OutlookConnectionKey,
  source: { id: string; providerCalendarId: string },
  intervals: OutlookBusyInterval[],
) {
  await tx.externalCalendarBusyBlock.deleteMany({ where: { connectionId, sourceId: source.id } })
  if (intervals.length === 0) return
  await tx.externalCalendarBusyBlock.createMany({
    data: intervals.map(({ id, startsAt, endsAt }) => ({
      connectionId,
      sourceId: source.id,
      ownerUserId: userId,
      provider: "OUTLOOK",
      providerCalendarId: source.providerCalendarId,
      providerEventId: id,
      startsAt,
      endsAt,
    })),
  })
}

/** Remove locally imported time and credentials without touching another connection or the mailbox. */
export async function disconnectOutlookCalendar(key: OutlookConnectionKey) {
  await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [key.userId])
    const connection = await lockOutlookConnection(tx, key)
    await tx.externalCalendarSource.deleteMany({ where: { connectionId: connection.id } })
    await tx.calendarConnection.update({
      where: { id: connection.id },
      data: {
        status: "DISCONNECTED",
        encryptedAccessToken: null,
        encryptedRefreshToken: "",
        accessTokenExpiresAt: null,
        grantedScopes: "",
        lastSyncedAt: null,
        updatedAt: nextOutlookRevision(connection.updatedAt),
      },
    })
  })
}
