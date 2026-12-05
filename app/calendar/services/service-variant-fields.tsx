"use client"

import { unstable_rethrow } from "next/navigation"
import { createContext, useContext, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react"
import { appInsetClassName, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { serviceVariantBookableMinutes } from "@/lib/service-catalog"
import { MAX_SERVICE_VARIANTS, readServiceVariantSubmission, SERVICE_VARIANT_TIMING_FIELDS } from "@/lib/service-variant-editor"

type SavedVariant = NonNullable<ReturnType<typeof readServiceVariantSubmission>["variants"][number]>
type VariantErrors = Record<string, string | undefined>
const FormErrors = createContext<VariantErrors>({})

/** Runs save validation without resetting any uncontrolled fields in the service editor. */
export function ServiceEditorForm({ action, children }: { action: (data: FormData) => Promise<{ error: string } | void>; children: ReactNode }) {
  const [errors, setErrors] = useState<VariantErrors>({})
  const [saveError, setSaveError] = useState("")
  const [pending, startTransition] = useTransition()

  function submitService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const submission = readServiceVariantSubmission(data)
    setSaveError("")
    setErrors(submission.errors)
    const firstField = Object.keys(submission.errors)[0]
    if (firstField) {
      requestAnimationFrame(() => {
        const target = form.elements.namedItem(firstField) ?? form.querySelector("[data-variant-errors]")
        if (target instanceof HTMLElement) target.focus()
      })
      return
    }

    // Submit outside React's form reset so a returned error keeps the draft.
    startTransition(async () => {
      try {
        const result = await action(data)
        if (result?.error) setSaveError(result.error)
      } catch (error) {
        unstable_rethrow(error)
        setSaveError("The service could not be saved. Check your connection and try again.")
      }
    })
  }

  return (
    <FormErrors.Provider value={errors}>
      <form onSubmit={submitService} aria-busy={pending} className="grid gap-4">
        {saveError && <p className="text-sm text-destructive" role="alert">{saveError}</p>}
        {children}
      </form>
    </FormErrors.Provider>
  )
}

type Provider = { id: string; label: string }

export function ServiceVariantFields({ variants, providers }: { variants: SavedVariant[]; providers: Provider[] }) {
  const { variants: listError } = useContext(FormErrors)
  const [rows, setRows] = useState<{ variant: SavedVariant | null; index: number }[]>(() => variants.length
    ? variants.map((variant, index) => ({ variant, index }))
    : [{ variant: null, index: 0 }])
  const nextIndex = useRef(rows.length)
  const addButton = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef<number | "add" | null>(null)

  // Move focus as the row changes commit, before users can edit another field.
  useLayoutEffect(() => {
    const target = pendingFocus.current
    pendingFocus.current = null
    if (target === "add") addButton.current?.focus()
    else if (target !== null) document.getElementById(`variantName${target}`)?.focus()
  }, [rows])

  function addVariant() {
    if (rows.length >= MAX_SERVICE_VARIANTS) return
    const index = nextIndex.current++
    pendingFocus.current = index
    setRows((previous) => [...previous, { variant: null, index }])
  }

  function removeVariant(index: number) {
    pendingFocus.current = "add"
    setRows((previous) => previous.filter((row) => row.index !== index))
  }

  return (
    <Card className={appSurfaceClassName}>
      <CardHeader>
        <CardTitle>Variants</CardTitle>
        <CardDescription>Every added variant is saved with the service. Up to {MAX_SERVICE_VARIANTS} variants per service.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows.map(({ variant, index }, position) => (
          <VariantFields key={index} variant={variant} index={index} position={position} providers={providers}
            onRemove={!variant && rows.length > 1 ? () => removeVariant(index) : undefined}
          />
        ))}
        {listError ? <p className="text-sm text-destructive" data-variant-errors role="alert" tabIndex={-1}>{listError}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button ref={addButton} type="button" variant="outline" onClick={addVariant} disabled={rows.length >= MAX_SERVICE_VARIANTS}>
            Add variant
          </Button>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {rows.length} of {MAX_SERVICE_VARIANTS} variants{rows.length >= MAX_SERVICE_VARIANTS ? " · Limit reached" : ""}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function VariantFields({ variant, index, position, providers, onRemove }: {
  variant: SavedVariant | null
  index: number
  position: number
  providers: Provider[]
  onRemove?: () => void
}) {
  // Keep a departed provider checked until staff deliberately change this offer.
  const formerProviders = variant?.eligibleProviderIds.filter((id) => !providers.some((provider) => provider.id === id)) ?? []
  const offerProviders = [...providers, ...formerProviders.map((id) => ({ id, label: "Former provider" }))]
  const [currency, setCurrency] = useState(variant?.currency ?? "USD")
  const [timingValues, setTimingValues] = useState(() => [
    variant?.durationMinutes ?? (index === 0 ? 60 : null),
    variant?.processingMinutes ?? 0,
    variant?.bufferBeforeMinutes ?? 0,
    variant?.bufferAfterMinutes ?? 0,
  ].map((minutes) => ({
    hours: minutes === null ? "" : String(Math.floor(minutes / 60)),
    minutes: minutes === null ? "" : String(minutes % 60),
  })))
  function changeTiming(timingIndex: number, part: "hours" | "minutes", value: string) {
    setTimingValues((current) => current.map((timing, index) => index === timingIndex
      ? { ...timing, [part]: value }
      : timing))
  }

  const [durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes] = timingValues.map(({ hours, minutes }) => {
    if (!/^\d*$/.test(hours.trim()) || !/^\d*$/.test(minutes.trim()) || Number(minutes) > 59) return NaN
    return Number(hours) * 60 + Number(minutes)
  })
  const hasPreview = durationMinutes > 0 && [durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes].every((minutes) => minutes <= 2_147_483_647)
  const occupiedMinutes = serviceVariantBookableMinutes({ durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes })
  return (
    <fieldset className={`${appInsetClassName} min-w-0 space-y-4 p-3`}>
      <legend className="px-1 text-sm font-semibold">Variant {position + 1}</legend>
      {variant?.id ? <input type="hidden" name={`variantId${index}`} value={variant.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <VariantInput id={`variantName${index}`} label="Variant name" defaultValue={variant?.name ?? (index === 0 ? "Default" : "")} placeholder="60 minutes" aria-required="true" />
        <VariantInput id={`variantPrice${index}`} label={`Price (${currency.trim().toUpperCase() || "USD"})`} defaultValue={variant?.priceCents == null ? "" : String(variant.priceCents / 100)} inputMode="decimal" />
        <VariantInput id={`variantCurrency${index}`} label="Currency code" value={currency} onChange={(event) => setCurrency(event.target.value)} maxLength={3} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {SERVICE_VARIANT_TIMING_FIELDS.map(({ key, label, help }, timingIndex) => {
          const value = timingValues[timingIndex]
          const helpId = `variant${key}Help${index}`
          return (
            <fieldset key={key} className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">{label}</legend>
              <p id={helpId} className="text-sm text-muted-foreground">{help}</p>
              <div className="grid grid-cols-2 gap-2">
                <VariantInput id={`variant${key}Hours${index}`} label="Hours" inputMode="numeric" value={value.hours} onChange={(event) => changeTiming(timingIndex, "hours", event.target.value)} aria-describedby={helpId} />
                <VariantInput id={`variant${key}Minutes${index}`} label="Minutes" inputMode="numeric" value={value.minutes} onChange={(event) => changeTiming(timingIndex, "minutes", event.target.value)} aria-describedby={helpId} />
              </div>
            </fieldset>
          )
        })}
      </div>
      <dl className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">Client appointment</dt>
          <dd>{hasPreview ? timingLabel(durationMinutes) : "Enter valid timing to preview."}</dd>
        </div>
        <div>
          <dt className="font-medium">Calendar occupancy</dt>
          <dd>{hasPreview ? timingLabel(occupiedMinutes) : "Enter valid timing to preview."}</dd>
          {hasPreview && (bufferBeforeMinutes > 0 || occupiedMinutes > durationMinutes) ? (
            <dd className="text-muted-foreground">
              {timingLabel(bufferBeforeMinutes)} before arrival · {timingLabel(processingMinutes + bufferAfterMinutes)} after finish
            </dd>
          ) : null}
        </div>
      </dl>
      {offerProviders.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">Providers for this variant</legend>
          <p className="text-xs text-muted-foreground">Leave unchecked to use the service’s eligible providers.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {offerProviders.map(({ id, label }) => (
              <label className="flex items-center gap-2 text-sm" key={id}>
                <Checkbox name={`variantProviders${index}`} value={id} defaultChecked={variant?.eligibleProviderIds.includes(id)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox name={`variantHidden${index}`} defaultChecked={variant ? !variant.clientVisible : false} />
          <span>Hide from client booking</span>
        </label>
        {variant ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name={`variantInactive${index}`} defaultChecked={!variant.active} />
            <span>Inactive variant</span>
          </label>
        ) : null}
        {onRemove ? <Button type="button" variant="outline" onClick={onRemove} aria-label={`Remove variant ${position + 1}`}>Remove variant</Button> : null}
      </div>
    </fieldset>
  )
}

function timingLabel(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return [hours ? `${hours} hr` : "", remainder || !hours ? `${remainder} min` : ""].filter(Boolean).join(" ")
}

function VariantInput({ id, label, ...props }: React.ComponentProps<typeof Input> & { id: string; label: string }) {
  const error = useContext(FormErrors)[id]
  const describedBy = [props["aria-describedby"], error ? `${id}Error` : undefined].filter(Boolean).join(" ")
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input {...props} id={id} name={id} aria-invalid={Boolean(error)} aria-describedby={describedBy || undefined} />
      {error ? <p id={`${id}Error`} className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
