import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createAppointmentPilotModuleLoader } from "./helpers/appointment-pilot.mjs"

const load = createAppointmentPilotModuleLoader(import.meta.url)
const paymentUrl = "https://app.example/calendar/square-appointment-payment?appointment=example&card=1"

async function squareCardDocument(mode, { url = paymentUrl, rsc } = {}) {
  const previous = process.env.ATMO_APPOINTMENT_SQUARE_MODE
  const previousEnabled = process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED
  process.env.ATMO_APPOINTMENT_SQUARE_MODE = mode
  process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED = "1"
  try {
    const { proxy } = load(await readFile(new URL("../proxy.ts", import.meta.url), "utf8"), "proxy.ts", {
      "next/server": {
        NextResponse: { next: (options) => ({ options, headers: new Headers() }) },
      },
    })
    return proxy({ nextUrl: new URL(url), headers: new Headers(rsc ? { RSC: "1" } : {}) })
  } finally {
    if (previous === undefined) delete process.env.ATMO_APPOINTMENT_SQUARE_MODE
    else process.env.ATMO_APPOINTMENT_SQUARE_MODE = previous
    if (previousEnabled === undefined) delete process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED
    else process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED = previousEnabled
  }
}

test("the Square buyer payment document receives a fresh, mode-specific CSP for SDK scripts, frames and connections", async () => {
  const sandbox = await squareCardDocument("sandbox")
  const production = await squareCardDocument("production")
  const again = await squareCardDocument("sandbox")
  const header = (response) => response.headers.get("Content-Security-Policy")
  for (const [response, cdn, api] of [
    [sandbox, "https://sandbox.web.squarecdn.com", "https://pci-connect.squareupsandbox.com"],
    [production, "https://web.squarecdn.com", "https://pci-connect.squareup.com"],
  ]) {
    const csp = header(response)
    const directives = new Map(csp.split("; ").map((directive) => directive.split(/ (.*)/s, 2)))
    const scripts = directives.get("script-src").split(" ")
    assert.ok(scripts.includes(cdn))
    assert.ok(scripts.some((source) => /^'nonce-[A-Za-z0-9+/]+=*'$/.test(source)))
    assert.ok(!scripts.includes("'unsafe-inline'"))
    assert.deepEqual(directives.get("frame-src").split(" "), [cdn])
    assert.ok(directives.get("connect-src").split(" ").includes(api))
    assert.ok(directives.get("img-src").split(" ").includes(cdn))
    assert.ok(directives.get("font-src").split(" ").includes("https://cash-f.squarecdn.com"))
    assert.equal(directives.get("frame-ancestors"), "'none'")
    assert.equal(response.options.request.headers.get("Content-Security-Policy"), csp)
  }
  assert.notEqual(header(sandbox), header(again))
  assert.doesNotMatch(header(production), /sandbox/)
})

test("Square CSP applies to buyer details on document loads", async () => {
  for (const options of [{ rsc: true }, { url: paymentUrl + "&practice=reception" }, { url: paymentUrl.split("&")[0] }]) {
    const response = await squareCardDocument("sandbox", options)
    assert.equal(response.headers.get("Content-Security-Policy"), null)
  }
})
