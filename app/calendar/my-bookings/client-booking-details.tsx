"use client"

import { BookingCreditCancellationTerms, BookingCreditReceiptSummary } from "@/app/book/booking-credit-choice"
import { useActionState, useState, useTransition } from "react"
import { FixedLocationDetails } from "@/app/book/fixed-location-details"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { AppSurface } from "@/components/ui/app-surface"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { AppointmentCalendarButton } from "@/app/book/appointment-calendar-button"
import { AppointmentNoticeFields } from "@/app/book/appointment-notice-fields"
import { mobileVisitAddressLabel } from "@/lib/mobile-practice-visits"
import { appointmentProgressLabel } from "@/lib/appointment-progress"
import { submitAppointmentNoticePreferences, submitClientBookingAction, submitClientBookingCheckIn } from "./actions"
import { clientBookingDate, clientBookingStatus } from "./display"
import { ItineraryChangeForm } from "./itinerary-change-form"

export function ClientBookingDetails({ booking, appointmentId, token }: {
  booking: ClientBookingModel
  appointmentId?: string
  token?: string
}) {
  const [update, setUpdate] = useState<{ baseRevision: string; model?: ClientBookingModel; message: string }>()
  // Use action data while the incoming booking still represents the revision before the action.
  const sameBaseRevision = update?.baseRevision === booking.revision
  const updatedModel = sameBaseRevision ? update.model : undefined
  const model = updatedModel ?? booking
  const message = sameBaseRevision || update?.model?.revision === booking.revision ? update?.message : ""
  const [cancellationRevision, setCancellationRevision] = useState<string>()
  const showCancellation = model.canCancel && cancellationRevision === model.revision
  const [itineraryTarget, setItineraryTarget] = useState<string>()
  // A save can change the revision for every appointment in this itinerary.
  const [savingItinerary, setSavingItinerary] = useState(false)
  const [pending, startTransition] = useTransition()
  const date = (value: string) => clientBookingDate(value, model.timeZone)
  const reschedule = appointmentId ?? (token ? "guest" : "")
  const rescheduleHref = model.reschedulePath && reschedule
    ? `${model.reschedulePath}?reschedule=${encodeURIComponent(reschedule)}${token ? `#${token}` : ""}` : null
  const calendarAccess = token ? { access: "guest" as const, credential: token }
    : appointmentId ? { access: "account" as const, credential: appointmentId } : null

  function submit(action: "confirm" | "cancel") {
    if (action === "cancel" && !showCancellation) return
    const baseRevision = booking.revision
    setUpdate((current) => current?.message ? { ...current, message: "" } : current)
    startTransition(async () => {
      try {
        const result = await submitClientBookingAction({ appointmentId, token, action, revision: model.revision })
        setCancellationRevision(undefined)
        const message = result?.changed
          ? action === "cancel" ? "Your booking was cancelled." : "Your confirmation was saved."
          : result?.model ? "This booking has changed or the action deadline has passed. Review the current details."
            : "This booking action is unavailable. Reopen your booking to try again."
        setUpdate({ baseRevision, model: result?.model ?? updatedModel, message })
      } catch {
        setUpdate({ baseRevision, model: updatedModel, message: "This booking action could not be completed. Try again." })
      }
    })
  }

  function checkIn(targetAppointmentId: string) {
    const baseRevision = booking.revision
    setUpdate((current) => current?.message ? { ...current, message: "" } : current)
    startTransition(async () => {
      try {
        const result = await submitClientBookingCheckIn({ appointmentId, token, targetAppointmentId, revision: model.revision })
        setUpdate({ baseRevision, model: result?.model ?? updatedModel, message: result?.checkedIn
          ? "Your check-in was recorded." : "Check-in is unavailable. Review your appointment details or contact the practice." })
      } catch {
        setUpdate({ baseRevision, model: updatedModel, message: "Check-in could not be completed. Try again." })
      }
    })
  }

  return (
    <AppSurface title={model.practiceName} description={model.fixedLocation ? undefined : model.location}>
      {model.attendeeName && !model.couplesBooking && <p className="text-sm">For {model.attendeeName}</p>}
      {model.couplesBooking && <p className="font-medium">Couples visit</p>}
      {model.successiveVisit && <p className="font-medium">Multi-service visit</p>}
      {model.concurrentPackage && <p className="font-medium">{model.concurrentPackage}</p>}
      {model.credit && <BookingCreditReceiptSummary credit={model.credit} remainderPaid={model.hasPayment} />}
      {model.fixedLocation && <FixedLocationDetails location={model.fixedLocation} />}
      {model.mobileVisitAddress && <p className="text-sm">{mobileVisitAddressLabel(model.mobileVisitAddress)}</p>}
      <ul className="space-y-3">
        {model.appointments.map((item) => (
          <li key={item.id}>
            <p className="font-medium">{item.name}{item.variant ? ` · ${item.variant}` : ""}</p>
            {model.couplesBooking && <p className="text-sm">{item.attendeeName ? `For ${item.attendeeName}` : "Your appointment"}</p>}
            <p className="text-sm">{item.progress && item.progress.state !== "SCHEDULED"
              ? appointmentProgressLabel(item.progress.state) : clientBookingStatus(item.status)}</p>
            {item.couplesUpdated && <p className="text-sm">The practice updated this appointment.</p>}
            <p className="text-sm">Arrival {date(item.startsAt)}</p>
            <p className="text-sm">Finish {date(item.endsAt)}</p>
            {item.canAddToCalendar && calendarAccess && (
              <AppointmentCalendarButton appointmentId={item.id} {...calendarAccess} />
            )}
            {item.priceCents !== null && item.currency && (
              <p className="text-sm">{new Intl.NumberFormat(undefined, { style: "currency", currency: item.currency }).format(item.priceCents / 100)}</p>
            )}
            {item.progress?.canCheckIn && <Button className="mt-2" disabled={pending}
              onClick={() => checkIn(item.id)}>Check in</Button>}
            {item.cancellationPolicy && <p className="mt-1 whitespace-pre-line text-sm">{item.cancellationPolicy}</p>}
            {model.canChangeItinerary && appointmentId && !token && (
              itineraryTarget === item.id ? <ItineraryChangeForm
                key={model.revision} appointmentId={appointmentId} revision={model.revision} target={item}
                onClose={() => setItineraryTarget(undefined)}
                onSavingChange={setSavingItinerary}
                onChange={(next) => {
                  setItineraryTarget((current) => current === item.id ? undefined : current)
                  setUpdate({ baseRevision: booking.revision, model: next, message: "Your itinerary was updated." })
                }} />
                : <Button type="button" className="mt-2" variant="outline" disabled={savingItinerary} onClick={() => setItineraryTarget(item.id)}>
                  Change {item.name}</Button>
            )}
          </li>
        ))}
      </ul>
      <div className="space-y-1 text-sm">
        {model.confirmed ? <p>{model.attendeeName ? "Attendance has been confirmed." : "You confirmed you’ll attend."}</p> : <p>Confirm attendance before {date(model.confirmBy)}.</p>}
        <p>Online cancellation deadline {date(model.cancelBy)}.</p>
        {model.cardNoticeHours !== null && <p>The accepted card policy requires {model.cardNoticeHours} hours of notice to avoid a late cancellation fee.</p>}
        {model.hasPayment && <p>Contact the practice about refunds for this booking.</p>}
        {model.contactForMove && <p>Contact the practice to move this booking.</p>}
        {(model.contactPractice || (!model.canCancel && model.appointments.some(({ status }) => status === "REQUESTED" || status === "CONFIRMED")))
          && <p>Contact the practice if you need to change this booking.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {model.canConfirm && <Button disabled={pending} onClick={() => submit("confirm")}>Confirm attendance</Button>}
        {model.canCancel && !showCancellation && <Button variant="outline" disabled={pending} onClick={() => setCancellationRevision(model.revision)}>Cancel booking</Button>}
        {rescheduleHref && <Button asChild variant="outline"><a href={rescheduleHref}>Reschedule booking</a></Button>}
        {model.rebookHref && <Button asChild><Link href={model.rebookHref}>Book again</Link></Button>}
      </div>
      {showCancellation && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm">Cancel this booking and release its scheduled time?</p>
          {model.credit?.cancellationPolicy && model.credit.giftState !== "RESERVED" &&
            <BookingCreditCancellationTerms policy={model.credit.cancellationPolicy} />}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={() => setCancellationRevision(undefined)}>Keep booking</Button>
            <Button variant="destructive" disabled={pending} onClick={() => submit("cancel")}>Yes, cancel booking</Button>
          </div>
        </div>
      )}
      <p role="status" className="text-sm">{message}</p>
      {model.appointmentNotices && <BookingNoticePreferences
        settings={model.appointmentNotices} appointmentId={appointmentId} token={token} />}
    </AppSurface>
  )
}

function BookingNoticePreferences({ settings, appointmentId, token }: {
  settings: NonNullable<ClientBookingModel["appointmentNotices"]>
  appointmentId?: string
  token?: string
}) {
  const [message, savePreferences, pending] = useActionState(async (_previous: string, data: FormData) => {
    try {
      return await submitAppointmentNoticePreferences({ appointmentId, token }, data)
        ? "Your message preferences were saved."
        : "These message preferences could not be saved. Check your selection and try again."
    } catch {
      return "The request to save your message preferences did not finish. Try again."
    }
  }, "")

  return (
    <form action={savePreferences} className="space-y-3 border-t pt-3">
      <AppointmentNoticeFields initial={settings.choice} smsEnabled={settings.smsEnabled} />
      <Button disabled={pending} type="submit" variant="outline">Save message preferences</Button>
      <p role="status" className="text-sm">{message}</p>
    </form>
  )
}
