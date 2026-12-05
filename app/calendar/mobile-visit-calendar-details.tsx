"use client"

import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { MOBILE_VISIT_LABEL, mobileVisitAddressLabel, type MobileVisitAddress } from "@/lib/mobile-practice-visits"

export type CalendarMobileVisit = { address: MobileVisitAddress; timezone: string; startsAt: string; endsAt: string }

function MobileVisitTimes({ visit }: { visit: CalendarMobileVisit }) {
  const format = new Intl.DateTimeFormat(undefined, {
    timeZone: visit.timezone, month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  })
  return <>
    <p className="text-sm">Arrival {format.format(new Date(visit.startsAt))}</p>
    <p className="text-sm">Finish {format.format(new Date(visit.endsAt))}</p>
  </>
}

export function MobileVisitCalendarSummary({ visit }: { visit: CalendarMobileVisit }) {
  return <section className="space-y-1">
    <h3 className="font-medium">{MOBILE_VISIT_LABEL}</h3>
    <p className="text-sm">{mobileVisitAddressLabel(visit.address)}</p>
    <MobileVisitTimes visit={visit} />
  </section>
}

export function MobileVisitCalendarDetails({ visit }: { visit: CalendarMobileVisit }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="truncate text-left underline underline-offset-2 focus-visible:outline-2"
          onClick={(event) => event.stopPropagation()}>
          {MOBILE_VISIT_LABEL}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{MOBILE_VISIT_LABEL}</DialogTitle>
        <DialogDescription>{mobileVisitAddressLabel(visit.address)}</DialogDescription>
        <MobileVisitTimes visit={visit} />
      </DialogContent>
    </Dialog>
  )
}
