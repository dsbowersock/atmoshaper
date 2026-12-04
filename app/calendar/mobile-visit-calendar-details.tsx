"use client"

import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { MOBILE_VISIT_LABEL, mobileVisitAddressLabel, type MobileVisitAddress } from "@/lib/mobile-practice-visits"

export function MobileVisitCalendarDetails({ visit }: {
  visit: { address: MobileVisitAddress; timezone: string; startsAt: string; endsAt: string }
}) {
  const format = new Intl.DateTimeFormat(undefined, {
    timeZone: visit.timezone, month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  })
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
        <p className="text-sm">Arrival {format.format(new Date(visit.startsAt))}</p>
        <p className="text-sm">Finish {format.format(new Date(visit.endsAt))}</p>
      </DialogContent>
    </Dialog>
  )
}
