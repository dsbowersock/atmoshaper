import test from 'node:test'
import assert from 'node:assert/strict'
import { savedMusicStopLabel, selectSyntheticEmulator } from '../scripts/music-performance/native.mjs'

test('saved music harness prefers the enabled station-wide Stop label and supports historical comparators', async () => {
  const label = nodes => savedMusicStopLabel({ hierarchy: async () => nodes })
  const old = { text: 'Stop', enabled: 'true' }
  const current = { text: 'Stop music', enabled: 'true' }
  assert.equal(await label([old, current]), 'Stop music')
  assert.equal(await label([{ ...current, enabled: 'false' }, old]), 'Stop')
  assert.equal(await label([{ ...current, 'visible-to-user': 'false' }, old]), 'Stop')
  assert.equal(await label([old]), 'Stop')
})

test('native harness refuses physical devices and unidentified emulators before running device commands', () => {
  const connected = 'List of devices attached\nemulator-5554\tdevice\nR12345\tdevice\nemulator-5556\toffline\n'
  assert.equal(selectSyntheticEmulator(connected, 'emulator-5554'), 'emulator-5554')
  assert.throws(() => selectSyntheticEmulator(connected, 'R12345'), /emulator/)
  assert.throws(() => selectSyntheticEmulator(connected, 'emulator-5556'), /online/)
  assert.throws(() => selectSyntheticEmulator(connected, 'emulator-5558'), /online/)
})

import { readAudioPackets } from '../scripts/music-performance/native-pcm.mjs'

test('emulator PCM transport retains split gRPC audio packets and their capture timestamps', () => {
  // AudioPacket: timestamp=150 microseconds and stereo S16 samples +8192/-8192.
  const body = Buffer.from([0x10, 0x96, 0x01, 0x1a, 0x04, 0x00, 0x20, 0x00, 0xe0])
  const record = Buffer.concat([Buffer.from([0, 0, 0, 0, body.length]), body])
  const received = []
  const consume = readAudioPackets(packet => received.push(packet))
  consume(record.subarray(0, 7))
  assert.deepEqual(received, [])
  consume(Buffer.concat([record.subarray(7), record]))
  assert.equal(received.length, 2)
  assert.equal(received[0].timestampMicros, 150)
  assert.deepEqual(received[0].channels.map(samples => [...samples]), [[0.25], [-0.25]])
  assert.deepEqual(received[0].pcm, Buffer.from([0, 0x20, 0, 0xe0]))
})

import { selectEmulatorRegistration } from '../scripts/music-performance/native.mjs'

test('PCM registration is accepted only for the selected AVD, serial and port', () => {
  const registration = 'avd.name=music-fixture\nport.serial=5558\ngrpc.port=8558\ngrpc.token=fixture-only-test-token\n'
  assert.equal(selectEmulatorRegistration(registration, { avd: 'music-fixture', serial: 'emulator-5558', port: 8558 }), 'fixture-only-test-token')
  assert.throws(() => selectEmulatorRegistration(registration, { avd: 'different', serial: 'emulator-5558', port: 8558 }), /does not match/)
  assert.throws(() => selectEmulatorRegistration(registration, { avd: 'music-fixture', serial: 'emulator-5556', port: 8558 }), /does not match/)
  assert.throws(() => selectEmulatorRegistration(registration, { avd: 'music-fixture', serial: 'emulator-5558', port: 8559 }), /does not match/)
})

import { assessPcmCoverage } from '../scripts/music-performance/native-pcm.mjs'

test('complete PCM evidence requires pre-Play attachment, uninterrupted timestamp coverage and full packets', () => {
  const signal = { sampleRate: 48000, frames: 96000, firstPacketMicros: 999000, firstPacketDurationMicros: 500,
    firstSignal: { frame: 48000, packetTimestampMicros: 2000000, packetDurationMicros: 10000 }, packetGaps: [], error: null, incompletePacketBytes: 0 }
  const input = { dispatchedEpochMs: 1000, returnedEpochMs: 1010 }
  assert.equal(assessPcmCoverage(signal, input, 1).complete, true)
  const late = assessPcmCoverage({ ...signal, firstPacketMicros: 1100000 }, input, 1)
  assert.equal(late.complete, false)
  assert.ok(late.reasons.includes('initial-coverage-missing'))
  for (const gapMicros of [-60000, 60000]) {
    assert.equal(assessPcmCoverage({ ...signal, packetGaps: [{ atFrame: 500, gapMicros }] }, input, 1).complete, false)
  }
  assert.equal(assessPcmCoverage({ ...signal, incompletePacketBytes: 2 }, input, 1).complete, false)
  assert.equal(assessPcmCoverage({ ...signal, frames: 95999 }, input, 1).complete, false)
  assert.equal(assessPcmCoverage(signal, { dispatchedEpochMs: 2500, returnedEpochMs: 2510 }, 1).complete, false)
})

