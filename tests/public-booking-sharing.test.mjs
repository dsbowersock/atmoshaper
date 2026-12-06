import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import * as sharing from "../lib/public-booking-sharing.js"
import * as bookingUrls from "../lib/public-booking-url.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const { publicBookingEmbedCode } = sharing

test("the embed includes a responsive booking frame and a direct-link fallback", () => {
  for (const path of ["/book/practice", "/book/ohio/brand", "/book/practice/practitioner", "/book/practice/venue/practitioner"]) {
    const code = publicBookingEmbedCode("https://booking.example", path, 'A "quoted" & <public> label')
    const embedPath = path.replace("/book/", "/api/booking-embed/")
    assert.ok(code.includes(`src="https://booking.example${embedPath}"`))
    assert.ok(code.includes(`href="https://booking.example${path}"`))
    assert.match(code, /sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox"/)
    assert.match(code, /width:100%/)
    assert.match(code, /A &quot;quoted&quot; &amp; &lt;public&gt; label/)
  }
})

test("the embed continues on the published booking page with the chosen service, venue, and provider", async () => {
  const load = createCompiledModuleLoader(import.meta.url)
  const source = await readFile(new URL("../app/api/booking-embed/booking-embed-document.ts", import.meta.url), "utf8")
  const { bookingEmbedResponse } = load(source, "booking-embed-document.ts", {
    "@/lib/public-booking-sharing": sharing,
    "@/lib/public-booking-url": bookingUrls,
  })
  const response = bookingEmbedResponse({
    name: "Practice",
    bookingPath: "/book/practice",
    services: [{ id: "service-example", label: "Massage" }],
    selectedService: { id: "service-example", cancellationPolicy: null },
    locations: [{ id: "venue-example", label: "Studio" }],
    selectedLocation: "venue-example",
    providers: [{ id: "first-provider", label: "First provider" }, { id: "second-provider", label: "Second provider" }],
    selectedProvider: "second-provider",
    rules: [],
    availabilityMessage: "",
    times: [],
  })
  const document = await response.text()
  assert.ok(document.includes('href="/book/practice?service=service-example&amp;location=venue-example&amp;provider=second-provider"'))
  assert.ok(document.includes('<option value="second-provider" selected>Second provider</option>'))
})
