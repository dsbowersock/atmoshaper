import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'
import { createPriorityStageAssetUrl, selectDirectStageAssets } from './priority-stage-recipe.mjs'
import { WEB_AUDIO_SIDECAR_FORMATS } from '../../lib/atmosphere/web-audio-format-pilot.js'
import { assertGenerativeFmSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'
import { getPlayableAtmosphereStations } from '../../lib/atmosphere/stations.js'
import { downloadOfflinePack, mediaUrl } from '../../lib/offline-media.js'

const { values } = parseArgs({ options: {
  metadata: { type:'string' }, receipt: { type:'string' }, output: { type:'string' }, ffmpeg: { type:'string' }, current: { type:'string' },
} })
assert.ok(values.metadata && values.receipt && values.output && values.current, 'Supply frozen source metadata, exact prior/verified source files and a new local fixture directory')
const root = resolve(values.metadata), output = resolve(values.output), receiptPath = resolve(values.receipt)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding:'utf8' }).trim()
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding:'utf8' }).trim(), '', 'Require clean source')
const piece = 'eyes-closed', glissGroup = 'dan-tranh-gliss-ps', pianoGroup = 'vsco2-piano-mf'
const station = getPlayableAtmosphereStations().find(entry => entry.id === 'generative-fm-' + piece)
const formats = [{ id:'wav', extension:'wav', contentType:'audio/wav' }, ...WEB_AUDIO_SIDECAR_FORMATS]
const receiptBytes = await readFile(receiptPath), receipt = JSON.parse(receiptBytes)
assert.equal(receipt.complete, true)
assert.equal(receipt.commit, 'cb27695e499c6028bcbedf82f2e5808f5fdd08fa')
const manifestBytes = await readFile(receipt.manifest)
assert.equal(hash(manifestBytes), receipt.manifestSha256)
const file = receipt.files.find(entry => entry.group === glissGroup && entry.ordinal === 0)
assert.equal(file.file, 'dan-tranh-gliss-ps/1.wav')
assert.equal(file.gitBlobSha1, 'd50b4597a6ca47757ce9e5e0a33291a82a026bac')
assert.equal(file.sha256, '32ff178a12b0d4d127f90ff17ad732ff6cb7682572221dab79ac8cb984a29b0b')
const original = await readFile(join(dirname(receiptPath), file.file))
assert.equal(original.length, file.bytes)
assert.equal(hash(original), file.sha256)
assert.equal(createHash('sha1').update('blob ' + original.length + '\0').update(original).digest('hex'),file.gitBlobSha1)
const current = await readFile(resolve(values.current))
assert.equal(current.length, 6308586)
assert.equal(hash(current), '4a01daf355e36fd9d7c070aaccad1622c1734d782a05a61839124e585607680f', 'Exact frozen current glissando checksum')
const frozen = {}
for (const format of formats) {
  const indexBytes = await readFile(join(root, `${piece}-${format.id}-sampleIndexes.json`))
  const manifestBytes = await readFile(join(root, `${piece}-${format.id}-downloadManifests.json`))
  const index = JSON.parse(indexBytes), manifest = JSON.parse(manifestBytes)
  assert.equal(index[glissGroup].length,25)
  assert.equal(Object.keys(index[pianoGroup]).length,23)
  frozen[format.id] = { index, manifest, indexSha256:hash(indexBytes), manifestSha256:hash(manifestBytes) }
  if (format.id !== 'wav') selectDirectStageAssets([glissGroup,pianoGroup], frozen.wav.index, frozen.wav.manifest, index, manifest)
}
const originalFirstUrl = frozen.wav.index[glissGroup][0]
const originalFirstAsset = frozen.wav.manifest.selectedAssets.find(asset => asset.publicUrl === originalFirstUrl)
assert.equal(originalFirstAsset.sizeBytes, current.length)
const identity = { originalSha256:file.sha256, previousSha256:hash(current), frozen:formats.map(format => frozen[format.id].indexSha256) }
const prefix = `https://media.atmoshaper.com/atmosphere/generative-fm/${piece}/local-render-original-gliss-${hash(Buffer.from(JSON.stringify(identity))).slice(0,16)}/`
await mkdir(output, { recursive:false })
const storedFiles = new Map(), records = {}, indexes = {}, unchanged = []
async function store(bytes, extension, url) {
  const sha256 = hash(bytes), file = sha256 + '.' + extension
  const record = {file,bytes:bytes.length,sha256}
  if (!storedFiles.has(file)) await writeFile(join(output,file),bytes,{flag:'wx'})
  storedFiles.set(file,record)
  if (url) records[url] = record
  return record
}
const originalMaster = await store(original,'wav')
const previousMaster = await store(current,'wav')
const replaced = {}, variants = {}, ffmpeg = values.ffmpeg ?? 'ffmpeg'
for (const format of formats) {
  const {index, manifest} = frozen[format.id]
  const assets = new Map((format.id === 'wav' ? manifest.selectedAssets : manifest.assets).map(asset => [asset.publicUrl,asset]))
  const selected = {}
  let replacement = originalMaster
  if (format.id !== 'wav') {
    const path = join(output, 'original-encoded.' + format.extension)
    execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-n','-i',join(output,originalMaster.file),...format.ffmpegOutputArgs,path])
    replacement = await store(await readFile(path),format.extension)
  }
  for (const [group,collection] of Object.entries(index)) {
    const entries = []
    for (const [role,url] of Object.entries(collection)) {
      const asset = assets.get(url)
      assert.ok(asset && Number.isSafeInteger(asset.sizeBytes) && asset.sizeBytes > 0)
      const selectedOriginal = group === glissGroup && role === '0'
      let record = replacement
      if (!selectedOriginal) {
        // Copy every untouched ordered/keyed role's exact existing bytes. The
        // full pack remains compatible even though playback only reads ordinal 0.
        const sourceUrl = mediaUrl(url)
        assert.ok(new URL(sourceUrl).pathname.startsWith(`/atmosphere/generative-fm/${piece}/`))
        const response = await fetch(sourceUrl,{signal:AbortSignal.timeout(30000),redirect:'error'})
        assert.ok(response.ok,`Frozen public audio read failed ${sourceUrl}`)
        const bytes = Buffer.from(await response.arrayBuffer())
        assert.equal(bytes.length,asset.sizeBytes)
        record = await store(bytes,format.extension)
      }
      const localUrl = createPriorityStageAssetUrl(prefix,format,group,role,record.sha256)
      records[localUrl] = record; entries.push([role,localUrl])
      if (selectedOriginal) {
        replaced[format.id] = {group,role,previousUrl:url,localUrl,...record}
        variants[format.id] = '/candidate/' + record.file
      } else unchanged.push({format:format.id,group,role,originalUrl:url,localUrl,...record})
    }
    selected[group] = Array.isArray(collection) ? entries.map(([,url])=>url) : Object.fromEntries(entries)
  }
  indexes[format.id] = assertGenerativeFmSampleIndex(selected,station.runtime.sampleNameGroups)
}
assert.equal(unchanged.length,47 * formats.length)
let browserVersion, decodedComparison
await withToneFixture(new URL('./render-sample-page.js',import.meta.url),async(browser,newPage)=>{
  browserVersion = browser.version()
  const page = await newPage(async route => {
    const file = basename(new URL(route.request().url()).pathname)
    return storedFiles.has(file) && route.request().method() === 'GET'
      ? route.fulfill({contentType:'application/octet-stream',path:join(output,file)}) : route.abort()
  })
  try {
    decodedComparison = await page.evaluate(({reference,variants})=>window.compareStationAsset(reference,variants),{reference:'/candidate/'+originalMaster.file,variants})
    assert.equal(decodedComparison.wav.peakError,0)
    assert.ok(Object.values(decodedComparison).every(value=>value.nonFinite===0 && Number.isFinite(value.correlation) && value.duration>=240.5))
  } finally { await page.close() }
})
const provenance = {sourceRevision,browserVersion,ffmpeg:execFileSync(ffmpeg,['-version'],{encoding:'utf8'}).split('\n')[0],original:{...file,receiptSha256:hash(receiptBytes),manifestSha256:receipt.manifestSha256,local:originalMaster},
  previous:{url:originalFirstUrl,local:previousMaster},frozen:formats.map(format=>({format:format.id,indexSha256:frozen[format.id].indexSha256,manifestSha256:frozen[format.id].manifestSha256})),unchanged,replaced,decodedComparison}
