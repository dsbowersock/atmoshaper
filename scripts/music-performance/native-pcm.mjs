import { connect, constants } from 'node:http2'
import { closeSync, ftruncateSync, openSync, writeSync } from 'node:fs'
import { createSignalWindow, readSignalFrames } from './signal.mjs'

const sampleRate = 48_000
const frameBytes = 4

/** Decode the SDK's AudioPacket protobuf without a separate protobuf runtime.
 * AudioFormat is requested as 48 kHz stereo signed 16-bit little-endian PCM. */
function decodeAudioPacket(bytes) {
  let offset = 0
  function varint() {
    let decoded = 0
    let scale = 1
    while (offset < bytes.length && scale <= 2 ** 56) {
      const byte = bytes[offset++]
      decoded += (byte & 0x7f) * scale
      if (!(byte & 0x80)) return decoded
      scale *= 128
    }
    throw new Error('Malformed emulator audio protobuf')
  }
  let timestampMicros, pcm
  while (offset < bytes.length) {
    const tag = varint()
    const field = tag >> 3
    const wire = tag & 7
    if (wire === 0) {
      const value = varint()
      if (field === 2) timestampMicros = value
    } else if (wire === 2) {
      const length = varint()
      if (offset + length > bytes.length) throw new Error('Truncated emulator audio protobuf')
      if (field === 3) pcm = bytes.subarray(offset, offset + length)
      offset += length
    } else {
      throw new Error('Unsupported emulator audio protobuf field')
    }
  }
  if (!Number.isSafeInteger(timestampMicros) || !pcm?.length || pcm.length % frameBytes) {
    throw new Error('Incomplete stereo PCM audio packet')
  }
  const channels = [new Float32Array(pcm.length / frameBytes), new Float32Array(pcm.length / frameBytes)]
  for (let frame = 0; frame < channels[0].length; frame += 1) {
    for (let channel = 0; channel < 2; channel += 1) {
      const sample = pcm.readInt16LE(frame * frameBytes + channel * 2)
      channels[channel][frame] = sample === 32767 ? 1 : sample / 32768
    }
  }
  return { timestampMicros, pcm, channels }
}

/** HTTP/2 may split or coalesce gRPC messages arbitrarily. Deliver complete
 * uncompressed audio packets and reject incomplete or oversized messages. */
export function readAudioPackets(onPacket) {
  let buffered = Buffer.alloc(0)
  const consume = chunk => {
    buffered = Buffer.concat([buffered, chunk])
    while (buffered.length >= 5) {
      const size = buffered.readUInt32BE(1)
      if (buffered[0] !== 0 || size > 1024 * 1024) throw new Error('Unsupported gRPC audio frame')
      if (buffered.length < size + 5) return
      onPacket(decodeAudioPacket(buffered.subarray(5, size + 5)))
      buffered = buffered.subarray(size + 5)
    }
  }
  consume.pendingBytes = () => buffered.length
  return consume
}

/** The emulator can timestamp any position in a packet. Require conservative
 * pre-Play coverage and an uninterrupted, full-length captured signal. */
export function assessPcmCoverage(signal, input, seconds) {
  const packet = signal.firstSignal
  const completeInput = Number.isFinite(input?.dispatchedEpochMs) && Number.isFinite(input?.returnedEpochMs)
  const initialAttachmentCovered = Boolean(completeInput && Number.isFinite(signal.firstPacketMicros) &&
    Number.isFinite(signal.firstPacketDurationMicros) &&
    (signal.firstPacketMicros + signal.firstPacketDurationMicros) / 1000 <= input.dispatchedEpochMs)
  let firstOutputSignal = null
  let signalSecondsAfterFirstOutput = null
  if (packet && completeInput) {
    const packetMillis = packet.packetTimestampMicros / 1000
    const uncertainty = packet.packetDurationMicros / 1000
    firstOutputSignal = { earliestMillis: packetMillis - uncertainty - input.returnedEpochMs,
      latestMillis: packetMillis + uncertainty - input.dispatchedEpochMs,
      contaminatedBeforePlay: packetMillis - uncertainty < input.dispatchedEpochMs }
    signalSecondsAfterFirstOutput = (signal.frames - packet.frame) / signal.sampleRate
  }
  const reasons = []
  if (!completeInput) reasons.push('input-unobserved')
  if (!initialAttachmentCovered) reasons.push('initial-coverage-missing')
  if (signal.error) reasons.push('stream-error')
  if (signal.incompletePacketBytes) reasons.push('partial-packet')
  if (signal.packetGaps.length) reasons.push('timestamp-discontinuity')
  if (!firstOutputSignal) reasons.push('no-signal')
  if (firstOutputSignal?.contaminatedBeforePlay) reasons.push('possible-pre-play-signal')
  if (signalSecondsAfterFirstOutput < seconds) reasons.push('short-hold')
  return { complete: reasons.length === 0, reasons, initialAttachmentCovered, firstOutputSignal, signalSecondsAfterFirstOutput }
}

function wavHeader(bytes) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0); header.writeUInt32LE(bytes + 36, 4)
  header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22)
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * frameBytes, 28)
  header.writeUInt16LE(frameBytes, 32); header.writeUInt16LE(16, 34)
  header.write('data', 36); header.writeUInt32LE(bytes, 40)
  return header
}

/** Write a complete buffer even when the filesystem accepts a partial write. */
export function writeComplete(fd, buffer, position = null, write = writeSync) {
  let offset = 0
  while (offset < buffer.length) {
    const written = write(fd, buffer, offset, buffer.length - offset, position === null ? null : position + offset)
    if (written <= 0) throw Error('PCM write made no progress.')
    offset += written
  }
}