test('audio stream reader exposes incomplete gRPC framing when capture ends', () => {
  const consume = readAudioPackets(() => assert.fail('Incomplete packet must not be emitted'))
  consume(Buffer.from([0, 0, 0, 0, 8, 0x10]))
  assert.equal(consume.pendingBytes(), 6)
})

import { parseNativeResourceSample, summarizeNativeResources } from '../scripts/music-performance/native.mjs'

test('native resource evidence attributes only bound WebView processes and retains sampled peak and post-Stop measurements', () => {
  const pkg = 'com.atmoshaper.app.development'
  const services = `* ServiceRecord{a u0 com.google.android.webview/org.chromium.content.app.SandboxedProcessService0}\n  app=ProcessRecord{b 22:com.google.android.webview:sandboxed_process0/u0i0}\n  * Client AppBindRecord{c ProcessRecord{d 11:${pkg}/u0a12}}\n* ServiceRecord{e u0 com.google.android.webview/org.chromium.content.app.SandboxedProcessService1}\n  app=ProcessRecord{f 33:com.google.android.webview:sandboxed_process1/u0i1}\n  * Client AppBindRecord{g ProcessRecord{h 44:another.app/u0a14}}`
  const parsed = parseNativeResourceSample({ pid: '11', services, cpu: '  PID[%CPU\n 11 1.0\n 22 2.0\n  PID[%CPU\n 11 9.5\n 22 20.0\n 33 99.0', memory: { 11: ' TOTAL PSS: 1234 TOTAL RSS: 4567', 22: ' TOTAL PSS: 2345 TOTAL RSS: 6789', 33: ' TOTAL PSS: 9999' } })
  assert.deepEqual(parsed.app, { pid: '11', cpuPercent: 9.5, pssKiB: 1234 })
  assert.deepEqual(parsed.webView, { pids: ['22'], cpuPercent: 20, pssKiB: 2345 })
  const retained = parseNativeResourceSample({ pid: '11', services: '', cpu: '', memory: { 11: ' TOTAL PSS: 1000' } })
  assert.equal(retained.app.cpuPercent, null)
  const exited = parseNativeResourceSample({ pid: '11', services: '', cpu: ' PID[%CPU\n 11 90.0\n PID[%CPU\n', memory: {} })
  assert.equal(exited.app.cpuPercent, null)
  assert.equal(retained.webView.pssKiB, null)
  const summary = summarizeNativeResources([{ phase: 'pre-play', ...retained }, { phase: 'preparation-or-hold', ...parsed }, { phase: 'post-stop', ...retained }])
  assert.equal(summary.app.peakSampledPssKiB, 1234)
  assert.equal(summary.app.retainedSampledPssKiB, 1000)
  assert.equal(summary.webView.peakSampledCpuPercent, 20)
  assert.equal(summary.webView.retainedSampledPssKiB, null)
})

import { bindNativeBuildProof, summarizeNativeAttempts } from '../scripts/music-performance/native.mjs'

test('native build receipt fingerprints the actual proof and separates reported from proven source', () => {
  const digest = 'a'.repeat(64)
  const reported = 'b'.repeat(40)
  const proof = Buffer.from(`{"assembled":true,"lintPassed":true,"sha256":"${digest}"}`)
  const binding = bindNativeBuildProof(proof, digest, reported)
  assert.equal(binding.apkSourceRevisionProven, null)
  assert.equal(binding.apkSourceRevisionReported, reported)
  assert.match(binding.proofSha256, /^[a-f0-9]{64}$/)
  assert.notEqual(binding.proofSha256, bindNativeBuildProof(Buffer.concat([proof, Buffer.from('\n')]), digest, reported).proofSha256)
  assert.throws(() => bindNativeBuildProof(proof, 'c'.repeat(64), reported), /proof mismatch/)
  const cleanProof = Buffer.from(JSON.stringify({ assembled: true, lintPassed: true, sha256: digest, cleanSource: true, sourceRevision: reported }))
  assert.equal(bindNativeBuildProof(cleanProof, digest, reported).apkSourceRevisionProven, reported)
  assert.throws(() => bindNativeBuildProof(cleanProof, digest, 'c'.repeat(40)), /source revision/)
})

