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
    checkout_options: { allow_tipping: false, enable_coupon: false, enable_loyalty: false, redirect_url: redirectUrl },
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
    const revokedAt = event.type === "oauth.authorization.revoked" ? event.data?.object?.revocation?.revoked_at : null
    if (event.type === "oauth.authorization.revoked" && (event.data?.type !== "revocation" || typeof revokedAt !== "string"
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(revokedAt)
      || !Number.isFinite(Date.parse(revokedAt)))) return null
    return { eventId: event.event_id, merchantId: event.merchant_id, type: event.type,
      revokedAt,
      paymentId: squareProviderId(payment?.id) ? payment.id : null,
      orderId: squareProviderId(payment?.order_id) ? payment.order_id : null,
      ...(squareProviderId(payment?.reference_id) && { referenceId: payment.reference_id }),
      locationId: squareProviderId(payment?.location_id) ? payment.location_id : null }
  } catch {
    return null
  }
}

function squareMoneyMatches(operation, money) {
  return money?.amount === operation.amountCents && money?.currency === operation.currency
}

/** A discovered order must carry the saved reference, original location and exact total. */
export function squareOrderMatches(operation, order) {
  return squareProviderId(order?.id) && (!operation.orderId || order.id === operation.orderId)
    && order.reference_id === operation.id && order.location_id === operation.locationId
    && squareMoneyMatches(operation, order.total_money)
}

/** Classify an authoritative payment for the exact order without settling incomplete money. */
export function squarePaymentOutcome(operation, order, payment, paymentId) {
  if (!squareOrderMatches(operation, order) || !squareProviderId(paymentId) || payment?.id !== paymentId
    || payment.order_id !== order.id || payment.location_id !== operation.locationId
    || !squareMoneyMatches(operation, payment.amount_money) || !squareMoneyMatches(operation, payment.total_money)) return null
  if (payment.status === "COMPLETED") return "paid"
  if (payment.status === "FAILED" || payment.status === "CANCELED") return "unpaid"
  return null
}

export const SQUARE_APPOINTMENT_SCOPES = ["MERCHANT_PROFILE_READ", "ORDERS_READ", "ORDERS_WRITE", "PAYMENTS_READ", "PAYMENTS_WRITE"]
const SQUARE_CARD_CUSTOMER_SCOPES = ["CUSTOMERS_READ", "CUSTOMERS_WRITE"]

/** Card reservation needs separate access to the seller's customer records. */
export function squareCardCustomerAuthorized(scopes) {
  return SQUARE_CARD_CUSTOMER_SCOPES.every((scope) => scopes.includes(scope))
}

/** Sandbox OAuth uses its existing test-seller session. Production prompts fresh login. */
export function squareAuthorizationUrl(config, state, callbackPath, cardReserve = false) {
  const scopes = cardReserve ? [...SQUARE_APPOINTMENT_SCOPES, ...SQUARE_CARD_CUSTOMER_SCOPES] : SQUARE_APPOINTMENT_SCOPES
  const query = new URLSearchParams({
    client_id: config.applicationId, scope: scopes.join(" "), session: config.mode === "production" ? "false" : "true",
    state, redirect_uri: config.origin + callbackPath,
  })
  return config.api + "/oauth2/authorize?" + query.toString()
}

/** A processor card can authorize only the booking-scoped Square customer and one setup operation. */
export function squareSavedCardMatches(card, customerId, setupRef, merchantId) {
  return typeof card?.id === "string" && /^ccof:[a-zA-Z0-9_-]{1,240}$/.test(card.id) && card.enabled === true
    && card.customer_id === customerId && card.reference_id === setupRef && card.merchant_id === merchantId
}

/** Verify saved-card fee evidence from the original seller's Payments API. */
export function squareFeePaymentOutcome(operation, payment, paymentId) {
  if (!squareProviderId(paymentId) || payment?.id !== paymentId || payment.reference_id !== operation.operationId
    || payment.customer_id !== operation.customerId || payment.location_id !== operation.locationId
    || payment.amount_money?.amount !== operation.amountCents || payment.amount_money?.currency !== "USD") return null
  if (payment.status === "COMPLETED" && payment.total_money?.amount === operation.amountCents
    && payment.total_money?.currency === "USD") return "PAID"
  return payment.status === "FAILED" || payment.status === "CANCELED" ? "RECOVERY_READY" : null
}
