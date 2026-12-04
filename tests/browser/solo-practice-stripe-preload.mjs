import { readFileSync, watchFile } from "node:fs"
import http from "node:http"
import https from "node:https"
import { syncBuiltinESMExports } from "node:module"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"

// Load only in the disposable browser web process. Stripe's real request and
// response code runs against an in-test listener bound to loopback.
const port = Number(process.env.ATMO_SOLO_SWITCH_STRIPE_PORT)
const clock = process.env.ATMO_SOLO_SWITCH_CLOCK
const base = new URL(process.env.PLAYWRIGHT_BASE_URL)
if (base.hostname !== "127.0.0.1" || base.protocol !== "http:" || !clock?.startsWith("/tmp/")
  || !isBrowserQaDatabaseTargetAuthorized()
  || new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1"
  || new URL(process.env.DIRECT_URL).hostname !== "127.0.0.1"
  || !Number.isInteger(port) || port < 1024 || port > 65535
  || process.env.ATMO_APPOINTMENT_STRIPE_MODE !== "test"
  || process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY !== "sk_test_solo_switch_browser_qa") {
  throw new Error("The solo practice adapter requires an authorized local Browser QA environment.")
}

const request = https.request
https.request = function (options, ...args) {
  if (options?.host !== "api.stripe.com") return request.call(https, options, ...args)
  if ((options.headers?.Authorization ?? options.headers?.authorization) !== "Bearer sk_test_solo_switch_browser_qa") {
    throw new Error("Unexpected Stripe credentials in the solo practice fixture.")
  }
  const redirected = http.request({
    hostname: "127.0.0.1", port, path: options.path, method: options.method, headers: options.headers, agent: false,
  }, ...args)
  // Stripe waits for TLS before writing the body. The fixture uses loopback HTTP.
  redirected.once("socket", (socket) => socket.once("connect", () => socket.emit("secureConnect")))
  return redirected
}
syncBuiltinESMExports()

const RealDate = Date
let offset = 0
function updateClock() {
  const value = Number(readFileSync(clock, "utf8"))
  if (!Number.isSafeInteger(value) || value < 0 || value > 7 * 86_400_000) {
    throw new Error("Invalid solo practice fixture clock offset.")
  }
  offset = value
}
updateClock()
watchFile(clock, { interval: 100, persistent: false }, updateClock)
global.Date = new Proxy(RealDate, {
  construct(target, args, newTarget) {
    return Reflect.construct(target, args.length === 0 ? [RealDate.now() + offset] : args, newTarget)
  },
  apply() {
    return new RealDate(RealDate.now() + offset).toString()
  },
  get(target, property, receiver) {
    return property === "now" ? () => RealDate.now() + offset : Reflect.get(target, property, receiver)
  },
})
