import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import ts from 'typescript'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import * as nativePreparation from '../lib/native-station-preparation.js'
import * as sampleIndex from '../lib/atmosphere/generative-fm-sample-index.js'
import { mediaUrl, OfflinePackVerificationError } from '../lib/offline-media.js'

/** Execute the authored runtime with a closed dependency set; no real audio,
 * device store, provider or production authority enters these regressions. */
async function loadRuntime(relative,mocks,globals={}){
 const source=await readFile(new URL(relative,import.meta.url),'utf8')
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX}})
 const compiled={exports:{}}
 if (relative.endsWith('/offline-audio-runtime.ts')) {
  mocks['@/lib/native-station-preparation'] ??= nativePreparation
  mocks['@/lib/atmosphere/generative-fm-sample-index'] ??= sampleIndex
 }
 new Function('require','module','exports',...Object.keys(globals),outputText)(name=>{assert.ok(name in mocks,'Unexpected dependency: '+name);return mocks[name]},compiled,compiled.exports,...Object.values(globals))
 return compiled.exports
}

test('native links invoke the cancellable navigation callback only for handled navigation',async()=>{
 const calls=[]
 const {default:Link}=await loadRuntime('../native/web/platform/link.tsx',{
  react:{forwardRef:render=>render},'react/jsx-runtime':{jsx:(type,props)=>({type,props})},
  './navigation':{navigateNative:(path,replace)=>calls.push(['route',path,replace])},
 },{navigator:{onLine:false}})
 const event=overrides=>({button:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...overrides})
 const props={href:'/music',replace:true,onClick:()=>calls.push(['click']),onNavigate:()=>calls.push(['navigate'])}
 const anchor=Link(props,null),click=event()
 assert.equal('onNavigate' in anchor.props,false,'Next-only lifecycle callbacks never reach the DOM')
 anchor.props.onClick(click)
 assert.equal(click.defaultPrevented,true)
 assert.deepEqual(calls,[['click'],['navigate'],['route','/music',true]])
 calls.length=0
 const cancelled=event()
 Link({...props,onNavigate:notice=>{calls.push(['cancel']);notice.preventDefault()}},null).props.onClick(cancelled)
 assert.equal(cancelled.defaultPrevented,true);assert.deepEqual(calls,[['click'],['cancel']])
 // Verify React's actual overloaded-boolean attribute semantics rather than
 // assuming null means a download. Missing attributes keep native routing.
 for(const download of [undefined,null,false]){
  assert.doesNotMatch(renderToStaticMarkup(React.createElement('a',{href:'/music',download})),/\sdownload(?:=|\s|>)/)
  calls.length=0;Link({...props,download},null).props.onClick(event())
  assert.deepEqual(calls,[['click'],['navigate'],['route','/music',true]])
 }
 for(const download of [true,'','report.pdf'])assert.match(renderToStaticMarkup(React.createElement('a',{href:'/music',download})),/\sdownload=/)
 for(const [overrides,gesture] of [[{}, {ctrlKey:true}],[{target:'_blank'},{}],[{download:true},{}],[{download:''},{}],[{download:'report.pdf'},{}],[{href:'https://example.com'},{}],[{href:'//example.com'},{}],[{}, {button:1}],[{onClick:e=>e.preventDefault()},{}]]){
  calls.length=0
  Link({...props,...overrides},null).props.onClick(event(gesture))
  assert.equal(calls.some(([kind])=>kind==='navigate'||kind==='route'),false)
 }
})

