export const MAX_CREDIT_CANCELLATION_HOURS = 720

export type CreditCancellationPolicy = {
  cancellationHours: number
  ordinary: boolean
  late: boolean
  noShow: boolean
}

export type CreditCancellationOutcome = "ORDINARY_CANCELLATION" | "LATE_CANCELLATION" | "NO_SHOW"

/** Absence of an accepted snapshot retains the terms of a legacy redemption. */
export function readCreditCancellationPolicy(value: unknown): CreditCancellationPolicy | null {
  if (!value || typeof value !== "object") return null
  const { cancellationHours, ordinary, late, noShow } = value as Partial<CreditCancellationPolicy>
  if (typeof cancellationHours !== "number" || !Number.isInteger(cancellationHours)
    || cancellationHours < 0 || cancellationHours > MAX_CREDIT_CANCELLATION_HOURS
    || typeof ordinary !== "boolean" || typeof late !== "boolean" || typeof noShow !== "boolean") return null
  return { cancellationHours, ordinary, late, noShow }
}

/** Stable terms revision sent with the reviewed price and balance. */
export function creditCancellationPolicyKey(policy: CreditCancellationPolicy | null | undefined) {
  if (!policy) return undefined
  return `${policy.cancellationHours}:${Number(policy.ordinary)}${Number(policy.late)}${Number(policy.noShow)}`
}

/** Use the client-facing start and allow exactly the advertised amount of notice. */
export function creditCancellationOutcome(
  policy: CreditCancellationPolicy, startsAt: Date, cancelledAt: Date,
): CreditCancellationOutcome {
  return +cancelledAt <= +startsAt - policy.cancellationHours * 3_600_000
    ? "ORDINARY_CANCELLATION" : "LATE_CANCELLATION"
}

export function restoresBookingCredit(policy: CreditCancellationPolicy | null, outcome: CreditCancellationOutcome) {
  if (!policy) return false
  if (outcome === "NO_SHOW") return policy.noShow
  return outcome === "ORDINARY_CANCELLATION" ? policy.ordinary : policy.late
}
