function samePcm(left, right) {
  if (left.length !== right.length || left.sampleRate !== right.sampleRate ||
      left.numberOfChannels !== right.numberOfChannels) return false
  for (let channel = 0; channel < left.numberOfChannels; channel++) {
    const a = left.getChannelData(channel)
    const b = right.getChannelData(channel)
    const x = new Uint32Array(a.buffer, a.byteOffset, a.length)
    const y = new Uint32Array(b.buffer, b.byteOffset, b.length)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  }
  return true
}

/** Pinned createBuffer clones the guitar's AudioBuffer. A duration match
 * alone would confuse several 33-second chords. Require unique PCM matches. */
export function sourceRole(roles, buffer) {
  if (roles.has(buffer)) return roles.get(buffer)
  const matches = [...roles].filter(([input]) => samePcm(input, buffer))
  if (matches.length !== 1) throw new Error('Missing or ambiguous source PCM')
  return matches[0][1]
}
