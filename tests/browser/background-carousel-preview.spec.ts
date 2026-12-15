import { readFileSync } from "node:fs"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import approvedPreviews from "../../public/chimer/background-preview-catalog/index.json" with { type: "json" }
import { installSignedInUserFixture, removeSignedInUserFixture } from "./signed-in-user-fixture"

const signedInFixtureProjects = new Set<string>()

type PreviewRuntimeProbe = {
  playCalls: number
  pauseCalls: number
  rejectedPlayCalls: number
}

type PreviewRuntimeProbeOptions = {
  rejectOnceForSource?: string
}

/**
 * Makes connection, playback, and visibility boundaries deterministic while
 * keeping rendition selection inside the production preview component.
 */
async function installPreviewRuntimeProbe(
  page: Page,
  options: PreviewRuntimeProbeOptions = {},
) {
  await page.addInitScript(({ rejectOnceForSource }) => {
    const probe = { playCalls: 0, pauseCalls: 0, rejectedPlayCalls: 0 }
    let rejectedMatchingPlay = false
    const connection = new EventTarget() as EventTarget & {
      effectiveType: string
      saveData: boolean
    }
    connection.effectiveType = "3g"
    connection.saveData = false

    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: connection,
    })
    Reflect.set(window, "__previewRuntimeProbe", probe)
    Reflect.set(window, "__setPreviewEffectiveType", (effectiveType: string) => {
      connection.effectiveType = effectiveType
      connection.dispatchEvent(new Event("change"))
    })
    Reflect.set(window, "__setPreviewVisibility", (visibilityState: DocumentVisibilityState) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: visibilityState,
      })
      document.dispatchEvent(new Event("visibilitychange"))
    })

    const originalPlay = HTMLMediaElement.prototype.play
    const originalPause = HTMLMediaElement.prototype.pause
    const originalCanPlayType = HTMLMediaElement.prototype.canPlayType
    HTMLMediaElement.prototype.play = function play() {
      if (this.dataset.testid === "carousel-background-video") {
        probe.playCalls += 1
        const source = this.getAttribute("src") ?? ""
        if (rejectOnceForSource
          && source.includes(rejectOnceForSource)
          && !rejectedMatchingPlay) {
          rejectedMatchingPlay = true
          probe.rejectedPlayCalls += 1
          return Promise.reject(new DOMException("Synthetic reject-once preview failure", "NotAllowedError"))
        }
        queueMicrotask(() => {
          if (!this.isConnected || this.getAttribute("src") !== source) return
          // Source-specific markers prove that a replacement reached the
          // component's loaded/playing path rather than inheriting old events.
          this.dataset.probeLoadedDataSource = source
          this.dispatchEvent(new Event("loadeddata"))
          this.dataset.probePlayingSource = source
          this.dispatchEvent(new Event("playing"))
        })
        return Promise.resolve()
      }
      return originalPlay.call(this)
    }
    HTMLMediaElement.prototype.pause = function pause() {
      if (this.dataset.testid === "carousel-background-video") probe.pauseCalls += 1
      return originalPause.call(this)
    }
    HTMLMediaElement.prototype.canPlayType = function canPlayType(type: string) {
      if (type.includes("codecs=vp9") || type.includes("codecs=avc1")) return "probably"
      return originalCanPlayType.call(this, type)
    }
  }, options)
}

/** Serves decodable local media at the approved URLs without CDN access. */
async function installCatalogMediaFixture(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: Object.assign(new EventTarget(), { effectiveType: "3g" }),
    })
  })
  const fixture = new URL("../../public/chimer/background-previews/", import.meta.url)
  const poster = readFileSync(new URL("massage-lab-dna-vertical.webp", fixture))
  const recording = readFileSync(new URL("massage-lab-dna-vertical.webm", fixture))
  await page.route("**/chimer/background-preview-catalog/**", async (route) => {
    const isPoster = new URL(route.request().url()).pathname.endsWith(".webp")
    await route.fulfill({
      body: isPoster ? poster : recording,
      contentType: isPoster ? "image/webp" : "video/webm",
    })
  })
}

/** Opens a Clock caller with its Background panel active. */
async function openProductionBackgroundCarousel(page: Page, path = "/dev/clock?panel=background") {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" })
  expect(response?.ok()).toBe(true)
  const panel = page.getByRole("dialog", { name: "Background" })
  await expect(panel).toBeVisible()
  await expect(panel.locator("[data-background-carousel]")).toBeVisible()
  return panel
}

/**
 * Supplies the real signed-in commerce state needed for compact-action geometry
 * coverage without depending on database-backed account records.
 */