test('station startup honors zero and reduced volume before transport starts; omitted volume retains its level',async()=>{
 const gains=[],atStart=[]
 class Gain{
  constructor(value){this.gain={value,rampTo:next=>{this.gain.value=next}};gains.push(this)}
  connect(){return this} toDestination(){return this} dispose(){}
 }
 const Tone={Gain,start:async()=>{},getContext:()=>({rawContext:{}}),Transport:{start(){atStart.push(gains.at(-1).gain.value)}}}
 const {createOfflineAudioRuntime}=await loadRuntime('../native/web/offline-audio-runtime.ts',{
  tone:Tone,'@generative-music/web-library':()=>({}),
  '@/lib/atmosphere/generative-fm-piece-loader':{loadGenerativeFmPieceModule:async()=>async()=>[()=>{},()=>()=>{}]},
  '@/lib/atmoshaper/ambient-audio-runtime':{},'@/lib/atmoshaper/generated-audio-runtime':{},
  '@/lib/offline-media':{readVerifiedOfflinePack:async()=>({files:[],sampleIndex:{}})},
  '@/lib/offline-station-transport':{createStationTransportScope:()=>({run:fn=>fn(),stop(){}})},
 })
 const previous=globalThis.window;globalThis.window={}
 try{
  for(const [volume,expected] of [[0,0],[0.25,10**(-48/20)],[undefined,10**(-24/20)]]){
   const runtime=createOfflineAudioRuntime({})
   assert.equal(await runtime.play({id:'fixture',kind:'station',station:{runtime:{pieceId:'fixture'}}},undefined,volume),true)
   assert.equal(atStart.at(-1),expected)
   runtime.volume('fixture',0);assert.equal(gains.at(-1).gain.value,0)
   await runtime.dispose()
  }
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous}
})

test('native ambient decoding marks only a verified saved recording with a confirmed encoding error', async () => {
 class Gain {
  toDestination() { return this }
  dispose() {}
 }
 const reported = []
 let failure = new DOMException('Unreadable fixture', 'EncodingError')
 const { createOfflineAudioRuntime } = await loadRuntime('../native/web/offline-audio-runtime.ts', {
  tone: { Gain }, '@generative-music/web-library': {}, '@/lib/atmosphere/generative-fm-piece-loader': {},
  '@/lib/atmoshaper/ambient-audio-runtime': { async createAmbientAtmoShaperAdapter() { throw failure } },
  '@/lib/atmoshaper/generated-audio-runtime': {}, '@/lib/offline-media': {}, '@/lib/offline-station-transport': {},
 })
 const sample = { url: 'https://media.atmoshaper.com/atmosphere/fixture.ogg', sha256: 'b'.repeat(64) }
 const saved = { files: [sample], revision: 'a'.repeat(64) }
 let pack = saved
 const runtime = createOfflineAudioRuntime({}, {
  activate: async () => {},
  prepareAmbientPack: async () => pack,
  async reportSavedDecodeFailure(id, file) { reported.push({ id, ...file }) },
 })
 const sound = { id: 'fixture-ambient', kind: 'ambient' }
 try {
  await assert.rejects(runtime.play(sound), { name: 'EncodingError' })
  pack = { files: [sample] }
  await assert.rejects(runtime.play(sound), { name: 'EncodingError' })
  pack = saved
  failure = new DOMException('Playback activation failed', 'NotAllowedError')
  await assert.rejects(runtime.play(sound), { name: 'NotAllowedError' })
  assert.deepEqual(reported, [{ id: sound.id, revision: saved.revision, ...sample }])
 } finally { await runtime.dispose() }
})

test('shared generative wrapper supplies the requested level before play rather than after it',async()=>{
 let startup,lateVolume=0
 const {startGenerativeFmPiece}=await loadRuntime('../native/web/platform/generative-fm.ts',{
  '@/lib/atmosphere/stations':{getAtmosphereStationById:()=>({id:'fixture'})},
  '@/lib/offline-media':{createOfflineMediaStore:()=>({})},
  '@/lib/native-media-source':{createNativePlaybackStore:()=>({})},
  '../offline-audio-runtime':{createOfflineAudioRuntime:()=>({async play(_item,_progress,volume){startup=volume;return true},volume(){lateVolume++},async dispose(){}})},
 })
 const handle=await startGenerativeFmPiece({station:{id:'fixture'},volume:0})
 assert.equal(startup,0);assert.equal(lateVolume,0)
 handle.setVolume(0.5);assert.equal(lateVolume,1)
 await handle.dispose()
})

