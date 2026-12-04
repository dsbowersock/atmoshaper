import { createHash, createHmac, randomUUID } from "node:crypto"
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
  cancelPath: string
  expiresAt: number | null
  description: string | null
  paid: boolean
  failed: boolean
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data))
}

function checkoutResponse(checkout: Checkout) {
  return {
    id: checkout.id, object: "checkout.session", mode: "payment", livemode: false, currency: checkout.currency,
    amount_total: checkout.amount, client_reference_id: checkout.reference, url: checkoutPath + checkout.id,
    metadata: { purpose: "appointment_v1", attempt_ref: checkout.reference },
    status: checkout.paid || checkout.failed ? "complete" : "open", payment_status: checkout.paid ? "paid" : "unpaid",
    ...(checkout.expiresAt && { expires_at: checkout.expiresAt }),
    payment_intent: checkout.paid || checkout.failed ? {
      id: "pi_" + checkout.id.slice(8), amount_received: checkout.paid ? checkout.amount : 0,
      currency: checkout.currency, livemode: false, status: checkout.paid ? "succeeded" : "requires_payment_method",
    } : null,
  }
}

async function readCheckout(request: IncomingMessage, accountId: string, deposits?: ReadonlyMap<number, string>, heldPaymentCents?: number) {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk)
  const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
  const reference = form.get("client_reference_id")
  const successUrl = form.get("success_url")
  const amount = Number(form.get("line_items[0][price_data][unit_amount]"))
  const currency = form.get("line_items[0][price_data][currency]")
  const description = form.get("line_items[0][price_data][product_data][description]")
  const product = form.get("line_items[0][price_data][product_data][name]")
  const expiry = form.get("expires_at")
  const expiresAt = expiry === null ? null : Number(expiry)
  const held = expiresAt !== null && Number.isSafeInteger(expiresAt) && expiresAt > Date.now() / 1000
    && form.get("payment_method_types[0]") === "card"
  const validLine = deposits ? deposits.has(amount) && product === "Appointment deposit" && description === deposits.get(amount) && held
    : heldPaymentCents === undefined ? amount === 7200 && expiry === null && product === "Appointment payment"
      : amount === heldPaymentCents && held && product === "Appointment payment" && description === null
  if (form.get("mode") !== "payment" || form.get("metadata[purpose]") !== "appointment_v1"
    || !reference || form.get("metadata[attempt_ref]") !== reference || !successUrl
    || request.headers["idempotency-key"] !== "appointment_checkout_" + reference
    || !validLine || currency !== "usd") {
    throw new Error("Unexpected amount, collecting scope, or terms in the appointment Checkout request.")
  }
  const id = "cs_test_" + reference.replaceAll("-", "")
  const success = new URL(successUrl.replace("{CHECKOUT_SESSION_ID}", id))
  const cancel = new URL(form.get("cancel_url") ?? "")
  if (success.origin !== fixtureOrigin || success.pathname !== "/calendar/appointment-payments"
    || success.searchParams.get("attempt") !== reference || success.searchParams.get("session_id") !== id
    || cancel.origin !== fixtureOrigin || cancel.pathname !== success.pathname || cancel.searchParams.get("checkout") !== reference) {
    throw new Error("Unexpected appointment receipt return.")
  }
  return { id, accountId, reference, amount, currency, returnPath: success.pathname + success.search,
    cancelPath: cancel.pathname + cancel.search, paid: false, failed: false, expiresAt, description }
}