async function installRestrictedCommerceFixture(
  context: BrowserContext,
  page: Page,
  baseURL: string,
  projectName: string,
  refundPendingBackgroundId?: string,
) {
  const identity = await installSignedInUserFixture({
    context,
    baseURL,
    projectName,
    owner: "background-carousel-preview",
  })
  signedInFixtureProjects.add(projectName)
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: identity.user.id,
          email: identity.user.email,
          emailVerified: true,
        },
      }),
    })
  })
  await page.route("**/api/account/preferences", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        accessAuthoritative: true,
        features: [],
        ownedBackgroundIds: [],
        chimerSettings: {},
        appSettings: {},
      }),
    })
  })
  await page.route("**/api/background-commerce/state", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        creditBalance: 0,
        ownedBackgroundIds: [],
        ownerships: refundPendingBackgroundId ? [{
          backgroundId: refundPendingBackgroundId,
          source: "purchase",
          status: "refund_pending",
          acquiredAt: "2026-08-08T00:00:00.000Z",
        }] : [],
        cart: {
          items: [],
          reservedOrder: null,
          subtotalAmount: 0,
          currency: "usd",
          notices: [],
        },
        recentOrders: [],
      }),
    })
  })
}

test.afterEach(async ({}, testInfo) => {
  if (!signedInFixtureProjects.delete(testInfo.project.name)) return
  await removeSignedInUserFixture(testInfo.project.name, "background-carousel-preview")
})

/** Verifies every compact tray action stays inside its owner and has no overlapping hit area. */
async function expectCompactActionGeometry(controls: Locator) {
  const geometry = await controls.evaluate((tray) => {
    const trayBox = tray.getBoundingClientRect()
    const visibleActions = Array.from(tray.querySelectorAll<HTMLElement>("[data-background-tray-action]"))
      .filter((action) => action.getClientRects().length > 0)
    return visibleActions.map((action) => {
      const box = action.getBoundingClientRect()
      return {
        action: action.getAttribute("data-background-tray-action"),
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        trayLeft: trayBox.left,
        trayRight: trayBox.right,
        trayTop: trayBox.top,
        trayBottom: trayBox.bottom,
      }
    })
  })

  expect(geometry.length).toBeGreaterThan(3)
  for (const action of geometry) {
    expect(action.left).toBeGreaterThanOrEqual(action.trayLeft)
    expect(action.right).toBeLessThanOrEqual(action.trayRight)
    expect(action.top).toBeGreaterThanOrEqual(action.trayTop)
    expect(action.bottom).toBeLessThanOrEqual(action.trayBottom)
  }
  for (let index = 0; index < geometry.length; index += 1) {
    for (let compareIndex = index + 1; compareIndex < geometry.length; compareIndex += 1) {
      const first = geometry[index]
      const second = geometry[compareIndex]
      const overlaps = first.left < second.right
        && first.right > second.left
        && first.top < second.bottom
        && first.bottom > second.top
      expect(overlaps, `${first.action} overlaps ${second.action}`).toBe(false)
    }
  }
}

/** Centers the next real restricted option before asserting its compact action layout. */
async function centerRestrictedBackground(controls: Locator, state: "locked" | "unavailable") {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const primary = controls.locator(`[data-carousel-primary-state="${state}"]`)
    if (await primary.count()) return primary

    const currentLabel = await controls.locator("[data-carousel-primary-action]").getAttribute("aria-label")
    await controls.getByRole("button", { name: "Next background" }).click()
    await expect.poll(
      () => controls.locator("[data-carousel-primary-action]").getAttribute("aria-label"),
    ).not.toBe(currentLabel)
  }

  throw new Error(`Expected a Background carousel option in the ${state} state within eight next actions.`)
}

async function readPreviewRuntimeProbe(page: Page): Promise<PreviewRuntimeProbe> {
  return page.evaluate(() => {
    const probe = Reflect.get(window, "__previewRuntimeProbe") as PreviewRuntimeProbe
    return {
      playCalls: probe.playCalls,
      pauseCalls: probe.pauseCalls,
      rejectedPlayCalls: probe.rejectedPlayCalls,
    }
  })
}