test('Forget during delayed startup verification releases free-tool readiness without reviving claims',async()=>{
 const source=await readFile(new URL('../native/web/offline-backgrounds.tsx',import.meta.url),'utf8')
 const ast=ts.createSourceFile('offline-backgrounds.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX)
 const hook=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='useOfflineBackgroundAccess')
 const notify=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='notifyNativeAccessChange')
 const mutation=ast.statements.find(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.some(declaration=>declaration.name.getText(ast)==='nextAccessMutation'))
 assert.ok(hook&&notify&&mutation)
 const sourceWithPort=[mutation.getText(ast),notify.getText(ast),hook.getText(ast).replace('export function','function')].join('\n')
 const code=ts.transpileModule(sourceWithPort,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
 let cursor=0,mounted=false,releaseOld
 const values=[],effects=[],nativeChanges=[],window=new EventTarget(),now=Date.now()
 window.setInterval=()=>1;window.clearInterval=()=>{}
 window.atmoNativeAccessDocument='fixture-document'
 window.AtmoShaperBackgroundAccessChanged={postMessage:message=>nativeChanges.push(message)}
 const claims={device:'fixture-device',challenge:'fixture-challenge',issuedAt:now,owned:['fixture'],premiumUntil:null}
 let record={device:claims.device,receipt:'old',pending:{challenge:claims.challenge,at:now},lastIssuedAt:0,lastSeen:0},queue=Promise.resolve()
 const store={update(fn){const result=queue.then(async()=>{record=await fn(structuredClone(record));return structuredClone(record)});queue=result.catch(()=>{});return result}}
 const context={
  useState(initial){const slot=cursor++;if(!mounted)values[slot]=typeof initial==='function'?initial():initial;return [values[slot],value=>{values[slot]=typeof value==='function'?value(values[slot]):value}]},
  useRef(initial){const slot=cursor++;if(!mounted)values[slot]={current:initial};return values[slot]},
  useEffect(fn){if(!mounted)effects.push(fn)},createOfflineAccessStore:()=>store,
  verifyOfflineAccessReceipt:receipt=>receipt==='old'?new Promise(resolve=>{releaseOld=()=>resolve({...claims})}):Promise.resolve({...claims}),
  publicKeys:[],OFFLINE_ACCESS_REQUEST_TTL:600000,randomOfflineAccessId:()=> 'replacement-device',
  offlineBackgroundSnapshot:value=>({featureKeys:[],ownedBackgroundIds:value.owned}),window,
 }
 const executeHook=new Function(...Object.keys(context),code+';return useOfflineBackgroundAccess')(...Object.values(context))
 const render=()=>{cursor=0;const result=executeHook();mounted=true;return result}
 const settle=async()=>{for(let turn=0;turn<12;turn++)await new Promise(resolve=>setImmediate(resolve))}
 render();const cleanups=effects.map(fn=>fn())
 try{
  await settle();assert.equal(typeof releaseOld,'function');assert.equal(render().loaded,false)
  window.dispatchEvent(new CustomEvent('atmoshaper:offline-access',{detail:'fresh'}))
  await settle();assert.equal(render().canForget,true)
  await render().forget();releaseOld();await settle()
  const result=render();assert.equal(result.loaded,true);assert.equal(result.claims,null)
  assert.equal(result.canForget,false);assert.deepEqual(result.access.ownedBackgroundIds,[])
  assert.equal(record.receipt,null);assert.equal(record.device,'replacement-device')
  assert.deepEqual(nativeChanges,['replacing:1','replaced:1','removing:2','removed:2'].map(event=>'fixture-document:'+event))
 }finally{for(const cleanup of cleanups)cleanup?.()}
})

