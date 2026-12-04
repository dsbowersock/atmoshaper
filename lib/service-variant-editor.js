// @ts-check

/** An expected catalog save error whose message can be reported to the editor. */
export class ServiceCatalogSaveError extends Error {}

export const MAX_SERVICE_VARIANTS = 30
const INT_MAX = 2_147_483_647

export const SERVICE_VARIANT_TIMING_FIELDS = [
  { key: "Duration", label: "Service duration", help: "Time the client spends receiving the service." },
  { key: "Processing", label: "Processing time", help: "Additional time reserved for the provider after the service." },
  { key: "BufferBefore", label: "Buffer before", help: "Private setup time reserved before the client arrives." },
  { key: "BufferAfter", label: "Buffer after", help: "Private cleanup time reserved after service and processing." },
]

/**
 * Reads the same row contract at form submission and at the server write boundary.
 * An error in any row rejects the entire submission.
 * @param {FormData} form
 */
export function readServiceVariantSubmission(form) {
  /** @type {Record<string, string>} */
  const errors = {}
  const indices = new Set()
  for (const key of form.keys()) {
    const match = /^variant[A-Z][A-Za-z]*([0-9]+)$/.exec(key)
    if (match) indices.add(Number(match[1]))
  }

  if (indices.size > MAX_SERVICE_VARIANTS) {
    return { variants: [], errors: { variants: `Save up to ${MAX_SERVICE_VARIANTS} variants per service.` } }
  }
  if (indices.size === 0) {
    return { variants: [], errors: { variants: "Add at least one service variant." } }
  }

  const ids = new Set()
  const variants = [...indices].sort((a, b) => a - b).map((index, sortOrder) => {
    /** @param {string} field */
    const fieldName = (field) => `variant${field}${index}`
    /** @param {string} field */
    const read = (field) => {
      const value = form.get(fieldName(field))
      return typeof value === "string" ? value.trim() : ""
    }
    /** @param {string} field @param {string} message */
    const report = (field, message) => { errors[fieldName(field)] = message }
    const id = read("Id") || null
    if (id && ids.has(id)) errors.variants = "A saved variant was submitted more than once."
    if (id) ids.add(id)
    const name = read("Name")
    if (!name) report("Name", "Enter a variant name.")

    const timings = SERVICE_VARIANT_TIMING_FIELDS.map(({ key }) => {
      const hours = read(key + "Hours")
      const minutes = read(key + "Minutes")
      const total = Number(hours) * 60 + Number(minutes)
      if (hours && !/^\d+$/.test(hours)) {
        report(key + "Hours", "Enter a whole number of hours.")
      } else if ((minutes && !/^\d+$/.test(minutes)) || Number(minutes) > 59) {
        report(key + "Minutes", "Enter minutes from 0 to 59.")
      } else if (total > INT_MAX) {
        report(key + "Hours", "Enter a shorter time.")
      } else if (key === "Duration" && total === 0) {
        report(key + "Minutes", "Enter a service duration greater than zero.")
      }
      return total
    })

    const price = read("Price")
    const priceCents = price ? Math.round(Number(price) * 100) : null
    if (price && (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(price) || Number(priceCents) > INT_MAX)) {
      report("Price", "Enter a non-negative price with up to two decimal places or leave it blank.")
    }
    const currency = read("Currency").toUpperCase() || "USD"
    if (!/^[A-Z]{3}$/.test(currency)) report("Currency", "Enter a three-letter currency code.")

    const eligibleProviderIds = [...new Set(/** @type {string[]} */ (form.getAll(fieldName("Providers"))
      .filter((value) => typeof value === "string" && value)))]

    return {
      id,
      eligibleProviderIds,
      name,
      durationMinutes: timings[0],
      processingMinutes: timings[1],
      bufferBeforeMinutes: timings[2],
      bufferAfterMinutes: timings[3],
      priceCents,
      currency,
      active: read("Inactive") !== "on",
      clientVisible: read("Hidden") !== "on",
      sortOrder,
    }
  })
  return { variants: Object.keys(errors).length ? [] : variants, errors }
}
