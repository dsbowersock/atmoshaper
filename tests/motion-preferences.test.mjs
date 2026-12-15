import test from "node:test"
import assert from "node:assert/strict"
import {
  normalizeAmbientMotionMode,
  shouldAnimateAmbientBackground,
  shouldReduceAmbientMotion,
} from "../lib/motion-preferences.js"

test("shouldAnimateAmbientBackground disables ambient animation for reduced motion", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: true,
    compactViewport: false,
    documentHidden: false,
  }), false)
})

test("shouldAnimateAmbientBackground disables ambient animation on compact viewports", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: false,
    compactViewport: true,
    documentHidden: false,
  }), false)
})

test("shouldAnimateAmbientBackground can allow compact viewport animation for route-owned effects", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: false,
    compactViewport: true,
    allowCompactViewport: true,
    documentHidden: false,
  }), true)
})

test("shouldAnimateAmbientBackground disables ambient animation while hidden", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: false,
    compactViewport: false,
    documentHidden: true,
  }), false)
})

test("shouldAnimateAmbientBackground allows ambient animation on visible desktop without reduced motion", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: false,
    compactViewport: false,
    documentHidden: false,
  }), true)
})

test("ambient motion mode can force low-motion backgrounds", () => {
  assert.equal(normalizeAmbientMotionMode("reduced"), "reduced")
  assert.equal(normalizeAmbientMotionMode("full-motion"), "system")
  assert.equal(shouldReduceAmbientMotion({ ambientMotionMode: "reduced", prefersReducedMotion: false }), true)
  assert.equal(shouldAnimateAmbientBackground({
    ambientMotionMode: "reduced",
    prefersReducedMotion: false,
    compactViewport: false,
    documentHidden: false,
  }), false)
})

test("explicit route-owned motion can animate through the system reduced-motion signal", () => {
  assert.equal(shouldAnimateAmbientBackground({
    prefersReducedMotion: true,
    compactViewport: false,
    documentHidden: false,
    forceMotion: true,
  }), true)
})

test("app low-motion setting still wins over explicit route-owned motion", () => {
  assert.equal(shouldAnimateAmbientBackground({
    ambientMotionMode: "reduced",
    prefersReducedMotion: true,
    compactViewport: false,
    documentHidden: false,
    forceMotion: true,
  }), false)
})

test("the installed Clock's saved Motion Off wins over a renderer's motion opt-in", () => {
  const previousDocument = globalThis.document

  try {
    globalThis.document = {
      documentElement: {
        hasAttribute: (name) => name === "data-packaged-clock-motion-off",
      },
    }
    assert.equal(shouldAnimateAmbientBackground({
      prefersReducedMotion: false,
      compactViewport: false,
      documentHidden: false,
      forceMotion: true,
    }), false)
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

for (const routeClass of ["chimer-running", "chimer-alerting", "chimer-preview-capture"]) {
  test(`${routeClass} keeps the default route-owned override but allows scoped system reduction`, () => {
    const previousDocument = globalThis.document

    try {
      globalThis.document = {
        body: {
          classList: {
            contains: (className) => className === routeClass,
          },
        },
      }

      assert.equal(shouldReduceAmbientMotion({
        prefersReducedMotion: true,
      }), false)
      assert.equal(shouldAnimateAmbientBackground({
        prefersReducedMotion: true,
        compactViewport: false,
        documentHidden: false,
      }), true)
      assert.equal(shouldReduceAmbientMotion({
        prefersReducedMotion: true,
        respectSystemReducedMotion: true,
      }), true)
      assert.equal(shouldAnimateAmbientBackground({
        prefersReducedMotion: true,
        compactViewport: false,
        documentHidden: false,
        respectSystemReducedMotion: true,
      }), false)
      assert.equal(shouldAnimateAmbientBackground({
        prefersReducedMotion: true,
        compactViewport: false,
        documentHidden: false,
        forceMotion: true,
        respectSystemReducedMotion: true,
      }), false)
    } finally {
      if (previousDocument === undefined) {
        delete globalThis.document
      } else {
        globalThis.document = previousDocument
      }
    }
  })
}
