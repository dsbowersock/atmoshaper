export type BookingCreditTarget = "APPOINTMENT" | "CLASS"
export type BookingCreditKind = "PASS" | "PACKAGE"

export type BookingCreditTerms = {
  target: BookingCreditTarget
  serviceVariantId: string | null
  merchantKey: string | null
  amountCents: number | null | undefined
  currency: string | null | undefined
}

export type AvailableBookingCredit = {
  id: string
  label: string
  kind: BookingCreditKind
  remainingUnits: number
  target: BookingCreditTarget
  serviceVariantId: string
  merchantKey: string
  currency: string
}

export type BookingCreditChoice = Pick<AvailableBookingCredit, "id" | "label" | "kind" | "remainingUnits" | "currency"> & {
  amountCents: number
}
export type BookingCreditSelection = Pick<BookingCreditChoice, "id" | "amountCents" | "currency">
export type BookingCreditReceipt = Omit<BookingCreditChoice, "id">

export function bookingCreditCurrency(value: string | null | undefined) {
  const currency = value?.trim().toUpperCase() ?? ""
  return /^[A-Z]{3}$/.test(currency) ? currency : null
}

/** A prepaid unit covers one priced service, for the same business and currency. */
export function availableBookingCredits(credits: AvailableBookingCredit[], terms: BookingCreditTerms): BookingCreditChoice[] {
  const { amountCents } = terms
  const currency = bookingCreditCurrency(terms.currency)
  if (!amountCents || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999 || !currency) return []
  return credits.filter((credit) => credit.remainingUnits > 0 && credit.target === terms.target
    && credit.serviceVariantId === terms.serviceVariantId && credit.merchantKey === terms.merchantKey
    && credit.currency === currency
  ).map(({ id, label, kind, remainingUnits }) => ({ id, label, kind, remainingUnits, amountCents, currency }))
}

/** The selected form value freezes the reviewed amount for the transaction and exact replay. */
export function bookingCreditValue({ id, amountCents, currency }: BookingCreditSelection) {
  return JSON.stringify([id, amountCents, currency])
}

export function readBookingCreditSelection(value: unknown): BookingCreditSelection | null {
  if (value == null || value === "") return null
  if (typeof value !== "string" || value.length > 120) throw new Error("Choose an available booking credit.")
  const selection: unknown = JSON.parse(value)
  if (!Array.isArray(selection) || selection.length !== 3) throw new Error("Choose an available booking credit.")
  const [id, amountCents, currency] = selection
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(id)
    || !Number.isInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999
    || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Choose an available booking credit.")
  }
  return { id, amountCents, currency }
}
