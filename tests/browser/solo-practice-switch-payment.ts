import { createHash, randomUUID } from "node:crypto"
import { rename, writeFile } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { expect, type Page } from "@playwright/test"

const sellerName = "Synthetic Solo Checkout"
const statementDescriptor = "SOLO SWITCH QA"
const checkoutPath = "https://checkout.stripe.com/c/pay/"
const fixtureOrigin = "https://bookings.example.invalid"

type Checkout = {
  id: string
  accountId: string
  reference: string
  amount: number
  currency: string
  returnPath: string
  paid: boolean
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data))
}

function checkoutResponse(checkout: Checkout) {
  return {
    id: checkout.id, object: "checkout.session", mode: "payment", livemode: false, currency: checkout.currency,
    amount_total: checkout.amount, client_reference_id: checkout.reference, url: checkoutPath + checkout.id,
    metadata: { purpose: "appointment_v1", attempt_ref: checkout.reference },
    status: checkout.paid ? "complete" : "open", payment_status: checkout.paid ? "paid" : "unpaid",
    payment_intent: checkout.paid ? {
      id: "pi_" + checkout.id.slice(8), amount_received: checkout.amount, currency: checkout.currency, livemode: false, status: "succeeded",
    } : null,
  }
}

async function readCheckout(request: IncomingMessage, accountId: string) {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk)
  const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
  const reference = form.get("client_reference_id")
  const successUrl = form.get("success_url")
  const amount = Number(form.get("line_items[0][price_data][unit_amount]"))
  const currency = form.get("line_items[0][price_data][currency]")
  if (form.get("mode") !== "payment" || form.get("metadata[purpose]") !== "appointment_v1"
    || !reference || form.get("metadata[attempt_ref]") !== reference || !successUrl
    || request.headers["idempotency-key"] !== "appointment_checkout_" + reference
    || form.get("expires_at") !== null || amount !== 7200 || currency !== "usd") {
    throw new Error("Expected the imported price in an ordinary appointment Checkout request.")
  }
  const id = "cs_test_" + reference.replaceAll("-", "")
  const success = new URL(successUrl.replace("{CHECKOUT_SESSION_ID}", id))
  if (success.origin !== fixtureOrigin || success.pathname !== "/calendar/appointment-payments"
    || success.searchParams.get("attempt") !== reference || success.searchParams.get("session_id") !== id) {
    throw new Error("Unexpected appointment receipt return.")
  }
  return { id, accountId, reference, amount, currency, returnPath: success.pathname + success.search, paid: false }
}

/** Presents a test-mode seller and reconciles only its own ordinary appointment checkout. */
export async function startSoloPracticePaymentFixture() {
  const portValue = process.env.ATMO_SOLO_SWITCH_STRIPE_PORT
  const clock = process.env.ATMO_SOLO_SWITCH_CLOCK ?? ""
  if (!portValue && !clock) return null
  const port = Number(portValue)
  if (!clock.startsWith("/tmp/") || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("The solo practice payment fixture requires a loopback port and a temporary clock file.")
  }

  const accountId = "acct_soloswitch" + randomUUID().replaceAll("-", "")
  const sellerIdentityKey = createHash("sha256").update(JSON.stringify([accountId, sellerName, statementDescriptor])).digest("hex")
  const checkouts = new Map<string, Checkout>()
  let requestFailure: unknown
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1")
      if (request.method === "GET" && pathname === "/v1/accounts/" + accountId) {
        return json(response, 200, {
          id: accountId, object: "account", type: "standard", country: "US",
          controller: { stripe_dashboard: { type: "full" }, requirement_collection: "stripe",
            losses: { payments: "stripe" }, fees: { payer: "account" } },
          capabilities: { card_payments: "active" }, charges_enabled: true, payouts_enabled: true,
          business_profile: { name: sellerName }, settings: { payments: { statement_descriptor: statementDescriptor } },
        })
      }
      if (request.headers["stripe-account"] !== accountId) throw new Error("The checkout merchant did not match.")
      if (request.method === "POST" && pathname === "/v1/checkout/sessions") {
        const checkout = await readCheckout(request, accountId)
        if (!checkouts.has(checkout.id)) checkouts.set(checkout.id, checkout)
        return json(response, 200, checkoutResponse(checkouts.get(checkout.id)!))
      }
      const checkout = checkouts.get(pathname.replace(/^\/v1\/checkout\/sessions\//, ""))
      if (request.method === "GET" && checkout?.accountId === accountId) {
        return json(response, 200, checkoutResponse(checkout))
      }
      throw new Error("The app made an unsupported test Stripe request.")
    } catch (error) {
      requestFailure ??= error
      json(response, 400, { error: { type: "invalid_request_error", message: "Unsupported synthetic Stripe request." } })
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", resolve)
  })

  async function setClockOffset(offset: number) {
    const next = clock + ".next"
    await writeFile(next, String(offset))
    await rename(next, clock)
  }

  return {
    accountId,
    sellerIdentityKey,
    async moveClockTo(target: Date) {
      await setClockOffset(+target - Date.now())
    },
    async settleAtReception(staff: Page, customer: Page, baseURL: string, workspace: string, appointmentId: string) {
      const matchesCheckout = (url: URL) => url.origin === "https://checkout.stripe.com"
      await staff.context().route(matchesCheckout, async (route) => {
        const checkout = checkouts.get(new URL(route.request().url()).pathname.split("/").at(-1) ?? "")
        if (!checkout) return route.abort()
        if (route.request().method() === "POST") {
          checkout.paid = true
          return route.fulfill({ status: 303, headers: { location: new URL(checkout.returnPath, baseURL).href } })
        }
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><title>Synthetic Checkout</title><form method="post"><button>Pay $72.00</button></form>',
        })
      })
      try {
        await staff.goto(`/calendar/reception-payments${workspace}&appointment=${appointmentId}`)
        await expect(staff.getByText("Appointment amount", { exact: true })).toBeVisible()
        await expect(staff.getByText(`Open Stripe Checkout for the client to review and pay $72.00 to ${sellerName}.`)).toBeVisible()
        expect(checkouts.size).toBe(0)
        await staff.getByRole("button", { name: "Open Stripe Checkout" }).click()
        await expect(staff).toHaveURL(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/)
        await staff.getByRole("button", { name: "Pay $72.00" }).click()
        await expect(staff.getByText("Amount paid", { exact: true })).toBeVisible()
        await expect(staff.getByRole("status").filter({ hasText: "Stripe confirmed payment" })).toBeVisible()
        await customer.goto("/calendar/appointment-payments?appointment=" + appointmentId)
        await expect(customer.getByText(`Stripe confirmed a payment of $72.00 to ${sellerName}.`, { exact: false })).toBeVisible()
        expect(checkouts.size).toBe(1)
      } finally {
        await staff.context().unroute(matchesCheckout)
      }
    },
    async close() {
      await setClockOffset(0)
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
      if (requestFailure) throw requestFailure
    },
  }
}
