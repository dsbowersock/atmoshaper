import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { buildWebProbe } from './web-probe.mjs'
import { summarizeSignal } from './report.mjs'
import { makeRunDirectory } from './provenance.mjs'

/** The synthetic control page calibrates detection independently from runtime
 * media and never contributes a station startup or performance result. */
const output = resolve(process.argv[2] ?? 'test-results/music-performance-calibration')
await makeRunDirectory(output)
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.route('http://127.0.0.1:3044/', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><button>Play control</button>',
  }))
  await page.addInitScript({ content: buildWebProbe() })
  await page.goto('http://127.0.0.1:3044/')
  await page.evaluate(() => {
    document.querySelector('button').addEventListener('click', async () => {
      const context = new AudioContext()
      const source = context.createBufferSource()
      const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
      const samples = buffer.getChannelData(0)
      for (let i = context.sampleRate; i < context.sampleRate * 2; i += 1) {
        samples[i] = .01 * Math.sin(2 * Math.PI * 440 * i / context.sampleRate)
      }
      samples[Math.floor(context.sampleRate * 2.5)] = 1
      samples[Math.floor(context.sampleRate * 2.5) + 1] = -1
      source.buffer = buffer
      source.connect(context.destination)
      await context.resume()
      source.start(context.currentTime + .25)
      window.controlStart = context.currentTime + .25
    })
  })
  await page.getByRole('button').click()
  await page.waitForTimeout(5000)
  const evidence = await page.evaluate(() => ({ ...window.__atmoPerformance, controlStart: window.controlStart }))
  const summary = summarizeSignal(evidence.windows)
  await writeFile(join(output, 'calibration.json'), JSON.stringify({ browserVersion: browser.version(), summary, ...evidence }, null, 2))
  assert.equal(evidence.errors.length, 0)
  assert.ok(summary.capturedSeconds > 4)
  assert.equal(summary.missingFrames, 0)
  assert.equal(summary.overlappingFrames, 0)
  assert.ok(summary.silentWindows.length > 0)
  assert.ok(evidence.windows.some(row => row.peak > .009 && row.peak < .011 && row.maxDelta < .002 && row.aboveThresholdFrames > 100))
  assert.equal(summary.clippingCandidates.reduce((sum, row) => sum + row.clippedSamples, 0), 4)
  assert.ok(summary.abruptChangeCandidates.some(row => row.maxDelta === 2))
  console.log(JSON.stringify({ capturedSeconds: summary.capturedSeconds, missingFrames: summary.missingFrames, overlappingFrames: summary.overlappingFrames, clippingCandidates: summary.clippingCandidates.length, abruptChangeCandidates: summary.abruptChangeCandidates.length }))
} finally { await browser.close() }
