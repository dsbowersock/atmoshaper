import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { setTimeout as delay } from 'node:timers/promises'
import { summarizeControlInterval } from './report.mjs'

/** Sample resources throughout a handoff, including failed preparation.
 * Stop the cadence and join any in-progress sample before returning a receipt. */
export async function withHandoffResourceSampling(sampleResources, operation, intervalMs = 500) {
  const stop = new AbortController()
  let samplingError
  const sampling = (async () => {
    while (!stop.signal.aborted) {
      await sampleResources()
      try {
        await delay(intervalMs, undefined, { signal: stop.signal })
      } catch (error) {
        if (!stop.signal.aborted) throw error
      }
    }
  })().catch(error => { samplingError = error })
  let result
  try {
    result = await operation()
  } finally {
    stop.abort()
    await sampling
  }
  if (samplingError) throw samplingError
  return result
}

/** Install before navigation. These polling analysers observe individual real
 * station graph edges without changing their connection to the destination.
 * The existing AudioWorklet continues to capture the aggregate raw PCM. */
export function buildStationBranchProbe({ reportedMemoryGiB, injectLateFailureStationId } = {}) {
  return `(${installStationBranchProbe.toString()})(${JSON.stringify({ reportedMemoryGiB, injectLateFailureStationId })})`
}

function installStationBranchProbe({ reportedMemoryGiB, injectLateFailureStationId }) {
  if (reportedMemoryGiB !== undefined) Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: reportedMemoryGiB })
  window.__massagelabStationOutputQa = { enabled: true }
  const graphs = new Map()
  const events = []
  const readings = []
  const states = []
  const errors = []
  const faults = []
  let faultArmed = false
  if (injectLateFailureStationId) {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (faultArmed) {
        faultArmed = false
        faults.push({ at: performance.now(), source: this.constructor.name, target: target?.constructor?.name ?? null })
        throw new Error('Controlled exclusive replacement connection failure.')
      }
      return Reflect.apply(connect, this, [target, ...args])
    }
  }
  const observeState = () => {
    const player = document.querySelector('[data-testid="music-player-toolbar"]')
    const entry = {
      at: performance.now(),
      title: player?.querySelector('.ml-music-player-toolbar-title')?.textContent ?? null,
      pending: player?.querySelector('[data-testid="music-pending-station"] p')?.textContent ?? null,
      state: player?.getAttribute('data-playback-state') ?? null,
      mediaTitle: navigator.mediaSession?.metadata?.title ?? null,
      mediaState: navigator.mediaSession?.playbackState ?? null,
    }
    const previous = states.at(-1)
    if (!previous || ['title', 'pending', 'state', 'mediaTitle', 'mediaState'].some(key => entry[key] !== previous[key])) states.push(entry)
  }
  window.addEventListener('massagelab:atmosphere-station-output', ({ detail }) => {
    try {
      const create = (node) => {
        const analyser = node.context.createAnalyser()
        analyser.fftSize = 2048
        node.connect(analyser)
        return { analyser, values: new Float32Array(analyser.fftSize) }
      }
      graphs.set(detail.graphId, { id: detail.graphId, stationId: detail.stationId, source: create(detail.source), output: create(detail.output) })
      events.push({ graphId: detail.graphId, stationId: detail.stationId, phase: 'attached', at: performance.now() })
    } catch (error) { errors.push(String(error)) }
  })
  window.addEventListener('massagelab:atmosphere-handoff', ({ detail }) => {
    events.push({ ...detail, at: performance.now() })
    if (detail.phase === 'disposed') {
      graphs.delete(detail.graphId)
      if (injectLateFailureStationId === detail.stationId && faults.length === 0) faultArmed = true
    }
  })
  const level = ({ analyser, values }) => {
    analyser.getFloatTimeDomainData(values)
    let peak = 0, square = 0
    for (const value of values) { peak = Math.max(peak, Math.abs(value)); square += value * value }
    return { peak, rms: Math.sqrt(square / values.length) }
  }
  setInterval(() => {
    observeState()
    for (const graph of graphs.values()) {
      try {
        readings.push({ at: performance.now(), graphId: graph.id, stationId: graph.stationId,
          audioTime: graph.source.analyser.context.currentTime, source: level(graph.source), output: level(graph.output) })
      } catch (error) { errors.push(String(error)) }
    }
  }, 25)
  window.__atmoHandoffProbe = { snapshot: () => ({ events, readings, states, errors, faults }) }
}

