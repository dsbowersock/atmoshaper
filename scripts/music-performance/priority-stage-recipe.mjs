import assert from 'node:assert/strict'

function ownKeys(collection) {
  assert.ok(collection && typeof collection === 'object' && Object.keys(collection).length > 0, 'Missing or empty source collection')
  return Object.keys(collection)
}

/** Translate reviewed package render roles into the exact per-buffer Tone
 * fixture calls. A recipe names outputs separately from sources because the
 * pinned score may intentionally request one source for two rendered groups. */
export function buildPriorityStageDescriptors(recipe, index, sampleGroups, sourcePath, seed) {
  assert.ok(recipe && Array.isArray(recipe.rendered) && recipe.rendered.length > 0 && Array.isArray(recipe.direct), 'A recipe requires rendered groups and direct groups')
  const names = [...recipe.rendered.map(group => group.group), ...recipe.direct]
  assert.equal(new Set(names).size, names.length, 'Recipe has duplicate output group names')
  const alternatives = sampleGroups.map(group => Array.isArray(group) ? group : [group])
  assert.ok(names.every(name => alternatives.some(group => group.includes(name))) && alternatives.every(group => group.filter(name => names.includes(name)).length === 1),
    'Recipe must cover every runtime instrument group without unexpected output groups')
  for (const name of recipe.direct) ownKeys(index[name])

  const descriptors = []
  for (const entry of recipe.rendered) {
    const { group, source, notes, ordinals, reverseOrdinals, ...options } = entry
    assert.ok(Object.keys(options).every(key => ['effect', 'pitchShift', 'reverse', 'additionalRenderLength', 'bufferSourceOptions'].includes(key)), 'Unknown recipe render option')
    assert.ok(['reverb', 'freeverb'].includes(options.effect?.type), 'Recipe render requires a known Tone effect')
    if (options.effect.type === 'reverb') assert.ok(Number.isFinite(options.effect.decay) && options.effect.decay > 0, 'Invalid reverb decay')
    if (options.additionalRenderLength !== undefined) assert.ok(Number.isFinite(options.additionalRenderLength) && options.additionalRenderLength >= 0, 'Invalid additional render length')
    if (options.pitchShift !== undefined) assert.ok(Number.isFinite(options.pitchShift), 'Invalid pitch shift')
    if (options.reverse !== undefined) assert.equal(typeof options.reverse, 'boolean', 'Invalid reverse option')
    const collection = index[source]
    const keys = ownKeys(collection)
    if (notes !== undefined) {
      assert.ok(!Array.isArray(collection) && Array.isArray(notes) && notes.length && new Set(notes).size === notes.length && notes.every(note => typeof note === 'string' && note.length), 'Sampled render needs unique note keys and a note source collection')
      assert.equal(ordinals, undefined, 'Note render cannot specify source ordinals')
      assert.equal(reverseOrdinals, undefined, 'Note render cannot specify reversed source ordinals')
      const sources = Object.fromEntries(keys.map(key => [key, sourcePath(collection[key])]))
      for (const note of notes) descriptors.push({ group, note, sources, seed: seed + descriptors.length, ...options })
    } else if (Array.isArray(collection)) {
      const selection = ordinals ?? keys.map(Number)
      assert.ok(Array.isArray(selection) && selection.length && selection.every(ordinal => Number.isInteger(ordinal) && ordinal >= 0 && ordinal < collection.length), 'Invalid source ordinal selection')
      assert.equal(options.pitchShift, undefined, 'Array rendering uses source ordinals, not sampled-note pitch shifts')
      if (reverseOrdinals !== undefined) assert.ok(Array.isArray(reverseOrdinals) && reverseOrdinals.every(ordinal => selection.includes(ordinal)) && options.reverse === undefined, 'Invalid reversed source ordinal selection')
      for (const [ordinal, sourceOrdinal] of selection.entries()) descriptors.push({ group, ordinal, source: sourcePath(collection[sourceOrdinal]), seed: seed + descriptors.length, ...options,
        ...(reverseOrdinals ? { reverse: reverseOrdinals.includes(sourceOrdinal) } : {}) })
    } else {
      assert.equal(ordinals, undefined, 'Keyed render cannot specify source ordinals')
      assert.equal(reverseOrdinals, undefined, 'Keyed render cannot specify reversed source ordinals')
      assert.equal(options.pitchShift, undefined, 'Exact keyed rendering does not perform a sampled-note pitch shift')
      for (const note of keys) descriptors.push({ group, note, source: sourcePath(collection[note]), seed: seed + descriptors.length, ...options })
    }
  }
  return { descriptors, direct: recipe.direct }
}

/** Keep direct instruments byte-identical to the existing per-format media.
 * The sidecar must name the same original WAV object for each exact note or
 * ordinal, preventing an accidental array reorder or an instrument swap. */
export function selectDirectStageAssets(groups, originalIndex, originalManifest, variantIndex, variantManifest) {
  const originalAssets = new Map(originalManifest.selectedAssets.map(asset => [asset.publicUrl, asset]))
  const variantAssets = new Map(variantManifest.assets.map(asset => [asset.publicUrl, asset]))
  const index = {}, assets = new Map()
  for (const name of groups) {
    const source = originalIndex[name], candidate = variantIndex[name]
    const keys = ownKeys(source)
    assert.deepEqual(ownKeys(candidate), keys, 'Direct variant note/ordinal order changed')
    assert.equal(Array.isArray(candidate), Array.isArray(source), 'Direct variant collection shape changed')
    for (const key of keys) {
      const originalAsset = originalAssets.get(source[key])
      const variantAsset = variantAssets.get(candidate[key])
      assert.ok(originalAsset?.objectKey && variantAsset?.sourceObjectKey === originalAsset.objectKey, 'Direct variant source identity changed')
      assert.ok(Number.isSafeInteger(variantAsset.sizeBytes) && variantAsset.sizeBytes > 0, 'Invalid direct variant byte count')
      assets.set(candidate[key], { url: candidate[key], bytes: variantAsset.sizeBytes })
    }
    index[name] = candidate
  }
  return { index, assets: [...assets.values()] }
}
