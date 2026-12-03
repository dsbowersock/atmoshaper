type SetupMembership = {
  role: string
  practice: { createdById: string | null }
}

/** Selects the first eligible workspace in membership order, favoring an owner’s own practice. */
export function selectIndependentSetupPractice<Membership extends SetupMembership>(
  memberships: Membership[],
  userId: string,
): { practice: Membership["practice"]; requiresConfirmation: boolean } | null {
  const owners = memberships.filter(({ role }) => role === "OWNER")
  const ownPractice = owners.find(({ practice }) => practice.createdById === userId)?.practice
  if (ownPractice) return { practice: ownPractice, requiresConfirmation: false }

  // A deleted founder also leaves null provenance. Reuse requires explicit confirmation.
  const legacyPractice = owners.find(({ practice }) => practice.createdById === null)?.practice
  return legacyPractice ? { practice: legacyPractice, requiresConfirmation: true } : null
}