/** Hold the actual index request, including a prewarm that shares its promise.
 * The release action is host-controlled and subsequent attempts use real media. */
export async function createHandoffIndexGate(page, station) {
  const paths = Object.values(station.sampleIndexes).filter(Boolean).map(url => new URL(url).pathname)
  if (!paths.length) throw Error('A held replacement must have a real sample index.')
  let release
  let released = false
  let requests = 0
  let failed = 0
  const gate = new Promise(resolve => { release = resolve })
  await page.route(url => paths.includes(url.pathname), async route => {
    requests += 1
    // A single failed held request releases this gate for the explicit retry.
    const action = released ? 'continue' : await gate
    if (action === 'fail') { failed += 1; await route.abort('failed') }
    else await route.continue()
  })
  return {
    release(action = 'continue') { released = true; release(action) },
    snapshot() { return { requests, failed, released } },
  }
}

const player = page => page.getByTestId('music-player-toolbar')
const pending = page => player(page).getByTestId('music-pending-station')
const title = page => player(page).getByTestId('music-player-toolbar-identity').locator('p').first()
const at = page => page.evaluate(() => performance.now())

async function current(page) {
  return page.evaluate(() => ({ at: performance.now(),
    title: document.querySelector('.ml-music-player-toolbar-title')?.textContent ?? null,
    pending: document.querySelector('[data-testid="music-pending-station"] p')?.textContent ?? null,
    state: document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state') ?? null,
    mediaTitle: navigator.mediaSession?.metadata?.title ?? null,
    mediaState: navigator.mediaSession?.playbackState ?? null,
  }))
}

async function waitPlaying(page, station) {
  await expect(title(page)).toHaveText(station.title, { timeout: 130_000 })
  await expect(player(page)).toHaveAttribute('data-playback-state', 'playing')
  await expect(pending(page)).toHaveCount(0)
}

async function waitBranchOutput(page, station) {
  await page.waitForFunction(stationId => window.__atmoHandoffProbe?.snapshot().readings.some(row => row.stationId === stationId && row.output.peak >= 0.0001), station.id, { timeout: 120_000 })
}

async function waitRestoredIncumbent(page, station) {
  await page.waitForFunction(stationId => {
    const probe = window.__atmoHandoffProbe?.snapshot()
    const restored = probe.events.filter(event => event.stationId === stationId && event.phase === 'scheduled')[1]
    return restored && probe.readings.some(row => row.graphId === restored.graphId && row.output.peak >= 0.0001)
  }, station.id, { timeout: 120_000 })
}

/** Execute one bounded scenario through the normal Music page. The measured
 * before build intentionally has no per-station probe and no pending UI. */
