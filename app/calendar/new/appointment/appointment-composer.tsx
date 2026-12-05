"use client"

import { startTransition, useActionState, useMemo, useState, type FormEvent } from "react"
import { AlertTriangle, Plus, X } from "lucide-react"
import { createAppointmentFormAction } from "@/app/calendar/actions"
import type { AppointmentActionState } from "@/app/calendar/actions/types"
import { appInsetClassName, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { MAX_APPOINTMENT_OCCURRENCES } from "@/lib/appointment-series-schedule"
import { AppointmentSeriesPreview } from "./appointment-series-preview"
import { Textarea } from "@/components/ui/textarea"

type TherapistOption = {
  id: string
  label: string
}

type ClientOption = {
  id: string
  label: string
  email: string | null
  phone: string | null
}

type ServiceOption = {
  id: string
  serviceName: string
  variantName: string
  label: string
  durationMinutes: number
  processingMinutes: number
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  priceCents: number | null
  currency: string
  resourceNames: string[]
  eligibleProviderIds: string[]
  offerProviderIds: string[]
}

function providerCanBook(therapistId: string, service: ServiceOption) {
  return isServiceProviderEligible(therapistId, service.eligibleProviderIds, service.offerProviderIds)
}

const NEW_CLIENT_VALUE = "__new_client__"
const INITIAL_ACTION_STATE: AppointmentActionState = { status: "idle", message: "" }

function formatMoney(cents: number | null, currency: string) {
  if (cents == null) return "No price"
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100)
}

function localHour(value: string) {
  const match = /T(\d{2}):/.exec(value)
  return match ? Number(match[1]) : null
}

