const roleLabels = { OWNER: "Owner", THERAPIST: "Therapist", STAFF: "Staff" } as const

export function calendarPracticeRoleLabel(role: keyof typeof roleLabels) {
  return roleLabels[role]
}

/** Keeps the same selected practice when following links or returning from management actions. */
export function calendarPracticeHref(path: string, practiceId?: string, params?: Record<string, string>) {
  const query = new URLSearchParams(params)
  if (practiceId) query.set("practice", practiceId)
  return query.size ? `${path}?${query}` : path
}