export async function exerciseHandoff({ page, incumbent, target, third, gate, scenario, before = false, selectStation }) {
  const observations = []
  const record = async label => observations.push({ label, ...await current(page) })
  const awaitIncumbent = async () => {
    await expect(title(page)).toHaveText(incumbent.title)
    await expect(player(page)).toHaveAttribute('data-playback-state', 'playing')
    const actual = await current(page)
    if (actual.mediaTitle) assert.equal(actual.mediaTitle, incumbent.title)
  }
  const close = page.getByTestId('music-interruption-notice')
  if (await close.isVisible()) await close.getByRole('button', { name: 'Close' }).click()
  await record('incumbent-playing')
  const controls = player(page)
  if (scenario === 'controls') {
    const slider = controls.getByRole('slider', { name: /volume/i })
    await slider.press('Home')
    await delay(500)
    await record('muted')
    await slider.press('End')
    await delay(500)
    await record('maximum-volume')
    await slider.press('ArrowLeft')
    await delay(350)
    await record('volume-adjusted')
    await record('pause-requested')
    await controls.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(controls).toHaveAttribute('data-playback-state', 'paused')
    await delay(700)
    await record('paused')
    await record('resume-requested')
    await controls.getByRole('button', { name: 'Play', exact: true }).click()
    await waitPlaying(page, incumbent)
    await delay(2200)
    await record('resumed')
  } else {
    const targetPlay = await selectStation(page, target)
    await targetPlay.click()
    await record('candidate-selected')
    if (!before) {
      await expect(pending(page)).toContainText(target.title)
      await awaitIncumbent()
    }
    await expect.poll(() => gate.snapshot().requests, { timeout: 20_000 }).toBeGreaterThan(0)
    const heldStartAt = await at(page)
    await delay(2500)
    await record('held-preparation')
    if (!before) await awaitIncumbent()
    if (scenario === 'cancel') {
      await record('cancel-requested')
      await pending(page).getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(pending(page)).toHaveCount(0)
      gate.release()
      await delay(3500)
      await awaitIncumbent()
      await record('candidate-cancelled')
    } else if (scenario === 'cancel-exclusive') {
      gate.release()
      await expect(pending(page)).toContainText('Switching to:', { timeout: 120_000 })
      await record('exclusive-cancel-requested')
      await pending(page).getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(pending(page)).toHaveCount(0, { timeout: 120_000 })
      await awaitIncumbent()
      await waitRestoredIncumbent(page, incumbent)
      await delay(2000)
      await record('exclusive-cancel-restored')
    } else if (scenario === 'rapid') {
      const thirdPlay = await selectStation(page, third)
      await thirdPlay.click()
      await record('third-selected')
      await expect(pending(page)).toContainText(third.title)
      gate.release()
      await waitPlaying(page, third)
      await waitBranchOutput(page, third)
      await delay(2000)
      await record('newest-candidate-playing')
    } else if (scenario === 'stop-pending') {
      await record('stop-requested')
      await controls.getByRole('button', { name: 'Stop', exact: true }).click()
      gate.release()
      await expect(controls).toHaveAttribute('data-playback-state', 'stopped')
      await expect(pending(page)).toHaveCount(0)
      await delay(3500)
      await record('stopped-while-pending')
    } else {
      await record('index-release-requested')
      gate.release(scenario === 'failure' ? 'fail' : 'continue')
      if (scenario === 'failure' || scenario === 'late-failure') {
        await expect(pending(page)).toContainText('Could not play:', { timeout: 120_000 })
        await awaitIncumbent()
        if (scenario === 'late-failure') await waitRestoredIncumbent(page, incumbent)
        await delay(1500)
        await record('candidate-failed')
        await record('retry-requested')
        await pending(page).getByRole('button', { name: `Retry ${target.title}` }).click()
      }
      await waitPlaying(page, target)
      if (scenario === 'stop-fade') {
        await record('stop-requested')
        await controls.getByRole('button', { name: 'Stop', exact: true }).click()
        await expect(controls).toHaveAttribute('data-playback-state', 'stopped')
        await delay(1800)
        await record('stopped-during-fade')
      } else {
        if (!before) await waitBranchOutput(page, target)
        await delay(3000)
        await record('candidate-playing')
        if (scenario === 'success') {
          await page.getByRole('link', { name: 'AtmoShaper home' }).click()
          await expect(page).toHaveURL(/\/$/)
          await waitPlaying(page, target)
          await delay(1500)
          await record('route-changed-playing')
        }
      }
    }
    observations.push({ label: 'held-window-start', at: heldStartAt })
  }
  return { scenario, before, incumbentId: incumbent.id, targetId: target?.id ?? null,
    thirdId: third?.id ?? null, gate: gate?.snapshot() ?? null, observations }
}

/** Summarize observed branch levels and verify causally separate schedule
 * ownership. Polling samples are observations, not contiguous render proof. */