test('native startup distribution retains missing, failed and left-censored attempts in its denominator', () => {
  const summary = summarizeNativeAttempts([
    { observed: true, pcmComplete: true, initialAttachmentCovered: true, readinessMs: 700, firstOutputSignal: { latestMillis: 900 } },
    { observed: true, pcmComplete: false, initialAttachmentCovered: false, readinessMs: 500, firstOutputSignal: { latestMillis: 400 } },
    { observed: false, pcmComplete: false, failure: 'warm prime failed' },
  ])
  assert.equal(summary.attempts, 3)
  assert.equal(summary.signalCount, 1)
  assert.equal(summary.p95Ms, 900)
  assert.equal(summary.within1s, 1)
  assert.equal(summary.completed, 1)
  assert.equal(summary.readyCount, 2)
  assert.equal(summary.leftCensored, 1)
})

import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test('native CLI attempts subsequent trials and writes all receipts when fixture data reset fails', { skip: process.platform === 'win32' }, async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), 'native-music-failure-'))
  try {
    const apk = path.join(fixture, 'preview.apk')
    const proof = path.join(fixture, 'proof.json')
    const adb = path.join(fixture, 'fixture-adb')
    const output = path.join(fixture, 'campaign')
    const sha256 = createHash('sha256').update('fixture APK').digest('hex')
    await writeFile(apk, 'fixture APK')
    await writeFile(proof, JSON.stringify({ sha256, assembled: true, lintPassed: true }))
    await writeFile(adb, `#!/usr/bin/env node
const write = text => require('node:fs').writeSync(1, text + '\\n')
const args = process.argv.slice(2).join(' ')
if (args.endsWith('devices')) write('emulator-5558\\tdevice')
else if (args.endsWith('emu avd name')) write('music-fixture')
else if (args.endsWith('atmoshaper-music-performance-fixture')) write('disposable music performance fixture')
else if (args.includes('pm path')) write('package:/data/app/fixture/base.apk')
else if (args.includes('sha256sum')) write('${sha256}  /data/app/fixture/base.apk')
else if (args.includes('settings get global')) write(args.endsWith('wifi_on') ? '1' : '0')
else if (args.includes('pm clear')) write('Failure')
`, { mode: 0o700 })
    await assert.rejects(promisify(execFile)(process.execPath, ['scripts/music-performance/native.mjs', '--adb', adb,
      '--serial', 'emulator-5558', '--avd', 'music-fixture', '--station', 'generative-fm-aisatsana', '--condition', 'fresh-cold',
      '--profile', 'simulated-reset-failure', '--attempts', '2', '--duration', '1', '--output', output, '--apk', apk, '--proof', proof]),
    error => { return error.code === 1 })
    const summary = JSON.parse(await readFile(path.join(output, 'run.json'), 'utf8'))
    assert.equal(summary.startup.attempts, 2)
    assert.equal(summary.startup.signalCount, 0)
    assert.equal(summary.attempts.length, 2)
    for (const row of summary.attempts) {
      const attempt = JSON.parse(await readFile(path.join(output, row.file), 'utf8'))
      assert.equal(attempt.stage, 'setup')
      assert.match(attempt.failure, /clear the disposable fixture data/)
    }
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('warm replay with a recreated service contributes only to the attempted count', () => {
  const summary = summarizeNativeAttempts([
    { observed: true, pcmComplete: true, initialAttachmentCovered: true, serviceSessionReused: true,
      readinessMs: 700, firstOutputSignal: { latestMillis: 900 } },
    { observed: true, pcmComplete: true, initialAttachmentCovered: true, serviceSessionReused: false,
      readinessMs: 100, firstOutputSignal: { latestMillis: 200 } },
  ])
  assert.equal(summary.attempts, 2)
  assert.equal(summary.completed, 1)
  assert.equal(summary.signalCount, 1)
  assert.equal(summary.readyCount, 1)
  assert.equal(summary.p50Ms, 900)
  assert.equal(summary.p50ReadinessMs, 700)
})

import { writeComplete } from '../scripts/music-performance/native-pcm.mjs'

test('native PCM and sidecar writes retain every byte when a file write is partial', () => {
  const data = Buffer.from([1, 2, 3, 4, 5])
  const stored = []
  const offsets = []
  writeComplete(1, data, 44, (_fd, buffer, offset, length, position) => {
    offsets.push(position)
    const written = Math.min(length, 2)
    stored.push(...buffer.subarray(offset, offset + written))
    return written
  })
  assert.deepEqual(offsets, [44, 46, 48])
  assert.deepEqual(stored, [...data])
  assert.throws(() => writeComplete(1, data, null, () => 0), /no progress/i)
})

import { matchNativeAttemptPreparation } from '../scripts/music-performance/native.mjs'

test('native attempt counters exclude a previous station replay and resource timings before the new request', () => {
  const first = { documentStart: 10_000, revision: 1, startedAt: 100, monotonicBeforePlay: 200 }
  const input = { dispatchedEpochMs: 90_000, returnedEpochMs: 90_010 }
  const snapshot = {
    documentStart: first.documentStart,
    preparation: { stationId: 'fixture', revision: 1, startedAt: 100, phases: {} },
    network: [{ startTime: 110, path: 'prime' }, { startTime: 240, path: 'replay' }],
  }
  const options = { stationId: 'fixture', previous: first, input, collectedAt: 91_000, readinessDocument: 10_000 }
  assert.equal(matchNativeAttemptPreparation(snapshot, options), null, 'a failed replay cannot inherit its prime receipt')
  const advanced = { ...snapshot, preparation: { ...snapshot.preparation, revision: 2, startedAt: 230 } }
  assert.deepEqual(matchNativeAttemptPreparation(advanced, options), {
    preparation: advanced.preparation, identity: { documentStart: 10_000, revision: 2, startedAt: 230 },
    network: [{ startTime: 240, path: 'replay' }],
  })
  assert.equal(matchNativeAttemptPreparation({ ...advanced,
    preparation: { ...advanced.preparation, startedAt: 190 } }, options), null, 'a current revision still must start after the pre-Play monotonic observation')
  assert.equal(matchNativeAttemptPreparation(advanced, { ...options, readinessDocument: 11_000 }), null)
  assert.equal(matchNativeAttemptPreparation(advanced, { ...options, input: undefined }), null)
  const recreated = { documentStart: 12_000, preparation: { stationId: 'fixture', revision: 1, startedAt: 40, phases: {} },
    network: [{ startTime: 50, path: 'new-document' }] }
  assert.deepEqual(matchNativeAttemptPreparation(recreated, { ...options, readinessDocument: 12_000 }), {
    preparation: recreated.preparation, identity: { documentStart: 12_000, revision: 1, startedAt: 40 },
    network: recreated.network,
  })
})

import { parseDefaultNetworkTransport } from '../scripts/music-performance/native.mjs'

test('controlled native data profiles require the actual default cellular transport rather than a modem setting alone', () => {
  const networks = `  Active default network: 101
Current Networks:
  NetworkAgentInfo{network{100} nc{[ Transports: WIFI Capabilities: INTERNET ]}}
  NetworkAgentInfo{network{101} nc{[ Transports: CELLULAR Capabilities: INTERNET ]}}
  NetworkAgentInfo{network{102} nc{[ Transports: CELLULAR|VPN Capabilities: INTERNET ]}}`
  assert.deepEqual(parseDefaultNetworkTransport(networks), { networkId: 101, transports: ['CELLULAR'] })
  assert.deepEqual(parseDefaultNetworkTransport(networks.replace('default network: 101', 'default network: 100')), { networkId: 100, transports: ['WIFI'] })
  assert.deepEqual(parseDefaultNetworkTransport(networks.replace('default network: 101', 'default network: 102')), { networkId: 102, transports: ['CELLULAR', 'VPN'] })
  assert.equal(parseDefaultNetworkTransport('Active default network: none'), null)
})
