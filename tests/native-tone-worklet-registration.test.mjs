import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { test } from 'node:test'
import { NATIVE_TONE_WORKLET_URL, wrapNativeToneWorkletRegistry } from '../scripts/native-tone-worklet.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const dependency = path.join(path.dirname(require.resolve('standardized-audio-context/package.json')),
  'build/es2019/factories/add-audio-worklet-module.js')

/** Exercise the patched pinned factory at its dependency-injection seam. The
 * test transpiles the installed ESM distribution to CommonJS as the application
 * bundle does, then provides observable native context and module registration
 * adapters. Browser PCM and the installed Android player are tested separately. */
function registrationFixture({ native = true, offline = false, supported = true, hold = false } = {}) {
  const calls = []
  const backup = { id:'backup', audioWorklet:{ addModule: async (url, options) => { calls.push(['add', 'backup', url, options.credentials]) } } }
  let completePrimary
  const primary = { id:'primary' }
  if (supported) primary.audioWorklet = { addModule: (url, options) => {
    calls.push(['add', 'primary', url, options.credentials])
    return hold ? new Promise(resolve => { completePrimary = resolve }) : Promise.resolve()
  } }
  const ongoing = new WeakMap(), resolved = new WeakMap()
  const compiled = ts.transpileModule(readFileSync(dependency,'utf8'), { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020 } }).outputText
  const sandbox = {
    exports: {}, Blob,
    URL: { createObjectURL: () => { calls.push(['create-blob']);return 'blob:browser-wrapper' }, revokeObjectURL: url => calls.push(['revoke',url]) },
    require(id) {
      if (id === '../globals') return { NODE_NAME_TO_PROCESSOR_CONSTRUCTOR_MAPS:new WeakMap() }
      if (id === '../helpers/is-constructible') return { isConstructible: () => true }
      if (id === '../helpers/split-import-statements') return { splitImportStatements: source => ['',source] }
      throw new Error(`Unexpected import ${id}`)
    },
    ...(native && { __ATMO_NATIVE_TONE_WORKLET_URL__: NATIVE_TONE_WORKLET_URL }),
  }
  vm.runInNewContext(compiled,sandbox)
  const add = sandbox.exports.createAddAudioWorkletModule(
    () => true, () => new Error('Unsupported'),
    () => { throw new Error('Unexpected fallback code evaluation') }, () => {},
    async url => { calls.push(['fetch',url]);return ['processor source','https://app.example/worklet.js'] },
    () => primary, () => backup, context => offline && context === primary,
    function NativeWorkletNode(context, name) { calls.push(['sentinel',context.id,name]) },
    ongoing,resolved,() => true, {},
  )
  const context = {}
  return { add: url => add(context,url), calls, release: () => completePrimary(), ongoing,resolved,context }
}

test('the fixed native worklet loads only in the native and backup contexts, deduplicates, and verifies registration', async () => {
  const f = registrationFixture({ hold:true })
  const first = f.add(NATIVE_TONE_WORKLET_URL)
  const duplicate = f.add(NATIVE_TONE_WORKLET_URL)
  assert.equal(first, duplicate)
  await Promise.resolve()
  assert.deepEqual(f.calls, [['add','primary',NATIVE_TONE_WORKLET_URL,'omit']])
  f.release()
  await first
  await f.add(NATIVE_TONE_WORKLET_URL)
  assert.deepEqual(f.calls, [
    ['add','primary',NATIVE_TONE_WORKLET_URL,'omit'],
    ['add','backup',NATIVE_TONE_WORKLET_URL,'omit'],
    ['sentinel','backup','__atmo_native_tone_worklet'],
  ])
  assert.ok(f.resolved.get(f.context).has(NATIVE_TONE_WORKLET_URL))
})

test('the fixed native worklet loads once in an offline context without a backup', async () => {
  const f = registrationFixture({ offline:true })
  await f.add(NATIVE_TONE_WORKLET_URL)
  assert.deepEqual(f.calls, [
    ['add','primary',NATIVE_TONE_WORKLET_URL,'omit'],
    ['sentinel','primary','__atmo_native_tone_worklet'],
  ])
})

test('the fixed native worklet fails closed when the underlying browser has no AudioWorklet', async () => {
  const f = registrationFixture({ supported:false })
  await assert.rejects(f.add(NATIVE_TONE_WORKLET_URL), { name:'SyntaxError' })
  assert.deepEqual(f.calls, [])
  assert.equal(f.ongoing.has(f.context), false)
  assert.equal(f.resolved.has(f.context), false)
})

test('ordinary web loading and non-bundled URLs retain the existing standardized wrapper', async () => {
  for (const [native,url] of [[false,NATIVE_TONE_WORKLET_URL],[true,'/other-worklet.js']]) {
    const f = registrationFixture({ native,offline:true })
    await f.add(url)
    assert.deepEqual(f.calls, [
      ['fetch',url],['create-blob'],['add','primary','blob:browser-wrapper','omit'],
      ['sentinel','primary','__sac1'],['revoke','blob:browser-wrapper'],
    ])
  }
})

test('the generated native wrapper preserves connected samples, normalizes empty input channels and registers its sentinel', () => {
  const registered = new Map(), observed = []
  const source = `class Probe extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{name:'probe'}] }
    process(inputs, outputs, parameters) { observed.push({inputs, outputs, parameters}); return true; }
  }
  registerProcessor("bit-crusher", Probe);
  registerProcessor("feedback-comb-filter", Probe);`
  vm.runInNewContext(wrapNativeToneWorkletRegistry(source), {
    AudioWorkletProcessor:class {}, registerProcessor:(name, processor) => registered.set(name, processor), observed,
  })
  const connected = [new Float32Array([1, 2])]
  const empty = [new Float32Array(0), new Float32Array([3, 4])]
  const output = [[new Float32Array(2)]]
  const parameters = { probe:new Float32Array([1]) }
  const Processor = registered.get('feedback-comb-filter')
  assert.equal(Processor.parameterDescriptors[0].name,'probe')
  assert.equal(new Processor().process([connected, empty], output, parameters),true)
  assert.equal(observed[0].inputs[0], connected)
  assert.equal(observed[0].inputs[1].length,0)
  assert.equal(empty.length,2)
  assert.equal(observed[0].outputs,output)
  assert.equal(observed[0].parameters,parameters)
  assert.equal(new (registered.get('__atmo_native_tone_worklet'))().process(),false)
  assert.throws(() => wrapNativeToneWorkletRegistry(source + '\nport.postMessage(buffer);'), /postMessage/)
})
