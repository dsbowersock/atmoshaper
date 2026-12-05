import { createHmac } from "node:crypto"
import { createServer } from "node:http"
import { expect, type APIRequestContext, type BrowserContext } from "@playwright/test"
import { encryptSecret } from "../../lib/auth-security.js"
import { SQUARE_APPOINTMENT_SCOPES } from "../../lib/practice-payments/square-appointment-contract.js"

export const squareDepositSeller = "Synthetic Square Studio"
export const squareDepositLocation = "Synthetic Square Desk"
const squareDepositLocationId = "fixture-deposit-original-location"
const sandbox = "https://sandbox.square.link"
const webhook = "/api/appointments/square/webhook"

type CheckoutRequest = {
  idempotency_key: string
  order: { location_id: string; reference_id: string; line_items: Array<{ base_price_money: { amount: number; currency: string } }> }
  checkout_options: { redirect_url: string }
}

type Checkout = {
  id: string
  orderId: string
  paymentId: string
  status: "FAILED" | "COMPLETED"
  canceled: boolean
  body: CheckoutRequest
}

/** The fixture only answers synthetic seller calls on loopback and records each dispatch. */
export async function serveSquareDeposits(merchantId: string, baseURL: string) {
  const origin = new URL(baseURL).origin
  const checkouts = new Map<string, Checkout>()
  let loseCreateResponse = true
  let posts = 0
  const server = createServer(async (request, response) => {
    const reply = (body: object, status = 200) => {
      response.writeHead(status, { "Content-Type": "application/json" })
      response.end(JSON.stringify(body))
    }
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString()
    const findOrder = ({ orderId, canceled, body }: Checkout) => ({
      id: orderId, state: canceled ? "CANCELED" : "DRAFT", reference_id: body.order.reference_id,
      location_id: body.order.location_id, total_money: body.order.line_items[0].base_price_money, tenders: [],
    })
    const link = ({ id, orderId }: Checkout) => ({ id, order_id: orderId, url: sandbox + "/u/" + id })
    const readBody = async () => {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(chunk)
      return JSON.parse(Buffer.concat(chunks).toString())
    }

    try {
      const url = new URL(request.url ?? "", origin)
      switch (url.pathname) {
        case "/oauth2/token/status":
          return reply({ client_id: "fixture-square-deposit-app", merchant_id: merchantId, scopes: SQUARE_APPOINTMENT_SCOPES, expires_at: expiresAt })
        case "/v2/locations":
          return reply({ locations: [{ id: squareDepositLocationId, merchant_id: merchantId, status: "ACTIVE", currency: "USD",
            capabilities: ["CREDIT_CARD_PROCESSING"], business_name: squareDepositSeller, name: squareDepositLocation }] })
        case "/v2/online-checkout/payment-links": {
          if (request.method !== "POST") return reply({ payment_links: [...checkouts.values()].map(link) })
          const body: CheckoutRequest | null = await readBody()
          const items = body?.order?.line_items
          if (typeof body?.idempotency_key !== "string" || !body.idempotency_key
            || body.order?.location_id !== squareDepositLocationId || body.order.reference_id !== body.idempotency_key
            || !Array.isArray(items) || items.length !== 1 || items[0]?.base_price_money?.currency !== "USD"
            || !Number.isSafeInteger(items[0].base_price_money.amount) || items[0].base_price_money.amount < 1
            || typeof body.checkout_options?.redirect_url !== "string"
            || new URL(body.checkout_options.redirect_url).origin !== origin) return reply({ errors: ["Invalid fixture checkout"] }, 400)
          posts++
          const previous = [...checkouts.values()].find(({ body: saved }) => saved.idempotency_key === body.idempotency_key)
          if (previous) return reply({ payment_link: link(previous) })
          const id = merchantId + "-" + posts
          const checkout: Checkout = { id, orderId: "order-" + id, paymentId: "payment-" + id, body, status: "FAILED", canceled: false }
          checkouts.set(id, checkout)
          if (loseCreateResponse) {
            loseCreateResponse = false
            return reply({ errors: ["Synthetic lost response"] }, 503)
          }
          return reply({ payment_link: link(checkout) })
        }
        case "/v2/orders/batch-retrieve": {
          const body = await readBody()
          if (!Array.isArray(body?.order_ids)) return reply({ errors: ["Invalid fixture order list"] }, 400)
          return reply({ orders: [...checkouts.values()].filter(({ orderId }) => body.order_ids.includes(orderId)).map(findOrder) })
        }
      }
      for (const checkout of checkouts.values()) {
        if (url.pathname === "/v2/orders/" + checkout.orderId) return reply({ order: findOrder(checkout) })
        if (url.pathname === "/v2/online-checkout/payment-links/" + checkout.id) return reply({ payment_link: link(checkout) })
        if (url.pathname === "/v2/payments/" + checkout.paymentId) {
          const order = findOrder(checkout)
          return reply({ payment: { id: checkout.paymentId, order_id: checkout.orderId, location_id: order.location_id,
            status: checkout.status, amount_money: order.total_money, total_money: order.total_money } })
        }
      }
      return reply({ errors: ["Unexpected Square fixture request"] }, 404)
    } catch {
      // An interrupted upload can close the socket before the fixture can reply.
      if (!response.destroyed && !response.headersSent && !response.writableEnded) {
        return reply({ errors: ["Could not read the Square fixture request"] }, 400)
      }
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(Number(process.env.ATMO_SQUARE_DEPOSIT_FIXTURE_PORT), "127.0.0.1", resolve)
  })

  return {
    merchant: {
      applicationId: "fixture-square-deposit-app", mode: "sandbox", merchantId,
      locationId: squareDepositLocationId, locationName: squareDepositLocation, sellerName: squareDepositSeller,
      useForNewAppointments: true, collectionEnabled: true, authorizedAt: new Date(),
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
      encryptedAccessToken: encryptSecret("fixture-square-deposit-token", "fixture-square-deposit-encryption"),
      encryptedRefreshToken: encryptSecret("fixture-square-deposit-refresh", "fixture-square-deposit-encryption"),
    },
    checkoutCount: () => posts,
    latest: () => {
      const checkout = [...checkouts.values()].at(-1)
      if (!checkout) throw new Error("No Square checkout was dispatched.")
      return checkout
    },
    async routeCheckout(context: BrowserContext) {
      await context.route(sandbox + "/u/**", async (route) => {
        const checkout = checkouts.get(new URL(route.request().url()).pathname.slice(3))
        if (!checkout) return route.abort()
        const amount = checkout.body.order.line_items[0].base_price_money.amount
        const dollars = (amount / 100).toFixed(2)
        await route.fulfill({ contentType: "text/html", body: '<h1>Square deposit $' + dollars
          + '</h1><a href="' + checkout.body.checkout_options.redirect_url + '">Return to appointment</a>' })
      })
    },
    /** The app verifies the fixture HMAC and then reads the authoritative loopback order and payment. */
    async signal(api: APIRequestContext, checkout: Checkout, suffix: string, override: { locationId?: string; merchantId?: string } = {}) {
      const payload = JSON.stringify({
        event_id: checkout.id + "-" + suffix, merchant_id: override.merchantId ?? merchantId, type: "payment.updated",
        data: { id: checkout.paymentId, object: { payment: { id: checkout.paymentId, order_id: checkout.orderId,
          location_id: override.locationId ?? squareDepositLocationId } } },
      })
      const signature = createHmac("sha256", "fixture-square-deposit-signing").update(origin + webhook).update(payload).digest("base64")
      const response = await api.post(origin + webhook, { data: payload, headers: { "Content-Type": "application/json",
        "x-square-hmacsha256-signature": signature } })
      expect(response.status()).toBe(204)
    },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  }
}
