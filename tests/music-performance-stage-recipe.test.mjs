import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPriorityStageDescriptors, comparePinnedRecipeMaster, selectDirectStageAssets } from '../scripts/music-performance/priority-stage-recipe.mjs'

const piano = { C3: 'piano-c3.wav', G3: 'piano-g3.wav' }
const strings = ['first.wav', 'second.wav', 'third.wav']
const sourcePath = url => '/source/' + url

test('a sampled recipe preserves the named group, source-note map and pinned Tone options', () => {
  const fixture = { rendered: [{ group: 'piece__hum-2', source: 'hum-1', notes: ['C3', 'G4'], effect: { type: 'reverb', decay: 10, wet: .5 }, pitchShift: -12,
    reverse: true, additionalRenderLength: 1, bufferSourceOptions: { fadeOut: 8, curve: 'linear' } }], direct: [] }
  const { descriptors } = buildPriorityStageDescriptors(fixture, { 'hum-1': piano }, [['piece__hum-2', 'hum-2']], sourcePath, 11)
  assert.deepEqual(descriptors, [
    { group: 'piece__hum-2', note: 'C3', sources: { C3: '/source/piano-c3.wav', G3: '/source/piano-g3.wav' }, seed: 11,
      effect: { type: 'reverb', decay: 10, wet: .5 }, pitchShift: -12, reverse: true, additionalRenderLength: 1, bufferSourceOptions: { fadeOut: 8, curve: 'linear' } },
    { group: 'piece__hum-2', note: 'G4', sources: { C3: '/source/piano-c3.wav', G3: '/source/piano-g3.wav' }, seed: 12,
      effect: { type: 'reverb', decay: 10, wet: .5 }, pitchShift: -12, reverse: true, additionalRenderLength: 1, bufferSourceOptions: { fadeOut: 8, curve: 'linear' } },
  ])
})

test('an ordered rendered array retains the source order, optional subset order and distinct recipe roles', () => {
  const { descriptors, direct } = buildPriorityStageDescriptors({ rendered: [{ group: 'piece__strings', source: 'strings', ordinals: [2, 0],
    effect: { type: 'freeverb', options: { roomSize: .5, wet: .2 } } }], direct: ['piano'] }, { strings, piano }, [['piece__strings', 'strings'], 'piano'], sourcePath, 11)
  assert.deepEqual(descriptors, [
    { group: 'piece__strings', ordinal: 0, source: '/source/third.wav', seed: 11, effect: { type: 'freeverb', options: { roomSize: .5, wet: .2 } } },
    { group: 'piece__strings', ordinal: 1, source: '/source/first.wav', seed: 12, effect: { type: 'freeverb', options: { roomSize: .5, wet: .2 } } },
  ])
  assert.deepEqual(direct, ['piano'])
})

test('a recipe can reverse only the authored original array ordinal', () => {
  const { descriptors } = buildPriorityStageDescriptors({ rendered: [{ group: 'piece__strings', source: 'strings', ordinals: [2, 0], reverseOrdinals: [0],
    effect: { type: 'freeverb' } }], direct: [] }, { strings }, [['piece__strings', 'strings']], sourcePath, 11)
  assert.equal(descriptors[0].reverse, false)
  assert.equal(descriptors[1].reverse, true)
})

test('a keyed exact-source render does not select a nearest pitch', () => {
  const { descriptors } = buildPriorityStageDescriptors({ rendered: [{ group: 'piece__hum', source: 'hum', effect: { type: 'freeverb', options: .5, wet: .5 } }], direct: [] },
    { hum: { 'texture-a': 'a.wav', 'texture-b': 'b.wav' } }, [['piece__hum', 'hum']], sourcePath, 11)
  assert.equal(descriptors[0].note, 'texture-a')
  assert.equal(descriptors[0].source, '/source/a.wav')
  assert.equal(descriptors[0].sources, undefined)
})

test('an exact keyed subset preserves source order and selects exact source buffers', () => {
  const collection = { C3: 'c.wav', D3: 'd.wav', G3: 'g.wav' }
  const { descriptors } = buildPriorityStageDescriptors({ rendered: [{ group: 'piece__piano', source: 'piano', keys: ['G3', 'C3'],
    effect: { type: 'reverb', decay: 15 } }], direct: [] }, { piano: collection }, [['piece__piano', 'piano']], sourcePath, 11)
  assert.deepEqual(descriptors, [
    { group: 'piece__piano', note: 'C3', source: '/source/c.wav', seed: 11, effect: { type: 'reverb', decay: 15 } },
    { group: 'piece__piano', note: 'G3', source: '/source/g.wav', seed: 12, effect: { type: 'reverb', decay: 15 } },
  ])
  assert.deepEqual(Object.keys(collection), ['C3', 'D3', 'G3'])
})

test('exact source keys reject invalid or mixed selections', () => {
  const base = { group: 'piece__piano', source: 'piano', effect: { type: 'reverb', decay: 15 } }
  const build = (entry, collection = piano) => buildPriorityStageDescriptors({ rendered: [{ ...base, ...entry }], direct: [] },
    { piano: collection }, [['piece__piano', 'piano']], sourcePath, 11)
  for (const keys of [[], ['C3', 'C3'], ['D3'], [5], 'C3', null]) assert.throws(() => build({ keys }), /key selection/i)
  assert.throws(() => build({ keys: ['C3'], notes: ['C3'] }), /key selection/i)
  assert.throws(() => build({ keys: ['C3'], ordinals: [1] }), /ordinal/i)
  assert.throws(() => build({ keys: ['C3'], reverseOrdinals: [1] }), /ordinal/i)
  assert.throws(() => build({ keys: ['C3'], pitchShift: -12 }), /pitch shift/i)
  assert.throws(() => build({ keys: ['0'] }, strings), /key selection/i)
})

