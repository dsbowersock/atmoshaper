import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'

const { values } = parseArgs({ options: { stage: { type: 'string' } } })
const distributions = ['esm', 'cjs']
const entry = new URL('./rank-298-regression-page.js', import.meta.url)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const signal = pcm => assert.ok(pcm.nonFinite === 0 && pcm.peak > 0 && pcm.rms > 0)

if (!values.stage) {
  await withToneFixture(entry, async (browser, newPage) => {
    for (const distribution of distributions) {
      const comparisons = []
      for (const projected of [false, true]) {
        const page = await newPage()
        try {
          const result = await page.evaluate(options => window.zedOrdinalRegression(options), { distribution, projected })
          console.log(JSON.stringify({ station: 'zed', distribution, projected, browser: browser.version(), ...result }))
          const noise = result.requests.filter(url => url.startsWith('noise-'))
          const pads = result.requests.filter(url => url.startsWith('pad-'))
          assert.equal(result.originalNoiseCount, 11)
          assert.equal(new Set(pads).size, 8)
          assert.deepEqual(noise, Array.from({ length: projected ? 1 : 11 }, (_, ordinal) => 'noise-' + ordinal))
          assert.equal(result.selected.length, 2)
          assert.ok(result.selected.every(pcm => pcm.pcmSha256 === result.expectedFirst.pcmSha256 && pcm.loop && pcm.playbackRate === 1))
          result.selected.forEach(signal)
          assert.equal(result.attacks.length, 9)
          assert.equal(result.firstDelays.length, 2)
          assert.equal(result.replayDelays.length, 1)
          comparisons.push(result)
        } finally { await page.close() }
      }
      const comparable = result => {
        const copy = { ...result }
        delete copy.requests
        return copy
      }
      assert.deepEqual(comparable(comparisons[0]), comparable(comparisons[1]), 'Projected Zed altered selected waveform or authored stage behavior')
    }
  })
} else {
  const fixturePath = resolve(values.stage), fixture = JSON.parse(await readFile(fixturePath)), directory = dirname(fixturePath)
  assert.equal(fixture.stationId, 'generative-fm-last-transit')
  const source = Object.values(fixture.provenance.sources)
  const prepared = fixture.results.filter(row => !row.referenceOnly)
  assert.equal(source.length, 1)
  assert.equal(prepared.length, 1)
  assert.equal(prepared[0].group, 'last-transit__idling-truck')
  assert.equal(prepared[0].ordinal, 0)
  async function verifiedBody(record) {
    assert.equal(record.file, basename(record.file))
    const data = await readFile(join(directory, record.file))
    assert.equal(data.length, record.bytes)
    assert.equal(digest(data), record.sha256)
    return data
  }
  const originalBytes = await verifiedBody(source[0]), masterBytes = await verifiedBody(prepared[0].master)
  assert.equal(masterBytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(masterBytes.toString('ascii', 36, 40), 'data')
  assert.equal(masterBytes.readUInt16LE(20), 3)
  assert.equal(masterBytes.readUInt16LE(34), 32)
  assert.equal(masterBytes.readUInt32LE(40), masterBytes.length - 44)
  const masterPcmSha256 = digest(masterBytes.subarray(44))
  await withToneFixture(entry, async (browser, newPage) => {
    for (const distribution of distributions) {
      const comparisons = []
      for (const prepared of [false, true]) {
        const page = await newPage(async (route, origin) => {
          const path = new URL(route.request().url()).pathname
          if (route.request().method() !== 'GET' || new URL(route.request().url()).origin !== origin) return route.abort()
          if (path === '/original.wav') return route.fulfill({ contentType: 'audio/wav', body: originalBytes })
          if (path === '/prepared.wav') return route.fulfill({ contentType: 'audio/wav', body: masterBytes })
          return route.abort()
        })
        try {
          const result = await page.evaluate(options => window.lastTransitRegression(options), { distribution, prepared, seed: fixture.provenance.seed })
          console.log(JSON.stringify({ station: 'last-transit', distribution, prepared, browser: browser.version(), sourceSha256: source[0].sha256,
            masterSha256: digest(masterBytes), masterPcmSha256, ...result }))
          result.selected.forEach(signal)
          assert.equal(result.selected.length, 2)
          assert.equal(result.saved.length, prepared ? 0 : 1)
          if (!prepared) {
            assert.equal(result.saved[0].group, 'last-transit__idling-truck')
            assert.equal(result.saved[0].ordinal, 0)
            assert.equal(result.saved[0].pcmSha256, result.selected[0].pcmSha256)
          }
          assert.ok(result.selected.every(role => role.pcmSha256 === masterPcmSha256), 'Actual Last Transit source or prepared role changed the stage master PCM')
          const length = result.selected[0].seconds
          assert.deepEqual(result.delays, Array(2).fill('+' + (length / .25 - .2)))
          assert.ok(result.lfoRates.some(row => row.min === .05 && row.max === .25), 'Missing authored playback rate modulation')
          comparisons.push(result)
        } finally { await page.close() }
      }
      assert.deepEqual(comparisons[0].selected, comparisons[1].selected)
      assert.deepEqual(comparisons[0].delays, comparisons[1].delays)
      assert.deepEqual(comparisons[0].lfoRates, comparisons[1].lfoRates)
    }
  })
}
