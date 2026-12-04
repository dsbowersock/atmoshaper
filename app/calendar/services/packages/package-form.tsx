"use client"

import { useActionState } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveConcurrentPackage } from "./actions"

type Choice = { id: string; label: string }
type Package = { leadId: string; name: string; companionIds: string[]; editorVersion: string }
const selectClass = "w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm"

export function ConcurrentPackageForm({ practiceId, leadChoices, services, existing }: {
  practiceId: string; leadChoices: Choice[]; services: Choice[]; existing?: Package
}) {
  const [state, action, pending] = useActionState(saveConcurrentPackage, {})
  return <AppSurface title={existing ? "Edit concurrent package" : "Publish a concurrent package"}
    description="Choose primary services that different providers can deliver to one client at the same time.">
    <form action={action} className="grid max-w-xl gap-3">
      <input type="hidden" name="practiceId" value={practiceId} />
      <input type="hidden" name="editorVersion" value={existing?.editorVersion ?? ""} />
      <label className="grid gap-1 text-sm">
        Package name
        <Input name="packageName" required maxLength={100} defaultValue={existing?.name} />
      </label>
      {existing ? <input type="hidden" name="leadVariantId" value={existing.leadId} /> : <label className="grid gap-1 text-sm">
        Lead service
        <select name="leadVariantId" className={selectClass} required defaultValue="">
          <option value="">Choose a lead service</option>
          {leadChoices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>}
      {[0, 1, 2].map((index) => (
        <label className="grid gap-1 text-sm" key={index}>
          {index === 0 ? "Second service" : index === 1 ? "Third service (optional)" : "Fourth service (optional)"}
          <select name="companionVariantId" className={selectClass} required={index === 0}
            defaultValue={existing?.companionIds[index] ?? ""}>
            <option value="">Choose a service</option>
            {services.filter(({ id }) => id !== existing?.leadId).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} type="submit">Publish package</Button>
        {existing && <Button disabled={pending} formNoValidate type="submit" name="intent" value="withdraw" variant="outline">
          Withdraw package
        </Button>}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.saved && <p role="status" className="text-sm">{state.saved}</p>}
    </form>
  </AppSurface>
}
