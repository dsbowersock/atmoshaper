import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { compareScore, scoreExcerpt, verifyDecoded, verifyTrace } from './rank-294-townsend-pcm.mjs'

const [fixtureArg, outputArg] = process.argv.slice(2)
assert.ok(fixtureArg && outputArg, 'Usage: rank-294-townsend.mjs <stage-fixture.json> <new-output>')
const fixturePath = resolve(fixtureArg)
const output = resolve(outputArg)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const fixtureBytes = await readFile(fixturePath)
const fixtureSha256 = hash(fixtureBytes)
assert.equal(fixtureSha256, '759ecdca1661ee389de848ece0a33dea0ab30498b0becfd19592994aee70e071', 'Use the frozen #294 stage')
const fixture = JSON.parse(fixtureBytes)
assert.equal(fixture.stationId, 'generative-fm-townsend')
assert.equal(hash(await readFile('package-lock.json')), fixture.provenance.packageLockSha256)
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }), '', 'Require clean measurement source')
const guitar = 'townsend__acoustic-guitar-chords-cmaj'
const flute = 'townsend__vsco2-flute-susvib'
const rows = fixture.results.filter(row => !row.referenceOnly)
assert.equal(rows.length, 29)
assert.deepEqual(rows.filter(r => r.group === guitar).map(r => r.ordinal), Array.from({ length: 25 }, (_, i) => i))
assert.deepEqual(rows.filter(r => r.group === flute).map(r => r.note), ['C3', 'C4', 'G3', 'G4'])
const resources = new Map()
const formats = ['opus', 'aac', 'mp3']
for (const row of rows) {
  assert.equal(row.master.sha256, row.encoded.wav.sha256)
  assert.equal(row.master.bytes, row.encoded.wav.bytes)
  for (const media of [row.master, ...formats.map(format => row.encoded[format])]) {
    assert.equal(basename(media.file), media.file)
    const bytes = await readFile(join(dirname(fixturePath), media.file))
    assert.equal(bytes.length, media.bytes)
    assert.equal(hash(bytes), media.sha256)
    resources.set('/asset/' + media.file, bytes)
  }
}

const seconds = 45
// The first draw selects one of 25 chords. Subsequent choices exclude the
// preceding chord. The alternate starts expose the high peak and low Opus
// correlation separately, at identical RNG, timing and gain within each run.
const controls = [{ ordinal: 5, rng: 0.21 }, { ordinal: 12, rng: 0.5 }]
const cases = [
  ['master', 'wav', 'wav'], ['repeat', 'wav', 'wav'],
  ...formats.map(format => [format + '-guitar', format, 'wav']),
  ...formats.map(format => [format + '-all', format, format]),
]

function selectSamples(guitarFormat, fluteFormat) {
  // Keep the stage order so the decoded trace can be checked without sorting.
  const groups = { [flute]: {}, [guitar]: [] }
  const expected = []
  for (const row of rows) {
    const format = row.group === guitar ? guitarFormat : fluteFormat
    const key = row.ordinal ?? row.note
    const media = format === 'wav' ? row.master : row.encoded[format]
    const url = '/asset/' + media.file
    groups[row.group][key] = url
    const { frames, sampleRate, channels } = row.decodedComparison[format]
    const pcmSha256 = format === 'wav' ? hash(resources.get(url).subarray(44)) : undefined
    expected.push({ role: row.group + '/' + key, url, frames, sampleRate, channels, pcmSha256 })
  }
  return { groups, expected }
}

async function save(file, bytes) {
  await writeFile(join(output, file), bytes, { flag: 'wx' })
  return { file, bytes: bytes.length, sha256: hash(bytes) }
}

async function saveJson(file, value) {
  await save(file, JSON.stringify(value, null, 2) + '\n')
}

/** Use the same 12-second frame range for both sides of each comparison.
 * Preserve the first guitar phrase, the largest sample difference and the
 * strongest sustained error. Identical coordinates share a pair of files. */
async function excerpts(prefix, reference, wave, firstAttack, comparison) {
  const { frames, sampleRate, maxErrorFrame, hottestWindowFrame } = comparison
  const length = sampleRate * 12
  const anchors = [
    ['first-chord', Math.round(firstAttack * sampleRate) - sampleRate],
    ['peak-error', maxErrorFrame - length / 2],
    ['rms-error', hottestWindowFrame + sampleRate / 20 - length / 2],
  ]
  const clips = new Map()
  for (const [reason, start] of anchors) {
    const frame = Math.max(0, Math.min(frames - length, start))
    if (!clips.has(frame)) {
      const file = prefix + '-' + reason
      const original = await save(file + '-master.float.wav', scoreExcerpt(reference, frame, length))
      const candidate = await save(file + '-candidate.float.wav', scoreExcerpt(wave, frame, length))
      clips.set(frame, { reasons: [], frame, length, original, candidate })
    }
    clips.get(frame).reasons.push(reason)
  }
  return [...clips.values()]
}

const { withToneFixture } = await import('./tone-fixture.mjs')
await mkdir(output)
const results = []
const fingerprints = new Map()
const provenance = { source, fixtureSha256, fixturePath, stageSource: fixture.provenance.sourceRevision, seconds }
await withToneFixture(new URL('./rank-294-townsend-page.js', import.meta.url), async (browser, newPage) => {
  const browserVersion = browser.version()
  assert.equal(browserVersion, fixture.provenance.browserVersion, 'Chromium differs from the stage decoder')
  await saveJson('inputs.json', { ...provenance, browserVersion, controls, cases })
  for (const { ordinal, rng } of controls) {
    let reference, referenceTrace, repeat
    for (const [name, guitarFormat, fluteFormat] of cases) {
      const prefix = ordinal + '-' + name
      const { groups, expected } = selectSamples(guitarFormat, fluteFormat)
      let wave
      const page = await newPage(route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path === '/score-output' && request.method() === 'POST') {
          assert.equal(wave, undefined)
          wave = request.postDataBuffer()
          return route.fulfill({ status: 200, body: 'ok' })
        }
        const body = resources.get(path)
        if (body && request.method() === 'GET') return route.fulfill({ status: 200, body })
        return route.abort()
      })
      try {
        const trace = await page.evaluate(opts => window.renderTownsend(opts), { groups, rng, seconds })
        assert.ok(wave, 'Missing score output')
        const raw = await save(prefix + '.float.wav', wave)
        await saveJson(prefix + '-trace.json', trace)
        verifyDecoded(trace.decoded, expected, fingerprints)
        const firstAttack = verifyTrace(trace, ordinal, seconds, referenceTrace)
        if (!reference) {
          reference = wave
          referenceTrace = trace
        }
        const comparison = compareScore(reference, wave)
        assert.equal(comparison.frames, seconds * comparison.sampleRate)
        // Identical inputs and schedules can still yield different end-stage
        // PCM. Keep the measured repeat as a second control, never as a
        // tolerance to subtract from the candidate's absolute error.
        if (name === 'repeat') repeat = wave
        const comparisonToRepeat = repeat ? compareScore(repeat, wave) : null
        const clips = name === 'master' ? [] : await excerpts(prefix, reference, wave, firstAttack, comparison)
        const result = { ordinal, rng, name, guitarFormat, fluteFormat, raw, trace, comparison, comparisonToRepeat, clips }
        results.push(result)
        await saveJson(prefix + '.json', result)
        console.log(JSON.stringify({ ordinal, name, ...comparison }))
      } finally {
        await page.close()
      }
    }
  }
  await saveJson('receipt.json', { ...provenance, browserVersion, results })
})