test('native station replay prepares current verified bytes, reuses pristine source PCM, and keeps generated buffers local', async () => {
 class Buffer {
  constructor(channels = 1, length = 4, sampleRate = 48_000) {
   this.numberOfChannels = channels; this.length = length; this.sampleRate = sampleRate
   this.data = Array.from({ length: channels }, () => new Float32Array(length))
  }
  getChannelData(channel) { return this.data[channel] }
  copyToChannel(data, channel) { this.data[channel].set(data) }
 }
 class Gain {
  toDestination() { return this }
  connect() { return this }
  dispose() {}
 }
 class ToneAudioBuffer {
  constructor(buffer) { this.buffer = buffer }
  get() { return this.buffer }
 }
 const reads = [], decodes = [], observations = [], libraries = []
 let prepared = 0, digest = 'original', mode = 'saved'
 const urls = ['one', 'two']
 const rawContext = {
  createBuffer: (channels, length, rate) => new Buffer(channels, length, rate),
  async decodeAudioData(bytes) {
   const marker = new Uint8Array(bytes)[0]
   decodes.push(marker)
   const result = new Buffer()
   result.getChannelData(0).fill(marker)
   return result
  },
 }
 const { createOfflineAudioRuntime } = await loadRuntime('../native/web/offline-audio-runtime.ts', {
  tone: { Gain, ToneAudioBuffer, start: async () => {}, getContext: () => ({ rawContext }), Transport: { start() {} } },
  '@generative-music/web-library': ({ provider }) => provider,
  '@/lib/atmosphere/generative-fm-piece-loader': { loadGenerativeFmPieceModule: async () => async ({ sampleLibrary }) => {
   libraries.push(sampleLibrary)
   assert.equal(await sampleLibrary.has(['generated', 'rendered']), false)
   const [two, one, duplicate] = await sampleLibrary.request({}, ['two', 'one', 'one'])
   observations.push([two.getChannelData(0)[0], one.getChannelData(0)[0]])
   assert.equal(one, duplicate)
   one.getChannelData(0)[0] = 99
   const rawGenerated = new Buffer(), offlineRendered = new Buffer()
   await sampleLibrary.save([['generated', rawGenerated], ['rendered', new ToneAudioBuffer(offlineRendered)]])
   assert.equal(await sampleLibrary.has(['generated', 'rendered']), true)
   assert.deepEqual(await sampleLibrary.request({}, ['generated', 'rendered']), [rawGenerated, offlineRendered])
   await assert.rejects(sampleLibrary.save([['invalid', new ToneAudioBuffer(undefined)]]), /Unsupported generated sample cache entry/)
   assert.equal(await sampleLibrary.has(['invalid']), false)
   return [() => {}, () => () => {}]
  } },
  '@/lib/atmoshaper/ambient-audio-runtime': {}, '@/lib/atmoshaper/generated-audio-runtime': {},
  '@/lib/offline-media': {}, '@/lib/native-station-preparation': nativePreparation,
  '@/lib/offline-station-transport': { createStationTransportScope: () => ({ run: fn => fn(), stop() {} }) },
 }, { AudioBuffer: Buffer, window: {} })
 const runtime = createOfflineAudioRuntime({}, {
  async prepareStationSamples() {
   prepared++
   const hashed = new Set()
   return {
    sampleIndex: {}, has: url => urls.includes(url),
    size: () => 1,
    savedSample: mode === 'saved' ? url => ({ url, revision: 'verified', sha256: digest }) : undefined,
    cacheIdentity: url => mode === 'saved' || hashed.has(url)
      ? `${mode}:verified:${url}:${url === 'one' ? digest : 'unchanged'}` : undefined,
    async read(url) {
     reads.push(url)
     hashed.add(url)
     return Uint8Array.of(url === 'two' ? 2 : digest === 'original' ? 1 : 3).buffer
    },
   }
  },
 })
 const station = { id: 'fixture', kind: 'station', station: { runtime: { pieceId: 'fixture' } } }
 try {
  assert.equal(await runtime.play(station), true)
  await runtime.stop(station.id)
  await libraries[0].save([['late', new ToneAudioBuffer(new Buffer())], ['invalid-late', new ToneAudioBuffer(undefined)]])
  assert.equal(await libraries[0].has(['late']), false)
  assert.equal(await libraries[0].has(['invalid-late']), false)
  assert.equal(await runtime.play(station), true)
  await runtime.stop(station.id)
  digest = 'replacement'
  assert.equal(await runtime.play(station), true)
  assert.equal(prepared, 3, 'reusing PCM never skips source verification')
  assert.deepEqual(observations, [[2, 1], [2, 1], [2, 3]])
  assert.deepEqual(reads, ['two', 'one', 'one'])
  assert.deepEqual(decodes, [2, 1, 3])
  await runtime.stop(station.id)
  mode = 'connected'; digest = 'original'
  assert.equal(await runtime.play(station), true)
  await runtime.stop(station.id)
  assert.equal(await runtime.play(station), true)
  await runtime.stop(station.id)
  digest = 'replacement'
  assert.equal(await runtime.play(station), true)
  assert.deepEqual(observations.slice(3), [[2, 1], [2, 1], [2, 3]])
  assert.deepEqual(reads.slice(3), ['two', 'one', 'two', 'one', 'two', 'one'], 'connected reuse still loads and hashes each source')
  assert.deepEqual(decodes.slice(3), [2, 1, 3], 'same connected bytes reuse only PCM in that trust domain')
 } finally { await runtime.dispose() }
})