export function summarizeHandoffBranches(branches, handoff, threshold = 0.0001) {
  const { events, readings, errors } = branches
  const observations = handoff?.observations ?? []
  const mark = label => observations.find(entry => entry.label === label)?.at
  const phase = (stationId, name) => events.filter(event => event.stationId === stationId && event.phase === name)
  const levelRows = (stationId, start = -Infinity, end = Infinity) => readings.filter(row => row.stationId === stationId && row.at >= start && row.at <= end)
  const levelSummary = rows => ({ samples: rows.length, outputThresholdSamples: rows.filter(row => row.output.peak >= threshold).length,
    sourceThresholdSamples: rows.filter(row => row.source.peak >= threshold).length,
    peakOutput: Math.max(0, ...rows.map(row => row.output.peak)), peakSource: Math.max(0, ...rows.map(row => row.source.peak)),
    maximumSampleGapMs: Math.max(0, ...rows.slice(1).map((row, index) => row.at - rows[index].at)) })
  const incumbent = handoff?.incumbentId
  const target = handoff?.targetId
  const replacement = handoff?.scenario === 'rapid' ? handoff?.thirdId : target
  const held = levelSummary(levelRows(incumbent, mark('held-window-start'), mark('held-preparation')))
  const replacementLevel = levelSummary(levelRows(replacement))
  const liveSchedules = new Set()
  let maximumLiveSchedules = 0
  for (const event of events) {
    if (event.phase === 'scheduled') liveSchedules.add(event.graphId)
    if (event.phase === 'unscheduled' || event.phase === 'disposed') liveSchedules.delete(event.graphId)
    maximumLiveSchedules = Math.max(maximumLiveSchedules, liveSchedules.size)
  }
  const checks = []
  const check = (name, passed) => checks.push({ name, passed: Boolean(passed) })
  if (!handoff?.before) {
    check('complete scenario receipt', handoff)
    check('no branch probe errors', errors.length === 0)
    check('incumbent actual branch output observed', levelSummary(levelRows(incumbent)).outputThresholdSamples > 0)
    if (handoff?.scenario !== 'controls') {
      check('incumbent actual output observed during held preparation', held.outputThresholdSamples > 0)
      if (incumbent === 'mlab-proof-drone') check('sustained Drone output sampled throughout held preparation', held.samples > 20 && held.outputThresholdSamples === held.samples)
      check('actual held index request released', handoff.gate?.requests > 0 && handoff.gate.released)
    }
    if (['cancel', 'cancel-exclusive', 'rapid', 'stop-pending'].includes(handoff?.scenario)) check('obsolete target never scheduled', phase(target, 'scheduled').length === 0)
    if (['success', 'failure', 'late-failure', 'rapid', 'stop-fade'].includes(handoff?.scenario)) {
      const signal = phase(replacement, 'source-signal')[0]
      const fade = phase(replacement, 'fade').find(event => event.gain === 1)
      const exclusive = branches.states.some(state => state.pending?.startsWith('Switching to:'))
      if (exclusive) {
        const scheduled = phase(replacement, 'scheduled')[0]
        const disposed = phase(incumbent, 'disposed')[0]
        check('exclusive incumbent terminal graph retired before replacement schedule', disposed && scheduled && disposed.at <= scheduled.at)
        check('exclusive ramp began promptly after scheduling', scheduled && fade && fade.at - scheduled.at < 250)
      } else {
        check('replacement independently produced source signal before audible ramp', signal && fade && signal.graphId === fade.graphId && signal.at <= fade.at)
      }
      check('replacement actual output exceeded digital threshold', replacementLevel.outputThresholdSamples > 0)
      if (handoff?.scenario === 'failure') check('failed replacement scheduled only after retry', handoff.gate.failed > 0 && phase(target, 'scheduled').every(event => event.at > mark('candidate-failed')))
      if (handoff?.scenario === 'late-failure') check('controlled late replacement failure scheduled only after retry', branches.faults?.length === 1 && phase(target, 'scheduled').every(event => event.at > mark('candidate-failed')))
      if (handoff?.scenario === 'stop-fade') {
        const stopped = phase(target, 'fade').find(event => event.gain === 0)
        check('Stop canceled the in-progress candidate fade', fade && stopped && stopped.at - fade.at < fade.seconds * 1000)
      }
    }
    if (['cancel-exclusive', 'late-failure'].includes(handoff?.scenario)) {
      const restored = phase(incumbent, 'scheduled')[1]
      const disposed = phase(incumbent, 'disposed')[0]
      const restoredThrough = mark(handoff.scenario === 'late-failure' ? 'candidate-failed' : 'exclusive-cancel-restored')
      check('exclusive recovery reconstructed incumbent only after full old graph disposal', restored && disposed && restored.graphId !== disposed.graphId && restored.at > disposed.at)
      check('reconstructed incumbent produced actual output before retry or completion', restored && levelRows(incumbent, restored.at, restoredThrough).some(row => row.graphId === restored.graphId && row.output.peak >= threshold))
    }
    if (handoff?.scenario === 'controls') {
      const muted = mark('muted')
      const muteLevels = levelSummary(levelRows(incumbent, muted - 200, muted))
      check('zero actual station output on mute', muteLevels.samples > 0 && muteLevels.peakOutput === 0)
      const resumed = mark('resumed')
      check('resume creates a fresh actual output generation', phase(incumbent, 'scheduled').length >= 2 && levelSummary(levelRows(incumbent, resumed - 500, resumed)).outputThresholdSamples > 0)
    }
    check('live schedules retired after explicit Stop', liveSchedules.size === 0)
    check('no more than two simultaneously live schedules', maximumLiveSchedules <= 2)
  }
  const incumbentRows = levelRows(incumbent)
  const replacementRows = levelRows(replacement)
  const overlappingOutputSamples = replacementRows.filter(row => row.output.peak >= threshold && incumbentRows.some(old => Math.abs(old.at - row.at) <= 12 && old.output.peak >= threshold)).length
  return { checks, held, replacement: replacementLevel, maximumLiveSchedules, overlappingOutputSamples, branchEventCount: events.length,
    branchSampleCount: readings.length, errors, faults: branches.faults ?? [], stationOutputThreshold: threshold }
}


