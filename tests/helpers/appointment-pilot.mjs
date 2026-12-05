import * as bookingCreditCancellation from "../../lib/practice-payments/booking-credit-cancellation.ts"
import * as bookingCreditTerms from "../../lib/practice-payments/booking-credit-terms.ts"
import * as bookingCardReserve from "../../lib/practice-payments/booking-card-reserve.js"
import * as paymentDomain from "../../lib/practice-payments/domain.js"
import * as appointmentMerchantOwnership from "../../lib/practice-appointment-ownership.ts"
import * as bookingPrepayment from "../../lib/practice-payments/booking-prepayment.js"
import * as appointmentNoticePreferences from "../../lib/appointment-notice-preferences.ts"
import * as publicServiceEntry from "../../lib/public-service-entry.js"
import { readFileSync } from "node:fs"
import { createCompiledModuleLoader } from "./compiled-module.mjs"

const pilotPath = "lib/practice-payments/pilot-access.ts"
const load = createCompiledModuleLoader(import.meta.url)

export function loadAppointmentPilotAccess() {
  return load(readFileSync(new URL(`../../${pilotPath}`, import.meta.url), "utf8"), pilotPath, { "server-only": {} })
}

const cancellationWritePath = "lib/practice-payments/booking-credit-cancellation-write.ts"
const cancellationWrite = load(readFileSync(new URL(`../../${cancellationWritePath}`, import.meta.url), "utf8"), cancellationWritePath, {
  "server-only": {}, "./booking-credit-cancellation": bookingCreditCancellation,
})

const bookingCreditPath = "lib/practice-payments/booking-credits.ts"
const squarePolicyPath = "lib/practice-payments/square-booking-policy.ts"
const squareBookingPolicy = load(readFileSync(new URL(`../../${squarePolicyPath}`, import.meta.url), "utf8"), squarePolicyPath, {
  "server-only": {}, "./booking-prepayment": bookingPrepayment, "./booking-card-reserve": bookingCardReserve, "./domain": paymentDomain,
})
const bookingCredits = load(readFileSync(new URL(`../../${bookingCreditPath}`, import.meta.url), "utf8"), bookingCreditPath, {
  "server-only": {}, "@/lib/prisma": {}, "@/lib/practice-appointment-ownership": appointmentMerchantOwnership,
  "./booking-credit-terms": bookingCreditTerms, "./booking-credit-cancellation": bookingCreditCancellation, "./square-booking-policy": squareBookingPolicy,
})

/** Execute the actual server gate when a test replaces a module's database or provider adapters. */
export function createAppointmentPilotModuleLoader(parentUrl) {
  const loadModule = createCompiledModuleLoader(parentUrl)
  const pilotAccess = loadAppointmentPilotAccess()
  return (source, fileName, dependencies) => loadModule(source, fileName, {
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/lib/practice-payments/booking-credits": bookingCredits,
    "@/lib/practice-payments/booking-credit-cancellation": bookingCreditCancellation,
    "@/lib/practice-payments/booking-credit-cancellation-write": cancellationWrite,
    "./booking-credits": bookingCredits,
    "@/app/book/booking-credit-choice": {},
    "@/lib/practice-payments/booking-prepayment.js": bookingPrepayment,
    "@/lib/appointment-notice-preferences": appointmentNoticePreferences,
    "@/lib/public-service-entry": publicServiceEntry,
    "@/lib/booking-waitlist-sms": { acceptsWaitlistSmsNumber: () => false, hasWaitlistSmsDelivery: () => false },
    "@/lib/booking-waitlist-mail": { dispatchWaitlistCancellationReleases: async () => {} },
    ...dependencies,
  })
}

export async function withAppointmentPilot({ practiceId, ownerId, buyerId }, run) {
  const settings = {
    ATMO_APPOINTMENT_PILOT_WORKSPACE_ID: practiceId,
    ATMO_APPOINTMENT_PILOT_OWNER_USER_ID: ownerId,
    ATMO_APPOINTMENT_PILOT_BUYER_USER_ID: buyerId,
  }
  const previous = Object.keys(settings).map((key) => [key, process.env[key]])
  try {
    for (const [key, value] of Object.entries(settings)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    return await run()
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}
