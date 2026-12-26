import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GENERATIVE_FM_PIECES } from '../lib/atmosphere/generative-fm-catalog.js'
import { selectGenerativeFmPlaybackSampleIndex } from '../lib/atmosphere/generative-fm-sample-index.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'))
const ranking = load('../docs/qa/music-performance-285-ranking.json')
const recipes = load('../scripts/music-performance/priority-rank-293.json')
const piano = ['A0', 'C#1', 'F1', 'A1', 'C#2', 'F2', 'A2', 'C#3', 'F3', 'A3', 'C#4', 'F4', 'A4', 'C#5', 'F5', 'A5', 'C#6', 'F6', 'A6', 'C#7', 'F7', 'A7', 'C8']
const noteIndex = notes => Object.fromEntries(notes.map(note => [note, `${note}.wav`]))
const build = (piece, index, recipe = recipes[piece]) => buildPriorityStageDescriptors(recipe, index,
  GENERATIVE_FM_PIECES.find(station => station.id === piece).sampleNameGroups, url => url, 11).descriptors

const guitar = ['C3', 'D#3', 'G3', 'A#3', 'C4', 'D#4', 'G4', 'A#4']
const awashIndex = { 'dry-guitar-vib': noteIndex(guitar), 'vcsl-ocean-drum': ['0.wav', '1.wav', '2.wav'] }

test('the prepared recipes and source-only stations retain their frozen rank assignment', () => {
  const selected = ranking.stations.filter(station => station.optimizationIssue === 293)
  assert.deepEqual(selected.map(station => station.rank), [28, 29, 30, 31, 32, 33, 34, 35])
  assert.deepEqual(selected.map(station => station.id), [...Object.keys(recipes), '420hz-gamma-waves-for-big-brain', 'eno-machine', 'lemniscate'].map(piece => 'generative-fm-' + piece))
})

test('prepared recipes preserve the exact authored sample roles', () => {
  const oxalis = build('oxalis-1', { 'vsco2-piano-mf': noteIndex(piano), 'vsco2-glock': noteIndex(['G4', 'C5', 'G5', 'C6', 'G6', 'C7']) })
  assert.deepEqual(oxalis.map(role => role.note), ['C3', 'C4', 'B4', 'E5', 'G5', 'C5', 'B5', 'E6', 'G6'])
  assert.ok(oxalis.every(role => role.effect.decay === 15 && role.effect.wet === .5))
  const expand = build('expand-collapse', { 'vsco2-piano-mf': noteIndex(piano) })
  assert.deepEqual(expand.map(role => role.note), piano)
  assert.ok(expand.every(role => role.source === `${role.note}.wav` && !role.sources && !role.reverse))
  const bhairav = build('bhairav', { 'vsco2-piano-mf': noteIndex(piano), 'vsco2-cellos-susvib-mp': noteIndex(['C1', 'E1', 'G1', 'B1', 'D2', 'F2', 'A2', 'C3']) })
  assert.deepEqual(bhairav.map(role => role.note), ['C#4', 'F4', 'G#4', 'C#5', 'F5', 'G#5', 'C#1', 'G#1', 'C#2', 'G#2'])
  assert.ok(bhairav.every(role => role.effect.decay === 15 && role.effect.wet === .6))
  const peace = build('peace', { 'native-american-flute-susvib': noteIndex(['C4']) })
  assert.deepEqual(peace.map(role => role.note), ['A3', 'C4', 'D4', 'E4', 'G4', 'A4'])
  assert.ok(peace.every(role => role.pitchShift === -9 && role.additionalRenderLength === 1 && role.effect.decay === 10))
})

test('Awash preserves constructor-only Reverb and separate ocean/guitar tail lengths', () => {
  const awash = build('awash', awashIndex)
  assert.deepEqual(awash.slice(0, 8).map(role => role.note), guitar)
  assert.deepEqual(awash.slice(8).map(role => [role.ordinal, role.source]), [[0, '0.wav'], [1, '1.wav'], [2, '2.wav']])
  assert.ok(awash.every(role => role.effect.decay === 7 && role.effect.explicitGenerate === false && role.effect.wet === undefined))
  assert.deepEqual(awash.map(role => role.additionalRenderLength), [...Array(8).fill(2), 1, 1, 1])
  for (const effect of [{ type: 'reverb', decay: 7, explicitGenerate: 'false' }, { type: 'freeverb', explicitGenerate: false }]) {
    const recipe = structuredClone(recipes.awash)
    recipe.rendered[0].effect = effect
    assert.throws(() => build('awash', awashIndex, recipe), /explicit Reverb generation/)
  }
})

test('Gamma plays only its authored first wave without modifying the full offline index or note instruments', () => {
  const original = Object.freeze({
    waves: Object.freeze(Array.from({ length: 7 }, (_, ordinal) => `${ordinal}.wav`)),
    'vsco2-piano-mf': Object.freeze(noteIndex(piano)),
    'sso-chorus-male': Object.freeze(noteIndex(['D3', 'D4', 'D5', 'D6'])),
  })
  const projected = selectGenerativeFmPlaybackSampleIndex('420hz-gamma-waves-for-big-brain', original)
  assert.deepEqual(projected.waves, ['0.wav'])
  assert.equal(original.waves.length, 7)
  assert.equal(projected['vsco2-piano-mf'], original['vsco2-piano-mf'])
  assert.equal(projected['sso-chorus-male'], original['sso-chorus-male'])
  assert.equal(selectGenerativeFmPlaybackSampleIndex('unrelated-piece', original), original)
})