test("production carousel stays within its request budget and changes rendition only at a loop boundary", async ({ page }) => {
  await installPreviewRuntimeProbe(page)
  const panel = await openProductionBackgroundCarousel(page)
  const videos = panel.getByTestId("carousel-background-video")
  const animatedCard = panel.locator('[data-background-id="massage-lab-moving-gradient"]')
  const previewToggle = panel.getByRole("switch", { name: /Animated previews/ })

  await expect(previewToggle).toBeChecked()
  await expect.poll(() => videos.count()).toBeGreaterThan(0)
  const playingCount = await videos.count()
  expect(playingCount).toBeLessThanOrEqual(5)

  const mountedSlides = panel.locator(
    '[data-carousel-slide][data-detail-level="full"], [data-carousel-slide][data-detail-level="summary"]',
  )
  const mountedContracts = await mountedSlides.evaluateAll((slides) => slides.map((slide) => {
    const card = slide.querySelector<HTMLElement>("[data-background-id]")
    return {
      backgroundId: card?.dataset.backgroundId ?? null,
      videoCount: card?.querySelectorAll('video[data-testid="carousel-background-video"]').length ?? 0,
    }
  }))
  expect(mountedContracts.length).toBeGreaterThan(0)
  expect(mountedContracts.length).toBeLessThanOrEqual(5)
  for (const contract of mountedContracts) {
    expect(contract.backgroundId).not.toBeNull()
    expect(contract.videoCount).toBe(
      contract.backgroundId && ["static-gradient", "solid-color"].includes(contract.backgroundId) ? 0 : 1,
    )
  }
  await expect(
    panel.locator('[data-carousel-slide][data-detail-level="shell"] video[data-testid="carousel-background-video"]'),
  ).toHaveCount(0)

  const sourceContracts = await videos.evaluateAll((players) => players.map((player) => {
    const video = player as HTMLVideoElement
    const card = video.closest("[data-background-id]")
    return {
      aspect: video.dataset.previewAspect,
      cardVideoCount: card?.querySelectorAll('video[data-testid="carousel-background-video"]').length ?? 0,
      sourceAttribute: video.getAttribute("src"),
      sourceChildCount: video.querySelectorAll("source").length,
    }
  }))
  for (const contract of sourceContracts) {
    expect(contract.aspect).toBe("vertical")
    expect(contract.cardVideoCount).toBe(1)
    expect(contract.sourceAttribute).toMatch(/\/vertical\/(?:low|standard|high)\.(?:webm|mp4)$/)
    expect(contract.sourceChildCount).toBe(0)
  }

  const video = animatedCard.getByTestId("carousel-background-video")
  await expect(video).toHaveAttribute("data-preview-quality", "standard")
  await expect(video).toHaveAttribute("data-preview-codec", "vp9")
  const initialSource = await video.getAttribute("src")
  expect(initialSource).toMatch(/\/vertical\/standard\.webm$/)

  await page.evaluate(() => {
    const updateConnection = Reflect.get(window, "__setPreviewEffectiveType")
    if (typeof updateConnection !== "function") throw new Error("Preview connection probe is unavailable")
    updateConnection("4g")
  })
  // Allow a bounded event-loop/render settling interval before proving that
  // the connection event cannot replace a source mid-loop.
  await page.waitForTimeout(100)
  await expect(video).toHaveAttribute("src", initialSource!)
  await expect(video).toHaveAttribute("data-preview-quality", "standard")

  const playsBeforeHandoff = (await readPreviewRuntimeProbe(page)).playCalls
  await video.dispatchEvent("ended")
  await expect(video).toHaveAttribute("data-preview-quality", "high")
  await expect(video).toHaveAttribute("src", /\/vertical\/high\.webm$/)
  await expect.poll(async () => (await readPreviewRuntimeProbe(page)).playCalls)
    .toBeGreaterThan(playsBeforeHandoff)

  const boundarySource = await video.getAttribute("src")
  const playsBeforeRestart = (await readPreviewRuntimeProbe(page)).playCalls
  await video.evaluate((player) => {
    const media = player as HTMLVideoElement
    media.currentTime = 1
  })
  await expect(video).toHaveJSProperty("currentTime", 1)
  await video.dispatchEvent("ended")
  await expect(video).toHaveAttribute("src", boundarySource!)
  await expect(video).toHaveJSProperty("currentTime", 0)
  await expect.poll(async () => (await readPreviewRuntimeProbe(page)).playCalls)
    .toBeGreaterThan(playsBeforeRestart)

  await video.dispatchEvent("error")
  await expect(video).toHaveAttribute("data-preview-codec", "h264")
  await expect(video).toHaveAttribute("data-preview-quality", "high")
  await expect(video).toHaveAttribute("src", /\/vertical\/high\.mp4$/)
  await expect(video).toHaveAttribute("data-probe-loaded-data-source", /\/vertical\/high\.mp4$/)
  await expect(video).toHaveAttribute("data-probe-playing-source", /\/vertical\/high\.mp4$/)
  await expect(animatedCard.getByTestId("carousel-background-video")).toHaveCount(1)

  await previewToggle.click()
  await expect(previewToggle).not.toBeChecked()
  await expect(videos).toHaveCount(0)
  await previewToggle.click()
  await expect(previewToggle).toBeChecked()
  await expect.poll(() => videos.count()).toBeGreaterThan(0)

  await page.evaluate(() => {
    const updateConnection = Reflect.get(window, "__setPreviewEffectiveType")
    if (typeof updateConnection !== "function") throw new Error("Preview connection probe is unavailable")
    updateConnection("4g")
  })
  const sourceBeforeHidden = await video.getAttribute("src")
  const qualityBeforeHidden = await video.getAttribute("data-preview-quality")
  const codecBeforeHidden = await video.getAttribute("data-preview-codec")
  const pausesBeforeHidden = (await readPreviewRuntimeProbe(page)).pauseCalls
  await page.evaluate(() => {
    const updateVisibility = Reflect.get(window, "__setPreviewVisibility")
    if (typeof updateVisibility !== "function") throw new Error("Preview visibility probe is unavailable")
    updateVisibility("hidden")
  })
  await expect.poll(async () => (await readPreviewRuntimeProbe(page)).pauseCalls)
    .toBeGreaterThan(pausesBeforeHidden)
  await expect(videos).toHaveCount(0)

  await page.evaluate(() => {
    const updateConnection = Reflect.get(window, "__setPreviewEffectiveType")
    if (typeof updateConnection !== "function") throw new Error("Preview connection probe is unavailable")
    updateConnection("2g")
  })

  await page.evaluate(() => {
    const updateVisibility = Reflect.get(window, "__setPreviewVisibility")
    if (typeof updateVisibility !== "function") throw new Error("Preview visibility probe is unavailable")
    updateVisibility("visible")
  })
  await expect.poll(() => videos.count()).toBeGreaterThan(0)
  await expect(video).toHaveAttribute("src", sourceBeforeHidden!)
  await expect(video).toHaveAttribute("data-preview-quality", qualityBeforeHidden!)
  await expect(video).toHaveAttribute("data-preview-codec", codecBeforeHidden!)

  await video.dispatchEvent("ended")
  await expect(video).toHaveAttribute("data-preview-quality", "high")
  await expect(video).toHaveAttribute("data-preview-codec", "vp9")
  await expect(video).toHaveAttribute("src", /\/vertical\/high\.webm$/)

  const pausesBeforeInactive = (await readPreviewRuntimeProbe(page)).pauseCalls
  await panel.getByRole("button", { name: "Close Background panel" }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId("carousel-background-video")).toHaveCount(0)
  await expect.poll(async () => (await readPreviewRuntimeProbe(page)).pauseCalls)
    .toBeGreaterThan(pausesBeforeInactive)
})