const packSizes = {}
// Both optional pack shapes use the same authentic selected recording and
// unchanged piano bytes. The complete variant retains the legacy cardinality;
// the single-gliss variant measures the upstream score's actual one-recording
// collection. Both leave the existing ordinary pack and its references intact.
for (const singleGliss of [false,true]) {
  const references = {}, retained = {}
  const variant = singleGliss ? 'original-only' : 'original-with-legacy-ordinals'
  for (const format of formats) {
    const index = {...indexes[format.id]}
    if (singleGliss) index[glissGroup] = index[glissGroup].slice(0,1)
    assertGenerativeFmSampleIndex(index,station.runtime.sampleNameGroups)
    const assets = [...new Set(Object.values(index).flatMap(collection=>Object.values(collection)))].map(publicUrl=>({publicUrl,sizeBytes:records[publicUrl].bytes,sha256:records[publicUrl].sha256}))
    const base = prefix + format.id + '/' + variant + '/'
    const reference = {revision:1,sampleIndex:{url:base+'sample-index.json'},manifest:{url:base+'manifest.json'}}
    reference.sampleIndex.sha256 = (await store(Buffer.from(JSON.stringify(index)),'json',reference.sampleIndex.url)).sha256
    reference.manifest.sha256 = (await store(Buffer.from(JSON.stringify({assets})),'json',reference.manifest.url)).sha256
    for (const url of [...assets.map(asset=>asset.publicUrl),reference.sampleIndex.url,reference.manifest.url]) retained[url] = records[url]
    references[format.id] = reference
  }
  const item = {id:station.id,title:station.title,kind:'station',station:{...station,runtime:{...station.runtime,optimizedOfflineMedia:references.opus}}}
  const optimized = await downloadOfflinePack(item,{async put(){}},{optimized:true,fetchImpl:async url=>{
    const record = retained[url]; assert.ok(record)
    const bytes = await readFile(join(output,record.file)); assert.equal(hash(bytes),record.sha256)
    return new Response(bytes)
  }})
  const fixture = {stationId:station.id,reference:references.opus,references,records:retained,
    optimized:{bytes:optimized.bytes,revision:optimized.revision,files:optimized.files.map(({url,bytes,sha256})=>({url,bytes,sha256}))},
    provenance:{...provenance,variant},results:[]}
  const filename = singleGliss ? 'fixture-original-only.json' : 'fixture.json'
  await writeFile(join(output,filename), JSON.stringify(fixture,null,2)+'\n',{flag:'wx'})
  packSizes[variant] = optimized.bytes
  console.log(JSON.stringify({station:station.id,variant,fixture:join(output,filename),optimizedBytes:optimized.bytes}))
}
assert.ok(packSizes['original-only'] < packSizes['original-with-legacy-ordinals'])
console.log(JSON.stringify({station:station.id,retainedLegacyRoles:unchanged.length,replaced,decodedComparison,packSizes}))