/** Map both observed UI/phase boundaries to the capture clock and separately
 * require contiguous aggregate render frames throughout the handoff interval. */
export function summarizeHandoffPcm(windows, contextId, startAt, endAt, probeErrors = []) {
  const contextWindows = windows.filter(row => row.contextId === contextId)
  const observedSeconds = Number.isFinite(startAt) && Number.isFinite(endAt) ? (endAt - startAt) / 1000 : null
  const boundary = (at, round) => {
    if (!Number.isFinite(at)) return null
    const row = contextWindows.find(reading => {
      const clock = frame => frame * 1000 / reading.sampleRate + reading.clockOffsetMs
      return clock(reading.startFrame) <= at && clock(reading.endFrame ?? reading.startFrame + reading.frames) >= at
    })
    if (!row) return null
    const frame = round((at - row.clockOffsetMs) * row.sampleRate / 1000)
    return { frame, sampleRate: row.sampleRate, clockOffsetMs: row.clockOffsetMs, clockSource: row.clockSource ?? null,
      windowStartFrame: row.startFrame, windowEndFrame: row.endFrame ?? row.startFrame + row.frames,
      fileFrameOffset: !row.missingWithinWindowFrames && !row.overlappingWithinWindowFrames && Number.isFinite(row.fileFrameOffset)
        ? row.fileFrameOffset + frame - row.startFrame : null }
  }
  const start = boundary(startAt, Math.floor)
  const end = boundary(endAt, Math.ceil)
  const basis = { contextId: contextId ?? null, startAt, endAt, observedSeconds, start, end, probeErrors }
  if (!start || !end || end.frame <= start.frame || start.sampleRate !== end.sampleRate) {
    return { ...basis, outcome: 'capture-incomplete', coverageIssues: ['unmapped-or-invalid-boundary'] }
  }
  const { windows: selected, complete, ...summary } = summarizeControlInterval(contextWindows, contextId, start.frame, end.frame)
  const requiredFrames = end.frame - start.frame
  const renderSeconds = requiredFrames / start.sampleRate
  const wallRenderDifferenceSeconds = observedSeconds - renderSeconds
  // One reporting window (100ms) plus two 128-frame WebAudio quanta allows
  // boundary mapping/dispatch jitter while retaining substantial clock stalls.
  const durationToleranceSeconds = 0.1 + 256 / start.sampleRate
  const coverageIssues = []
  if (!complete) coverageIssues.push('render-frame-discontinuity-or-incomplete-coverage')
  if (wallRenderDifferenceSeconds > durationToleranceSeconds) coverageIssues.push('wall-duration-exceeds-render-clock')
  if (wallRenderDifferenceSeconds < -durationToleranceSeconds) coverageIssues.push('render-clock-exceeds-wall-duration')
  if (probeErrors.length) coverageIssues.push('probe-error')
  const outcome = coverageIssues.length ? 'capture-incomplete' : 'completed'
  return { ...basis, ...summary, outcome, coverageIssues, renderSeconds, wallRenderDifferenceSeconds, durationToleranceSeconds, selectedWindowCount: selected.length,
    requiredFrames, firstFileFrameOffset: selected[0]?.fileFrameOffset ?? null,
    lastFileEndFrameOffset: selected.at(-1)?.fileFrameOffset + selected.at(-1)?.frames || null }
}