test("a rejected play retries the exact same tier with H.264 and keeps the player mounted", async ({ page }) => {
  await installPreviewRuntimeProbe(page, {
    rejectOnceForSource: "massage-lab-moving-gradient",
  })
  const panel = await openProductionBackgroundCarousel(page)
  const animatedCard = panel.locator('[data-background-id="massage-lab-moving-gradient"]')

  const video = animatedCard.getByTestId("carousel-background-video")
  await expect.poll(async () => (await readPreviewRuntimeProbe(page)).rejectedPlayCalls).toBe(1)
  await expect(video).toHaveCount(1)
  await expect(video).toHaveAttribute("data-preview-quality", "standard")
  await expect(video).toHaveAttribute("data-preview-codec", "h264")
  await expect(video).toHaveAttribute("src", /\/vertical\/standard\.mp4$/)
  await expect(video).toHaveAttribute("data-probe-loaded-data-source", /\/vertical\/standard\.mp4$/)
  await expect(video).toHaveAttribute("data-probe-playing-source", /\/vertical\/standard\.mp4$/)
})

test("hidden documents retain failed-codec history and never retry the failed source", async ({ page }) => {
  await installPreviewRuntimeProbe(page)
  const panel = await openProductionBackgroundCarousel(page)
  const animatedCard = panel.locator('[data-background-id="massage-lab-moving-gradient"]')

  const video = animatedCard.getByTestId("carousel-background-video")
  await expect(video).toHaveAttribute("data-preview-codec", "vp9")
  await video.dispatchEvent("error")
  await expect(video).toHaveAttribute("data-preview-codec", "h264")
  const fallbackSource = await video.getAttribute("src")

  await page.evaluate(() => {
    const updateVisibility = Reflect.get(window, "__setPreviewVisibility")
    if (typeof updateVisibility !== "function") throw new Error("Preview visibility probe is unavailable")
    updateVisibility("hidden")
  })
  await expect(video).toHaveCount(0)
  await page.evaluate(() => {
    const updateVisibility = Reflect.get(window, "__setPreviewVisibility")
    if (typeof updateVisibility !== "function") throw new Error("Preview visibility probe is unavailable")
    updateVisibility("visible")
  })
  await expect(video).toHaveAttribute("src", fallbackSource!)
  await expect(video).toHaveAttribute("data-preview-codec", "h264")
  await expect(video).toHaveAttribute("data-probe-playing-source", fallbackSource!)

  const playsBeforeExhaustion = (await readPreviewRuntimeProbe(page)).playCalls
  await video.dispatchEvent("error")
  await expect(video).toHaveCount(0)
  await expect(animatedCard.getByTestId("background-preview-poster")).toBeVisible()
  expect((await readPreviewRuntimeProbe(page)).playCalls).toBe(playsBeforeExhaustion)
})

test("production carousel remains poster-only when reduced motion is requested", async ({ page }) => {
  await installCatalogMediaFixture(page)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    localStorage.setItem("massage-lab-settings", JSON.stringify({ ambientMotionMode: "reduced" }))
    localStorage.setItem("massagelab-background-preview-autoplay-v1", "true")
  })
  const panel = await openProductionBackgroundCarousel(page)
  const videos = panel.getByTestId("carousel-background-video")

  await expect(videos).toHaveCount(0)
  const previewToggle = panel.getByRole("switch", { name: "Animated previews: On" })
  await expect(previewToggle).toBeEnabled()
  await expect(previewToggle).toBeChecked()
  await expect(panel.getByText("Paused by your reduced-motion setting. Your preview preference is still saved.")).toBeVisible()
  await expect(videos).toHaveCount(0)
  await expect(panel.getByTestId("background-preview-poster").first()).toBeVisible()
})