/** Presents a test-mode seller and reconciles only its own ordinary payment or deposit. */
export async function startSoloPracticePaymentFixture(deposits?: ReadonlyMap<number, string>, heldPaymentCents?: number) {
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
  let lostCreateReplies = 0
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
        const checkout = await readCheckout(request, accountId, deposits, heldPaymentCents)
        const earlier = checkouts.get(checkout.id)
        if (earlier && (earlier.amount !== checkout.amount || earlier.expiresAt !== checkout.expiresAt
          || earlier.description !== checkout.description)) throw new Error("Stripe replay changed the original Checkout.")
        if (!earlier) checkouts.set(checkout.id, checkout)
        if (lostCreateReplies > 0) {
          lostCreateReplies -= 1
          return response.destroy()
        }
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
    loseNextCreateResponse() {
      // Stripe's SDK retries a closed connection once, regardless of its retry setting.
      lostCreateReplies = 2
    },
    checkoutCount() { return checkouts.size },
    async routeBuyerCheckout(page: Page, baseURL: string) {
      if (!deposits && heldPaymentCents === undefined) throw new Error("Expected a deposit or a held payment.")
      await page.context().route((url) => url.origin === "https://checkout.stripe.com", async (route) => {
        const checkout = checkouts.get(new URL(route.request().url()).pathname.split("/").at(-1) ?? "")
        if (!checkout) return route.abort()
        if (route.request().method() === "POST") {
          const paid = new URLSearchParams(route.request().postData() ?? "").get("checkout") === "pay"
          if (paid) checkout.paid = true
          return route.fulfill({ status: 303, headers: { location: new URL(paid ? checkout.returnPath : checkout.cancelPath, baseURL).href } })
        }
        const amount = (checkout.amount / 100).toFixed(2)
        const heading = deposits ? "Synthetic Stripe deposit" : "Synthetic Stripe payment"
        const pay = deposits ? "Pay deposit" : "Pay"
        return route.fulfill({ contentType: "text/html",
          body: `<!doctype html><title>${heading}</title><p>${checkout.description ?? ""}</p>
            <form method="post"><button name="checkout" value="pay">${pay} $${amount}</button>
            <button name="checkout" value="cancel">Return without paying</button></form>`,
        })
      })
    },
    /** Sign the same Connect payload shape as Stripe and post only to the owned loopback app. */
    async notifyCheckout(page: Page, sessionUrl: string, type: "paid" | "failed", correctMerchant = true) {
      const checkout = checkouts.get(new URL(sessionUrl).pathname.split("/").at(-1) ?? "")
      if (!checkout) throw new Error("No checkout for the synthetic notification.")
      if (type === "failed") checkout.failed = true
      else checkout.paid = true
      const payload = JSON.stringify({
        account: correctMerchant ? accountId : "acct_syntheticdifferentmerchant",
        livemode: false,
        type: type === "paid" ? "checkout.session.completed" : "checkout.session.async_payment_failed",
        data: { object: checkoutResponse(checkout) },
      })
      const timestamp = Math.floor(Date.now() / 1000)
      const signature = createHmac("sha256", "whsec_solo_switch_browser_qa").update(timestamp + "." + payload).digest("hex")
      const result = await page.request.post("/api/appointments/stripe/webhook", {
        headers: { "stripe-signature": `t=${timestamp},v1=${signature}`, "content-type": "application/json" },
        data: payload,
      })
      expect(result.status()).toBe(204)
    },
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
        // The main landmark excludes hidden copies of the streamed payment pages.
        const reception = staff.getByRole("main")
        await expect(reception.getByText("Appointment amount", { exact: true })).toBeVisible()
        await expect(reception.getByText(`Open Stripe Checkout for the client to review and pay $72.00 to ${sellerName}.`)).toBeVisible()
        expect(checkouts.size).toBe(0)
        await reception.getByRole("button", { name: "Open Stripe Checkout" }).click()
        await expect(staff).toHaveURL(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/)
        await staff.getByRole("button", { name: "Pay $72.00" }).click()
        await expect(reception.getByText("Amount paid", { exact: true })).toBeVisible()
        await expect(reception.getByRole("status").filter({ hasText: "Stripe confirmed payment" })).toBeVisible()
        await customer.goto("/calendar/appointment-payments?appointment=" + appointmentId)
        await expect(customer.getByRole("main").getByText(`Stripe confirmed a payment of $72.00 to ${sellerName}.`, { exact: false })).toBeVisible()
        expect(checkouts.size).toBe(1)
      } finally {
        await staff.context().unroute(matchesCheckout)
      }
    },
    async close() {
      // A broken clock file must still release the port for the next worker.
      const teardown = await Promise.allSettled([
        setClockOffset(0),
        new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
      ])
      const errors = teardown.flatMap((result) => result.status === "rejected" ? [result.reason] : [])
      if (requestFailure) errors.push(requestFailure)
      if (errors.length === 1) throw errors[0]
      if (errors.length) throw new AggregateError(errors, "Solo practice payment fixture cleanup failed.")
    },
  }
}
