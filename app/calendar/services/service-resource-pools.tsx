"use client"

import { useState } from "react"
import Link from "next/link"

type Assignment = "none" | "some" | "all"

export function ServiceResourcePools({ practiceId, pools, assignedCounts, variantCount }: {
  practiceId: string
  pools: { id: string; name: string }[]
  assignedCounts: Record<string, number>
  variantCount: number
}) {
  const [overrides, setOverrides] = useState<Record<string, Assignment>>({})
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Required resource pools</legend>
      <p className="text-xs text-muted-foreground">Each booking reserves one available item from each selected pool.</p>
      <Link className="text-sm underline" href={`/calendar/services/resource-pools?practice=${encodeURIComponent(practiceId)}`}>Manage resource pools</Link>
      {pools.map(({ id, name }) => {
        const count = assignedCounts[id] ?? 0
        const original = count === 0 ? "none" : count === variantCount ? "all" : "some"
        const assignment = overrides[id] ?? original
        const change = (value: Assignment) => setOverrides((current) => ({ ...current, [id]: value }))
        return (
          <div key={id} className="space-y-1">
            <label className="flex flex-wrap items-center gap-2 text-sm">
              {original === "some" ? (
                <>
                  {name}
                  <select className="rounded-md border border-input bg-background px-2 py-1"
                    value={assignment} onChange={(event) => change(event.target.value as Assignment)}>
                    <option value="some">Required for some variants</option>
                    <option value="all">Apply to all variants</option>
                    <option value="none">Remove from all variants</option>
                  </select>
                </>
              ) : <><input type="checkbox" checked={assignment === "all"} onChange={(event) => change(event.target.checked ? "all" : "none")} />{name}</>}
            </label>
            {assignment === "all" && <input type="hidden" name="requiredPoolId" value={id} />}
            {assignment === "all" && original !== "all" && <input type="hidden" name="addRequiredPoolId" value={id} />}
            {assignment === "none" && original !== "none" && <input type="hidden" name="removeRequiredPoolId" value={id} />}
          </div>
        )
      })}
    </fieldset>
  )
}