test("Clock gallery recordings pause for OS reduced motion while Animated previews stays on", async ({ page }) => {
  await installCatalogMediaFixture(page)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const panel = await openProductionBackgroundCarousel(page)
  const current = panel.locator('[data-centered="true"]')
  const toggle = panel.getByRole("switch", { name: "Animated previews: On" })
  const recording = current.getByTestId("carousel-background-video")
  await expect(recording).toBeVisible()
  await expect.poll(() => recording.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2)

  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(toggle).toBeChecked()
  await expect(panel.getByTestId("carousel-background-video")).toHaveCount(0)
  await expect(current.getByTestId("background-preview-poster")).toBeVisible()

  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(current.getByTestId("carousel-background-video")).toBeVisible()
})

test("Clock browses each approved recording or static poster without changing the selection", async ({ page }) => {
  test.slow()
  await installCatalogMediaFixture(page)
  await useClockPickerBackground(page, "massage-lab-bubble")
  const panel = await openProductionBackgroundCarousel(page)
  const centered = panel.locator('[data-centered="true"]')
  const next = panel.getByRole("button", { name: "Next background" })
  const approvedById = new Map(approvedPreviews.entries.map((entry) => [entry.backgroundId, entry]))
  const visited = new Set<string>()

  while (visited.size < approvedById.size) {
    const id = (await centered.getAttribute("data-carousel-canonical-id"))!
    const entry = approvedById.get(id)
    if (!entry) throw new Error(`Centered background ${id} has no approved media`)
    expect(visited.has(id), id).toBe(false)
    visited.add(id)

    const recording = centered.getByTestId("carousel-background-video")
    const poster = `/chimer/background-preview-catalog/${entry.posters.vertical.url}`
    if (entry.mediaKind === "poster-only") {
      await expect(recording).toHaveCount(0)
      await expect(centered.getByTestId("background-preview-poster")).toHaveAttribute("src", poster)
    } else {
      const standard = entry.renditions.find(({ aspect, codec, quality }) => (
        aspect === "vertical" && codec === "vp9" && quality === "standard"
      ))!
      await expect(recording).toHaveAttribute("src", `/chimer/background-preview-catalog/${standard.url}`)
      await expect(recording).toHaveAttribute("poster", poster)
      await expect.poll(() => recording.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2)
    }

    if (visited.size < approvedById.size) {
      await next.click()
      await expect(centered).not.toHaveAttribute("data-carousel-canonical-id", id)
    }
  }

  expect(visited).toEqual(new Set(approvedById.keys()))
  await expect(panel.getByTestId("clock-picker-live-background")).toHaveCount(0)
  await panel.getByRole("button", { name: "Close Background panel" }).click()
  await expect(page.getByTestId("carousel-background-video")).toHaveCount(0)
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", "massage-lab-bubble")
})

test("Clock can browse past a stalled recording and reopen on its poster after failure", async ({ page }) => {
  await installCatalogMediaFixture(page)
  await useClockPickerBackground(page, "massage-lab-bubble")
  let finishStalledRequest!: () => void
  const stalled = new Promise<void>((resolve) => { finishStalledRequest = resolve })
  await page.route(/\/massage-lab-bubble\/[^/]+\/vertical\/[^/]+\.(webm|mp4)$/, async (route) => {
    await stalled
    await route.abort()
  })

  try {
    const panel = await openProductionBackgroundCarousel(page)
    const centered = panel.locator('[data-centered="true"]')
    const recording = centered.getByTestId("carousel-background-video")
    const next = panel.getByRole("button", { name: "Next background" })
    await expect(centered).toHaveAttribute("data-carousel-canonical-id", "massage-lab-bubble")
    await expect(recording).toHaveAttribute("poster", /massage-lab-bubble\/recipe-1\/vertical\/poster\.webp$/)
    await expect(recording).toHaveJSProperty("readyState", 0)

    for (let step = 0; step < 4; step++) {
      const previous = (await centered.getAttribute("data-carousel-canonical-id"))!
      await next.click()
      await expect(centered).not.toHaveAttribute("data-carousel-canonical-id", previous)
    }
    const nextId = (await centered.getAttribute("data-carousel-canonical-id"))!
    finishStalledRequest()
    await expect.poll(() => recording.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2)
    await expect(centered).toHaveAttribute("data-carousel-canonical-id", nextId)

    await panel.getByRole("button", { name: "Close Background panel" }).click()
    await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", "massage-lab-bubble")
    const shell = page.locator("[data-immersive-shell]").filter({ visible: true })
    await shell.getByRole("button", { name: "Background", exact: true }).click()
    await expect(centered).toHaveAttribute("data-carousel-canonical-id", "massage-lab-bubble")
    await expect(recording).toHaveCount(0)
    await expect(centered.getByTestId("background-preview-poster")).toBeVisible()
  } finally {
    finishStalledRequest()
  }
})

