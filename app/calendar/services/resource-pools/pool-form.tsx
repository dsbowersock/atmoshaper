"use client"

import { useActionState } from "react"
import { saveResourcePool } from "../../actions/resource-pools"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ResourcePoolForm({ practiceId, resources, pool }: {
  practiceId: string
  resources: { id: string; name: string; active: boolean }[]
  pool?: { id: string; name: string; members: { resourceId: string }[] }
}) {
  const [status, action, pending] = useActionState(saveResourcePool, {})
  const formId = pool?.id ?? "new-pool"
  const selected = new Set(pool?.members.map(({ resourceId }) => resourceId))
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="practiceId" value={practiceId} />
      {pool && <input type="hidden" name="poolId" value={pool.id} />}
      <div className="space-y-1">
        <Label htmlFor={`${formId}-name`}>Pool name</Label>
        <Input id={`${formId}-name`} name="name" defaultValue={pool?.name} required maxLength={120} />
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Pool members</legend>
        {resources.filter(({ id, active }) => active || selected.has(id)).map(({ id, name, active }) => (
          <label key={id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="memberId" value={id} defaultChecked={active && selected.has(id)} disabled={!active} />
            {name}{!active && " (inactive)"}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor={`${formId}-new-member`}>Add resource by name (optional)</Label>
        <Input id={`${formId}-new-member`} name="newMemberName" maxLength={120} />
      </div>
      {status.error && <p role="alert" className="text-sm text-destructive">{status.error}</p>}
      {status.saved && <p role="status" className="text-sm">Resource pool saved.</p>}
      <Button type="submit" disabled={pending}>{pool ? "Save pool" : "Create pool"}</Button>
    </form>
  )
}
