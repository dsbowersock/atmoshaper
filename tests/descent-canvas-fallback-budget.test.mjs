import assert from "node:assert/strict"
import { test } from "node:test"
import { createDescentCanvasGlow } from "../components/backgrounds/effects/descent-compositor.ts"

test("Descent bounds optional full-frame Canvas allocations before building its cropped atlas", async (t) => {
  const firstAllocation = new Error("entered the atlas allocation path")
  const createElement = t.mock.fn(() => { throw firstAllocation })
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement } })
  t.after(() => { delete globalThis.document })

  const compose = (width, height, bakeOverlays) => createDescentCanvasGlow(
    { top: 0, width: 800, height: 450 },
    { top: -260, left: 0, width: 450, height: 800 },
    [121, 229, 250],
    new AbortController().signal,
    { width, height },
    bakeOverlays,
  )

  // Reject the ultrawide case, even when the cropped atlas itself fits.
  assert.equal(await compose(7800, 675, true), null)
  assert.equal(await compose(7800, 675, false), null)
  // The same wire may fit with two surfaces and exceed budget with four.
  assert.equal(await compose(2500, 1000, true), null)
  // Four surfaces allow exactly 8 million pixels, then reject the next column.
  assert.equal(await compose(2001, 1000, true), null)
  assert.equal(createElement.mock.callCount(), 0)
  await assert.rejects(compose(2000, 1000, true), firstAllocation)
  await assert.rejects(compose(2500, 1000, false), firstAllocation)
  // Tested Moto X and Note 8 website fallback sizes, at the 1.5 backing cap.
  await assert.rejects(compose(1098, 618, true), firstAllocation)
  await assert.rejects(compose(1269, 618, true), firstAllocation)
  assert.equal(createElement.mock.callCount(), 4)
})
