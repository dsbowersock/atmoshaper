"use server"

import { unstable_rethrow } from "next/navigation"

import { processAppointmentSeries } from "./actions/appointment-series"
import {
  saveBookingPolicy,
  saveProviderBookingPolicy,
  saveProviderCapacityRules,
  savePublicBookingUrl,
} from "./actions/booking"
import {
  convertWaitlistEntry,
  joinBookingWaitlist,
  requestBookingSequence,
} from "./actions/public-booking"
import type { PublicBookingActionState } from "./actions/public-booking-state"
import { saveCalendarPreferences } from "./actions/preferences"
import {
  createAppointment,
  createAppointmentForm,
  createCalendarBlock,
  createClass,
  type CreateClassState,
  createPersonalEvent,
  createReminder,
  requestAppointment,
  updateAppointmentRequestStatus,
} from "./actions/events"
import type { AppointmentActionState } from "./actions/types"
import {
  createService,
  updateService,
} from "./actions/services"
import {
  createAvailabilityOverride,
  createAvailabilityRule,
  createAvailabilitySchedule,
  createPractice,
} from "./actions/setup"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import { rescheduleCalendarEvent } from "./actions/reschedule"
import { cancelPersonalEvent } from "./actions/cancel-personal"

/** Cancel owned personal blocked time while retaining its audit/history records. */
export async function cancelPersonalEventAction(formData: FormData) {
  return cancelPersonalEvent(formData)
}

export type BookingPolicySaveResult = {
  status: "idle" | "saved" | "error"
  refreshed: boolean
}

/** Publishes the confirmation only after the authorized policy write completes. */
export async function saveBookingPolicyAction(previous: BookingPolicySaveResult, formData: FormData): Promise<BookingPolicySaveResult> {
  const refreshed = previous?.refreshed === true
  try {
    await saveBookingPolicy(formData)
    return { status: "saved", refreshed: !refreshed }
  } catch (error) {
    unstable_rethrow(error)
    return { status: "error", refreshed }
  }
}

export async function savePublicBookingUrlAction(formData: FormData) {
  return savePublicBookingUrl(formData)
}

export async function saveProviderBookingPolicyAction(formData: FormData) {
  return saveProviderBookingPolicy(formData)
}

export async function saveProviderCapacityRulesAction(formData: FormData) {
  return saveProviderCapacityRules(formData)
}

export async function requestBookingSequenceAction(
  previousState: PublicBookingActionState,
  formData: FormData,
): Promise<PublicBookingActionState> {
  return requestBookingSequence(previousState, formData)
}

export async function joinBookingWaitlistAction(
  previousState: PublicBookingActionState,
  formData: FormData,
): Promise<PublicBookingActionState> {
  return joinBookingWaitlist(previousState, formData)
}

export async function convertWaitlistEntryAction(formData: FormData) {
  return convertWaitlistEntry(formData)
}

export async function saveCalendarPreferencesAction(input: Record<string, unknown>) {
  return saveCalendarPreferences(input)
}

export async function createAvailabilityScheduleAction(formData: FormData) {
  return createAvailabilitySchedule(formData)
}

export async function createAvailabilityOverrideAction(formData: FormData) {
  return createAvailabilityOverride(formData)
}

export async function rescheduleCalendarEventAction(input: FormData | Record<string, unknown>) {
  return rescheduleCalendarEvent(input)
}

export async function createPracticeAction(formData: FormData) {
  return createPractice(formData)
}

/** Finishes the signed-in owner's workspace, professional profile and payment setup together. */
export async function completePracticeSetupAction(formData: FormData) {
  return createPractice(formData, { independentSetup: true })
}

export async function createAvailabilityRuleAction(formData: FormData) {
  return createAvailabilityRule(formData)
}

function reportServiceSaveError(error: unknown) {
  if (error instanceof ServiceCatalogSaveError) return { error: error.message }
  throw error
}

export async function createServiceAction(formData: FormData) {
  return createService(formData).catch(reportServiceSaveError)
}

export async function updateServiceAction(formData: FormData) {
  return updateService(formData).catch(reportServiceSaveError)
}
export async function createAppointmentAction(formData: FormData) {
  return createAppointment(formData)
}

export async function createAppointmentFormAction(
  previousState: AppointmentActionState,
  formData: FormData,
): Promise<AppointmentActionState> {
  if (formData.get("seriesIntent") || formData.get("appointmentRepeat")) return processAppointmentSeries(formData)
  return createAppointmentForm(previousState, formData)
}

export async function createPersonalEventAction(formData: FormData) {
  return createPersonalEvent(formData)
}

export async function createCalendarBlockAction(formData: FormData) {
  return createCalendarBlock(formData)
}

export async function createClassAction(previousState: CreateClassState, formData: FormData) {
  return createClass(previousState, formData)
}

export async function createReminderAction(formData: FormData) {
  return createReminder(formData)
}

export async function requestAppointmentAction(formData: FormData) {
  return requestAppointment(formData)
}

export async function updateAppointmentRequestStatusAction(formData: FormData) {
  return updateAppointmentRequestStatus(formData)
}