test('constructor-only Reverb is explicit and retains default recipe generation semantics', () => {
  const build = effect => buildPriorityStageDescriptors({ rendered: [{ group: 'piece__piano', source: 'piano', effect }], direct: [] },
    { piano }, [['piece__piano', 'piano']], sourcePath, 11)
  for (const effect of [{ type: 'reverb', decay: 7 }, { type: 'reverb', decay: 7, explicitGenerate: false },
    { type: 'reverb', decay: 7, explicitGenerate: true }, { type: 'freeverb' }]) {
    assert.ok(build(effect).descriptors.every(role => role.effect === effect))
  }
  for (const effect of [{ type: 'reverb', decay: 7, explicitGenerate: 'false' }, { type: 'freeverb', explicitGenerate: false }]) {
    assert.throws(() => build(effect), /explicit Reverb generation/)
  }
})

test('incomplete, duplicate and invalid recipes fail before rendering', () => {
  const groups = [['piece__strings', 'strings'], 'piano']
  const base = { group: 'piece__strings', source: 'strings', effect: { type: 'freeverb' } }
  const build = (rendered, direct) => buildPriorityStageDescriptors({ rendered, direct }, { strings, piano }, groups, sourcePath, 11)
  assert.throws(() => build([base], []), /cover/)
  assert.throws(() => build([base, base], ['piano']), /duplicate/)
  assert.throws(() => build([{ ...base, ordinals: [3] }], ['piano']), /ordinal/)
  assert.throws(() => build([{ ...base, notes: ['C3'] }], ['piano']), /note/)
  assert.throws(() => build([{ ...base, effect: { type: 'unknown' } }], ['piano']), /effect/)
  assert.throws(() => build([{ ...base, additionalRenderLength: -1 }], ['piano']), /length/)
})

test('direct groups retain exact frozen sidecar URLs and prove role-to-source identity', () => {
  const original = {
    piano: { C3: 'https://media.atmoshaper.com/piano/c3.wav', G3: 'https://media.atmoshaper.com/piano/g3.wav' },
  }
  const manifest = { selectedAssets: [{ publicUrl: original.piano.C3, objectKey: 'piano/c3.wav', sizeBytes: 100 }, { publicUrl: original.piano.G3, objectKey: 'piano/g3.wav', sizeBytes: 200 }] }
  const variant = { piano: { C3: 'https://media.atmoshaper.com/piano/c3.ogg', G3: 'https://media.atmoshaper.com/piano/g3.ogg' } }
  const variantManifest = { assets: [{ publicUrl: variant.piano.C3, sourceObjectKey: 'piano/c3.wav', sizeBytes: 10 }, { publicUrl: variant.piano.G3, sourceObjectKey: 'piano/g3.wav', sizeBytes: 20 }] }
  assert.deepEqual(selectDirectStageAssets(['piano'], original, manifest, variant, variantManifest), {
    index: { piano: variant.piano },
    assets: [{ url: variant.piano.C3, bytes: 10 }, { url: variant.piano.G3, bytes: 20 }],
  })
  assert.throws(() => selectDirectStageAssets(['piano'], original, manifest, variant, { assets: variantManifest.assets.map(asset => ({ ...asset, sourceObjectKey: 'different.wav' })) }), /source identity/)
  assert.throws(() => selectDirectStageAssets(['piano'], original, manifest, { piano: { G3: variant.piano.G3, C3: variant.piano.C3 } }, variantManifest), /order/)
})

function wave(samples) {
  const bytes = Buffer.alloc(44 + samples.length * 4)
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(3, 20); bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(44100, 24); bytes.writeUInt32LE(44100 * 4, 28); bytes.writeUInt16LE(4, 32); bytes.writeUInt16LE(32, 34)
  bytes.write('data', 36); bytes.writeUInt32LE(samples.length * 4, 40)
  samples.forEach((sample, i) => bytes.writeFloatLE(sample, 44 + 4 * i))
  return bytes
}

test('the measured Freeverb repeat tolerance admits only tiny unshifted Float32 differences', () => {
  const samples = [.3, .2, 0, -.1, -.2, -.1, 0, .3]
  const original = wave(samples)
  const repeat = wave(samples.map((sample, i) => i === 0 ? sample + 0.000001 : sample))
  assert.ok(comparePinnedRecipeMaster(original, repeat, 'freeverb').peakError < .000002)
  assert.throws(() => comparePinnedRecipeMaster(original, repeat, 'reverb'), /Exact Reverb/)
  assert.throws(() => comparePinnedRecipeMaster(original, wave(samples.map(sample => sample * 1.001)), 'freeverb'), /Freeverb repeat/)
  assert.throws(() => comparePinnedRecipeMaster(original, wave([0, ...samples.slice(0, -1)]), 'freeverb'), /Freeverb repeat/)
  assert.throws(() => comparePinnedRecipeMaster(original, wave(samples.slice(1)), 'freeverb'), /shape/)
  assert.throws(() => comparePinnedRecipeMaster(original, wave(samples.map(() => 0)), 'freeverb'), /energy/)
  assert.throws(() => comparePinnedRecipeMaster(original, wave(samples.map((sample, i) => i === 0 ? NaN : sample)), 'freeverb'), /nonfinite/)
})
