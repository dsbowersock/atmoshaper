import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const NATIVE_TONE_WORKLET_FILE = 'native-tone-worklet.js'
export const NATIVE_TONE_WORKLET_URL = `/assets/core/${NATIVE_TONE_WORKLET_FILE}`

/** Apply the pinned standardized-audio-context Chromium input adapter before
 * packaging. The two pinned Tone processors receive messages but never post
 * or transfer process buffers, so the optional Firefox postMessage shim does
 * not apply. Reject changed registries that would invalidate those premises. */
export function wrapNativeToneWorkletRegistry(source) {
  assert.equal(typeof source, 'string')
  const names = [...source.matchAll(/registerProcessor\("([^"\n]+)"\s*,/g)].map(match => match[1]).sort()
  assert.deepEqual(names, ['bit-crusher', 'feedback-comb-filter'])
  assert.ok(!/\bpostMessage\b/.test(source), 'Revisit the native postMessage adapter for changed Tone processors')
  return `((registerProcessor) => {
${source}
})((name, Processor) => registerProcessor(name, class extends Processor {
  process(inputs, outputs, parameters) {
    return super.process(inputs.map(input => input.some(channel => channel.length === 0) ? [] : input), outputs, parameters);
  }
}));
registerProcessor('__atmo_native_tone_worklet', class extends AudioWorkletProcessor {
  process() { return false; }
});
`
}

/** Build the pinned Tone processor registry as a regular same-origin Android
 * asset. The temporary Node bundle executes only at build time; the packaged
 * file contains the real processor source rather than a generator or loader.
 * The ordinary offline-core file inventory binds the resulting asset hash. */
export async function buildNativeToneWorklet({ webpack, root, coreRoot }) {
  const temporary = await mkdtemp(path.join(tmpdir(), 'atmo-native-tone-worklet-'))
  try {
    const filename = 'registry.cjs'
    const compiler = webpack({
      mode: 'production', target: 'node', devtool: false,
      entry: path.join(root, 'scripts/native-tone-worklet-source.js'),
      output: { path: temporary, filename, library: { type: 'commonjs2' } },
      resolve: { modules: [path.join(root, 'node_modules'), 'node_modules'] },
      module: { rules: [{ test: /\.m?js$/, resolve: { fullySpecified: false } }] },
      optimization: { minimize: false },
    })
    await new Promise((resolve, reject) => compiler.run((error, stats) => {
      const failure = error ?? (stats?.hasErrors() ? new Error(stats.toString({ all: false, errors: true })) : undefined)
      compiler.close(closeError => failure || closeError ? reject(failure || closeError) : resolve())
    }))
    const require = createRequire(import.meta.url)
    const source = require(path.join(temporary, filename)).default
    // Detect a missing side-effect import or incompatible pinned registry
    // before the native player can ship an incomplete worklet module.
    await writeFile(path.join(coreRoot, NATIVE_TONE_WORKLET_FILE), wrapNativeToneWorkletRegistry(source))
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}
