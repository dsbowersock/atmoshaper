import assert from "node:assert/strict"
import test from "node:test"
import {
  createDemandingPrismaticPacer,
  isMeasuredDemandingPrismaticOptions,
  isMeasuredPackagedPrismaticHost,
} from "../components/backgrounds/effects/prismatic-burst-demanding-clock.ts"

const measuredOptions = {
  intensity: 5,
  speed: 0.5,
  animationType: "rotate3d",
  colors: ["#ff8c2a", "#4169e1", "#fb7185", "#0f172a"],
  distort: 50,
  offsetX: 0,
  offsetY: 0,
  hoverDampness: 0,
  rayCount: 64,
  mixBlendMode: "lighten",
}

test("the fixed shader excludes any different visual control or gradient texel", () => {
  assert.ok(isMeasuredDemandingPrismaticOptions(measuredOptions))
  for (const edit of [
    { intensity: 4 },
    { speed: 1 },
    { animationType: "hover" },
    { colors: [...measuredOptions.colors].reverse() },
    { colors: [...measuredOptions.colors, "#ffffff"] },
    { distort: 49 },
    { offsetX: 1 },
    { offsetY: 1 },
    { hoverDampness: 0.1 },
    { rayCount: 63 },
    { mixBlendMode: "screen" },
  ]) {
    assert.equal(isMeasuredDemandingPrismaticOptions({ ...measuredOptions, ...edit }), false)
  }
})

test("the demanding renderer requires the measured Previous Tools WebView marker and origin", () => {
  const packaged = new URL("https://appassets.androidplatform.net/assets/core/index.html#/clock")
  const webView = "Mozilla/5.0 Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36"
  const bothMarkers = " AtmoShaperS22Kaleidoscope/1 AtmoShaperNativeTimer/1"
  assert.ok(isMeasuredPackagedPrismaticHost(packaged, webView + bothMarkers))
  assert.equal(isMeasuredPackagedPrismaticHost(packaged, webView + " AtmoShaperNativeTimer/1"), false)
  assert.equal(isMeasuredPackagedPrismaticHost(packaged, webView.replace("8127.92", "8127.107") + bothMarkers), false)
  const otherHost = new URL("https://atmoshaper.com/assets/core/index.html")
  const composeEffect = new URL("https://appassets.androidplatform.net/assets/core/clock-effect.html")
  assert.equal(isMeasuredPackagedPrismaticHost(otherHost, webView + bothMarkers), false)
  assert.equal(isMeasuredPackagedPrismaticHost(composeEffect, webView + bothMarkers), false)
})

test("the measured cadence skips missed slots and resumes on a fresh anchor", () => {
  const pacer = createDemandingPrismaticPacer()
  for (const [timestamp, expected] of [
    [100, true],
    [116.7, false],
    [133.3, true],
    [150, false],
    [166.7, true],
    [251, true],
    [257, false],
    [260, true],
    [270, false],
  ]) {
    assert.equal(pacer.shouldDraw(timestamp), expected, String(timestamp))
  }
  pacer.reset()
  assert.equal(pacer.shouldDraw(1200), true)
  assert.equal(pacer.shouldDraw(1216.7), false)
  assert.equal(pacer.shouldDraw(1233.3), true)
})
