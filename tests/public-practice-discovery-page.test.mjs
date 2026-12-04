import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { safeErrorCode } from "../lib/safe-error-code.js"
import { createCompiledModuleLoader, createElement, elementText } from "./helpers/compiled-module.mjs"

test("public discovery reports only a sanitized read failure and keeps the unavailable page", async (t) => {
  const source = await readFile(new URL("../app/find-a-practice/page.tsx", import.meta.url), "utf8")
  const component = (props) => createElement("div", props)
  const search = "synthetic private filter"
  let ready = true
  let reads = 0
  const report = t.mock.method(console, "error", () => {})
  const Page = createCompiledModuleLoader(import.meta.url)(source, "find-a-practice/page.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": { default: component },
    "@/components/ui/app-surface": { AppSurface: component },
    "@/components/ui/button": { Button: component },
    "@/components/ui/input": { Input: component },
    "@/components/ui/label": { Label: component },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => ready },
    "@/lib/prisma": { prisma: {} },
    "@/lib/public-practice-discovery": {
      PRACTICE_DISCOVERY_PATH: "/find-a-practice", PRACTICE_DISCOVERY_QUERY_MAX: 80,
      readPublicPracticeDiscovery: async () => {
        reads += 1
        throw Object.assign(new Error("synthetic private connection detail"), { code: "P1001" })
      },
    },
    "@/lib/safe-error-code": { safeErrorCode },
    "@/lib/seo": { createNoindexPageMetadata: () => ({}) },
  }).default
  const params = { searchParams: Promise.resolve({ q: search }) }

  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  ready = false
  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  assert.equal(reads, 1)
  assert.deepEqual(report.mock.calls.map(({ arguments: args }) => args), [
    ["Public practice discovery read failed.", { code: "P1001" }],
  ])
})