test('native replacement does not admit new reads until canceled active work settles, and skips obsolete queued samples', async () => {
 class Gain {
  toDestination() { return this }
  connect() { return this }
  dispose() {}
 }
 const held = Promise.withResolvers()
 const admitted = Promise.withResolvers()
 const reads = [], played = []
 const rawContext = {
  async decodeAudioData() { return { length: 1, numberOfChannels: 1 } },
 }
 const { createOfflineAudioRuntime } = await loadRuntime('../native/web/offline-audio-runtime.ts', {
  tone: { Gain, start: async () => {}, getContext: () => ({ rawContext }), Transport: { start() {} } },
  '@generative-music/web-library': ({ provider }) => provider,
  '@/lib/atmosphere/generative-fm-piece-loader': { loadGenerativeFmPieceModule: async id => async ({ sampleLibrary }) => {
   await sampleLibrary.request({}, ['one', 'two', 'three'])
   return [() => {}, () => { played.push(id); return () => {} }]
  } },
  '@/lib/atmoshaper/ambient-audio-runtime': {}, '@/lib/atmoshaper/generated-audio-runtime': {},
  '@/lib/offline-media': {},
  '@/lib/offline-station-transport': { createStationTransportScope: () => ({ run: fn => fn(), stop() {} }) },
 }, { window: {} })
 const runtime = createOfflineAudioRuntime({}, {
  async prepareStationSamples(id) {
   return {
    sampleIndex: {}, has: () => true, size: () => 1,
    async read(url) {
     reads.push([id, url])
     if (id === 'old') {
      if (reads.length === 2) admitted.resolve()
      await held.promise
     }
     return new ArrayBuffer(1)
    },
   }
  },
 })
 const station = id => ({ id, kind: 'station', station: { runtime: { pieceId: id } } })
 const old = assert.rejects(runtime.play(station('old')), { name: 'AbortError' })
 try {
  await admitted.promise
  const latest = runtime.play(station('new'))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(reads, [['old', 'one'], ['old', 'two']])
  assert.deepEqual(runtime.preparationStats().samples, { active: 2, activeBytes: 2, peakActive: 2, peakBytes: 2, pending: 3 })
  held.resolve()
  await old
  assert.equal(await latest, true)
  assert.deepEqual(played, ['new'])
  assert.deepEqual(reads, [['old', 'one'], ['old', 'two'], ['new', 'one'], ['new', 'two'], ['new', 'three']])
 } finally { held.resolve(); await runtime.dispose() }
})

