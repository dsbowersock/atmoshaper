import { expect } from '@playwright/test'
import { centerCarouselItem, waitForStableSlideGeometry } from '../../tests/browser/carousel-test-helpers.ts'
import { setTimeout as delay } from 'node:timers/promises'

const toolbar = page => page.getByTestId('music-player-toolbar')
const state = page => page.evaluate(() => ({
  at: performance.now(),
  player: document.querySelector('[data-testid="music-player-toolbar"]')?.textContent,
  title: document.querySelector('[data-testid="music-player-toolbar-identity"] .ml-music-player-toolbar-title')?.textContent,
  playbackState: document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state'),
}))

async function closeNotice(page) {
  const notice = page.getByTestId('music-interruption-notice')
  if (await notice.isVisible()) await notice.getByRole('button', { name: 'Close' }).click()
}

/** Require a unique, individually playing row for each expected mix source. */
export function requiredMixLayerStates(rows, titles) {
  return titles.map(title => {
    const matches = rows.filter(row => row.title === title)
    return matches.length === 1 ? matches[0].state : null
  })
}

/** The mixer owns ordinary playback when enabled. Add the measured station as
 * its foundation so generated music and noise actually coexist, then open the
 * visualizer and display its selected background and Clock. */
export async function startConcurrentWorkload(page, station, { movingBackground = false } = {}) {
  await closeNotice(page)
  await page.getByRole('group', { name: 'Station category' }).getByRole('button', { name: 'Atmosphere', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Current Mix controls' })
  await page.getByRole('button', { name: 'Add White noise', exact: true }).click()
  await dialog.waitFor()
  await dialog.getByRole('button', { name: 'Close Current Mix' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('tab', { name: 'Atmosphere stations' }).click()
  await page.getByRole('button', { name: `Add ${station.title} station`, exact: true }).click()
  if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Open Current Mix' }).click()
  await dialog.waitFor()
  await expect(dialog).toContainText(station.title)
  await expect(dialog).toContainText('White noise')
  const layers = await dialog.innerText()
  await dialog.getByRole('button', { name: 'Play Atmosphere', exact: true }).click()
  await expect(toolbar(page)).toHaveAttribute('data-playback-state', 'playing', { timeout: 120_000 })
  if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Open Current Mix' }).click()
  await dialog.waitFor()
  // The global mix may be playing even when the station layer itself failed.
  const expectedTitles = [station.title, 'White noise']
  let playingLayers = []
  await expect.poll(async () => {
    playingLayers = await dialog.locator('[data-layer-id]').evaluateAll(rows => rows.map(row => ({
      title: row.querySelector('.ml-atmoshaper-layer-name')?.textContent,
      state: row.getAttribute('data-layer-state'),
    })))
    return requiredMixLayerStates(playingLayers, expectedTitles)
  }, { timeout: 120_000 }).toEqual(['playing', 'playing'])
  const playingMix = { ...await state(page), layers: playingLayers }
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Close Current Mix' }).click()
  await closeNotice(page)
  await toolbar(page).getByRole('link', { name: 'Background', exact: true }).click()
  await expect(page.getByLabel('Music visualizer')).toBeVisible()
  const backgroundDialog = page.getByRole('dialog', { name: 'Background' })
  await backgroundDialog.waitFor()
  // A fresh visualizer has no selected ID, but its settings fall back to the
  // default Lava Lamp. Selecting that same card can close the picker without
  // mounting a background. Establish a real, accessible selection through the
  // UI first, then select Lava Lamp from the reopened picker.
  if (movingBackground) {
    const carousel = backgroundDialog.getByRole('region', { name: 'Background carousel' })
    const centeredSlide = carousel.locator('[data-carousel-slide="true"][data-centered="true"]')
    const canonicalSlide = id => carousel.locator(`[data-carousel-slide="true"][data-carousel-item-id="${id}"]:not([data-carousel-loop-clone="true"])`)
    const requireCentered = async id => {
      await expect(carousel).toHaveAttribute('data-carousel-ready', 'true')
      await expect(centeredSlide).toHaveCount(1)
      await expect(centeredSlide).toHaveAttribute('data-carousel-item-id', id)
      const target = canonicalSlide(id)
      await expect(target).toHaveAttribute('data-centered', 'true')
      await waitForStableSlideGeometry(target, `Actual background selection ${id}`)
    }
    await requireCentered('massage-lab-moving-gradient')
    await backgroundDialog.getByRole('button', { name: 'Next background', exact: true }).click()
    await requireCentered('static-gradient')
    await backgroundDialog.getByRole('button', { name: /^(Select|Selected) In Transition background$/ }).click()
    await backgroundDialog.waitFor({ state: 'hidden' })
    await expect(page.getByTestId('chimer-premium-background')).toHaveAttribute('data-background-id', 'static-gradient')
    await page.getByRole('button', { name: 'Background', exact: true }).click()
    await backgroundDialog.waitFor()
    await requireCentered('static-gradient')
    // Home was ineffective on the reopened Background carousel in a real
    // attempt. These adjacent free cards have an ordinary Previous control.
    await backgroundDialog.getByRole('button', { name: 'Previous background', exact: true }).click()
    await requireCentered('massage-lab-moving-gradient')
  }
  // Keep prior aggregate-only runs comparable. The station-output stress hold
  // specifically requires the animated Lava Lamp renderer, not a static gradient.
  const backgroundId = movingBackground ? 'massage-lab-moving-gradient' : 'static-gradient'
  const backgroundAction = movingBackground ? /^(Select|Selected) Lava Lamp background$/ : /^(Select|Selected) In Transition background$/
  if (!movingBackground) await centerCarouselItem(page, backgroundId, 'Next background')
  await backgroundDialog.getByRole('button', { name: backgroundAction }).click()
  await backgroundDialog.waitFor({ state: 'hidden' })
  const background = page.getByTestId('chimer-premium-background')
  await expect(background).toHaveAttribute('data-background-id', backgroundId)
  if (movingBackground) {
    await expect(background).toHaveAttribute('data-background-motion', 'playing')
    const renderer = background.getByTestId('background-host-moving-gradient')
    await expect(renderer.locator('canvas')).toBeVisible()
    await expect(renderer).toHaveAttribute('data-ml-background-motion', 'playing')
    await expect(renderer).toHaveAttribute('data-ml-ambient-motion', 'system')
  }
  await page.getByRole('button', { name: 'Clock', exact: true }).click()
  const clock = page.getByRole('switch', { name: /^Show clock:/ })
  if (!await clock.isChecked()) await clock.click()
  await expect(page.getByTestId('running-current-time')).toBeVisible()
  await page.getByRole('button', { name: 'Close Clock panel' }).click()
  return {
    type: 'station-in-mixer-plus-visualizer-clock', stationId: station.id, layers,
    playingMix, visualizer: await state(page), backgroundId,
    ...(movingBackground ? { backgroundRendererObserved: true } : {}),
    backgroundMotion: await background.getAttribute('data-background-motion'), clockVisible: true,
  }
}

/** Exercise existing user controls, preserving real switching timing and the
 * continuous mixed waveform for later inspection of handoff gaps. */
export async function repeatSwitches(page, count, sampleResources = async () => {}) {
  const observations = []
  await closeNotice(page)
  for (let index = 0; index < count; index += 1) {
    const control = index % 2 === 0 ? 'Next station' : 'Previous station'
    const before = await state(page)
    await toolbar(page).getByRole('button', { name: control, exact: true }).click()
    let ready
    await expect.poll(async () => {
      await sampleResources()
      ready = await state(page)
      return ready.playbackState === 'playing' && Boolean(ready.title) && ready.title !== before.title
    }, { timeout: 120_000 }).toBe(true)
    await delay(3000)
    await sampleResources()
    observations.push({ control, before, ready, after: await state(page) })
  }
  return observations
}