test("animated preview intent defaults on and persists on this device", async ({ page }) => {
  await installPreviewRuntimeProbe(page)
  let panel = await openProductionBackgroundCarousel(page)
  let previewSwitch = panel.getByRole("switch", { name: /Animated previews/i })

  await expect(previewSwitch).toHaveAttribute("aria-checked", "true")
  await expect.poll(() => panel.getByTestId("carousel-background-video").count()).toBeGreaterThan(0)

  await previewSwitch.click()
  await expect(previewSwitch).toHaveAttribute("aria-checked", "false")
  await expect(panel.getByTestId("carousel-background-video")).toHaveCount(0)

  await page.reload({ waitUntil: "domcontentloaded" })
  panel = page.getByRole("dialog", { name: "Background" })
  previewSwitch = panel.getByRole("switch", { name: /Animated previews/i })
  await expect(previewSwitch).toHaveAttribute("aria-checked", "false")
  await expect(panel.getByTestId("carousel-background-video")).toHaveCount(0)
})

test("production Background controls stay off-card and visible in portrait and short landscape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const panel = await openProductionBackgroundCarousel(page)
  const controls = panel.getByTestId("background-carousel-controls")
  const centeredCard = panel.locator('[data-carousel-slide][data-centered="true"] article')

  await expect(controls).toBeVisible()
  await expect(centeredCard.locator("h3, [data-carousel-primary-action], [data-carousel-favorite-action]")).toHaveCount(0)
  const root = panel.getByRole("region", { name: "Background carousel" })
  await expect(root).toHaveAttribute("data-carousel-responsive-profile", "phone-portrait")
  await expect(controls.getByRole("switch", { name: /Animated previews/ })).toBeVisible()
  const portrait = await controls.evaluate((tray) => {
    const children = Array.from(tray.children) as HTMLElement[]
    const metadata = children.find((child) => child.querySelector("h3"))!
    const preview = children.find((child) => child.querySelector('[role="switch"]'))!
    const actions = children.find((child) => child.querySelector("[data-background-tray-action]"))!
    const trayBox = tray.getBoundingClientRect()
    const style = getComputedStyle(tray)
    const contentLeft = trayBox.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
    const contentRight = trayBox.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    return {
      metadata: metadata.getBoundingClientRect().toJSON(),
      preview: preview.getBoundingClientRect().toJSON(),
      actions: actions.getBoundingClientRect().toJSON(),
      tray: trayBox.toJSON(),
      contentLeft,
      contentRight,
      horizontalOverflow: Math.max(...[tray, metadata, preview, actions].map(
        (element) => element.scrollWidth - element.clientWidth,
      )),
    }
  })
  // A desktop two-column fallback squeezes metadata beside actions and fails these bounds.
  expect(portrait.metadata.bottom).toBeLessThanOrEqual(portrait.preview.top + 1)
  expect(portrait.preview.bottom).toBeLessThanOrEqual(portrait.actions.top + 1)
  expect(portrait.horizontalOverflow).toBeLessThanOrEqual(1)
  for (const region of [portrait.metadata, portrait.preview, portrait.actions]) {
    expect(Math.abs(region.left - portrait.contentLeft)).toBeLessThanOrEqual(1)
    expect(Math.abs(region.right - portrait.contentRight)).toBeLessThanOrEqual(1)
    expect(region.top).toBeGreaterThanOrEqual(portrait.tray.top)
    expect(region.bottom).toBeLessThanOrEqual(portrait.tray.bottom)
  }
  await expectCompactActionGeometry(controls)
  await expect(controls.getByRole("button", { name: "Previous background" })).toBeVisible()
  await expect(controls.getByRole("button", { name: "Next background" })).toBeVisible()
  const firstName = await controls.getByRole("heading", { level: 3 }).textContent()
  await controls.getByRole("button", { name: "Next background" }).click()
  await expect.poll(() => controls.getByRole("heading", { level: 3 }).textContent()).not.toBe(firstName)

  await page.setViewportSize({ width: 844, height: 390 })
  await expect(root).toHaveAttribute("data-carousel-responsive-profile", "short-landscape")
  await expect(panel.locator('[data-carousel-slide][data-detail-level="full"], [data-carousel-slide][data-detail-level="summary"]')).toHaveCount(3)

  const [stageBox, trayBox] = await Promise.all([
    panel.getByTestId("background-carousel-stage").boundingBox(),
    controls.boundingBox(),
  ])
  expect(trayBox?.x ?? 0).toBeGreaterThan((stageBox?.x ?? 0) + (stageBox?.width ?? 0) / 2)
  expect(await panel.locator("[data-background-scroller]").evaluate((node) => node.scrollHeight <= node.clientHeight + 1)).toBe(true)

  await controls.getByRole("button", { name: /More information about/i }).click()
  await expect(page.getByRole("dialog").getByRole("heading")).toBeVisible()
  await page.keyboard.press("Escape")
})

