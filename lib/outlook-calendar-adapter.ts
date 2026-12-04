import { createHash } from "node:crypto"

const GRAPH_ORIGIN = "https://graph.microsoft.com"
const IDENTITY_ORIGIN = "https://login.microsoftonline.com"
const AUTHORIZE_URL = `${IDENTITY_ORIGIN}/common/oauth2/v2.0/authorize`
const TOKEN_URL = `${IDENTITY_ORIGIN}/common/oauth2/v2.0/token`
const PAGE_LIMIT = 30
const GRAPH_SCOPE = "https://graph.microsoft.com/"
const OUTLOOK_SCOPES = ["User.Read", "Calendars.ReadWrite"] as const
const REQUEST_SCOPE = ["offline_access", ...OUTLOOK_SCOPES.map((scope) => GRAPH_SCOPE + scope)].join(" ")

export type OutlookOAuthConfig = { clientId: string; clientSecret: string; redirectUri: string }
export type OutlookToken = { accessToken: string; refreshToken?: string; expiresAt: Date; grantedScopes: string }
export type OutlookCalendar = { id: string; label: string | null; canExport: boolean }
export type OutlookBusyInterval = { id: string; startsAt: Date; endsAt: Date }

export class OutlookCalendarRequestError extends Error {
  readonly status: number

  constructor(status: number) {
    super("Outlook Calendar request failed.")
    this.status = status
  }
}

/** Request one delegated Graph grant for reading busy time and writing the chosen calendar. */
export function outlookAuthorizationUrl(config: OutlookOAuthConfig, state: string, verifier: string) {
  const url = new URL(AUTHORIZE_URL)
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    response_mode: "query",
    scope: REQUEST_SCOPE,
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString()
  return url
}

function allowedScopes(scope: string) {
  const granted = new Set(scope.toLowerCase().split(/\s+/).map((value) => value.replace(/^https:\/\/graph\.microsoft\.com\//, "")))
  const expected = OUTLOOK_SCOPES.map((value) => value.toLowerCase())
  return expected.every((value) => granted.has(value))
    && [...granted].every((value) => ["", "offline_access", "openid", "profile", "email", ...expected].includes(value))
}

function providerId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 && value !== "." && value !== ".."
}

function segment(value: string) {
  if (!providerId(value)) throw new Error("Invalid Outlook Calendar identifier.")
  return encodeURIComponent(value)
}

function utcDate(value: unknown) {
  const date = value as { dateTime?: unknown; timeZone?: unknown } | null
  if (!date || date.timeZone !== "UTC" || typeof date.dateTime !== "string"
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,7})?Z?$/.test(date.dateTime)) {
    throw new Error("Invalid Outlook Calendar interval.")
  }
  const parsed = new Date(date.dateTime.endsWith("Z") ? date.dateTime : `${date.dateTime}Z`)
  // Date can roll an invalid day into the next month. Graph's fractional seconds
  // may exceed millisecond precision, so compare through whole UTC seconds.
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 19) !== date.dateTime.slice(0, 19)) {
    throw new Error("Invalid Outlook Calendar interval.")
  }
  return parsed
}

function graphUrl(path: string, query: Record<string, string> = {}) {
  const url = new URL(`/v1.0${path}`, GRAPH_ORIGIN)
  url.search = new URLSearchParams(query).toString()
  return url
}

/** Keep bearer tokens on Graph and retain the original collection and privacy projection on every page. */
function graphContinuation(value: unknown, initial: URL) {
  if (typeof value !== "string") throw new Error("Invalid Outlook Calendar continuation.")
  const next = new URL(value)
  const path = (url: URL) => url.pathname.split("/").map(decodeURIComponent).join("\0")
  if (next.origin !== GRAPH_ORIGIN || path(next) !== path(initial) || next.username || next.password || next.hash) {
    throw new Error("Invalid Outlook Calendar continuation.")
  }
  const pinned = new URL(initial)
  for (const key of ["$skip", "$skiptoken", "$top"]) {
    const parameter = next.searchParams.get(key)
    if (parameter) pinned.searchParams.set(key, parameter)
  }
  if (pinned.href === initial.href) throw new Error("Invalid Outlook Calendar continuation.")
  return pinned
}

