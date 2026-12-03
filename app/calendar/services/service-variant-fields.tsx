"use client"

import { createContext, useContext, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { appInsetClassName, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_SERVICE_VARIANTS, readServiceVariantSubmission, SERVICE_VARIANT_TIMING_FIELDS } from "@/lib/service-variant-editor"

type SavedVariant = NonNullable<ReturnType<typeof readServiceVariantSubmission>["variants"][number]>
type VariantErrors = Record<string, string | undefined>
const FormErrors = createContext<VariantErrors>({})

/** Runs save validation without resetting any uncontrolled fields in the service editor. */
export function ServiceEditorForm({ action, children }: { action: (data: FormData) => Promise<void>; children: ReactNode }) {
  const [errors, setErrors] = useState<VariantErrors>({})

  function validateVariants(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget
    const submission = readServiceVariantSubmission(new FormData(form))
    setErrors(submission.errors)
    const firstField = Object.keys(submission.errors)[0]
    if (!firstField) return

    event.preventDefault()
    requestAnimationFrame(() => {
      const target = form.elements.namedItem(firstField) ?? form.querySelector("[data-variant-errors]")
      if (target instanceof HTMLElement) target.focus()
    })
  }

  return (
    <FormErrors.Provider value={errors}>
      <form action={action} onSubmit={validateVariants} className="grid gap-4">
        {children}
      </form>
    </FormErrors.Provider>
  )
}

export function ServiceVariantFields({ variants }: { variants: SavedVariant[] }) {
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
          <VariantFields key={index} variant={variant} index={index} position={position}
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

function VariantFields({ variant, index, position, onRemove }: {
  variant: SavedVariant | null
  index: number
  position: number
  onRemove?: () => void
}) {
  const [currency, setCurrency] = useState(variant?.currency ?? "USD")
  const timingValues = [
    variant?.durationMinutes ?? (index === 0 ? 60 : null),
    variant?.processingMinutes ?? 0,
    variant?.bufferBeforeMinutes ?? 0,
    variant?.bufferAfterMinutes ?? 0,
  ]
  return (
    <fieldset className={`${appInsetClassName} min-w-0 space-y-4 p-3`}>
      <legend className="px-1 text-sm font-semibold">Variant {position + 1}</legend>
      {variant?.id ? <input type="hidden" name={`variantId${index}`} value={variant.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <VariantInput id={`variantName${index}`} label="Variant name" defaultValue={variant?.name ?? (index === 0 ? "Default" : "")} placeholder="60 minutes" />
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
                <VariantInput id={`variant${key}Hours${index}`} label="Hours" inputMode="numeric" defaultValue={value === null ? "" : Math.floor(value / 60)} aria-describedby={helpId} />
                <VariantInput id={`variant${key}Minutes${index}`} label="Minutes" inputMode="numeric" defaultValue={value === null ? "" : value % 60} aria-describedby={helpId} />
              </div>
            </fieldset>
          )
        })}
      </div>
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