test('service handoff retains the incumbent through preparation and failure, with candidate publication separately authorized', async () => {
 const gains = new Map(), scheduled = [], released = [], activeSchedules = new Set()
 const mix = []
 const held = Promise.withResolvers(), entered = Promise.withResolvers()
 class Gain {
  constructor(value) { this.gain = { value, rampTo: next => { this.gain.value = next } } }
  toDestination() { return this }
  connect() { return this }
  dispose() {}
 }
 const { createOfflineAudioRuntime, StationRecoveryFailure } = await loadRuntime('../native/web/offline-audio-runtime.ts', {
  tone: { Gain, immediate: () => 0, start: async () => {}, getContext: () => ({ rawContext: {} }), Transport: { start() {} } },
  '@generative-music/web-library': () => ({}),
  '@/lib/atmosphere/generative-fm-piece-loader': { loadGenerativeFmPieceModule: async id => async ({ destination }) => {
   gains.set(id, destination.gain)
   if (id === 'held') { entered.resolve(); await held.promise }
   if (id === 'failed') throw Error('fixture failure')
   return [() => {
    released.push(id)
    if (id === 'cleanup-failure') throw Error('fixture cleanup failure')
   }, () => {
    if (id === 'schedule-failure' || id === 'cleanup-failure' || (id.startsWith('unrecoverable') && scheduled.includes(id))) {
     throw Error('fixture scheduling failure')
    }
    scheduled.push(id)
    activeSchedules.add(id)
    return () => activeSchedules.delete(id)
   }]
  } },
  '@/lib/atmoshaper/ambient-audio-runtime': {},
  '@/lib/atmoshaper/generated-audio-runtime': { createGeneratedAtmoShaperAdapter: () => ({
   async fadeIn() { mix.push('start') },
   async fadeOutAndDispose() { mix.push('stop') },
   async update(layer) { mix.push(layer.volume) },
  }) },
  '@/lib/offline-media': { readVerifiedOfflinePack: async () => ({ files: [], sampleIndex: {} }) },
  '@/lib/offline-station-transport': { createStationTransportScope: () => ({ run: fn => fn(), stop() {} }) },
 }, { window: {} })
 const runtime = createOfflineAudioRuntime({}, { continuousStations: true, async prepareStationSamples(_id, ownerKey) {
  if (ownerKey === 'sequential-success#saved-fail') throw Error('saved source unavailable')
  return { sampleIndex: {}, has: () => false, read: async () => { throw Error('unexpected sample') } }
 } })
 const station = id => ({ id, kind: 'station', station: { runtime: { pieceId: id } } })
 try {
  assert.equal(await runtime.play(station('current')), true)
  assert.equal(gains.get('current').value, 0, 'a prepared station remains inaudible')
  await runtime.commitStation('current')
  const level = gains.get('current').value
  assert.ok(level > 0)
  assert.equal(await runtime.play(station('current')), false, 'duplicate native active request cannot displace its graph')
  assert.equal(gains.get('current').value, level)
  assert.deepEqual(released, [])
  const pending = runtime.play(station('held'))
  await entered.promise
  assert.equal(gains.get('current').value, level)
  assert.deepEqual(released, [])
  await runtime.stop('held')
  held.resolve()
  assert.equal(await pending, false)
  await assert.rejects(runtime.play(station('failed')), /fixture failure/)
  assert.equal(gains.get('current').value, level)
  assert.equal(await runtime.play(station('newest')), true)
  assert.equal(gains.get('newest').value, 0)
  assert.deepEqual([...activeSchedules], ['current'])
  await runtime.commitStation('newest')
  assert.equal(gains.get('current').value, 0)
  assert.equal(gains.get('newest').value, level)
  assert.deepEqual(scheduled, ['current', 'newest'])
  assert.deepEqual(released, ['held', 'current'])

  // On constrained devices the ready graph waits for the incumbent fade.
  // Stop during that window must retire both handles without a late fade-in.
  assert.equal(await runtime.play(station('late')), true)
  const sequential = runtime.commitStation('late', true)
  assert.equal(gains.get('late').value, 0)
  assert.deepEqual([...activeSchedules], ['newest'])
  await Promise.all([runtime.stop('late'), runtime.stop('newest')])
  assert.equal(await sequential, false)
  assert.equal(gains.get('late').value, 0)
  assert.deepEqual([...activeSchedules], [])
  assert.deepEqual(released.slice(-2).sort(), ['late', 'newest'])

  assert.equal(await runtime.play(station('rollback')), true)
  await runtime.commitStation('rollback')
  assert.equal(await runtime.play(station('cancel-during-fade')), true)
  const cancelDuringFade = runtime.commitStation('cancel-during-fade', true)
  await runtime.stop('cancel-during-fade')
  assert.equal(await cancelDuringFade, false)
  assert.deepEqual([...activeSchedules], ['rollback'])
  assert.equal(gains.get('rollback').value, level)
  assert.equal(gains.get('cancel-during-fade').value, 0)
  assert.equal(await runtime.play(station('schedule-failure')), true)
  await assert.rejects(runtime.commitStation('schedule-failure', true), /fixture scheduling failure/)
  assert.deepEqual([...activeSchedules], ['rollback'], 'the incumbent schedule restarts after a failed sequential candidate')
  assert.equal(runtime.activeStationId(), 'rollback')
  assert.equal(gains.get('rollback').value, level)
  await runtime.stop('schedule-failure')
  assert.equal(await runtime.play(station('sequential-success')), true)
  await runtime.commitStation('sequential-success', true, () => {
    assert.deepEqual([...activeSchedules], ['sequential-success'], 'constrained scheduling never overlaps')
    assert.equal(gains.get('rollback').value, 0)
    assert.equal(gains.get('sequential-success').value, level)
  })
  const sameStation = { id: 'sequential-success', kind: 'station', station: { runtime: { pieceId: 'saved-source' } } }
  await assert.rejects(runtime.play(sameStation, undefined, undefined, undefined, 'sequential-success#saved-fail'), /saved source unavailable/)
  assert.equal(runtime.activeStationId(), 'sequential-success')
  assert.equal(runtime.activeStationKey(), 'sequential-success')
  assert.deepEqual([...activeSchedules], ['sequential-success'])
  assert.equal(gains.get('sequential-success').value, level)
  assert.equal(await runtime.play(sameStation, undefined, undefined, undefined, 'sequential-success#saved'), true)
  assert.deepEqual([...activeSchedules], ['sequential-success'])
  assert.equal(gains.get('saved-source').value, 0)
  await runtime.commitStation('sequential-success#saved', true)
  assert.deepEqual([...activeSchedules], ['saved-source'])
  assert.equal(runtime.activeStationId(), 'sequential-success')
  assert.equal(runtime.activeStationKey(), 'sequential-success#saved')

  await runtime.play({ kind: 'generated', id: 'noise:white' })
  await runtime.play(station('unrecoverable'))
  await runtime.commitStation('unrecoverable')
  await runtime.play(station('schedule-failure'))
  await assert.rejects(runtime.commitStation('schedule-failure', true), StationRecoveryFailure)
  assert.equal(runtime.activeStationKey(), null)
  assert.deepEqual([...activeSchedules], [])
  assert.deepEqual(released.slice(-2).sort(), ['schedule-failure', 'unrecoverable'])
  runtime.volume('noise:white', 0.25)
  assert.deepEqual(mix, ['start', 0.25])

  // Missing active ownership alone is insufficient when retirement throws.
  await runtime.play(station('unrecoverable-again'))
  await runtime.commitStation('unrecoverable-again')
  await runtime.play(station('cleanup-failure'))
  await assert.rejects(runtime.commitStation('cleanup-failure', true), /fixture cleanup failure/)
  assert.equal(runtime.activeStationKey(), null)
  assert.deepEqual(released.slice(-2).sort(), ['cleanup-failure', 'unrecoverable-again'])
 } finally { held.resolve(); await runtime.dispose() }
})

