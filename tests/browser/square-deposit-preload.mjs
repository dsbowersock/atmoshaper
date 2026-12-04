import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"

// Forward the production adapter's requests only in the guarded local QA process.
const port = Number(process.env.ATMO_SQUARE_DEPOSIT_FIXTURE_PORT)
const base = new URL(process.env.PLAYWRIGHT_BASE_URL)
const isLoopback = (value) => new URL(value).hostname === "127.0.0.1"
if (base.protocol !== "http:" || base.hostname !== "127.0.0.1"
  || !isBrowserQaDatabaseTargetAuthorized() || !isLoopback(process.env.DATABASE_URL)
  || !isLoopback(process.env.DIRECT_URL) || !Number.isInteger(port) || port < 1024 || port > 65535
  || process.env.ATMO_APPOINTMENT_SQUARE_MODE !== "sandbox"
  || process.env.ATMO_APPOINTMENT_SQUARE_APPLICATION_ID !== "fixture-square-deposit-app"
  || process.env.ATMO_APPOINTMENT_SQUARE_ORIGIN !== base.origin) {
  throw new Error("Square deposit QA requires the authorized loopback database and sandbox fixture.")
}

const externalFetch = globalThis.fetch
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.hostname === "connect.squareup.com") throw new Error("Square deposit QA cannot contact production.")
  if (url.origin !== "https://connect.squareupsandbox.com") return externalFetch(input, options)
  if (input instanceof Request || new Headers(options?.headers).get("authorization") !== "Bearer fixture-square-deposit-token") {
    throw new Error("Unexpected credentials in the Square deposit fixture.")
  }
  return externalFetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, options)
}
