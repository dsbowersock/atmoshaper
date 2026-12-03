import "server-only"
import { decryptSecret, encryptSecret } from "@/lib/auth-security"
import { SQUARE_APPOINTMENT_SCOPES, squareCardCustomerAuthorized, squareLocationReady, squareProviderId } from "./square-appointment-contract"

export const SQUARE_SETUP_PATH = "/calendar/square-payments"
export const SQUARE_CALLBACK_PATH = SQUARE_SETUP_PATH + "/callback"
export const SQUARE_PAYMENT_PATH = "/calendar/square-appointment-payment"
export const SQUARE_WEBHOOK_PATH = "/api/appointments/square/webhook"
export const SQUARE_RECEPTION_PATH = "/calendar/square-reception-payments"
const KEY_NAME = "ATMO_APPOINTMENT_SQUARE_ENCRYPTION_KEY"
const SQUARE_VERSION = "2026-11-18"

export type SquareConfig = NonNullable<ReturnType<typeof squareConfig>>

/** All Square endpoints, secrets and return URLs are scoped to this integration. */
export function squareConfig() {
  const mode = process.env.ATMO_APPOINTMENT_SQUARE_MODE
  const applicationId = process.env.ATMO_APPOINTMENT_SQUARE_APPLICATION_ID?.trim()
  const applicationSecret = process.env.ATMO_APPOINTMENT_SQUARE_APPLICATION_SECRET?.trim()
  const encryptionKey = process.env.ATMO_APPOINTMENT_SQUARE_ENCRYPTION_KEY?.trim()
  const signingKey = process.env.ATMO_APPOINTMENT_SQUARE_WEBHOOK_SIGNATURE_KEY?.trim()
  const rawOrigin = process.env.ATMO_APPOINTMENT_SQUARE_ORIGIN?.trim()
  if ((mode !== "sandbox" && mode !== "production") || !applicationId || !applicationSecret
    || !encryptionKey || !signingKey || !rawOrigin) return null
  try {
    const url = new URL(rawOrigin)
    if (url.origin !== rawOrigin || (url.protocol !== "https:"
      && !(mode === "sandbox" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) return null
    return { mode, applicationId, applicationSecret, encryptionKey, signingKey, origin: url.origin,
      enabled: process.env.ATMO_APPOINTMENT_SQUARE_ENABLED === "1",
      cardReserveEnabled: process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED === "1",
      api: mode === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com" }
  } catch {
    return null
  }
}

/** A saved pagination checkpoint can expire before the next status check. */
export class SquareInvalidCursorError extends Error {}

/** Only explicit, documented card rejections may clear an already committed setup claim. */
export class SquareCardRejectedError extends Error {}
export class SquareFeeDeclinedError extends Error {}

const cardRejectionCodes = new Set(["SOURCE_EXPIRED", "CARD_TOKEN_EXPIRED", "CARD_DECLINED_VERIFICATION_REQUIRED", "INVALID_CARD", "INVALID_CARD_DATA",
  "CARD_EXPIRED", "CARD_DECLINED", "CVV_FAILURE", "ADDRESS_VERIFICATION_FAILURE", "CARD_NOT_SUPPORTED"])

export async function squareRequest<T extends object>(config: SquareConfig, path: string, token?: string, body?: object, method?: true | "DELETE") {
  const headers = { "Square-Version": SQUARE_VERSION, "Content-Type": "application/json",
    ...(token ? { Authorization: "Bearer " + token } : {}) }
  const response = await fetch(config.api + path, { method: method === "DELETE" ? method : body || method ? "POST" : "GET", headers,
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5_000), redirect: "error", cache: "no-store" })
  const result = await response.json() as T & { errors?: unknown[] }
  if (response.status === 400 && Array.isArray(result?.errors) && result.errors.some((error) =>
    error && typeof error === "object" && "code" in error && error.code === "INVALID_CURSOR")) {
    throw new SquareInvalidCursorError("The Square results cursor expired.")
  }
  if (path === "/v2/cards" && body && (response.status === 400 || response.status === 402)
    && Array.isArray(result?.errors) && result.errors.length > 0 && result.errors.every((error) =>
      error && typeof error === "object" && "code" in error && typeof error.code === "string" && cardRejectionCodes.has(error.code))) {
    throw new SquareCardRejectedError("Square declined to save the card.")
  }
  if (path === "/v2/payments" && body && (response.status === 400 || response.status === 402)
    && Array.isArray(result?.errors) && result.errors.length > 0 && result.errors.every((error) =>
      error && typeof error === "object" && "code" in error && typeof error.code === "string" && cardRejectionCodes.has(error.code))) {
    throw new SquareFeeDeclinedError("Square declined the saved-card charge.")
  }
  if (!response.ok || !result || result.errors?.length) throw new Error("Square did not verify this request.")
  return result
}

/** Delete only the exact Square Checkout link; the caller must reconcile its order afterward. */
export function deleteSquarePaymentLink(config: SquareConfig, token: string, linkId: string) {
  return squareRequest<{ id?: string; cancelled_order_id?: string }>(config,
    "/v2/online-checkout/payment-links/" + encodeURIComponent(linkId), token, undefined, "DELETE")
}

type TokenResponse = { merchant_id?: string; token_type?: string; access_token?: string; refresh_token?: string; expires_at?: string }
type TokenStatus = { merchant_id?: string; client_id?: string; scopes?: string[]; expires_at?: string }

export async function verifySquareToken(config: SquareConfig, token: string, merchantId: string) {
  const status = await squareRequest<TokenStatus>(config, "/oauth2/token/status", token, undefined, true)
  if (status.client_id !== config.applicationId || status.merchant_id !== merchantId
    || !Array.isArray(status.scopes) || !SQUARE_APPOINTMENT_SCOPES.every((scope) => status.scopes?.includes(scope))
    || !(Date.parse(status.expires_at ?? "") > Date.now())) throw new Error("Square seller authorization is unavailable.")
  return status.scopes
}

export async function exchangeSquareToken(config: SquareConfig, input: { code: string } | { refreshToken: string }) {
  const grant = "code" in input
    ? { code: input.code, redirect_uri: config.origin + SQUARE_CALLBACK_PATH, grant_type: "authorization_code" }
    : { refresh_token: input.refreshToken, grant_type: "refresh_token" }
  const reply = await squareRequest<TokenResponse>(config, "/oauth2/token", undefined, {
    client_id: config.applicationId, client_secret: config.applicationSecret, ...grant,
  })
  const tokenExpiresAt = new Date(reply.expires_at ?? "")
  if (!reply.merchant_id || !squareProviderId(reply.merchant_id) || reply.token_type?.toLowerCase() !== "bearer"
    || typeof reply.access_token !== "string" || !reply.access_token || typeof reply.refresh_token !== "string" || !reply.refresh_token
    || !(tokenExpiresAt.getTime() > Date.now())) throw new Error("Square did not verify the seller authorization.")
  const scopes = await verifySquareToken(config, reply.access_token, reply.merchant_id)
  return { cardReserveAuthorized: squareCardCustomerAuthorized(scopes), merchantId: reply.merchant_id, tokenExpiresAt, encryptedAccessToken: encryptSecret(reply.access_token, config.encryptionKey, KEY_NAME),
    encryptedRefreshToken: encryptSecret(reply.refresh_token, config.encryptionKey, KEY_NAME) }
}

export function decryptSquareToken(config: SquareConfig, encrypted: string) {
  return decryptSecret(encrypted, config.encryptionKey, KEY_NAME)
}

type SquareLocation = {
  id: string; merchant_id?: string; status?: string; currency?: string; capabilities?: string[];
  name?: string; business_name?: string;
}

/** An explicit choice can only use an owned eligible location from the seller's live directory. */
export async function squareReadyLocations(config: SquareConfig, token: string, merchantId: string) {
  const { locations } = await squareRequest<{ locations?: SquareLocation[] }>(config, "/v2/locations", token)
  return (Array.isArray(locations) ? locations : []).flatMap((location) => {
    const sellerName = typeof location?.business_name === "string" ? location.business_name.trim() : ""
    const locationName = typeof location?.name === "string" ? location.name.trim() : ""
    return squareLocationReady(location, merchantId) && sellerName && locationName && sellerName.length <= 255 && locationName.length <= 255
      ? [{ id: location.id, sellerName, locationName }] : []
  })
}

/** Trust only the environment-specific Square short-link origin and its payment path. */
export function squareHostedUrl(config: SquareConfig, value: unknown) {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value)
    const origin = config.mode === "sandbox" ? "https://sandbox.square.link" : "https://square.link"
    return url.origin === origin && !url.username && !url.password && /^\/u\/[a-zA-Z0-9_-]+$/.test(url.pathname)
      && !url.search && !url.hash ? url.toString() : null
  } catch {
    return null
  }
}
