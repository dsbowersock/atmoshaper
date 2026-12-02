"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { canStartAppointmentPilotPayment } from "@/lib/practice-payments/pilot-access"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { squareProviderId } from "@/lib/practice-payments/square-appointment-contract"
import { setSquareLocation, startSquareOAuth } from "@/lib/practice-payments/square-appointment-merchant"
import { openSquareAppointmentCheckout, refreshSquareAppointmentStatus } from "@/lib/practice-payments/square-appointment-service"
import { checkSquareBookingCard, saveSquareBookingCard } from "@/lib/practice-payments/booking-card-square"
import { changeSquareReception } from "@/lib/practice-payments/square-reception-settings"
import { revalidateCalendarRoutes } from "./revalidation"
import { SQUARE_PAYMENT_PATH, SQUARE_RECEPTION_PATH, SQUARE_SETUP_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"

function field(form: FormData, name: string, max = 120) {
  const value = form.get(name)
  return typeof value === "string" && value.length <= max ? value : ""
}

function setupHref(practiceId: string, status: string) {
  return calendarPracticeHref(SQUARE_SETUP_PATH, practiceId, { status })
}

/** Authorize the signed-in owner for the requested practice before sending them to Square. */
export async function connectAppointmentSquare(form: FormData) {
  const practiceId = field(form, "practiceId")
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const url = config?.enabled && practiceId && userId && await startSquareOAuth(config, practiceId, userId, field(form, "cardReserve") === "yes").catch(() => null)
  redirect(url || setupHref(practiceId, "unavailable"))
}

export async function confirmAppointmentSquareLocation(form: FormData) {
  const practiceId = field(form, "practiceId")
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const id = field(form, "locationId", 191)
  const sellerName = field(form, "sellerName", 255)
  const locationName = field(form, "locationName", 255)
  const saved = config?.enabled && practiceId && userId && squareProviderId(id) && sellerName && locationName
    && await setSquareLocation(config, practiceId, userId, { id, sellerName, locationName }).catch(() => false)
  redirect(setupHref(practiceId, saved ? "location-confirmed" : "unavailable"))
}

export async function manageSquareReception(form: FormData) {
  const practiceId = field(form, "practiceId")
  const merchantPracticeId = field(form, "merchantPracticeId") || practiceId
  const membershipId = field(form, "membershipId")
  const operation = field(form, "operation")
  const offer = field(form, "offer")
  const actorId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const clearRoute = operation === "clear-default" || operation === "reset"
  const saved = (config?.enabled || clearRoute) && practiceId && actorId
    && canStartAppointmentPilotPayment("owner", actorId, practiceId, merchantPracticeId) && await changeSquareReception(config, {
    practiceId, merchantPracticeId, membershipId, operation, offer, actorId,
  }).catch(() => false)
  if (saved && (clearRoute || operation === "default" || operation === "accept")) revalidateCalendarRoutes()
  if (clearRoute && field(form, "returnTo") === "booking") {
    redirect(calendarPracticeHref("/calendar/booking", practiceId, { payment: saved ? "square-route-cleared" : "square-route-unavailable" }))
  }
  const path = ["default", "clear-default", "enable", "disable"].includes(operation) ? SQUARE_SETUP_PATH : SQUARE_RECEPTION_PATH
  redirect(calendarPracticeHref(path, practiceId, { status: saved ? "settings-saved" : "settings-unavailable" }))
}

/** Recheck the signed-in buyer or scoped reception actor and the reviewed price on dispatch. */
export async function beginSquareAppointmentPayment(form: FormData) {
  const appointmentId = field(form, "appointmentId")
  const practiceId = field(form, "practiceId") || undefined
  const merchantRef = field(form, "merchantRef")
  const sellerName = field(form, "sellerName", 255)
  const locationName = field(form, "locationName", 255)
  const amountCents = Number(field(form, "amountCents"))
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const url = config?.enabled && userId && appointmentId && merchantRef && sellerName && locationName
    && Number.isSafeInteger(amountCents) && amountCents > 0 && await openSquareAppointmentCheckout(config, { userId, practiceId },
      appointmentId, { merchantRef, sellerName, locationName, amountCents }).catch(() => null)
  if (url) redirect(url)
  const params = new URLSearchParams({ appointment: appointmentId, status: "checkout-unavailable" })
  if (practiceId) params.set("practice", practiceId)
  redirect(SQUARE_PAYMENT_PATH + "?" + params)
}


/** Accept the explicit signed-in buyer decision and Square's single-use card token. */
export async function saveSquareBookingCardAction(formData: FormData) {
  const appointmentId = field(formData, "appointmentId")
  const termsKey = field(formData, "termsKey", 2048)
  const sellerKey = field(formData, "sellerKey")
  const nonce = field(formData, "nonce", 16_384)
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const saved = config?.enabled && config.cardReserveEnabled && userId && appointmentId && termsKey && sellerKey
    && field(formData, "consent") === "yes" && /^cnon:[a-zA-Z0-9_-]+$/.test(nonce)
    && await saveSquareBookingCard(config, userId, appointmentId, { termsKey, sellerKey }, nonce).then(() => true, () => false)
  const params = new URLSearchParams({ appointment: appointmentId })
  if (!saved) {
    params.set("card", "1")
    params.set("status", "card-unavailable")
  }
  redirect(SQUARE_PAYMENT_PATH + "?" + params)
}

/** Check a lost card setup response without dispatching a new card or charge. */
export async function checkSquareBookingCardAction(formData: FormData) {
  const appointmentId = field(formData, "appointmentId")
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  const params = new URLSearchParams({ appointment: appointmentId })
  if (!config || !userId || !appointmentId) redirect(SQUARE_PAYMENT_PATH)
  await checkSquareBookingCard(config, userId, appointmentId).catch(() => params.set("status", "card-unavailable"))
  redirect(SQUARE_PAYMENT_PATH + "?" + params)
}

/** Reconcile the original checkout only for a currently authorized buyer or reception actor. */
export async function checkSquareAppointmentStatus(form: FormData) {
  const appointmentId = field(form, "appointmentId")
  const practiceId = field(form, "practiceId") || undefined
  const userId = (await getCurrentSession())?.user?.id
  const config = squareConfig()
  if (!config || !userId || !appointmentId) redirect(SQUARE_PAYMENT_PATH)
  const params = new URLSearchParams({ appointment: appointmentId })
  if (practiceId) params.set("practice", practiceId)
  await refreshSquareAppointmentStatus(config, { userId, practiceId }, appointmentId)
    .catch(() => { params.set("status", "check-unavailable") })
  redirect(SQUARE_PAYMENT_PATH + "?" + params)
}