export function AppointmentComposer({
  practiceId,
  therapists,
  clients,
  services,
  defaultStartsAt = "",
  practiceTimezone,
  canCreateUnassigned,
  locations,
  walkIn,
}: {
  practiceId: string
  therapists: TherapistOption[]
  clients: ClientOption[]
  services: ServiceOption[]
  defaultStartsAt?: string
  practiceTimezone: string
  canCreateUnassigned: boolean
  locations: { id: string; name: string; timezone: string }[]
  walkIn?: { id: string; clientName: string; fixedLocationId: string | null }
}) {
  const [therapistId, setTherapistId] = useState(therapists[0]?.id ?? "")
  const [clientId, setClientId] = useState(clients[0]?.id ?? NEW_CLIENT_VALUE)
  const [locationId, setLocationId] = useState(walkIn ? walkIn.fixedLocationId ?? "" : canCreateUnassigned ? "" : locations[0]?.id ?? "")
  const timezone = locations.find(({ id }) => id === locationId)?.timezone ?? practiceTimezone
  const [startsAt, setStartsAt] = useState(timezone === practiceTimezone ? defaultStartsAt : "")
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() => {
    const defaultService = services.find((service) => providerCanBook(therapistId, service))
    return defaultService ? [defaultService.id] : []
  })
  const [repeat, setRepeat] = useState("")
  const [count, setCount] = useState("4")
  const [draftVersion, setDraftVersion] = useState(0)
  const [clientDraft, setClientDraft] = useState({ name: "", email: "", phone: "" })
  const [notes, setNotes] = useState("")
  const creatingClient = clientId === NEW_CLIENT_VALUE
  const selectedClient = creatingClient ? null : clients.find((client) => client.id === clientId)
  const selectedServices = services.filter((service) => selectedServiceIds.includes(service.id))
  const outsideCommonHours = useMemo(() => {
    const hour = localHour(startsAt)
    return hour != null && (hour < 8 || hour >= 19)
  }, [startsAt])
  const totalMinutes = selectedServices.reduce((sum, service) => (
    sum + service.durationMinutes + service.processingMinutes + service.bufferBeforeMinutes + service.bufferAfterMinutes
  ), 0)
  const pricedServices = selectedServices.filter((service) => service.priceCents != null)
  const totalPriceCents = pricedServices.length > 0 ? pricedServices.reduce((sum, service) => sum + Number(service.priceCents), 0) : null
  const currency = selectedServices[0]?.currency ?? "USD"
  const overrideKey = `${therapistId}|${locationId}|${startsAt}|${selectedServiceIds.join(",")}`
  const [actionState, formAction, isPending] = useActionState(createAppointmentFormAction, INITIAL_ACTION_STATE)
  const seriesKey = JSON.stringify([overrideKey, clientId, repeat, count, draftVersion])
  const preview = actionState.overrideKey === seriesKey ? actionState.preview : undefined
  const outsideAvailabilityReady = !walkIn && !repeat && actionState.status === "outside-availability" && actionState.overrideKey === overrideKey

  function submitSeries(event: FormEvent<HTMLFormElement>) {
    if (!repeat) return
    // Preview and stale-save responses keep the exact form staff reviewed. React's
    // automatic form reset can reset native selects even when their state is controlled.
    event.preventDefault()
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter)
    startTransition(() => formAction(data))
  }

  function toggleService(serviceId: string) {
    setSelectedServiceIds((current) => {
      if (current.includes(serviceId)) {
        return current.length === 1 ? current : current.filter((id) => id !== serviceId)
      }
      return [...current, serviceId]
    })
  }

  return (
    <form action={formAction} onSubmit={submitSeries} className="grid gap-4 xl:grid-cols-[1.4fr_0.8fr]" onChange={(event) => {
      if (event.target instanceof HTMLInputElement && event.target.name === "appointmentOccurrence") return
      setDraftVersion((version) => version + 1)
    }}>
      <input type="hidden" name="practiceId" value={practiceId} />
      {walkIn && <input type="hidden" name="walkInId" value={walkIn.id} />}
      <input type="hidden" name="overrideKey" value={overrideKey} />
      {repeat && <input type="hidden" name="seriesKey" value={seriesKey} />}
      <input type="hidden" name="allowOutsideAvailability" value={outsideAvailabilityReady ? "true" : "false"} />
      {/* The retry uses the selected venue even if the form action resets the native select. */}
      <input type="hidden" name="fixedLocationId" value={locationId} />
      <div className="space-y-4">
        <Card className={appSurfaceClassName}>
          <CardHeader>
            <CardTitle>Appointment details</CardTitle>
            <CardDescription>Service selections set appointment duration, buffers, price display, and required resources.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="appointment-therapist">Therapist</Label>
                <Select name="therapistId" value={therapistId} onValueChange={(id) => {
                  setTherapistId(id)
                  setSelectedServiceIds((selected) => selected.filter((serviceId) =>
                    services.some((service) => service.id === serviceId && providerCanBook(id, service))))
                }}>
                  <SelectTrigger id="appointment-therapist"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {therapists.map((therapist) => (
                      <SelectItem key={therapist.id} value={therapist.id}>{therapist.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!walkIn && <div className="space-y-2">
                <Label>Customer</Label>
                <Select name="practiceClientId" value={clientId} onValueChange={setClientId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NEW_CLIENT_VALUE}>Create new client</SelectItem>
                    {clients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>{client.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>}
            </div>
            {!walkIn && creatingClient ? (
              <div className="grid gap-4 rounded-md border border-border/70 bg-background/60 p-3 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="newClientName">New client name</Label>
                  <Input id="newClientName" name="newClientName" placeholder="Client name" value={clientDraft.name} onChange={(event) => setClientDraft({ ...clientDraft, name: event.currentTarget.value })} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newClientEmail">Email</Label>
                  <Input id="newClientEmail" name="newClientEmail" type="email" placeholder="client@example.com" value={clientDraft.email} onChange={(event) => setClientDraft({ ...clientDraft, email: event.currentTarget.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newClientPhone">Phone</Label>
                  <Input id="newClientPhone" name="newClientPhone" type="tel" placeholder="Optional" value={clientDraft.phone} onChange={(event) => setClientDraft({ ...clientDraft, phone: event.currentTarget.value })} />
                </div>
              </div>
            ) : null}
            <div className="space-y-3">
              <Label>Services</Label>
              <div className="grid gap-2">
                {services.map((service) => {
                  const selected = selectedServiceIds.includes(service.id)
                  const eligible = providerCanBook(therapistId, service)
                  return (
                    <button
                      key={service.id}
                      type="button"
                      disabled={!eligible}
                      onClick={() => toggleService(service.id)}
                      className={`rounded-md border p-3 text-left transition ${selected ? "border-brand-orange bg-primary/10" : "border-border/80 bg-background/70"} ${eligible ? "hover:border-brand-orange/70" : "cursor-not-allowed opacity-50"}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{service.serviceName} - {service.variantName}</p>
                          <p className="text-sm text-muted-foreground">
                            {service.durationMinutes} min work · {service.processingMinutes + service.bufferBeforeMinutes + service.bufferAfterMinutes} min processing/buffer
                          </p>
                          {service.resourceNames.length > 0 ? (
                            <p className="text-xs text-muted-foreground">Resources: {service.resourceNames.join(", ")}</p>
                          ) : null}
                        </div>
                        <span className="text-sm text-muted-foreground">{formatMoney(service.priceCents, service.currency)}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
              {selectedServiceIds.map((id) => <input key={id} type="hidden" name="serviceVariantIds" value={id} />)}
            </div>
            {walkIn ? <div className="space-y-1">
              <p className="text-sm font-medium">Appointment location</p>
              <p className="text-sm text-muted-foreground">
                {locations.find(({ id }) => id === locationId)?.name ?? "Without a fixed location"} · {timezone}
              </p>
            </div> : locations.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="fixed-location">Appointment location</Label>
                <select id="fixed-location" value={locationId} className="block w-full rounded-md border bg-background p-2"
                  onChange={(event) => {
                    const nextId = event.currentTarget.value
                    const nextTimezone = locations.find(({ id }) => id === nextId)?.timezone ?? practiceTimezone
                    if (timezone !== nextTimezone) setStartsAt("")
                    setLocationId(nextId)
                  }}>
                  {canCreateUnassigned && <option value="">Without a fixed location</option>}
                  {locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
                <p className="text-sm text-muted-foreground">Enter the appointment time in {timezone}.</p>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="startsAt">Date and time</Label>
                <Input id="startsAt" name="startsAt" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.currentTarget.value)} required />
              </div>
              <div className="space-y-2">
                <Label>Block preview</Label>
                <div className={`${appInsetClassName} px-3 py-2 text-sm`}>
                  {totalMinutes || 0} minutes · {formatMoney(totalPriceCents, currency)}
                </div>
              </div>
            </div>
            {!walkIn && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="appointment-repeat">Repeat appointment</Label>
                  <select id="appointment-repeat" name="appointmentRepeat" value={repeat}
                    className="block w-full rounded-md border bg-background p-2"
                    onChange={(event) => setRepeat(event.currentTarget.value)}>
                    <option value="">Does not repeat</option>
                    <option value="weekly">Weekly</option>
                    <option value="every-other-week">Every other week</option>
                  </select>
                </div>
                {repeat && <div className="space-y-2">
                  <Label htmlFor="appointment-count">Number of appointments</Label>
                  <Input id="appointment-count" name="appointmentCount" type="number" min={2} max={MAX_APPOINTMENT_OCCURRENCES}
                    value={count} onChange={(event) => setCount(event.currentTarget.value)} required />
                </div>}
                {repeat && <p className="text-sm text-muted-foreground md:col-span-2">
                  Enter the client’s start time. Preparation, processing, and cleanup are reserved separately.
                </p>}
              </div>
            )}
            {outsideCommonHours && !repeat ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-500" />
                <span>This time is outside common working hours. Provider availability and conflicts are checked when you save.</span>
              </div>
            ) : null}
            {outsideAvailabilityReady ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-500" />
                <span>{actionState.message} Submit again to create this manual appointment anyway.</span>
              </div>
            ) : null}
            {actionState.status === "error" ? (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4" />
                <span>{actionState.message}</span>
              </div>
            ) : null}
            {!walkIn && <div className="space-y-2">
              <Label htmlFor="notes">Operational notes</Label>
              <Textarea id="notes" name="notes" placeholder="Room setup, arrival instructions, or other non-clinical scheduling notes."
                value={notes} onChange={(event) => setNotes(event.currentTarget.value)} />
            </div>}
          </CardContent>
        </Card>
        {repeat ? (
          <>
            <Button type="submit" name="seriesIntent" value="preview" disabled={isPending}>
              Preview series
            </Button>
            {preview && <AppointmentSeriesPreview key={preview.token} preview={preview} isPending={isPending} />}
          </>
        ) : (
          <Button type="submit" className="bg-primary hover:bg-brand-orange-glow" disabled={isPending}>
            <Plus className="mr-2 h-4 w-4" />
            {walkIn ? "Book walk-in" : outsideAvailabilityReady ? "Create outside availability" : "Create appointment"}
          </Button>
        )}
      </div>

      <Card className={`${appSurfaceClassName} h-fit`}>
        <CardHeader>
          <CardTitle>{walkIn?.clientName ?? selectedClient?.label ?? "New client"}</CardTitle>
          <CardDescription>{walkIn ? "Walk-in arrival" : "Customer details are scheduling context only."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {selectedClient ? (
            <div className="space-y-1 text-sm text-muted-foreground">
              <p>{selectedClient.email ?? "No email on file"}</p>
              <p>{selectedClient.phone ?? "No phone on file"}</p>
            </div>
          ) : null}
          <div className="space-y-2">
            <p className="text-sm font-medium">Selected services</p>
            {selectedServices.map((service) => (
              <div key={service.id} className={`${appInsetClassName} flex items-start justify-between gap-3 p-3 text-sm`}>
                <div>
                  <p>{service.serviceName}</p>
                  <p className="text-muted-foreground">{service.variantName}</p>
                </div>
                <button type="button" onClick={() => toggleService(service.id)} aria-label={`Remove ${service.label}`}>
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