test("short-landscape Background tray shows free access without opening Info", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const panel = await openProductionBackgroundCarousel(page)
  const controls = panel.getByTestId("background-carousel-controls")

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (await controls.getAttribute("data-background-access-state") === "free") break
    await controls.getByRole("button", { name: "Previous background" }).click()
  }
  await expect(controls).toHaveAttribute("data-background-access-state", "free")

  await page.setViewportSize({ width: 844, height: 390 })
  await expect(panel.getByRole("region", { name: "Background carousel" }))
    .toHaveAttribute("data-carousel-responsive-profile", "short-landscape")
  await expect(controls.locator("[data-background-access-label]"))
    .toHaveText("Free")
  await expect(controls.locator("[data-background-access-label]"))
    .toBeVisible()
})

test("short-landscape Background tray keeps locked controls within the compact grid", async ({ context, page }, testInfo) => {
  await installRestrictedCommerceFixture(
    context,
    page,
    String(testInfo.project.use.baseURL),
    testInfo.project.name,
  )
  await page.setViewportSize({ width: 844, height: 390 })
  const panel = await openProductionBackgroundCarousel(page, "/clock?panel=background")
  const controls = panel.getByTestId("background-carousel-controls")
  const lockedPrimary = await centerRestrictedBackground(controls, "locked")

  await expect(lockedPrimary).toHaveAttribute("data-carousel-primary-state", "locked")
  await expect(lockedPrimary).toBeVisible()
  await expectCompactActionGeometry(controls)
})

test("short-landscape Background tray keeps unavailable controls within the compact grid", async ({ context, page }, testInfo) => {
  await installRestrictedCommerceFixture(
    context,
    page,
    String(testInfo.project.use.baseURL),
    testInfo.project.name,
    "massage-lab-retro-grid",
  )
  await page.setViewportSize({ width: 844, height: 390 })
  const panel = await openProductionBackgroundCarousel(page, "/clock?panel=background")
  await expect(page).toHaveURL((url) => url.pathname === "/clock" && url.searchParams.get("panel") === "background")
  const controls = panel.getByTestId("background-carousel-controls")
  // A pending refund blocks an individual premium acquisition. The free
  // default keeps independent access, so exercise the affected premium card.
  const unavailablePrimary = await centerRestrictedBackground(controls, "unavailable")

  await expect(unavailablePrimary).toHaveAccessibleName("Unavailable Endless Perspective background")
  await expect(unavailablePrimary).toHaveAttribute("data-carousel-primary-state", "unavailable")
  await expect(unavailablePrimary).toBeDisabled()
  await expectCompactActionGeometry(controls)
})


const livePickerPath = "/dev/clock?panel=background&pickerPreview=live"

/** Seeds the chosen Clock background without using purchase or account persistence. */
async function useClockPickerBackground(page: Page, backgroundId: string) {
  await page.addInitScript((id) => {
    localStorage.setItem("massagelab-dev-clock-settings", JSON.stringify({
      movingBackgroundEnabled: true,
      backgroundId: id,
      showCurrentTimeSeconds: true,
    }))
  }, backgroundId)
}

test("Clock can compare one settled live card with recorded previews without selecting it", async ({ page }) => {
  await useClockPickerBackground(page, "massage-lab-bubble")
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const current = panel.locator('[data-centered="true"]')
  const live = page.getByTestId("clock-picker-live-background")

  await expect(current).toHaveAttribute("data-carousel-item-id", "massage-lab-bubble")
  await expect(current.getByTestId("background-preview-fallback")).toBeAttached()
  await expect(live.locator("..")).toHaveAttribute("data-clock-picker-preview", "live")
  await expect(live).toHaveCount(1)
  await expect(live.locator('[class*="bubbleGooLayer"]')).toHaveCSS("opacity", "1")
  await expect(live.locator("canvas")).toHaveCount(0)
  await expect(panel.getByTestId("carousel-background-video")).toHaveCount(0)

  const next = panel.getByRole("button", { name: "Next background" })
  await next.click()
  await expect(current).not.toHaveAttribute("data-carousel-item-id", "massage-lab-bubble")
  await expect(live).toHaveCount(0)
  await panel.getByRole("button", { name: "Close Background panel" }).click()
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", "massage-lab-bubble")
})

