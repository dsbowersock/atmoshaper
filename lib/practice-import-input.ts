export const MAX_PRACTICE_IMPORT_ROWS = 100
export const MAX_PRACTICE_IMPORT_BYTES = 96 * 1024

export const PRACTICE_IMPORT_COLUMNS = {
  clients: ["name", "email", "phone"],
  services: [
    "service", "variant", "duration_minutes", "processing_minutes",
    "buffer_before_minutes", "buffer_after_minutes", "price", "currency",
  ],
} as const

export type PracticeImportKind = keyof typeof PRACTICE_IMPORT_COLUMNS
export type PracticeImportRow = { line: number; cells: string[] }

export type ClientImportRecord = {
  kind: "clients"
  name: string
  email: string
  phone: string
}
export type ServiceImportRecord = {
  kind: "services"
  serviceName: string
  variantName: string
  durationMinutes: number
  processingMinutes: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  priceCents: number | null
  currency: string
}
export type PracticeImportRecord = ClientImportRecord | ServiceImportRecord

export type PracticeImportInputRow<RecordType = PracticeImportRecord> = { line: number; record: RecordType }
type InvalidRow = { line: number; message: string }
type ParsedCsv = { rows: PracticeImportRow[]; invalid: InvalidRow[]; error?: string }

export function importNameKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase()
}

export function importPhoneKey(value: string) {
  return value.replace(/\D/g, "")
}

function isName(value: string) {
  return value.length > 0 && value.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(value)
}

/** Validates the allowlisted data on the device and again at the server action. */
export function readPracticeImportRow(kind: PracticeImportKind, row: PracticeImportRow): PracticeImportInputRow | InvalidRow {
  const cells = row.cells.map((cell) => cell.trim())
  const reject = (message: string): InvalidRow => ({ line: row.line, message })
  if (kind === "services") {
    const [serviceName, variantName, duration, processing, before, after, price, currencyText] = cells
    if (!isName(serviceName) || !isName(variantName)) return reject("Enter a service and variant name of up to 120 characters each.")
    if (!/^\d+$/.test(duration) || Number(duration) < 1) return reject("Duration must be a positive whole number of minutes.")
    if ([processing, before, after].some((value) => value && !/^\d+$/.test(value))) {
      return reject("Processing and buffers must be whole numbers of minutes.")
    }
    const [durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes] = [duration, processing, before, after].map(Number)
    if (durationMinutes + processingMinutes + bufferBeforeMinutes + bufferAfterMinutes > 2_147_483_647) {
      return reject("Enter a shorter service or buffer.")
    }
    const priceCents = price ? Math.round(Number(price) * 100) : null
    if (price && (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(price) || Number(priceCents) > 2_147_483_647)) {
      return reject("Enter a non-negative price with up to two decimal places or leave it blank.")
    }
    const currency = currencyText.toUpperCase() || "USD"
    if (!/^[A-Z]{3}$/.test(currency)) return reject("Enter a three-letter currency code.")
    return { line: row.line, record: {
      kind, serviceName, variantName, durationMinutes, processingMinutes,
      bufferBeforeMinutes, bufferAfterMinutes, priceCents, currency,
    } }
  }

  const [name, emailText, phone] = cells
  const email = emailText.toLowerCase()
  if (!isName(name)) return { line: row.line, message: "Enter a client name of up to 120 characters." }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[\p{Cc}\p{Cf}]/u.test(email))) {
    return { line: row.line, message: "Invalid email address." }
  }
  const digits = importPhoneKey(phone)
  if (phone && (phone.length > 40 || !/^\+?[0-9() .-]+$/.test(phone) || digits.length < 7 || digits.length > 15)) {
    return { line: row.line, message: "Invalid phone number." }
  }
  if (!email && !phone) return { line: row.line, message: "Enter an email address or phone number." }
  return { line: row.line, record: { kind, name, email, phone } }
}

