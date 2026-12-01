import { createHmac, timingSafeEqual } from "node:crypto"

export const squareProviderId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,191}$/.test(value)

/** Match processor capabilities against the authorizing seller before offering a location. */
export function squareLocationReady(location, merchantId) {
  return squareProviderId(location?.id) && squareProviderId(merchantId)
    && location.merchant_id === merchantId && location.status === "ACTIVE" && location.currency === "USD"
    && Array.isArray(location.capabilities) && location.capabilities.includes("CREDIT_CARD_PROCESSING")
}

/** Square sees only the opaque operation, generic item label and authorized money. */
export function squareCheckoutRequest(operation, redirectUrl) {
  return {
    idempotency_key: operation.id,
    order: {
      location_id: operation.locationId,
      reference_id: operation.id,
      line_items: [{ name: "Appointment payment", quantity: "1",
        base_price_money: { amount: operation.amountCents, currency: operation.currency } }],
    },
    checkout_options: { allow_tipping: false, redirect_url: redirectUrl },
  }
}

/** Verify the signed bytes before interpreting any identifiers or event fields. */
export function readSquareEvent(raw, signature, url, key) {
  if (!signature || !/^[a-zA-Z0-9+/]{43}=$/.test(signature)) return null
  const expected = createHmac("sha256", key).update(url).update(raw).digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, "base64"))) return null

  try {
    const event = JSON.parse(typeof raw === "string" ? raw : Buffer.from(raw).toString("utf8"))
    if (!squareProviderId(event?.event_id) || !squareProviderId(event.merchant_id) || typeof event.type !== "string") return null
    const payment = event.data?.object?.payment
    if (event.type === "payment.updated" || event.type === "payment.created") {
      if (!squareProviderId(payment?.id) || event.data.id !== payment.id) return null
    }
    return { eventId: event.event_id, merchantId: event.merchant_id, type: event.type,
      createdAt: typeof event.created_at === "string" ? event.created_at : null,
      paymentId: squareProviderId(payment?.id) ? payment.id : null,
      orderId: squareProviderId(payment?.order_id) ? payment.order_id : null,
      locationId: squareProviderId(payment?.location_id) ? payment.location_id : null }
  } catch {
    return null
  }
}

/** Bind settlement to the exact order, verified payment and saved operation. */
export function squarePaymentMatches(operation, order, payment, paymentId) {
  const sameValue = (money) => money?.amount === operation.amountCents && money?.currency === operation.currency
  return squareProviderId(paymentId) && squareProviderId(order?.id)
    && (!operation.orderId || order.id === operation.orderId)
    && order.reference_id === operation.id && order.location_id === operation.locationId && sameValue(order.total_money)
    && payment?.id === paymentId && payment.status === "COMPLETED"
    && payment.order_id === order.id && payment.location_id === operation.locationId
    && sameValue(payment.amount_money) && sameValue(payment.total_money)
}


export const SQUARE_APPOINTMENT_SCOPES = ["MERCHANT_PROFILE_READ", "ORDERS_READ", "ORDERS_WRITE", "PAYMENTS_READ", "PAYMENTS_WRITE"]

/** Sandbox OAuth uses its existing test-seller session. Production prompts fresh login. */
export function squareAuthorizationUrl(config, state, callbackPath) {
  const query = new URLSearchParams({
    client_id: config.applicationId, scope: SQUARE_APPOINTMENT_SCOPES.join(" "), session: config.mode === "production" ? "false" : "true",
    state, redirect_uri: config.origin + callbackPath,
  })
  return config.api + "/oauth2/authorize?" + query.toString()
}