/** Capture Android emulator output (including hardware emulation) through the
 * SDK's local EmulatorController.streamAudio RPC. Packet gaps are retained as
 * candidate capture gaps because this endpoint can block when no audio runs. */
export function startEmulatorPcm({ port, file, threshold, authToken }) {
  const fd = openSync(file, 'wx')
  const timingFile = file.replace(/\.wav$/, '.packets.ndjson')
  const packetFd = openSync(timingFile, 'wx')
  writeComplete(fd, wavHeader(0))
  const client = connect(`http://127.0.0.1:${port}`)
  const stream = client.request({
    ':method': 'POST', ':path': '/android.emulation.control.EmulatorController/streamAudio',
    'content-type': 'application/grpc', te: 'trailers',
    authorization: `Bearer ${authToken}`,
  })
  const state = { sampleRate, channels: 2, format: 's16le', frames: 0, packets: 0,
    requestDispatchedEpochMs: null, transportConnectedEpochMs: null, responseReceivedEpochMs: null, firstPacketArrivalEpochMs: null,
    firstPacketMicros: null, firstPacketDurationMicros: null, incompletePacketBytes: 0, lastPacketMicros: null, firstSignal: null, packetGaps: [], windows: [],
    packetTimingFile: timingFile.split(/[\\/]/).at(-1), error: null }
  let window = createSignalWindow(0)
  let previousDuration = 0
  let persistedTimingBytes = 0
  let closed = false
  const finishWindow = () => {
    if (!window.frames) return
    const { previous, ...metrics } = window
    state.windows.push(metrics)
    window = createSignalWindow(state.frames, previous)
  }
  const fail = error => { if (!closed) state.error ??= String(error?.message ?? error) }
  client.on('error', fail)
  client.on('connect', () => { state.transportConnectedEpochMs = performance.timeOrigin + performance.now() })
  stream.on('error', fail)
  stream.on('response', headers => {
    state.responseReceivedEpochMs = performance.timeOrigin + performance.now()
    if (headers[':status'] !== 200) fail(`Emulator gRPC HTTP status ${headers[':status']}`)
    if (headers['grpc-status'] && headers['grpc-status'] !== '0') fail(`Emulator gRPC status ${headers['grpc-status']}`)
  })
  stream.on('trailers', headers => {
    if (headers['grpc-status'] !== '0' && !closed) fail(`Emulator gRPC status ${headers['grpc-status']}`)
  })
  stream.on('end', () => { if (!closed) fail('Emulator audio stream ended before capture stopped') })
  const consume = readAudioPackets(packet => {
    if (closed) return
    const count = packet.channels[0].length
    const packetDuration = count / sampleRate * 1_000_000
    if (state.lastPacketMicros !== null) {
      const gap = packet.timestampMicros - state.lastPacketMicros - previousDuration
      // Packet timestamps are uncertain by roughly one packet duration.
      const uncertaintyMicros = Math.max(packetDuration, previousDuration)
      if (Math.abs(gap) > uncertaintyMicros) state.packetGaps.push({ atFrame: state.frames, gapMicros: gap, uncertaintyMicros })
    }
    const arrivedEpochMs = performance.timeOrigin + performance.now()
    state.firstPacketArrivalEpochMs ??= arrivedEpochMs
    state.firstPacketDurationMicros ??= packetDuration
    state.firstPacketMicros ??= packet.timestampMicros
    state.lastPacketMicros = packet.timestampMicros
    previousDuration = packetDuration
    const startFrame = state.frames
    // Account for a packet only when its audio and timestamp receipt are persisted.
    const timing = Buffer.from(JSON.stringify({ startFrame, frames: count, timestampMicros: packet.timestampMicros, arrivedEpochMs }) + '\n')
    writeComplete(fd, packet.pcm)
    writeComplete(packetFd, timing)
    persistedTimingBytes += timing.length
    readSignalFrames(window, packet.channels, startFrame, threshold)
    if (!state.firstSignal && window.firstAudibleFrame !== null) {
      state.firstSignal = { frame: window.firstAudibleFrame, packetTimestampMicros: packet.timestampMicros,
        packetDurationMicros: packetDuration, frameOffset: window.firstAudibleFrame - startFrame }
    }
    state.frames += count
    state.packets += 1
    if (window.frames >= sampleRate) finishWindow()
  })
  stream.on('data', chunk => {
    try { consume(chunk) } catch (error) { fail(error); stream.close(constants.NGHTTP2_CANCEL) }
  })
  // AudioFormat: uint64 samplingRate=48000, channels=Stereo, format=AUD_FMT_S16.
  state.requestDispatchedEpochMs = performance.timeOrigin + performance.now()
  stream.end(Buffer.from([0, 0, 0, 0, 8, 0x08, 0x80, 0xf7, 0x02, 0x10, 0x01, 0x18, 0x01]))
  return {
    state,
    stop() {
      if (closed) return state
      closed = true
      state.incompletePacketBytes = consume.pendingBytes()
      stream.close(constants.NGHTTP2_CANCEL)
      client.destroy()
      finishWindow()
      try {
        const bytes = state.frames * frameBytes
        // Discard any incomplete packet tail and keep its stream error on the receipt.
        ftruncateSync(fd, 44 + bytes)
        ftruncateSync(packetFd, persistedTimingBytes)
        writeComplete(fd, wavHeader(bytes), 0)
      } catch (error) {
        state.error ??= String(error?.message ?? error)
      } finally {
        closeSync(fd)
        closeSync(packetFd)
      }
      return state
    },
  }
}