test('the service document authorizes only matching prepared revisions and serializes canceled candidate retirement', async () => {
 const held = Promise.withResolvers(), entered = Promise.withResolvers()
 const messages = [], events = [], localFetches = []
 const recovery = Promise.withResolvers()
 class StationRecoveryFailure extends AggregateError {}
 let activeKey = null
 const canonical = 'https://media.atmoshaper.com/atmosphere/generative-fm/fixture/sample.ogg'
 const window = { AtmoShaperAudioHost: { postMessage: value => messages.push(value) }, addEventListener() {} }
 class Gain { toDestination() { return this } dispose() {} }
 await loadRuntime('../native/web/native-audio-player.ts', {
  tone: { Gain },
  '@/lib/atmosphere/stations': { getAtmosphereStationById: id => ({ runtime: { pieceId: id } }) },
  '@/lib/atmoshaper/production-catalog-runtime': {},
  '@/lib/native-ambient-source': {},
  '@/lib/native-station-catalog': { hasNativeStationPlayer: () => true },
  '@/lib/native-station-sample-source': { async prepareNativeStationSamples(_item, _store, options) {
   if (options.isOnline !== false) await options.fetchImpl(canonical, { signal: options.signal })
  } },
  '@/lib/offline-media': { createOfflineMediaStore: () => ({}), mediaUrl, OfflinePackVerificationError },
  './offline-audio-runtime': { StationRecoveryFailure, createOfflineAudioRuntime: (_store, options) => ({
   activeStationKey: () => activeKey,
   async play(item, progress, _volume, _observe, ownerKey) {
    events.push(['prepare', item.id])
    await options.prepareStationSamples(item.id, ownerKey)
    progress(0.25)
    if (item.id === 'B') { entered.resolve(); await held.promise }
    return true
   },
   async stop(id) { events.push(['retire', id]) },
   async commitStation(id, sequential, onCommitted) {
    events.push(['publish', id, sequential])
    if (id === 'E') {
     activeKey = null
     await recovery.promise
     throw new StationRecoveryFailure([])
    }
    if (id === 'F') {
     activeKey = null
     throw Error('Unknown ownership')
    }
    activeKey = id
    onCommitted()
    return true
   },
  }) },
 }, { window, fetch: async (url, options) => {
  localFetches.push({ url: String(url), hasSignal: options.signal instanceof AbortSignal })
 } })
 const player = window.atmoNativeAudio
 const settle = () => new Promise(resolve => setImmediate(resolve))
 player.play('A', 1, 1)
 await settle()
 assert.ok(messages.includes('station-ready:1:1'))
 assert.deepEqual(events, [['prepare', 'A']])
 player.commitStation(1, 1)
 await settle()
 player.play('B', 1, 2)
 await entered.promise
 player.play('C', 1, 3)
 player.commitStation(1, 2)
 await settle()
 assert.deepEqual(events, [['prepare', 'A'], ['publish', 'A', false], ['prepare', 'B'], ['retire', 'B']])
 held.resolve()
 await settle()
 assert.ok(messages.includes('station-ready:1:3'))
 assert.equal(messages.includes('station-ready:1:2'), false)
 player.cancelStation(1, 2)
 player.commitStation(1, 3, true)
 await settle()
 assert.deepEqual(events.slice(-2), [['prepare', 'C'], ['publish', 'C', true]])
 player.play('C', 1, 4)
 await settle()
 assert.ok(messages.includes('station-already-active:1:4'))
 assert.deepEqual(events.slice(-2), [['prepare', 'C'], ['publish', 'C', true]])
 player.play('C', 1, 5, true)
 await settle()
 assert.deepEqual(events.slice(-2), [['publish', 'C', true], ['prepare', 'C']])
 assert.ok(messages.includes('station-ready:1:5'))
 assert.equal(messages.includes('station-already-active:1:5'), false)
 player.commitStation(1, 5)
 await settle()
 assert.deepEqual(events.at(-1), ['publish', 'C#saved', false])
 player.play('C', 1, 6, true)
 await settle()
 assert.ok(messages.includes('station-already-active:1:6'))
 player.stopStation(1)
 await settle()
 player.commitStation(1, 3)
 assert.deepEqual(events.at(-1), ['retire', 'C#saved'])
 player.play('D', 1, 7)
 player.play('D', 1, 8, true)
 await settle()
 assert.ok(messages.includes('station-ready:1:8'))
 assert.equal(messages.includes('station-ready:1:7'), false)
 assert.deepEqual(events.at(-1), ['prepare', 'D'])
 player.cancelStation(1, 8)
 await settle()
 assert.deepEqual(localFetches, [1, 2, 3].map(revision => ({
  url: canonical + '?atmoStationRequest=' + revision,
  hasSignal: true,
 })))

 player.play('D', 1, 9, true)
 await settle()
 player.commitStation(1, 9)
 await settle()
 player.play('E', 1, 10, true)
 await settle()
 player.commitStation(1, 10, true)
 player.play('F', 1, 11, true)
 await settle()
 assert.equal(messages.includes('station-ready:1:11'), false)
 recovery.resolve()
 await settle()
 assert.deepEqual(messages.slice(-3), ['station-recovery-failed:1:10', 'station-progress:1:11:25', 'station-ready:1:11'])
 player.cancelStation(1, 11)
 player.play('G', 1, 12, true)
 await settle()
 player.commitStation(1, 12)
 await settle()
 player.play('F', 1, 13, true)
 await settle()
 player.commitStation(1, 13, true)
 await settle()
 assert.equal(messages.at(-1), 'station-ownership-failed:1:13')
})
