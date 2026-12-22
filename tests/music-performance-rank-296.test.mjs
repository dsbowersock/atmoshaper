import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GENERATIVE_FM_PIECES } from '../lib/atmosphere/generative-fm-catalog.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'))
const noteIndex = notes => Object.fromEntries(notes.map(note => [note, `${note}.wav`]))
const build = (piece, recipe, index) => buildPriorityStageDescriptors(recipe, index,
  GENERATIVE_FM_PIECES.find(station => station.id === piece).sampleNameGroups, url => url, 17).descriptors
const chorus = ['C5', 'D5', 'E5', 'G5', 'C6']
const corAnglais = ['A#2', 'D3', 'F3', 'A#3', 'D4', 'F4', 'A#4', 'D5', 'F5']
const beneathIndex = { 'sso-chorus-female': noteIndex(chorus), 'sso-cor-anglais': noteIndex(corAnglais) }
const exactRender = { group: 'beneath-waves__sso-chorus-female', source: 'sso-chorus-female', effect: { type: 'reverb', decay: 15 } }
const corRender = { group: 'beneath-waves__sso-cor-anglais', source: 'sso-cor-anglais', effect: { type: 'reverb', decay: 15 } }

test('an exact keyed subset retains original source ordering and direct buffer roles', () => {
  const recipe = { rendered: [{ ...exactRender, keys: ['C6', 'C5'] }, { ...corRender, keys: ['F4', 'F3'] }], direct: [] }
  const roles = build('beneath-waves', recipe, beneathIndex)
  assert.deepEqual(roles.map(({ note, source, seed }) => [note, source, seed]), [
    ['C5', 'C5.wav', 17], ['C6', 'C6.wav', 18], ['F3', 'F3.wav', 19], ['F4', 'F4.wav', 20],
  ])
  assert.ok(roles.every(role => role.sources === undefined && role.pitchShift === undefined && role.keys === undefined))
  assert.deepEqual(Object.keys(beneathIndex['sso-chorus-female']), chorus)
})

test('an exact keyed subset rejects missing, duplicate, invalid and mixed selections', () => {
  const attempt = (entry, index = beneathIndex) => build('beneath-waves', { rendered: [{ ...exactRender, ...entry }, corRender], direct: [] }, index)
  for (const keys of [[], ['C5', 'C5'], ['D#5'], [5], 'C5', null]) assert.throws(() => attempt({ keys }), /key selection/i)
  assert.throws(() => attempt({ keys: ['C5'], notes: ['C5'] }), /key selection/i)
  assert.throws(() => attempt({ keys: ['C5'], ordinals: [1] }), /ordinal/i)
  assert.throws(() => attempt({ keys: ['C5'], reverseOrdinals: [1] }), /ordinal/i)
  assert.throws(() => attempt({ keys: ['0'] }, { ...beneathIndex, 'sso-chorus-female': ['a.wav'] }), /key selection/i)
})

test('the two preparation recipes and six source-preserving stations retain frozen ticket assignment', () => {
  const recipes = load('../scripts/music-performance/priority-rank-296.json')
  const ranking = load('../docs/qa/music-performance-285-ranking.json')
  const selected = ranking.stations.filter(station => station.optimizationIssue === 296)
  assert.deepEqual(selected.map(station => station.rank), [36, 37, 38, 39, 40, 41, 42, 43])
  assert.deepEqual(selected.map(station => station.id), ['generative-fm-impact', 'generative-fm-aisatsana', 'generative-fm-yesterday',
    'observable-streams-probe', 'generative-fm-neuroplasticity', 'generative-fm-beneath-waves', 'generative-fm-nakaii', 'generative-fm-otherness'])
  assert.deepEqual(Object.keys(recipes), ['yesterday', 'beneath-waves'])
  const sax = noteIndex(['A#1', 'C2', 'D2', 'E2', 'F#2', 'A#2', 'C3', 'D3', 'E3', 'F#3', 'A#3', 'C4', 'D4', 'E4', 'G4', 'G#4', 'A#4', 'C5', 'D5'])
  const yesterday = build('yesterday', recipes.yesterday, { 'vcsl-tenor-sax-vib': sax })
  assert.deepEqual(yesterday.map(role => role.note), ['C3', 'E3', 'G3', 'B3'])
  assert.ok(yesterday.every(role => role.source === undefined && role.group === 'yesterday__vcsl-tenor-sax-vib' &&
    role.effect.decay === 20 && role.effect.wet === .9 && role.additionalRenderLength === undefined))
  assert.deepEqual(yesterday[0].sources, sax)
  const beneath = build('beneath-waves', recipes['beneath-waves'], beneathIndex)
  assert.deepEqual(beneath.map(({ note, group, source }) => [note, group, source]), [
    ['C5', exactRender.group, 'C5.wav'], ['C6', exactRender.group, 'C6.wav'],
    ['F3', corRender.group, 'F3.wav'], ['F4', corRender.group, 'F4.wav'],
  ])
  assert.ok(beneath.every(role => role.sources === undefined && role.effect.decay === 15 && role.effect.wet === undefined && role.additionalRenderLength === undefined))
})