/** A phase boundary may land in a clock stall even when the entire interval's
 * endpoints map. Require every active phase, and classify explicit Pause/Stop
 * intervals separately from an unexpected active-render coverage loss. */
export function auditHandoffPcm({ windows, context, startAt, endAt, stoppedAt, pausedAt: pauseInput, resumedAt: resumeInput, observations = [], probeErrors = [] }) {
  const mark = label => observations.find(entry => entry.label === label)?.at
  const stopAt = stoppedAt ?? mark('stop-requested') ?? endAt
  const pauseAt = pauseInput ?? mark('pause-requested')
  const resumeAt = resumeInput ?? mark('resume-requested')
  const contextId = context?.id
  const audit = (start, end) => summarizeHandoffPcm(windows, contextId, start, end, probeErrors)
  const boundaries = [{ label: 'handoff-start', at: startAt }, ...observations, { label: 'actual-pause-input', at: pauseAt }, { label: 'actual-resume-input', at: resumeAt }, { label: 'actual-stop-input', at: stopAt }, { label: 'final-output-hold', at: endAt }]
    .filter(boundary => Number.isFinite(boundary.at)).sort((a, b) => a.at - b.at)
    .filter((boundary, index, list) => !index || boundary.at !== list[index - 1].at)
  const phases = boundaries.slice(1).map((boundary, index) => {
    const previous = boundaries[index]
    const afterStop = previous.at >= stopAt
    const paused = Number.isFinite(pauseAt) && Number.isFinite(resumeAt) && previous.at >= pauseAt && boundary.at <= resumeAt
    const required = !afterStop && !paused
    const interval = audit(previous.at, boundary.at)
    const contextTransitions = (context?.stateChanges ?? []).filter(change => change.at >= previous.at && change.at <= boundary.at)
    const inactiveContext = contextTransitions.find(change => change.state === 'closed' || change.state === 'suspended')
    return {
      from: previous.label, to: boundary.label, required, ...interval, contextTransitions,
      classification: required ? 'active-handoff' : afterStop ? 'explicit-stop-hold' : 'explicit-pause-hold',
      intentionalInactivityObserved: !required && Boolean(inactiveContext),
    }
  })
  const wholeWindow = audit(startAt, endAt)
  const activeWindow = audit(startAt, stopAt)
  const activePhases = phases.filter(phase => phase.required)
  const allActiveMapped = activePhases.length > 0 && activePhases.every(phase => phase.outcome === 'completed')
  const activeWindowRequired = !Number.isFinite(pauseAt) || !Number.isFinite(resumeAt)
  const outcome = allActiveMapped && (!activeWindowRequired || activeWindow.outcome === 'completed') ? 'completed' : 'capture-incomplete'
  return { outcome, activeWindow, wholeWindow, phases, activeWindowRequired, stopAt,
    requiredActivePhases: activePhases.length, incompleteActivePhases: activePhases.filter(phase => phase.outcome !== 'completed').length }
}
