import assert from "node:assert/strict"
import { test } from "node:test"
import { publicBookingEmbedCode } from "../lib/public-booking-sharing.js"

test("the embed includes a responsive booking frame and a direct-link fallback", () => {
  for (const path of ["/book/practice", "/book/ohio/brand", "/book/practice/therapists/practitioner"]) {
    const code = publicBookingEmbedCode("https://booking.example", path, 'A "quoted" & <public> label')
    const embedPath = path.replace("/book/", "/api/booking-embed/")
    assert.ok(code.includes(`src="https://booking.example${embedPath}"`))
    assert.ok(code.includes(`href="https://booking.example${path}"`))
    assert.match(code, /sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox"/)
    assert.match(code, /width:100%/)
    assert.match(code, /A &quot;quoted&quot; &amp; &lt;public&gt; label/)
  }
})
