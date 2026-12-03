"use client"

import { useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export type ServiceCategoryChoice = { id: string; parentId: string | null; name: string }
type Selection =
  | { kind: "keep" | "clear" }
  | { kind: "select"; id: string }
  | { kind: "create"; name: string; parentId: string | null }

/** Keeps typing separate from selection so only an explicit choice affects save. */
export function ServiceCategoryPicker({ choices, currentId, currentLabel }: {
  choices: ServiceCategoryChoice[]
  currentId?: string | null
  currentLabel?: string | null
}) {
  const searchId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState("")
  const [showChoices, setShowChoices] = useState(false)
  const [selection, setSelection] = useState<Selection>({ kind: "keep" })
  const byId = new Map(choices.map((choice) => [choice.id, choice]))
  const selected = selection.kind === "select"
    ? byId.get(selection.id)
    : selection.kind === "keep" && currentId ? byId.get(currentId) : undefined
  const parent = selected?.parentId ? byId.get(selected.parentId) : selected
  const label = (choice: ServiceCategoryChoice) => {
    const parent = choice.parentId ? byId.get(choice.parentId) : undefined
    return parent ? `${parent.name} / ${choice.name}` : choice.name
  }
  const newName = query.trim()
  const search = newName.toLowerCase()
  const results = choices.filter((choice) => label(choice).toLowerCase().includes(search))
  const selectionLabel = selection.kind === "create"
    ? `${selection.parentId ? `${byId.get(selection.parentId)?.name} / ` : ""}${selection.name}`
    : selected ? label(selected) : selection.kind === "keep" ? currentLabel : null

  function choose(next: Selection) {
    searchInput.current?.focus()
    setSelection(next)
    setQuery("")
    setShowChoices(false)
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="categorySelection" value={JSON.stringify(selection)} />
      <Label htmlFor={searchId}>Category (optional)</Label>
      <Input
        ref={searchInput}
        id={searchId}
        type="search"
        value={query}
        placeholder="Search categories or subcategories"
        onFocus={() => setShowChoices(true)}
        onChange={(event) => {
          setQuery(event.target.value)
          setShowChoices(true)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault()
          if (event.key === "Escape") setShowChoices(false)
        }}
      />
      <p className="text-sm text-muted-foreground" role="status">
        {selectionLabel || "Uncategorized"}{selection.kind === "create" ? " (applies on save)" : ""}
      </p>
      {showChoices && (
        <>
          {results.length > 0 && (
            <ul aria-label="Category suggestions" className="max-h-44 overflow-y-auto rounded-md border p-1">
              {results.map((choice) => (
                <li key={choice.id}>
                  <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => choose({ kind: "select", id: choice.id })}>
                    {label(choice)}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {newName && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={() => choose({ kind: "create", name: newName, parentId: null })}>
                Create category “{newName}”
              </Button>
              {parent && (
                <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={() => choose({ kind: "create", name: newName, parentId: parent.id })}>
                  Create “{newName}” under {parent.name}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {selectionLabel && (
        <Button type="button" size="sm" variant="ghost" onClick={() => choose({ kind: "clear" })}>
          Clear category
        </Button>
      )}
    </div>
  )
}
