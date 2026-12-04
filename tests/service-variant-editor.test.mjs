import assert from "node:assert/strict"
import { test } from "node:test"
import { readServiceVariantSubmission } from "../lib/service-variant-editor.js"

function submit(rows) {
  const form = new FormData()
  for (const [index, row] of rows.entries()) {
    for (const [field, value] of Object.entries(row)) {
      for (const entry of Array.isArray(value) ? value : [value]) form.append(`variant${field}${index}`, String(entry))
    }
  }
  return readServiceVariantSubmission(form)
}

test("a service edit accepts all added variants and preserves the saved variant ID and price semantics", () => {
  const result = submit([
    { Id: "variant-30", Name: "30 minutes", DurationMinutes: 30, Price: 0, BufferAfterMinutes: 45 },
    { Name: "60 minutes", DurationHours: 1, Price: "85.75", ProcessingMinutes: 10, Currency: "cad", Providers: ["provider-b", "provider-b"] },
    { Name: "90 minutes", DurationHours: 1, DurationMinutes: 30, Hidden: "on", Inactive: "on", BufferBeforeMinutes: 15 },
  ])

  assert.deepEqual(result.errors, {})
  assert.deepEqual(result.variants, [
    { id: "variant-30", name: "30 minutes", durationMinutes: 30, processingMinutes: 0, bufferBeforeMinutes: 0, bufferAfterMinutes: 45, priceCents: 0, currency: "USD", active: true, clientVisible: true, sortOrder: 0, eligibleProviderIds: [] },
    { id: null, name: "60 minutes", durationMinutes: 60, processingMinutes: 10, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, priceCents: 8575, currency: "CAD", active: true, clientVisible: true, sortOrder: 1, eligibleProviderIds: ["provider-b"] },
    { id: null, name: "90 minutes", durationMinutes: 90, processingMinutes: 0, bufferBeforeMinutes: 15, bufferAfterMinutes: 0, priceCents: null, currency: "USD", active: false, clientVisible: false, sortOrder: 2, eligibleProviderIds: [] },
  ])
})

test("the service submission rejects a partial row beside its missing field without writing any variants", () => {
  const result = submit([
    { Name: "30 minutes", DurationMinutes: 30 },
    { DurationHours: 1, Price: 0 },
  ])

  assert.deepEqual(result.variants, [])
  assert.deepEqual(result.errors, { variantName1: "Enter a variant name." })
})

test("the same save contract accepts 30 complete rows and explicitly rejects 31", () => {
  const rows = Array.from({ length: 31 }, (_, index) => ({ Name: `Variant ${index + 1}`, DurationHours: 1 }))
  const thirty = submit(rows.slice(0, 30))
  assert.equal(thirty.variants.length, 30)
  assert.deepEqual(thirty.errors, {})
  assert.equal(thirty.variants[29].name, "Variant 30")

  const thirtyOne = submit(rows)
  assert.deepEqual(thirtyOne.variants, [])
  assert.deepEqual(thirtyOne.errors, { variants: "Save up to 30 variants per service." })
})

test("an unrelated edit can retain a saved reservation longer than 24 hours", () => {
  const result = submit([{ Id: "existing-long-service", Name: "Updated name", DurationHours: 24, BufferBeforeMinutes: 1 }])
  assert.deepEqual(result.errors, {})
  assert.equal(result.variants[0].durationMinutes, 1440)
  assert.equal(result.variants[0].bufferBeforeMinutes, 1)
})