/** Checks the wire format before indexing fields or trusting a browser row number. */
export function readPracticeImportSubmission(kind: PracticeImportKind, rows: unknown) {
  if (!Object.hasOwn(PRACTICE_IMPORT_COLUMNS, kind) || !Array.isArray(rows)
    || rows.length === 0 || rows.length > MAX_PRACTICE_IMPORT_ROWS) return null

  const lines = new Set()
  const submitted: PracticeImportInputRow[] = []
  for (const row of rows) {
    if (!row || !Number.isSafeInteger(row.line) || row.line < 2 || row.line > MAX_PRACTICE_IMPORT_BYTES || lines.has(row.line)
      || !Array.isArray(row.cells) || row.cells.length !== PRACTICE_IMPORT_COLUMNS[kind].length
      || row.cells.some((cell: unknown) => typeof cell !== "string" || cell.length > 254)) return null
    const parsed = readPracticeImportRow(kind, row)
    if (!("record" in parsed)) return null
    lines.add(row.line)
    submitted.push(parsed)
  }
  return submitted
}

/** Reads a bounded comma-separated file, accepting quoted commas, escaped quotes and CRLF. */
function scanCsv(input: string): PracticeImportRow[] | null {
  const rows: PracticeImportRow[] = []
  let line = 1
  let startLine = 1
  let cells: string[] = []
  let value = ""
  let state: "open" | "quoted" | "closed" = "open"

  const finishCell = () => {
    cells.push(value)
    value = ""
    state = "open"
  }
  const finishRow = () => {
    finishCell()
    if (cells.length > 1 || cells[0].trim()) rows.push({ line: startLine, cells })
    cells = []
    startLine = line
  }

  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === "\n") line++
    if (state === "quoted") {
      if (char === '"' && text[index + 1] === '"') {
        value += char
        index++
      } else if (char === '"') {
        state = "closed"
      } else {
        value += char
      }
    } else if (char === "\n") {
      finishRow()
    } else if (char === ",") {
      finishCell()
    } else if (char === '"' && state === "open" && !value) {
      state = "quoted"
    } else if (char === '"' || state === "closed") {
      return null
    } else {
      value += char
    }
  }
  if (state === "quoted") return null
  finishRow()
  return rows
}

/**
 * Maps known columns in the browser. A file with an unexpected column is
 * rejected before any of its cells can be sent to the practice server.
 */
export function parsePracticeImportCsv(kind: PracticeImportKind, content: string): ParsedCsv {
  const fail = (error: string): ParsedCsv => ({ rows: [], invalid: [], error })
  if (content.length > MAX_PRACTICE_IMPORT_BYTES) return fail("Choose a CSV file under 96 KB.")
  const scanned = scanCsv(content)
  if (!scanned) return fail("Check the CSV quoting and try again.")
  const [header, ...inputRows] = scanned
  if (!header || inputRows.length === 0) return fail("Choose a CSV file with at least one data row.")
  if (inputRows.length > MAX_PRACTICE_IMPORT_ROWS) return fail("Use up to 100 data rows per file.")
  const columns: readonly string[] = PRACTICE_IMPORT_COLUMNS[kind]
  const headers = header.cells.map((cell) => cell.trim().toLowerCase())
  if (headers.some((cell) => !columns.includes(cell))) {
    return fail("This file contains columns outside the import template.")
  }
  if (new Set(headers).size !== headers.length) return fail("Each column heading must occur once.")
  if (kind === "clients" && (!headers.includes("name") || (!headers.includes("email") && !headers.includes("phone")))) {
    return fail("Include the name column and at least one of email or phone.")
  }

  if (kind === "services" && ["service", "variant", "duration_minutes"].some((column) => !headers.includes(column))) {
    return fail("Include the service, variant, and duration_minutes columns.")
  }

  const positions = columns.map((column) => headers.indexOf(column))
  const rows: PracticeImportRow[] = []
  const invalid: InvalidRow[] = []
  for (const row of inputRows) {
    if (row.cells.length !== headers.length) {
      invalid.push({ line: row.line, message: "The number of cells differs from the header." })
      continue
    }
    const cells = positions.map((position) => position === -1 ? "" : row.cells[position].trim())
    const parsed = readPracticeImportRow(kind, { line: row.line, cells })
    if ("record" in parsed) rows.push({ line: row.line, cells })
    else invalid.push(parsed)
  }
  return { rows, invalid }
}
