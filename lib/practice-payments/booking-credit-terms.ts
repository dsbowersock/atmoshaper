export type BookingCreditTarget = "APPOINTMENT" | "CLASS"
export type BookingCreditKind = "PASS" | "PACKAGE" | "GIFT"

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
  remainingCents?: number | null
  target: BookingCreditTarget
  serviceVariantId: string | null
  merchantKey: string
  currency: string
}

export type BookingCreditChoice = Pick<AvailableBookingCredit, "id" | "label" | "kind" | "remainingUnits" | "currency"> & {
  amountCents: number
  remainingCents?: number
  serviceAmountCents?: number
}
export type BookingCreditSelection = Pick<BookingCreditChoice, "id" | "amountCents" | "currency" | "remainingCents" | "serviceAmountCents">
export type BookingCreditReceipt = Omit<BookingCreditChoice, "id"> & { giftState?: "RESERVED" | "APPLIED" | "RELEASED" }

export function bookingCreditCurrency(value: string | null | undefined) {
  const currency = value?.trim().toUpperCase() ?? ""
  return /^[A-Z]{3}$/.test(currency) ? currency : null
}

/** Prepaid units cover their exact service. Gift credit applies up to the service price. */
export function availableBookingCredits(credits: AvailableBookingCredit[], terms: BookingCreditTerms): BookingCreditChoice[] {
  const { amountCents } = terms
  const currency = bookingCreditCurrency(terms.currency)
  if (!amountCents || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999 || !currency) return []
  return credits.flatMap(({ id, label, kind, remainingUnits, remainingCents, target, serviceVariantId, merchantKey, currency: creditCurrency }) => {
    if (target !== terms.target || merchantKey !== terms.merchantKey || creditCurrency !== currency) return []
    const choice = { id, label, kind, remainingUnits, amountCents, currency }
    if (kind === "GIFT") {
      return target === "APPOINTMENT" && remainingCents && remainingCents > 0
        ? [{ ...choice, remainingCents, serviceAmountCents: amountCents, amountCents: Math.min(remainingCents, amountCents) }] : []
    }
    return remainingUnits > 0 && serviceVariantId === terms.serviceVariantId ? [choice] : []
  })
}

/** The selected form value freezes the reviewed amount for the transaction and exact replay. */
export function bookingCreditValue({ id, amountCents, currency, serviceAmountCents, remainingCents }: BookingCreditSelection) {
  return JSON.stringify(serviceAmountCents === undefined
    ? [id, amountCents, currency] : [id, amountCents, currency, serviceAmountCents, remainingCents])
}

export function giftCreditAmountDue(credit: Pick<BookingCreditSelection, "amountCents" | "serviceAmountCents">) {
  return credit.serviceAmountCents === undefined ? 0 : credit.serviceAmountCents - credit.amountCents
}

function validCreditMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 99_999_999
}

export function readBookingCreditSelection(value: unknown): BookingCreditSelection | null {
  if (value == null || value === "") return null
  if (typeof value !== "string" || value.length > 145) throw new Error("Choose an available booking credit.")
  const selection: unknown = JSON.parse(value)
  if (!Array.isArray(selection) || (selection.length !== 3 && selection.length !== 5)) throw new Error("Choose an available booking credit.")
  const [id, amountCents, currency, serviceAmountCents, remainingCents] = selection
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(id)
    || !validCreditMoney(amountCents)
    || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Choose an available booking credit.")
  }
  if (selection.length === 3) return { id, amountCents, currency }
  if (!validCreditMoney(serviceAmountCents) || !validCreditMoney(remainingCents) || amountCents !== Math.min(serviceAmountCents, remainingCents)) {
    throw new Error("Choose an available booking credit.")
  }
  return { id, amountCents, currency, serviceAmountCents, remainingCents }
}
