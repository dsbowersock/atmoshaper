import { createHash, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { Page } from "@playwright/test"
import Stripe from "stripe"

const origin = "https://bookings.example.invalid"
export const classSeller = "Synthetic Class Checkout"
const statement = "CLASS GROUP QA"
const stripeSecret = "whsec_solo_switch_browser_qa"

type Checkout = {
  id: string; orderId: string; expiresAt: number; amount: number; returnPath: string; purpose: string
  status: "open" | "paid" | "expired"; amountReceived?: number
  requestParameters: string
}

function fixtureNow() {
  const clock = process.env.ATMO_SOLO_SWITCH_CLOCK
  const offset = clock ? Number(readFileSync(clock, "utf8")) : 0
  return Date.now() + offset
}

/** Use the same clock when Stripe's API and hosted page expose a session. */
function currentCheckout(checkout: Checkout) {
  if (checkout.status === "open" && checkout.expiresAt * 1000 <= fixtureNow()) checkout.status = "expired"
  return checkout
}

function session(checkout: Checkout) {
  return {
    id: checkout.id, object: "checkout.session", mode: "payment", livemode: false, currency: "usd",
    client_reference_id: checkout.orderId, metadata: { purpose: checkout.purpose, attempt_ref: checkout.orderId },
    expires_at: checkout.expiresAt, amount_total: checkout.amount, url: "https://checkout.stripe.com/c/pay/" + checkout.id,
    status: checkout.status === "paid" ? "complete" : checkout.status,
    payment_status: checkout.status === "paid" ? "paid" : "unpaid",
    payment_intent: checkout.status === "paid" ? { id: "pi_" + checkout.id.slice(8), currency: "usd",
      status: "succeeded", livemode: false, amount_received: checkout.amountReceived ?? checkout.amount } : null,
  }
}

/** The existing loopback Stripe preload sends test-only server requests to this isolated processor. */
export async function startClassGroupPaymentFixture() {
  const port = Number(process.env.ATMO_SOLO_SWITCH_STRIPE_PORT)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Expected the authorized loopback Stripe fixture port.")
  const stripe = new Stripe("sk_test_solo_switch_browser_qa")
  const accountId = "acct_Class" + randomUUID().replaceAll("-", "")
  const sellerIdentityKey = createHash("sha256").update(JSON.stringify([accountId, classSeller, statement])).digest("hex")
  const checkouts = new Map<string, Checkout>()
  const createResponses = new Map<string, ReturnType<typeof session>>()
  let issue: unknown
  let lostFirstReply = false

  const server = createServer(async (request, response) => {
    const reply = (body: unknown, status = 200) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body))
    try {
      const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname
      if (request.method === "GET" && pathname === "/v1/accounts/" + accountId) {
        return reply({ id: accountId, object: "account", type: "standard", country: "US",
          controller: { stripe_dashboard: { type: "full" }, requirement_collection: "stripe", losses: { payments: "stripe" }, fees: { payer: "account" } },
          capabilities: { card_payments: "active" }, charges_enabled: true, payouts_enabled: true,
          business_profile: { name: classSeller }, settings: { payments: { statement_descriptor: statement } } })
      }
      if (request.headers["stripe-account"] !== accountId) throw new Error("The class Checkout used a different seller.")
      if (request.method === "POST" && pathname === "/v1/checkout/sessions") {
        const chunks: Buffer[] = []
        for await (const chunk of request) chunks.push(chunk)
        const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
        const orderId = form.get("client_reference_id")
        const success = form.get("success_url")
        const receipt = form.get("cancel_url")
        const purpose = form.get("metadata[purpose]")
        const single = purpose === "class_attendee_v1"
        const keyPrefix = single ? "class_attendee_checkout_" : "class_group_checkout_"
        const quantity = single ? 1 : 2
        const receiptMatches = single
          ? receipt?.startsWith(origin + "/book/class-share/") && /^[0-9a-f-]{36}$/.test(receipt.slice((origin + "/book/class-share/").length))
          : receipt === origin + "/book/class-group/" + orderId
        if (!orderId || !purpose || (!single && purpose !== "class_group_v1") || !receiptMatches
          || form.get("metadata[attempt_ref]") !== orderId || request.headers["idempotency-key"] !== keyPrefix + orderId
          || form.get("line_items[0][quantity]") !== String(quantity) || form.get("line_items[0][price_data][unit_amount]") !== "1500"
          || form.get("line_items[0][price_data][currency]") !== "usd" || form.get("payment_method_types[0]") !== "card"
          || form.get("adaptive_pricing[enabled]") !== "false"
          || success !== receipt + "?session_id={CHECKOUT_SESSION_ID}"
          || [...form.values()].some((part) => part.includes("Synthetic Attendee") || part.includes("@example.invalid"))) {
          throw new Error("Class Checkout did not preserve quantity, total, privacy, or receipt scope.")
        }
        const id = "cs_test_" + orderId.replaceAll("-", "")
        const expiresAt = Number(form.get("expires_at"))
        const known = checkouts.get(id)
        // Form field order is immaterial. Preserve the order of repeated fields.
        form.sort()
        const requestParameters = form.toString()
        if (known && known.requestParameters !== requestParameters) {
          return reply({ error: { type: "idempotency_error", message: "The class attempt changed on replay." } }, 400)
        }
        if (!known && (!Number.isInteger(expiresAt) || expiresAt < fixtureNow() / 1000 + 29 * 60)) {
          throw new Error("Checkout expires too early.")
        }
        if (!known) {
          const checkout: Checkout = { id, orderId, purpose, expiresAt, amount: 1500 * quantity,
            returnPath: receipt!.slice(origin.length) + "?session_id=" + id, status: "open", requestParameters }
          checkouts.set(id, checkout)
          // Stripe replays the original POST result even after later reads or operations expire the session.
          createResponses.set(id, session(checkout))
        }
        if (!lostFirstReply) {
          lostFirstReply = true
          // Inject a transport failure after recording Stripe’s successful create response.
          return reply({ error: { type: "api_error", message: "Synthetic lost Checkout response." } }, 503)
        }
        return reply(createResponses.get(id)!)
      }
      const [, id, action] = /^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/.exec(pathname) || []
      const checkout = checkouts.get(id)
      if (request.method === "GET" && checkout && !action) return reply(session(currentCheckout(checkout)))
      if (request.method === "POST" && checkout && action) {
        if (currentCheckout(checkout).status !== "open") {
          return reply({ error: { type: "invalid_request_error", message: "Only an open Checkout can expire." } }, 400)
        }
        checkout.status = "expired"
        return reply(session(checkout))
      }
      throw new Error("Unexpected Stripe request in class fixture.")
    } catch (error) {
      issue ??= error
      return reply({ error: { type: "invalid_request_error", message: "Unexpected synthetic Stripe request." } }, 400)
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", resolve)
  })

  return {
    accountId, sellerIdentityKey, checkouts,
    async intercept(page: Page) {
      await page.context().route("https://checkout.stripe.com/**", async (route) => {
        const checkout = checkouts.get(new URL(route.request().url()).pathname.split("/").at(-1) ?? "")
        if (!checkout) return route.abort()
        if (currentCheckout(checkout).status !== "open") return route.fulfill({ status: 410, body: "Checkout is no longer open." })
        return route.fulfill({ contentType: "text/html", body: `<!doctype html><title>Synthetic class checkout</title><h1>Pay $${(checkout.amount / 100).toFixed(2)}</h1>` })
      })
    },
    async deliver(page: Page, checkout: Checkout, type: string, account = accountId) {
      const payload = JSON.stringify({ type, account, livemode: false, data: { object: session(checkout) } })
      const timestamp = Math.floor(fixtureNow() / 1000)
      return page.request.post("/api/appointments/stripe/webhook", { data: payload,
        headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret: stripeSecret, timestamp }) },
      })
    },
    async close() {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
      if (issue) throw issue
    },
  }
}
