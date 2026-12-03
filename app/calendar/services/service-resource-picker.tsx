"use client"

import { useId, useState } from "react"
import { resourceNameKey } from "@/lib/calendar-resource-name"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Resource = { id: string; name: string; active: boolean }
type Assignment = "all" | "some" | "none"

/** Keep partial legacy assignments until the operator explicitly applies or removes them. */
export function ServiceResourcePicker({ resources, selectedIds, partialIds }: {
  resources: Resource[]
  selectedIds: string[]
  partialIds: string[]
}) {
  const searchId = useId()
  const [query, setQuery] = useState("")
  const [assignments, setAssignments] = useState<Record<string, Assignment>>({})
  const [newNames, setNewNames] = useState<string[]>([])
  const selected = resources.filter(({ id }) => assignments[id] === "all"
    || (!assignments[id] && selectedIds.includes(id))).map(({ id }) => id)
  const removed = [...selectedIds, ...partialIds].filter((id) => assignments[id] === "none")
  const queryKey = resourceNameKey(query)
  const available = resources.filter(({ name }) => resourceNameKey(name).includes(queryKey))
  const byName = new Map<string, Resource[]>()
  for (const resource of resources) {
    const key = resourceNameKey(resource.name)
    byName.set(key, [...(byName.get(key) ?? []), resource])
  }
  const matches = byName.has(queryKey)
    || newNames.some((name) => resourceNameKey(name) === queryKey)

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Required resources</legend>
      <Label htmlFor={searchId}>Search resources</Label>
      <Input
        id={searchId}
        value={query}
        maxLength={120}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault() }}
      />
      <p className="text-xs text-muted-foreground">Checked resources are required for every variant. New resources are created when the service is saved.</p>
      <div className="max-h-40 space-y-2 overflow-y-auto">
        {available.map((resource) => {
          const sameName = byName.get(resourceNameKey(resource.name)) ?? []
          const label = resource.name
            + (sameName.length > 1 ? ` (entry ${sameName.indexOf(resource) + 1})` : "")
            + (!resource.active ? " (inactive)" : "")
          if (partialIds.includes(resource.id)) {
            return (
              <label key={resource.id} className="flex flex-wrap items-center gap-2 text-sm">
                {label}
                <select
                  className="rounded-md border border-input bg-background px-2 py-1"
                  value={assignments[resource.id] ?? "some"}
                  onChange={(event) => {
                    const assignment = event.target.value as Assignment
                    setAssignments((current) => ({ ...current, [resource.id]: assignment }))
                  }}
                >
                  <option value="some">Required for some variants</option>
                  <option value="all" disabled={!resource.active}>Apply to all variants</option>
                  <option value="none">Remove from all variants</option>
                </select>
              </label>
            )
          }
          return (
            <label key={resource.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(resource.id)}
                disabled={!resource.active && !selectedIds.includes(resource.id)}
                onChange={(event) => {
                  const assignment = event.target.checked ? "all" : "none"
                  setAssignments((current) => ({ ...current, [resource.id]: assignment }))
                }}
              />
              {label}
            </label>
          )
        })}
      </div>
      {queryKey && !matches ? (
        <Button type="button" variant="outline" onClick={() => {
          setNewNames([...newNames, query.trim()])
          setQuery("")
        }}>Create resource “{query.trim()}”</Button>
      ) : null}
      {newNames.map((name) => (
        <div key={name} className="flex items-center gap-2 text-sm">
          <input type="hidden" name="newRequiredResourceName" value={name} />
          <span>{name} (new)</span>
          <Button type="button" variant="ghost" aria-label={`Remove new resource ${name}`} onClick={() => setNewNames(newNames.filter((value) => value !== name))}>Remove</Button>
        </div>
      ))}
      {selected.map((id) => <input key={id} type="hidden" name="requiredResourceId" value={id} />)}
      {selected.filter((id) => !selectedIds.includes(id)).map((id) => (
        <input key={id} type="hidden" name="addRequiredResourceId" value={id} />
      ))}
      {removed.map((id) => (
        <input key={id} type="hidden" name="removeRequiredResourceId" value={id} />
      ))}
    </fieldset>
  )
}
