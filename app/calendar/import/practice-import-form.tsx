"use client"

import { useState, useSyncExternalStore, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  MAX_PRACTICE_IMPORT_BYTES,
  PRACTICE_IMPORT_COLUMNS,
  parsePracticeImportCsv,
  readPracticeImportRow,
  type PracticeImportKind,
  type PracticeImportRow,
} from "@/lib/practice-import-input"
import { applyPracticeImport, previewPracticeImport } from "./actions"

type PreviewRow = {
  line: number
  status: "invalid" | "duplicate" | "ready"
  message: string
  display?: { name: string; details: string }
}

const rowLabels = { ready: "Ready", duplicate: "Duplicate", invalid: "Invalid" }
const recordNames = { clients: "client", services: "service variant" }
const subscribeHydration = () => () => {}

function describeRow(kind: PracticeImportKind, row: PracticeImportRow) {
  const parsed = readPracticeImportRow(kind, row)
  if (!("record" in parsed)) return undefined
  const { record } = parsed
  if (record.kind === "clients") {
    return { name: record.name, details: [record.email, record.phone].filter(Boolean).join(" · ") }
  }

  const price = record.priceCents === null ? "Price unspecified" : `${(record.priceCents / 100).toFixed(2)} ${record.currency}`
  return {
    name: `${record.serviceName} · ${record.variantName}`,
    details: `${record.durationMinutes} min service · ${record.processingMinutes} min processing · ${record.bufferBeforeMinutes}/${record.bufferAfterMinutes} min before/after · ${price}`,
  }
}

export function PracticeImportForm({ practiceId }: { practiceId: string }) {
  // A file chosen before hydration may never reach the React change handler.
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false)
  const [kind, setKind] = useState<PracticeImportKind>("clients")
  const [file, setFile] = useState<File>()
  const [pending, startTransition] = useTransition()
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; ready: PracticeImportRow[]; token: string | null }>()
  const [error, setError] = useState("")
  const [receipt, setReceipt] = useState("")

  function requestPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return
    setError("")
    setReceipt("")
    setPreview(undefined)
    startTransition(async () => {
      try {
        if (file.size > MAX_PRACTICE_IMPORT_BYTES) {
          setError("Choose a CSV file under 96 KB.")
          return
        }
        const parsed = parsePracticeImportCsv(kind, await file.text())
        if (parsed.error) {
          setError(parsed.error)
          return
        }

        const invalid = parsed.invalid.map((row) => ({ ...row, status: "invalid" as const }))
        if (!parsed.rows.length) {
          setPreview({ rows: invalid, ready: [], token: null })
          return
        }
        const response = await previewPracticeImport(practiceId, kind, parsed.rows)
        if (response.status === "error") {
          setError(response.message)
          return
        }
        const displays = new Map(parsed.rows.map((row) => [row.line, describeRow(kind, row)]))
        const previewRows = response.rows.map((row) => ({ ...row, display: displays.get(row.line) }))
        const readyLines = new Set(previewRows.filter((row) => row.status === "ready").map((row) => row.line))
        setPreview({
          rows: [...previewRows, ...invalid].sort((a, b) => a.line - b.line),
          ready: parsed.rows.filter((row) => readyLines.has(row.line)),
          token: response.token,
        })
      } catch {
        setError("The file could not be previewed. Try again.")
      }
    })
  }

  function applyReview() {
    if (!preview?.token) return
    const { ready, token } = preview
    setError("")
    startTransition(async () => {
      try {
        const response = await applyPracticeImport(practiceId, kind, ready, token)
        if (response.status === "error") {
          setError(response.message)
          setPreview({ ...preview, token: null })
          return
        }
        setPreview(undefined)
        setReceipt(`Imported ${response.count} ${recordNames[kind]}${response.count === 1 ? "" : "s"}.`)
      } catch {
        setError("The import result could not be confirmed. Try applying this review again.")
      }
    })
  }

  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(PRACTICE_IMPORT_COLUMNS[kind].join(",") + "\n")}`

  return (
    <div className="space-y-4">
      <form onSubmit={requestPreview} className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Use scheduling data only. Keep clinical records and notes in local-first documentation.
        </p>
        <div className="max-w-md space-y-1">
          <Label htmlFor="practice-import-kind">Record type</Label>
          <select
            id="practice-import-kind"
            value={kind}
            disabled={!hydrated || pending}
            onChange={(event) => {
              setKind(event.currentTarget.value === "services" ? "services" : "clients")
              setFile(undefined)
              setError("")
              setReceipt("")
              setPreview(undefined)
            }}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="clients">Clients</option>
            <option value="services">Service variants</option>
          </select>
        </div>
        {kind === "services" ? (
          <p className="text-sm text-muted-foreground">Imported variants start inactive. Activate them and assign any required resources in Services.</p>
        ) : null}
        <Button asChild variant="outline" size="sm">
          <a href={template} download={`practice-${kind}.csv`}>Download {recordNames[kind]} CSV template</a>
        </Button>
        <div className="max-w-md space-y-1">
          <Label htmlFor="practice-import-file">CSV file</Label>
          <Input
            key={kind}
            id="practice-import-file"
            type="file"
            accept=".csv,text/csv"
            disabled={!hydrated || pending}
            aria-describedby="practice-import-help"
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0])
              setError("")
              setReceipt("")
              setPreview(undefined)
            }}
          />
          <p id="practice-import-help" className="text-sm text-muted-foreground">Up to 100 rows per file.</p>
        </div>
        <Button type="submit" disabled={!file || pending}>Preview import</Button>
      </form>
      {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
      {pending ? <p role="status" className="text-sm">Working on the import…</p> : null}
      {receipt ? <p role="status" className="text-sm font-medium">{receipt}</p> : null}
      {preview ? (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table aria-label="Import preview" className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="p-2">CSV row</th>
                  <th scope="col" className="p-2">Record</th>
                  <th scope="col" className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.line} className="border-b border-border align-top">
                    <th scope="row" className="p-2 font-normal">{row.line}</th>
                    <td className="break-words p-2">
                      {row.display ? (
                        <>
                          <div className="font-medium">{row.display.name}</div>
                          <div className="text-muted-foreground">{row.display.details}</div>
                        </>
                      ) : "—"}
                    </td>
                    <td className="p-2">
                      <div className="font-medium">{rowLabels[row.status]}</div>
                      <div className="text-muted-foreground">{row.message}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.token ? (
            <Button type="button" onClick={applyReview} disabled={pending}>Import ready rows</Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