type GraphRequest = { accessToken: string; signal?: AbortSignal }
type CalendarRequest = GraphRequest & { calendarId: string }
type OutlookEventTimes = { startsAt: Date; endsAt: Date }
export type OutlookExportLookup = { matches: Map<string, string>; complete: boolean }

/** Graph POST retries reuse a scoped opaque key; the source appointment ID stays inside AtmoShaper. */
export function outlookEventTransactionId(connectionId: string, calendarId: string, mappingId: string) {
  return createHash("sha256").update(JSON.stringify(["outlook-event-v1", connectionId, calendarId, mappingId])).digest("hex")
}

function eventPayload({ startsAt, endsAt }: OutlookEventTimes) {
  return {
    subject: "AtmoShaper appointment",
    start: { dateTime: startsAt.toISOString().slice(0, -1), timeZone: "UTC" },
    end: { dateTime: endsAt.toISOString().slice(0, -1), timeZone: "UTC" },
    showAs: "busy",
    sensitivity: "private",
    isReminderOn: false,
  }
}

/** Uses the chosen calendar's delegated Graph endpoints without consuming private event detail. */
export function createOutlookCalendarAdapter(fetcher: typeof fetch = fetch) {
  async function graph(url: URL, { accessToken, signal }: GraphRequest, method = "GET", body?: object) {
    const response = await fetcher(url, {
      method,
      signal: signal ?? AbortSignal.timeout(10_000),
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Prefer: 'outlook.timezone="UTC", IdType="ImmutableId"',
        ...(body && { "Content-Type": "application/json" }),
      },
      ...(body && { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new OutlookCalendarRequestError(response.status)
    return response
  }

  async function token(config: OutlookOAuthConfig, form: Record<string, string>): Promise<OutlookToken> {
    const response = await fetcher(TOKEN_URL, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: REQUEST_SCOPE,
        ...form,
      }),
    })
    if (!response.ok) throw new OutlookCalendarRequestError(response.status)
    const data = await response.json()
    if (typeof data.access_token !== "string" || !data.access_token
      || typeof data.scope !== "string" || !allowedScopes(data.scope)
      || typeof data.expires_in !== "number" || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new Error("Outlook Calendar authorization was incomplete.")
    }
    return {
      accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : undefined,
      expiresAt: new Date(Date.now() + data.expires_in * 1000),
      grantedScopes: OUTLOOK_SCOPES.join(" "),
    }
  }

  async function collection<T>(initial: URL, request: GraphRequest, project: (item: Partial<T>) => void, hasAllMatches?: () => boolean) {
    const visited = new Set<string>()
    let url = initial
    for (let page = 0; page < PAGE_LIMIT; page++) {
      if (visited.has(url.href)) throw new Error("Invalid Outlook Calendar continuation.")
      visited.add(url.href)
      const data = await (await graph(url, request)).json()
      if (!Array.isArray(data.value) || data.value.some((item: unknown) => !item || typeof item !== "object")) {
        throw new Error("Incomplete Outlook Calendar data.")
      }
      for (const item of data.value) project(item)
      if (!Object.hasOwn(data, "@odata.nextLink")) return true
      url = graphContinuation(data["@odata.nextLink"], initial)
      if (hasAllMatches?.()) return false
    }
    // Catalog and busy reads require every page. Export lookup can keep positive
    // matches while marking the missing identities as unresolved.
    if (hasAllMatches) return false
    throw new Error("Outlook Calendar data exceeded the sync limit.")
  }

  return {
    exchangeCode(config: OutlookOAuthConfig, code: string, verifier: string) {
      return token(config, { grant_type: "authorization_code", redirect_uri: config.redirectUri, code, code_verifier: verifier })
    },
    refreshToken(config: OutlookOAuthConfig, refreshToken: string) {
      return token(config, { grant_type: "refresh_token", refresh_token: refreshToken })
    },
    async accountId(request: GraphRequest) {
      const data = await (await graph(graphUrl("/me", { $select: "id" }), request)).json()
      if (!providerId(data.id)) throw new Error("Outlook Calendar account could not be verified.")
      return data.id
    },
    async listCalendars(request: GraphRequest) {
      const calendars: OutlookCalendar[] = []
      await collection<{ id: string; name: string; canEdit: boolean; isDefaultCalendar: boolean }>(
        graphUrl("/me/calendars", { $select: "id,name,canEdit,isDefaultCalendar" }), request, (item) => {
          if (!providerId(item.id)) throw new Error("Incomplete Outlook Calendar data.")
          calendars.push({
            id: item.id,
            label: typeof item.name === "string" ? item.name.slice(0, 250) : null,
            canExport: item.canEdit === true && item.isDefaultCalendar === false,
          })
        },
      )
      return calendars
    },
    async listBusy({ calendarId, startsAt, endsAt, ...request }: CalendarRequest & OutlookEventTimes) {
      const intervals = new Map<string, OutlookBusyInterval>()
      const url = graphUrl(`/me/calendars/${segment(calendarId)}/calendarView`, {
        $select: "id,start,end,showAs,isCancelled",
        startDateTime: startsAt.toISOString(),
        endDateTime: endsAt.toISOString(),
      })
      await collection<{ id: string; start: unknown; end: unknown; showAs: string; isCancelled: boolean }>(url, request, (event) => {
        if (!providerId(event.id)) throw new Error("Incomplete Outlook Calendar data.")
        if (event.isCancelled === true || event.showAs === "free") {
          intervals.delete(event.id)
          return
        }
        if (event.isCancelled !== false
          || !["tentative", "busy", "oof", "workingElsewhere", "unknown"].includes(event.showAs ?? "")) {
          throw new Error("Incomplete Outlook Calendar data.")
        }
        const start = utcDate(event.start)
        const end = utcDate(event.end)
        if (end <= start) throw new Error("Invalid Outlook Calendar interval.")
        if (start < endsAt && end > startsAt) intervals.set(event.id, { id: event.id, startsAt: start, endsAt: end })
      })
      return [...intervals.values()]
    },
    async findExportIds({ calendarId, transactionIds, ...request }: CalendarRequest & { transactionIds: Set<string> }): Promise<OutlookExportLookup> {
      const matches = new Map<string, string>()
      const url = graphUrl(`/me/calendars/${segment(calendarId)}/events`, { $select: "id,transactionId" })
      const complete = await collection<{ id: string; transactionId: string }>(url, request, ({ id, transactionId }) => {
        if (!transactionId || !transactionIds.has(transactionId)) return
        if (!providerId(id) || (matches.has(transactionId) && matches.get(transactionId) !== id)) {
          throw new Error("Outlook appointment identity was ambiguous.")
        }
        matches.set(transactionId, id)
      }, () => matches.size === transactionIds.size)
      return { matches, complete }
    },
    async createEvent({ calendarId, transactionId, startsAt, endsAt, ...request }: CalendarRequest & OutlookEventTimes & { transactionId: string }) {
      const data = await (await graph(graphUrl(`/me/calendars/${segment(calendarId)}/events`, { $select: "id" }), request, "POST", {
        ...eventPayload({ startsAt, endsAt }), transactionId,
      })).json()
      if (!providerId(data.id)) throw new Error("Outlook did not return the appointment identity.")
      return data.id
    },
    async updateEvent({ calendarId, eventId, startsAt, endsAt, ...request }: CalendarRequest & OutlookEventTimes & { eventId: string }) {
      await graph(graphUrl(`/me/calendars/${segment(calendarId)}/events/${segment(eventId)}`, { $select: "id" }), request, "PATCH", eventPayload({ startsAt, endsAt }))
    },
    /** A scoped read can confirm absence before replacing a previously acknowledged export. */
    async hasEvent({ calendarId, eventId, ...request }: CalendarRequest & { eventId: string }) {
      try {
        const response = await graph(graphUrl(`/me/calendars/${segment(calendarId)}/events/${segment(eventId)}`, { $select: "id" }), request)
        if ((await response.json()).id !== eventId) throw new Error("Outlook did not return the expected appointment identity.")
        return true
      } catch (error) {
        if (error instanceof OutlookCalendarRequestError && error.status === 404) return false
        throw error
      }
    },
    async deleteEvent({ calendarId, eventId, ...request }: CalendarRequest & { eventId: string }) {
      try {
        await graph(graphUrl(`/me/calendars/${segment(calendarId)}/events/${segment(eventId)}`), request, "DELETE")
      } catch (error) {
        if (!(error instanceof OutlookCalendarRequestError && error.status === 404)) throw error
      }
    },
  }
}

export type OutlookCalendarAdapter = ReturnType<typeof createOutlookCalendarAdapter>