test("the Clock picker resumes the centered preview after resizing during a press", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await useClockPickerBackground(page, "massage-lab-bubble")
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const carousel = panel.getByRole("region", { name: "Background carousel" })
  const current = carousel.locator('[data-centered="true"]')
  const live = current.locator('[data-clock-picker-preview="live"]')

  await expect(carousel).toHaveAttribute("data-carousel-responsive-profile", "short-landscape")
  await expect(live).toBeVisible()
  const artwork = await current.locator("[data-carousel-artwork]").boundingBox()
  if (!artwork) throw new Error("Centered Clock artwork is unavailable for the press")
  await page.mouse.move(artwork.x + artwork.width / 2, artwork.y + artwork.height / 2)
  await page.mouse.down()
  try {
    await expect(live).toHaveCount(0)
    await page.setViewportSize({ width: 720, height: 800 })
    await expect(carousel).not.toHaveAttribute("data-carousel-responsive-profile", "short-landscape")
    // Keep the press active while the browser delivers the observed size change.
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
  } finally {
    await page.mouse.up()
  }
  await expect(current).toHaveAttribute("data-carousel-item-id", "massage-lab-bubble")
  await expect(live).toBeVisible()
})

test("the centered Canvas preview stops for picker motion settings and tab visibility", async ({ page }) => {
  await installPreviewRuntimeProbe(page)
  await useClockPickerBackground(page, "massage-lab-dot-grid")
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const current = panel.locator('[data-centered="true"]')
  const live = panel.locator('[data-clock-picker-preview="live"]')
  const animated = panel.getByRole("switch", { name: /Animated previews/ })
  const setVisibility = (state: DocumentVisibilityState) => page.evaluate((value) => {
    const update = Reflect.get(window, "__setPreviewVisibility")
    update(value)
  }, state)

  await expect(current).toHaveAttribute("data-carousel-item-id", "massage-lab-dot-grid")
  await expect(live.locator("canvas")).toBeVisible()
  await expect(current.getByTestId("background-preview-fallback")).toBeAttached()
  const previouslyPlaying = await live.locator("canvas").elementHandle()

  await setVisibility("hidden")
  await expect(live).toHaveCount(0)
  await expect.poll(async () => previouslyPlaying?.evaluate((canvas) => canvas.isConnected)).toBe(false)
  await setVisibility("visible")
  await expect(live.locator("canvas")).toBeVisible()

  await animated.click()
  await expect(live).toHaveCount(0)
  await expect(current.getByTestId("background-preview-fallback")).toBeVisible()
  await animated.click()
  await expect(live.locator("canvas")).toBeVisible()

  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(animated).toBeChecked()
  await expect(live).toHaveCount(0)
  await expect(current.getByTestId("background-preview-fallback")).toBeVisible()
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(live.locator("canvas")).toBeVisible()
  await panel.getByRole("button", { name: "Close Background panel" }).click()
  await expect(live).toHaveCount(0)
  const shell = page.locator("[data-immersive-shell]").filter({ visible: true })
  await shell.getByRole("button", { name: "Background", exact: true }).click()
  await expect(live.locator("canvas")).toBeVisible()
})

test("the moving Canvas grid advances while its card is centered", async ({ page }) => {
  await useClockPickerBackground(page, "massage-lab-shape-grid")
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const canvas = panel.locator('[data-centered="true"] [data-clock-picker-preview="live"] canvas')
  const pixels = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())

  await expect(canvas).toBeVisible()
  const firstFrame = await pixels()
  await expect.poll(pixels).not.toBe(firstFrame)
  await panel.getByRole("button", { name: "Next background" }).click()
  await expect(canvas).toHaveCount(0)
})

test("the centered WebGL preview returns to a poster after losing its context", async ({ page }) => {
  await useClockPickerBackground(page, "massage-lab-ripple-grid")
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const current = panel.locator('[data-centered="true"]')
  const canvas = current.locator('[data-clock-picker-preview="live"] canvas')
  await expect(canvas).toBeVisible()
  await canvas.evaluate((element: HTMLCanvasElement) => {
    const extension = element.getContext("webgl")?.getExtension("WEBGL_lose_context")
    if (!extension) throw new Error("Test Chromium does not expose the context loss extension")
    extension.loseContext()
  })
  await expect(canvas).toHaveCount(0)
  await expect(current.locator('[data-clock-picker-preview="poster"]')).toBeAttached()
  await expect(current.getByTestId("background-preview-fallback")).toBeVisible()
})

test("a centered preview with no Canvas context times out to the poster", async ({ page }) => {
  await useClockPickerBackground(page, "massage-lab-dot-grid")
  await page.addInitScript(() => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof originalGetContext>) {
      if (args[0] === "2d" && this.closest('[data-testid="clock-picker-live-background"]')) {
        Reflect.set(window, "__clockPickerNullCanvasContext", true)
        return null
      }
      return Reflect.apply(originalGetContext, this, args)
    } as typeof originalGetContext
  })
  const panel = await openProductionBackgroundCarousel(page, livePickerPath)
  const current = panel.locator('[data-centered="true"]')
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "__clockPickerNullCanvasContext"))).toBe(true)
  await expect(panel.getByTestId("clock-picker-live-background")).toHaveCount(0)
  await expect(current.locator('[data-clock-picker-preview="poster"]')).toBeAttached()
  await expect(current.getByTestId("background-preview-fallback")).toBeVisible()
})
