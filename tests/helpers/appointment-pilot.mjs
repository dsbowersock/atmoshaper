import * as bookingPrepayment from "../../lib/practice-payments/booking-prepayment.js"
import * as appointmentNoticePreferences from "../../lib/appointment-notice-preferences.ts"
import { readFileSync } from "node:fs"
import { createCompiledModuleLoader } from "./compiled-module.mjs"

const pilotPath = "lib/practice-payments/pilot-access.ts"
const load = createCompiledModuleLoader(import.meta.url)

export function loadAppointmentPilotAccess() {
  return load(readFileSync(new URL(`../../${pilotPath}`, import.meta.url), "utf8"), pilotPath, { "server-only": {} })
}

/** Execute the actual server gate when a test replaces a module's database or provider adapters. */
export function createAppointmentPilotModuleLoader(parentUrl) {
  const loadModule = createCompiledModuleLoader(parentUrl)
  const pilotAccess = loadAppointmentPilotAccess()
  return (source, fileName, dependencies) => loadModule(source, fileName, {
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/lib/practice-payments/booking-prepayment.js": bookingPrepayment,
    "@/lib/appointment-notice-preferences": appointmentNoticePreferences,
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
