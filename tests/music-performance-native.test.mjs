import test from 'node:test'
import assert from 'node:assert/strict'
import { selectSyntheticEmulator } from '../scripts/music-performance/native.mjs'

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
