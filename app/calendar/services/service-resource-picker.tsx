"use client"

import { useId, useState } from "react"
import { resourceNameKey } from "@/lib/calendar-resource-name"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Resource = { id: string; name: string; active: boolean }

/** Native checkboxes keep same-name resources individually selectable by identity. */
export function ServiceResourcePicker({ resources, selectedIds }: { resources: Resource[]; selectedIds: string[] }) {
  const searchId = useId()
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(selectedIds)
  const [newNames, setNewNames] = useState<string[]>([])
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
      <p className="text-xs text-muted-foreground">Every selected resource must be available. New resources are created when the service is saved.</p>
      <div className="max-h-40 space-y-2 overflow-y-auto">
        {available.map((resource) => {
          const sameName = byName.get(resourceNameKey(resource.name)) ?? []
          return (
            <label key={resource.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(resource.id)}
                disabled={!resource.active && !selectedIds.includes(resource.id)}
                onChange={(event) => setSelected(event.target.checked
                  ? [...selected, resource.id]
                  : selected.filter((id) => id !== resource.id))}
              />
              {resource.name}{sameName.length > 1 ? ` (entry ${sameName.indexOf(resource) + 1})` : ""}{!resource.active ? " (inactive)" : ""}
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
      {selectedIds.filter((id) => !selected.includes(id)).map((id) => (
        <input key={id} type="hidden" name="removeRequiredResourceId" value={id} />
      ))}
    </fieldset>
  )
}
