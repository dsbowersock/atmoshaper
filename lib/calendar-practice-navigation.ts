const roleLabels = { OWNER: "Owner", THERAPIST: "Therapist", STAFF: "Staff" } as const

export function calendarPracticeRoleLabel(role: keyof typeof roleLabels) {
  return roleLabels[role]
}

/** Reads an explicit workspace only on Calendar routes and rejects duplicates. */
export function selectedCalendarPractice(pathname: string, params: Pick<URLSearchParams, "getAll"> | null) {
  if (pathname !== "/calendar" && !pathname.startsWith("/calendar/")) return undefined
  const values = params?.getAll("practice") ?? []
  return values.length > 1 ? "" : values[0] || undefined
}

/** Keeps the same selected practice and merges existing path query parameters. */
export function calendarPracticeHref(path: string, practiceId?: string, params?: Record<string, string>) {
  const hashIndex = path.indexOf("#")
  const fragment = hashIndex === -1 ? "" : path.slice(hashIndex)
  const target = hashIndex === -1 ? path : path.slice(0, hashIndex)
  const queryIndex = target.indexOf("?")
  const pathname = queryIndex === -1 ? target : target.slice(0, queryIndex)
  const query = new URLSearchParams(queryIndex === -1 ? "" : target.slice(queryIndex + 1))
  for (const [key, value] of Object.entries(params ?? {})) query.set(key, value)
  if (practiceId) query.set("practice", practiceId)
  return `${pathname}${query.size ? `?${query}` : ""}${fragment}`
}

/** Personal-calendar and account sync destinations do not consume a practice. */
export function calendarNavigationHref(href: string, practiceId?: string) {
  const pathname = href.split(/[?#]/, 1)[0]
  if (!practiceId || pathname === "/calendar/sync" || pathname === "/calendar/personal") return href
  return calendarPracticeHref(href, practiceId)
}
