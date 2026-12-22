import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { getPlayableAtmosphereStations } from '../lib/atmosphere/stations.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const recipe = JSON.parse(readFileSync(new URL('../scripts/music-performance/rank-20-27-render-recipe.json', import.meta.url), 'utf8'))
const array = (name, count) => Array.from({ length: count }, (_, ordinal) => `${name}-${ordinal}.wav`)
const notes = { C3: 'c3.wav', G4: 'g4.wav' }
const source = {
  'vcsl-didgeridoo-sus': array('didgeridoo', 3),
  'itslucid-lofi-hats': array('hat', 30),
  'itslucid-lofi-kick': array('kick', 15),
  'itslucid-lofi-snare': array('snare', 22),
  'vcsl-wine-glasses-slow': notes,
  'vcsl-claves': array('clave', 6),
  'vsco2-piano-mf': notes,
  birds: array('bird', 1),
  explosion: array('explosion', 8),
  'vsco2-violins-susvib': notes,
  'vcsl-bassdrum-hit-ff': array('bassdrum', 1),
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`vcsl-darbuka-${i + 1}-f`, array(`darbuka-${i + 1}`, 2)])),
}

function descriptorFor(pieceId) {
  const station = getPlayableAtmosphereStations().find(item => item.id === `generative-fm-${pieceId}`)
  assert.ok(station)
  return buildPriorityStageDescriptors(recipe[pieceId], source, station.runtime.sampleNameGroups, value => value, 295)
}

test('rank 20–27 staged candidates cover authored groups and counts without re-preparing Little Bells or Eyes Closed', () => {
  assert.deepEqual(Object.keys(recipe), ['didgeridoobeats', 'buttafingers', 'lullaby', 'ritual', 'homage', 'skyline'])
  const expectedCounts = { didgeridoobeats: 3, buttafingers: 6, lullaby: 9, ritual: 16, homage: 2, skyline: 6 }
  for (const [pieceId, count] of Object.entries(expectedCounts)) {
    assert.equal(descriptorFor(pieceId).descriptors.length, count)
  }
  assert.deepEqual(descriptorFor('didgeridoobeats').direct, ['itslucid-lofi-hats', 'itslucid-lofi-kick', 'itslucid-lofi-snare'])
  assert.deepEqual(descriptorFor('buttafingers').direct, ['vcsl-wine-glasses-slow'])
  assert.deepEqual(descriptorFor('lullaby').direct, ['vsco2-piano-mf'])
  assert.deepEqual(descriptorFor('homage').direct, ['vsco2-piano-mf'])
})

test('Skyline stages the three original percussion selections in their single-entry rendered groups', () => {
  const percussion = descriptorFor('skyline').descriptors.filter(entry => entry.group.includes('itslucid'))
  assert.deepEqual(percussion.map(entry => [entry.group, entry.ordinal, entry.source]), [
    ['skyline__itslucid-lofi-hats', 0, 'hat-8.wav'],
    ['skyline__itslucid-lofi-kick', 0, 'kick-0.wav'],
    ['skyline__itslucid-lofi-snare', 0, 'snare-10.wav'],
  ])
  assert.ok(percussion.every(entry => entry.additionalRenderLength === 0.5 && entry.effect.decay === 10 && entry.effect.wet === 0.15))
  const violins = descriptorFor('skyline').descriptors.filter(entry => entry.group.endsWith('vsco2-violins-susvib'))
  assert.deepEqual(violins.map(entry => entry.note), ['C4', 'G4', 'G5'])
  assert.ok(violins.every(entry => entry.pitchShift === -24 && entry.effect.decay === 30 && entry.effect.wet === 0.5))
})
