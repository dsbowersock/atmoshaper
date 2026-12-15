import test from "node:test"
import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect } from "@playwright/test"
import sharp from "sharp"
import { buildOfflineCore } from "../scripts/build-offline-core.mjs"
import { backgroundRegistry } from "../components/backgrounds/backgroundRegistry.ts"
import { DEFAULT_CHIMER_SETTINGS } from "../lib/chimer-timer.js"
import { OFFLINE_ACCESS_DB, randomOfflineAccessId } from "../lib/offline-background-access.js"
import { signOfflineBackgroundReceipt } from "../lib/server/offline-background-receipt.ts"
import { settlesWithin } from "./helpers/async-control.mjs"

const root = fileURLToPath(new URL("..", import.meta.url)), core = path.join(root, "output/offline-acceptance-backgrounds/core")
const entry = "https://appassets.androidplatform.net/assets/core/index.html"
const evidence = process.env.ATMOSHAPER_OFFLINE_EVIDENCE_DIR
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain" }

/** Model the missing first placeholder commit without changing renderer geometry. */
function installFirefliesCommitProbe(){
  const selector='[data-offline-background="massage-lab-sparkles"]'
  const owned=new WeakMap()
  const projected=new WeakMap()
  const transfer=HTMLCanvasElement.prototype.transferControlToOffscreen
  HTMLCanvasElement.prototype.transferControlToOffscreen=function(){
    const offscreen=transfer.call(this)
    if(this.closest(selector)){
      const state={offscreen,pending:true,suppressedClears:0,committedClears:0,resets:[]}
      owned.set(this,state)
      projected.set(offscreen,state)
    }
    return offscreen
  }

  // Keep the actual Offscreen size, but reproduce Chrome's default placeholder
  // dimensions while the owned first bitmap has not been committed.
  for(const [key,defaultSize] of [["width",300],["height",150]]){
    const native=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,key)
    Object.defineProperty(HTMLCanvasElement.prototype,key,{
      ...native,
      get(){return owned.get(this)?.pending?defaultSize:native.get.call(this)},
    })
  }
  for(const key of ["width","height"]){
    const native=Object.getOwnPropertyDescriptor(OffscreenCanvas.prototype,key)
    Object.defineProperty(OffscreenCanvas.prototype,key,{
      ...native,
      set(value){
        const state=projected.get(this)
        const previous=native.get.call(this)
        native.set.call(this,value)
        if(state?.suppressedClears>0&&value>0&&value===previous){
          state.resets.push({axis:key,size:[this.width,this.height]})
          state.pending=false
        }
      },
    })
  }
  for(const name of ["clearRect","fillRect","fill","drawImage"]){
    const original=OffscreenCanvasRenderingContext2D.prototype[name]
    OffscreenCanvasRenderingContext2D.prototype[name]=function(...args){
      const state=projected.get(this.canvas)
      if(state&&name==="clearRect"){
        if(state.pending)state.suppressedClears++
        else state.committedClears++
      }
      if(!state?.pending)return original.apply(this,args)
    }
  }
  window.readFirefliesCommitProbe=canvas=>{
    const state=owned.get(canvas)
    return state?{pending:state.pending,suppressedClears:state.suppressedClears,committedClears:state.committedClears,
      resets:state.resets,ownedSize:[state.offscreen.width,state.offscreen.height]}:null
  }
}

/** Witness the wire blit before discs or particles can mask a transparent copy. */
function installDescentWireWitness() {
  delete window.clockDescentWireBlit
  const original = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
    const scale = this.getTransform().a
    if (!this.canvas.hasAttribute("data-descent-authored-surface") || !(source instanceof HTMLCanvasElement)
      || source.isConnected || args.length !== 2 || args[0] !== 0 || args[1] !== 0 || scale <= 1
      || this.canvas.width !== Math.ceil(source.width * scale) || this.canvas.height !== Math.ceil(source.height * scale)) {
      return original.call(this, source, ...args)
    }

    // Read the central wire region at source resolution and its corresponding
    // visible backing pixels. Nothing else paints during the synchronous blit.
    const sourceRegion = [Math.floor(source.width / 4), Math.floor(source.height / 4),
      Math.floor(source.width / 2), Math.floor(source.height / 2)]
    const wirePixels = source.getContext("2d").getImageData(...sourceRegion).data
    const visibleRegion = sourceRegion.map(value => Math.floor(value * scale))
    const before = this.getImageData(...visibleRegion).data
    original.call(this, source, ...args)
    const after = this.getImageData(...visibleRegion).data
    const containsWires = wirePixels.some((value, index) => index % 4 === 3 && value > 0)
    window.clockDescentWireBlit = { canvas: this.canvas, changed: containsWires && after.some((value, index) => value !== before[index]) }
    CanvasRenderingContext2D.prototype.drawImage = original
  }
}

async function closeOfflineFixture(fixture, label, preserveFailure = false) {
  try {
    await settlesWithin(fixture.close(), 5_000, label + " did not close")
  } catch (error) {
    if (!preserveFailure) throw error
    console.warn(label + " cleanup unavailable", error instanceof Error ? error.message : String(error))
  }
}

/** Always attempt both bounded closes and preserve the earliest failure. */
async function closeOfflineFixtures(fixtures, preserveFailure) {
  let cleanupFailure
  let cleanupFailed = false
  for (const [fixture, label] of fixtures) {
    try {
      await closeOfflineFixture(fixture, label, preserveFailure || cleanupFailed)
    } catch (error) {
      cleanupFailure = error
      cleanupFailed = true
    }
  }
  if (cleanupFailed) throw cleanupFailure
}

/** Give Ember Iris one transient zero measurement after its real WebGL canvas mounts. */
function installEmberColdBoundsProbe() {
  const id = "massage-lab-evil-eye"
  const probe = window.emberColdBounds = { usableBounds: null, draws: 0, phases: [] }
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const gl = getContext.call(this, type, ...args)
    if (!gl || type !== "webgl" || this.closest("[data-offline-background]")?.dataset.offlineBackground !== id) return gl
    HTMLCanvasElement.prototype.getContext = getContext
    const canvas = gl.canvas
    const owner = canvas.parentElement
    const getBounds = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      const bounds = getBounds.call(this)
      if (this !== owner || bounds.width <= 1 || bounds.height <= 1) return bounds
      Element.prototype.getBoundingClientRect = getBounds
      probe.usableBounds = [bounds.width, bounds.height]
      window.clockCheckStillId = id
      return new DOMRect(bounds.x, bounds.y, 0, 0)
    }
    const getUniformLocation = gl.getUniformLocation
    let timeUniform
    gl.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name)
      if (name === "uTime") timeUniform = location
      return location
    }
    const drawArrays = gl.drawArrays
    gl.drawArrays = function (...args) {
      drawArrays.apply(this, args)
      if (!probe.usableBounds || canvas.width <= 1 || canvas.height <= 1 || !canvas.isConnected
        || this.getParameter(this.FRAMEBUFFER_BINDING)) return
      // Count display draws even when the shader repeats its paused phase.
      probe.draws++
      if (!timeUniform || probe.phases.length >= 4) return
      const time = this.getUniform(this.getParameter(this.CURRENT_PROGRAM), timeUniform)
      // ResizeObserver can paint between RAFs with a newer clock reading.
      if (Number.isFinite(time) && (probe.phases.length === 0 || time > probe.phases.at(-1))) {
        probe.phases.push(time)
      }
    }
    return gl
  }
}

// Two builds and both catalog phases took 463 seconds on a slower hosted runner.
// The enclosing budget covers that variability. Browser assertions keep their own deadlines.
test("signed access unlocks all bundled renderers offline; expiry, revocation and replay fail closed", { timeout: 600_000 }, async () => {
  const suiteStarted = performance.now()
  const stage = name => console.log("[Offline Clock +" + Math.round(performance.now() - suiteStarted) + "ms] " + name)
  // Ephemeral authority exists only in this acceptance bundle. The final normal
  // Android build is rebuilt without it and its manifest proves that boundary.
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
  const publicKeysPath = path.join(root, "output/offline-acceptance-public-keys.json")
  await mkdir(path.dirname(publicKeysPath), { recursive: true })
  await writeFile(publicKeysPath, JSON.stringify([{ id: "synthetic-acceptance", jwk: publicKey.export({ format: "jwk" }) }]))
  await buildOfflineCore({ legacyAcceptance: true, testPublicKeysPath: publicKeysPath, outputName: "offline-acceptance-backgrounds" })
  const environment = { ATMOSHAPER_OFFLINE_ACCESS_ENABLED: "true", ATMOSHAPER_OFFLINE_ACCESS_KEY_ID: "synthetic-acceptance", ATMOSHAPER_OFFLINE_ACCESS_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) }
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })
  await context.setOffline(true)
  const errors = [], foreign = []
  const serveAcceptanceAsset = async route => {
    const url = new URL(route.request().url())
    if (url.origin === "https://www.atmoshaper.com" && url.pathname === "/account/offline-access") return route.fulfill({ contentType: "text/html", body: "Synthetic approval handoff" })
    if (url.origin !== "https://appassets.androidplatform.net" || !url.pathname.startsWith("/assets/core/")) { foreign.push(url.href); return route.abort() }
    const filename = path.resolve(core, decodeURIComponent(url.pathname.slice("/assets/core/".length)))
    assert.ok(filename.startsWith(core + path.sep))
    await route.fulfill({ body: await readFile(filename), contentType: mime[path.extname(filename)] ?? "application/octet-stream" })
  }
  await context.route("**/*", serveAcceptanceAsset)
  const page = await context.newPage()
  let completedCatalogBody = ""
  let testFailed = false
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", value => { if (value.type() === "error") errors.push(value.text()) })
  async function requestReceipt({ premiumUntil, owned }) {
    await page.getByRole("button", { name: "Verify or refresh account access", exact: true }).click()
    await expect(page).toHaveURL(/www\.atmoshaper\.com\/account\/offline-access\?/)
    const query = new URL(page.url()).searchParams
    const receipt = signOfflineBackgroundReceipt({ device: query.get("device"), challenge: query.get("challenge"), userId: "synthetic-owner", now: Date.now(), premiumUntil, owned }, environment)
    await page.goto(entry)
    await expect(page.getByRole("heading", { name: "Backgrounds", exact: true })).toBeVisible()
    return receipt
  }
  async function approve(input) {
    const receipt = await requestReceipt(input)
    await page.evaluate(receipt => window.dispatchEvent(new CustomEvent("atmoshaper:offline-access", { detail: receipt })), receipt)
    await expect(page.getByText("Background access saved for offline use.", { exact: true })).toBeVisible()
    return receipt
  }
  try {
    await page.goto(entry)
    await page.getByRole("button", { name: "Backgrounds", exact: true }).click()
    const premium = backgroundRegistry.filter(item => item.enabled && item.requiresSubscription)
    await page.getByLabel("Find a background").fill(premium[0].label)
    await expect(page.getByRole("button", { name: `${premium[0].label} · Verify access online`, exact: true })).toBeDisabled()
    const expiry = Date.now() + 15 * 60 * 1000
    await approve({ premiumUntil: expiry, owned: [] })

    const enabled = backgroundRegistry.filter(item => item.enabled)
    for (const background of enabled) {
      try {
        await page.getByLabel("Find a background").fill(background.label)
        await page.getByRole("button", { name: background.label, exact: true }).click()
        await expect(page.locator(`[data-offline-background="${background.id}"]`)).toBeVisible()
        await expect(page.locator(`[data-offline-background="${background.id}"] > *`)).not.toHaveCount(0)
      } catch (error) {
        // Capture the synthetic renderer failure before the browser closes.
        if (evidence) {
          try {
            await mkdir(evidence, { recursive: true })
            await writeFile(path.join(evidence, "renderer-failure.json"), JSON.stringify({
              renderer: background.id, errors, foreign,
            }, null, 2))
            await page.screenshot({ path: path.join(evidence, "renderer-failure.png"), timeout: 3000 })
          } catch (diagnosticError) {
            console.warn("Offline renderer diagnostics unavailable", diagnosticError.message)
          }
        }
        throw error
      }
    }
    if (evidence) { await mkdir(evidence, { recursive: true }); await page.screenshot({ path: path.join(evidence, "offline-background-access-phone.png") }) }
    // Real reload preserves the signature, not a boolean entitlement flag.
    await page.reload()
    await expect(page.getByRole("button", { name: "Forget account access", exact: true })).toBeVisible()
    await page.evaluate(expiry => { Date.now = () => expiry + 1 }, expiry)
    await expect(page.locator('[data-offline-background="massage-lab-moving-gradient"]')).toBeVisible()
    await page.getByLabel("Find a background").fill(premium[0].label)
    await expect(page.getByRole("button", { name: `${premium[0].label} · Verify access online`, exact: true })).toBeDisabled()
    // Re-enter restores the real test clock, then a fresh owned-only snapshot.
    await page.reload()
    const ownedReceipt = await approve({ premiumUntil: null, owned: [premium[0].id] })
    await page.getByLabel("Find a background").fill(premium[0].label)
    await page.getByRole("button", { name: `${premium[0].label} · Owned`, exact: true }).click()
    await page.evaluate(() => { const future = Date.now() + 500 * 86400000; Date.now = () => future })
    // Let the actual one-second access observer see the future clock.
    await page.waitForTimeout(1100)
    await expect(page.locator(`[data-offline-background="${premium[0].id}"]`)).toBeVisible()
    await page.reload()
    await approve({ premiumUntil: null, owned: [] })
    await page.evaluate(receipt => window.dispatchEvent(new CustomEvent("atmoshaper:offline-access", { detail: receipt })), ownedReceipt)
    await expect(page.getByText("This approval expired or was replaced. Verify access again from this app.", { exact: true })).toBeVisible()
    await page.getByLabel("Find a background").fill(premium[0].label)
    await expect(page.getByRole("button", { name: `${premium[0].label} · Verify access online`, exact: true })).toBeDisabled()
    // A duplicate rejected return must not invalidate a prior committed result
    // whose final verification is still pending.
    const duplicate = await requestReceipt({ premiumUntil: null, owned: [premium[1].id] })
    await expect(page.getByRole("button", { name: "Forget account access", exact: true })).toBeVisible()
    await page.evaluate(() => {
      let count = 0
      const verify = crypto.subtle.verify.bind(crypto.subtle)
      window.__restoreOfflineVerification = () => { crypto.subtle.verify = verify }
      crypto.subtle.verify = (...args) => {
        const result = verify(...args)
        if (++count !== 2) return result
        return new Promise(resolve => { window.__releaseOfflineVerification = () => result.then(resolve) })
      }
    })
    await page.evaluate(receipt => window.dispatchEvent(new CustomEvent("atmoshaper:offline-access", { detail: receipt })), duplicate)
    await expect.poll(() => page.evaluate(() => Boolean(window.__releaseOfflineVerification))).toBe(true)
    await page.evaluate(receipt => window.dispatchEvent(new CustomEvent("atmoshaper:offline-access", { detail: receipt })), duplicate)
    await expect(page.getByText("This approval expired or was replaced. Verify access again from this app.", { exact: true })).toBeVisible()
    await page.evaluate(async () => { await window.__releaseOfflineVerification(); window.__restoreOfflineVerification() })
    await page.getByLabel("Find a background").fill(premium[1].label)
    await expect(page.getByRole("button", { name: `${premium[1].label} · Owned`, exact: true })).toBeEnabled()
    // Native browser handoff leaves this document alive. A 204 navigation models
    // that while initial saved-receipt verification is intentionally delayed.
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("delay-saved-offline-verification")) return
      sessionStorage.removeItem("delay-saved-offline-verification")
      const verify = crypto.subtle.verify.bind(crypto.subtle)
      let first = true
      crypto.subtle.verify = (...args) => {
        const result = verify(...args)
        if (!first) return result
        first = false
        return new Promise(resolve => { window.__releaseSavedVerification = () => result.then(resolve) })
      }
    })
    await page.evaluate(() => sessionStorage.setItem("delay-saved-offline-verification", "1"))
    await page.reload()
    await expect.poll(() => page.evaluate(() => Boolean(window.__releaseSavedVerification))).toBe(true)
    await page.route("https://www.atmoshaper.com/account/offline-access?**", route => route.fulfill({ status: 204 }))
    const handoff = page.waitForRequest(url => url.url().startsWith("https://www.atmoshaper.com/account/offline-access?"))
    await page.getByRole("button", { name: "Verify or refresh account access", exact: true }).click()
    await handoff
    await page.evaluate(async () => { await window.__releaseSavedVerification() })
    await page.getByLabel("Find a background").fill(premium[1].label)
    await expect(page.getByRole("button", { name: `${premium[1].label} · Owned`, exact: true })).toBeEnabled()
    await page.unroute("https://www.atmoshaper.com/account/offline-access?**")
    // Delay the post-commit verification, forget the account, then release the
    // old completion. It must not resurrect removed access in memory or on disk.
    const delayed = await requestReceipt({ premiumUntil: null, owned: [premium[0].id] })
    await expect(page.getByRole("button", { name: "Forget account access", exact: true })).toBeVisible()
    await page.evaluate(() => {
      let count = 0
      const verify = crypto.subtle.verify.bind(crypto.subtle)
      crypto.subtle.verify = (...args) => {
        const result = verify(...args)
        if (++count !== 2) return result
        return new Promise(resolve => { window.__releaseOfflineVerification = () => result.then(resolve) })
      }
    })
    await page.evaluate(receipt => window.dispatchEvent(new CustomEvent("atmoshaper:offline-access", { detail: receipt })), delayed)
    await expect.poll(() => page.evaluate(() => Boolean(window.__releaseOfflineVerification))).toBe(true)
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "access" && args[0]?.receipt === null) { IDBObjectStore.prototype.put = put; throw new Error("Synthetic removal failure") }
        return put.apply(this, args)
      }
    })
    await page.getByRole("button", { name: "Forget account access", exact: true }).click()
    await expect(page.getByText("Account access could not be removed. Check local storage and retry.", { exact: true })).toBeVisible()
    await expect(page.locator('[data-offline-background="massage-lab-moving-gradient"]')).toBeVisible()
    await page.getByRole("button", { name: "Forget account access", exact: true }).click()
    await expect(page.getByText("Account access removed from this app. Downloads and free tools are unchanged.", { exact: true })).toBeVisible()
    await settlesWithin(page.evaluate(async () => { await window.__releaseOfflineVerification(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }), 12_000, "Offline catalog verification and browser frames did not settle")
    await expect(page.getByRole("button", { name: "Forget account access", exact: true })).toHaveCount(0)
    await expect(page.locator('[data-offline-background="massage-lab-moving-gradient"]')).toBeVisible()
    await page.reload()
    await expect(page.getByRole("button", { name: "Forget account access", exact: true })).toHaveCount(0)
    assert.deepEqual(foreign, [])
    assert.deepEqual(errors, [])
    console.log(`Loaded all ${enabled.length} enabled renderers offline with signed synthetic access.`)

    // Reuse this test's isolated acceptance output after the legacy checks.
    // The real Clock bridge reads the same signed record from IndexedDB.
    await approve({ premiumUntil: Date.now() + 15 * 60 * 1000, owned: [] })
    // Both bundles use the isolated acceptance directory. Finish serving the
    // previous page before the next build replaces its content-hashed chunks.
    completedCatalogBody = await page.locator("body").innerText()
    await closeOfflineFixture(page, "Offline catalog page")
    await context.unrouteAll({ behavior: "wait" })
    await buildOfflineCore({ testPublicKeysPath: publicKeysPath, outputName: "offline-acceptance-backgrounds" })
    await context.route("**/*", serveAcceptanceAsset)
    // Previous Tools uses the shared Chimer picker under an anonymous website
    // shell. Exercising a single SKU here prevents a subscription grant from
    // masking lost receipt ownership in the guest commerce snapshot.
    stage("Previous Tools single-SKU Clock start")
    const ownedClock = await browser.newContext({
      viewport: { width: 844, height: 390 }, reducedMotion: "reduce", serviceWorkers: "block",
    })
    const ownedClockErrors = []
    let clockPage
    let ownedClockFailed = false
    try {
      await ownedClock.setOffline(true)
      await ownedClock.route("**/*", serveAcceptanceAsset)
      const seedUrl = new URL("single-sku-seed.html", entry).href
      await ownedClock.route(seedUrl, route => route.fulfill({ contentType: "text/html", body: "Synthetic offline Clock seed" }))
      clockPage = await ownedClock.newPage()
      clockPage.on("pageerror", error => ownedClockErrors.push(error.message))
      clockPage.on("console", message => {
        if (message.type() === "error") ownedClockErrors.push(message.text())
      })
      await clockPage.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " AtmoShaperNativeTimer/1" })
      })
      const id = "massage-lab-prismatic-burst"
      const device = randomOfflineAccessId()
      const issuedAt = Date.now()
      const receipt = signOfflineBackgroundReceipt({
        device, challenge: randomOfflineAccessId(), userId: "synthetic-single-sku-owner",
        now: issuedAt, premiumUntil: null, owned: [id],
      }, environment)
      await clockPage.goto(seedUrl)
      await settlesWithin(clockPage.evaluate(async stores => {
        for (const [dbName, storeName, key, value] of stores) {
          await new Promise((resolve, reject) => {
            const open = indexedDB.open(dbName, 1)
            open.onupgradeneeded = () => open.result.createObjectStore(storeName)
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const db = open.result
              const tx = db.transaction(storeName, "readwrite")
              tx.objectStore(storeName).put(value, key)
              tx.oncomplete = () => { db.close(); resolve() }
              tx.onabort = () => { db.close(); reject(tx.error) }
            }
          })
        }
      }, [
        [OFFLINE_ACCESS_DB, "access", "state", { device, receipt, lastIssuedAt: issuedAt, lastSeen: issuedAt }],
        ["atmoshaper.android.chimer-runtime.v1", "clock", "visualizer-settings", {
          version: 1,
          settings: { ...DEFAULT_CHIMER_SETTINGS, backgroundId: id, movingBackgroundEnabled: true },
        }],
      ]), 12_000, "Previous Tools single-SKU Clock IndexedDB seed did not settle")
      await clockPage.goto(entry)
      await expect(clockPage.getByTestId("home-launcher")).toBeVisible()
      await clockPage.evaluate(() => window.dispatchEvent(new CustomEvent("atmoshaper:native-navigation", {
        detail: "/clock?panel=background",
      })))
      const tray = clockPage.getByTestId("background-carousel-controls")
      await expect(tray.getByRole("button", { name: "Selected Kaleidoscope Rays background", exact: true })).toBeEnabled()
      await expect(tray.locator("[data-background-access-label]")).toHaveText("Owned")
      await clockPage.getByRole("button", { name: "Close Background panel", exact: true }).click()
      await expect(clockPage.locator(`[data-native-shared-clock] [data-background-id="${id}"][data-background-effect-mounted="true"]`)).toBeVisible()
      assert.deepEqual(ownedClockErrors, [], "Previous Tools single-SKU Clock page errors")
    } catch (error) {
      ownedClockFailed = true
      if (evidence && clockPage) {
        try {
          await mkdir(evidence, { recursive: true })
          const diagnostics = await Promise.allSettled([
            Promise.all([
              clockPage.locator("body").innerText({ timeout: 3000 }).catch(() => null),
              clockPage.locator('[data-native-shared-clock] [data-background-effect-mounted="true"]').first()
                .getAttribute("data-background-id", { timeout: 3000 }).catch(() => null),
            ]).then(([body, renderer]) => writeFile(path.join(evidence, "single-sku-clock-failure.json"), JSON.stringify({
              url: clockPage.url(), message: error.message, errors: ownedClockErrors, renderer, body,
            }, null, 2))),
            clockPage.screenshot({ path: path.join(evidence, "single-sku-clock-failure.png"), timeout: 3000 }),
          ])
          for (const result of diagnostics) {
            if (result.status === "rejected") console.warn("Single-SKU Clock diagnostics unavailable", result.reason)
          }
        } catch (diagnosticError) {
          console.warn("Single-SKU Clock diagnostics unavailable", diagnosticError.message)
        }
      }
      throw error
    } finally {
      await closeOfflineFixture(ownedClock, "Previous Tools single-SKU Clock context", ownedClockFailed)
    }
    stage("Previous Tools single-SKU Clock passed")
    const bundle = JSON.parse(await readFile(path.join(core, "..", "bundle-proof.json"), "utf8"))
    const packagedFonts = new Set(bundle.files
      .filter(({ path }) => /^core\/fonts\/(?:dseg|inter)\/[^/]+\.woff2$/.test(path))
      .map(({ path }) => new URL("/assets/" + path, entry).href))
    stage("Decorative Clock WebView checks start")
    const effectPage = await context.newPage()
    const rendererErrors = []
    const recordRendererError = message => {
      rendererErrors.push(message)
      errors.push(message)
    }
    const openEffectPage = () => {
      // Keep the failing renderer mounted for the diagnostic screenshot.
      assert.deepEqual(rendererErrors, [], "Decorative Clock renderer errors")
      return effectPage.goto(new URL("clock-effect.html", entry).href)
    }
    let rendererTestFailed = false
    effectPage.on("pageerror", error => recordRendererError(error.message))
    effectPage.on("console", value => {
      if (value.type() !== "error") return
      const message = value.text()
      // The decorative WebView uses the shared CSS and denies bundled text
      // fonts through its existing CSP. Keep all other console errors visible.
      const blockedFont = /^Loading the font '([^']+)' violates the following Content Security Policy directive: "default-src 'none'"\. Note that 'font-src' was not explicitly set, so 'default-src' is used as a fallback\. The action has been blocked\.$/.exec(message)
      if (!blockedFont || !packagedFonts.has(blockedFont[1])) recordRendererError(message)
    })
    try {
      await effectPage.addInitScript(() => {
        window.clockEffectStatuses = []
        window.clockWebGlDraws = 0
        window.clockHasStillFrame = false
        window.clockGlobeColors = {}
        window.clockPaintedBackdrops = {}
        window.clockWaveStrokeColors = new Set()
        const uniformNames = new WeakMap()
        const getUniformLocation = WebGLRenderingContext.prototype.getUniformLocation
        WebGLRenderingContext.prototype.getUniformLocation = function (program, name) {
          const location = getUniformLocation.call(this, program, name)
          if (location && /^u_(background|globe|atmosphere)Color$/.test(name)) uniformNames.set(location, name)
          return location
        }
        const uniform3f = WebGLRenderingContext.prototype.uniform3f
        WebGLRenderingContext.prototype.uniform3f = function (location, ...values) {
          const name = location && uniformNames.get(location)
          if (name && this.canvas.closest('[data-offline-background="massage-lab-3d-globe"]')) {
            window.clockGlobeColors[name] = values.map(value => Math.round(value * 255))
          }
          return uniform3f.call(this, location, ...values)
        }
        const fillRect = CanvasRenderingContext2D.prototype.fillRect
        CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
          recordClockDraw(this)
          if (x === 0 && y === 0 && width >= 320 && height >= 320 && typeof this.fillStyle === "string") {
            const host = this.canvas.closest('[data-offline-background]')
            const id = host?.dataset.offlineBackground
            if (id === "massage-lab-pixel-liquid" || id === "massage-lab-vortex") {
              window.clockPaintedBackdrops[id] = this.fillStyle.toLowerCase()
            }
          }
          return fillRect.call(this, x, y, width, height)
        }
        function recordClockDraw(context) {
          const id = context.canvas.closest("[data-offline-background]")?.dataset.offlineBackground
          if (id && id === window.clockDrawTarget) window.clockTargetDraws += 1
        }
        const stroke = CanvasRenderingContext2D.prototype.stroke
        CanvasRenderingContext2D.prototype.stroke = function (...args) {
          const result = stroke.apply(this, args)
          if (this.canvas.closest('[data-offline-background="massage-lab-wavy-background"]')) {
            recordClockDraw(this)
            window.clockWaveStrokeColors.add(this.strokeStyle)
          }
          return result
        }
        const clearRect = CanvasRenderingContext2D.prototype.clearRect
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          recordClockDraw(this)
          return clearRect.apply(this, args)
        }
        for (const type of [WebGLRenderingContext, WebGL2RenderingContext]) {
          const drawElements = type.prototype.drawElements
          type.prototype.drawElements = function (...args) {
            recordClockDraw(this)
            return drawElements.apply(this, args)
          }
        }
        const drawArrays2 = WebGL2RenderingContext.prototype.drawArrays
        WebGL2RenderingContext.prototype.drawArrays = function (...args) {
          recordClockDraw(this)
          window.clockWebGlDraws += 1
          return drawArrays2.apply(this, args)
        }
        const drawArrays = WebGLRenderingContext.prototype.drawArrays
        WebGLRenderingContext.prototype.drawArrays = function (...args) {
          recordClockDraw(this)
          window.clockWebGlDraws += 1
          drawArrays.apply(this, args)
          const stillId = window.clockCheckStillId
          if (!stillId || window.clockHasStillFrame || this.getParameter(this.FRAMEBUFFER_BINDING)
            || this.canvas.closest("[data-offline-background]")?.dataset.offlineBackground !== stillId) return
          // Read the WebGL 1 default framebuffer while the initial draw is present.
          const width = this.drawingBufferWidth
          const height = this.drawingBufferHeight
          if (!width || !height) return
          const row = new Uint8Array(width * 4)
          for (const y of [0.25, 0.5, 0.75]) {
            this.readPixels(0, Math.floor(height * y), width, 1, this.RGBA, this.UNSIGNED_BYTE, row)
            for (let index = 0; index < row.length; index += 4) {
              if (Math.max(row[index], row[index + 1], row[index + 2]) > 12 && row[index + 3] > 12) {
                window.clockHasStillFrame = true
                return
              }
            }
          }
        }
        window.AtmoShaperClockEffect = { postMessage: status => {
          const renderer = document.querySelector("[data-active-renderer]")?.dataset.activeRenderer
          window.clockEffectStatuses.push({ status, renderer })
        } }
      })
      await openEffectPage()
      await effectPage.evaluate(() => window.atmoShowClockEffect("massage-lab-light-speed", "#D194C6", "#729EF4", true))
      const effect = effectPage.locator('[data-offline-background="massage-lab-light-speed"] > *')
      await expect(effect).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")
      await expect.poll(() => effectPage.evaluate(() => window.clockEffectStatuses)).toContainEqual({
        status: "ready",
        renderer: "canvas-2d-webgl-rays",
      })
      await effect.locator("canvas[data-starlight-shadows]").evaluate(canvas => {
        const loseContext = canvas.getContext("webgl").getExtension("WEBGL_lose_context")
        loseContext.loseContext()
      })
      await expect(effect).toHaveAttribute("data-active-renderer", "canvas-2d")
      const readClockStatusesAfterTimers = () => settlesWithin(effectPage.evaluate(async () => {
        await new Promise(resolve => window.setTimeout(resolve, 0))
        return window.clockEffectStatuses.map(({ status }) => status)
      }), 12_000, "Native Clock status receipts did not settle")
      const statuses = await settlesWithin(effectPage.evaluate(async () => {
        await new Promise(resolve => window.setTimeout(resolve, 0))
        return window.clockEffectStatuses
      }), 12_000, "Starlight native status receipts did not settle")
      assert.deepEqual(statuses, [{ status: "ready", renderer: "canvas-2d-webgl-rays" }])

      for (const lostCanvas of [false, true]) {
        await openEffectPage()
        const handoff = await settlesWithin(effectPage.evaluate(lostCanvas => new Promise((resolve, reject) => {
          const deadline = window.setTimeout(() => reject(new Error("Starlight never reported ready")), 8_000)
          const bridge = window.AtmoShaperClockEffect
          const postMessage = bridge.postMessage
          bridge.postMessage = status => {
            postMessage(status)
            if (status !== "ready") return
            bridge.postMessage = postMessage
            window.clearTimeout(deadline)
            queueMicrotask(() => {
              try {
                const canvas = document.querySelector("canvas[data-starlight-shadows]")
                const fallback = canvas.previousElementSibling.getContext("2d")
                if (lostCanvas) Object.defineProperty(fallback, "isContextLost", { value: () => true })
                const gl = canvas.getContext("webgl")
                let eventSeen = false
                canvas.addEventListener("webglcontextlost", () => { eventSeen = true }, { once: true })
                gl.getExtension("WEBGL_lose_context").loseContext()
                if (!gl.isContextLost()) throw new Error("Expected synchronous context loss")
                // Restart the held renderer synchronously, before the browser dispatches loss.
                document.dispatchEvent(new Event("visibilitychange"))
                resolve({ detached: !canvas.isConnected, eventSeen })
              } catch (error) {
                reject(error)
              }
            })
          }
          window.atmoShowClockEffect("massage-lab-light-speed", "#D194C6", "#729EF4", false).catch(reject)
        }), lostCanvas), 12_000, "Starlight context-loss handoff did not settle")
        assert.deepEqual(handoff, { detached: true, eventSeen: false })
        await expect(effect).toHaveAttribute("data-active-renderer", lostCanvas ? "unavailable" : "canvas-2d")
        assert.deepEqual(await readClockStatusesAfterTimers(), lostCanvas ? ["ready", "failed"] : ["ready"])
      }

      // Use the native catalog's saved backdrop and head roles. The
      // unsaved tail stays authored for either backdrop choice.
      await effectPage.emulateMedia({ reducedMotion: "no-preference" })
      for (const { backdrop, head, motion } of [
        { backdrop: "#050505", head: "#64748B", motion: true },
        { backdrop: "#050505", head: "#729EF4", motion: false },
        { backdrop: "#D194C6", head: "#729EF4", motion: true },
      ]) {
        await openEffectPage()
        await effectPage.evaluate(({ backdrop, head, motion }) =>
          window.atmoShowClockEffect("massage-lab-meteors", backdrop, head, motion), { backdrop, head, motion })
        const fallingSky = effectPage.locator('[data-offline-background="massage-lab-meteors"] > *')
        if (backdrop === "#050505") {
          await expect(fallingSky).toHaveCSS("background-image", /radial-gradient/)
        } else {
          await expect(fallingSky).toHaveCSS("background-color", "rgb(209, 148, 198)")
        }
        const meteor = fallingSky.locator("span").first()
        await expect(meteor).toHaveCSS("background-color", head === "#64748B" ? "rgb(100, 116, 139)" : "rgb(114, 158, 244)")
        const actual = await meteor.evaluate(element => ({
          tail: getComputedStyle(element, "::before").backgroundImage,
          states: element.getAnimations().map(animation => animation.playState),
        }))
        assert.match(actual.tail, /100, 116, 139/)
        assert.deepEqual(actual.states, [motion ? "running" : "paused"])
      }

      // Home Clock stores the first two renderer roles. Verify Source gradients
      // and the remaining authored colors with both default and edited pairs.
      for (const motion of [true, false]) {
        await openEffectPage()
        await effectPage.evaluate(motion =>
          window.atmoShowClockEffect("massage-lab-aerial-rays", "#27113E", "#79E5FA", motion), motion)
        const skybreak = effectPage.locator('[data-offline-background="massage-lab-aerial-rays"] > *')
        const rays = skybreak.locator('[style*="--ml-light-rays-left"]')
        await expect(rays).toHaveCount(7)
        const ray = rays.first()
        if (motion) {
          await expect(ray).not.toHaveCSS("animation-name", "none")
        } else {
          await expect(ray).toHaveCSS("animation-name", "none")
          assert.ok(await ray.evaluate(element => Number(getComputedStyle(element).opacity) > 0))
          const motionTracks = await settlesWithin(skybreak.evaluate(async scene => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
            return scene.getAnimations({ subtree: true }).length
          }), 12_000, "Paused Skybreak frame check did not settle")
          assert.equal(motionTracks, 0, "Saved Motion Off paints a still without animation tracks")
        }
      }

      const rasterViewport = effectPage.viewportSize()
      await effectPage.setViewportSize({ width: 846, height: 412 })
      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { value: 3.5 })
        Object.defineProperty(navigator, "userAgent", { value: "Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36" })
        return window.atmoShowClockEffect("massage-lab-aerial-rays", "#27113E", "#79E5FA", true)
      })
      const rasterSky = effectPage.locator('[data-offline-background="massage-lab-aerial-rays"] > *')
      await expect(rasterSky.locator('[style*="--ml-light-rays-left"]')).toHaveCount(7)
      await expect(rasterSky.locator("canvas")).toHaveCount(0)
      const rootEpoch = await effectPage.evaluate(() => performance.timeOrigin)
      await effectPage.evaluate(() => window.atmoSetSkybreakFullscreen(true))
      await expect(rasterSky).toHaveAttribute("data-skybreak-clock-raster", "")
      await expect(rasterSky.locator("canvas")).toHaveCount(7)
      await effectPage.evaluate(() => window.atmoSetSkybreakFullscreen(false))
      await expect(rasterSky.locator("canvas")).toHaveCount(0)
      await effectPage.evaluate(() => window.atmoSetSkybreakFullscreen(true))
      await expect(rasterSky.locator("canvas")).toHaveCount(7)
      await effectPage.setViewportSize({ width: 847, height: 412 })
      await expect(rasterSky.locator("canvas")).toHaveCount(0)
      await expect(rasterSky.locator('[style*="--ml-light-rays-left"]').first()).not.toHaveCSS("filter", "none")
      await effectPage.setViewportSize({ width: 846, height: 412 })
      await expect(rasterSky.locator("canvas")).toHaveCount(7)
      assert.equal(await effectPage.evaluate(() => performance.timeOrigin), rootEpoch)
      await rasterSky.locator("canvas").first().evaluate(canvas => canvas.dispatchEvent(new Event("contextlost")))
      await expect(rasterSky.locator("canvas")).toHaveCount(0)
      await expect(rasterSky.locator('[style*="--ml-light-rays-left"]').first()).not.toHaveCSS("animation-name", "none")
      await effectPage.setViewportSize(rasterViewport)

      stage("Installed Kaleidoscope checks start")
      // Native fullscreen switches the installed gradient program on the same
      // timeline. A separate custom palette keeps the authored renderer.
      const prismViewport = effectPage.viewportSize()
      await effectPage.setViewportSize({ width: 823, height: 384 })
      const prismCanvas = effectPage.locator('[data-offline-background="massage-lab-prismatic-burst"] canvas')
      const showPrism = async (firstColor, fullscreen, { failCompile = false, motion = true, ua = "158.0.8127.92" } = {}) => {
        await openEffectPage()
        await effectPage.evaluate(({ firstColor, fullscreen, failCompile, motion, ua }) => {
          Object.defineProperty(window, "devicePixelRatio", { value: 3.75 })
          Object.defineProperty(navigator, "userAgent", { value: `Version/4.0 Chrome/${ua} Mobile Safari/537.36` })
          // Observe the renderer's own submissions. Polling synchronous GL
          // introspection on a large software-backed canvas can stall Chromium.
          const prototype = WebGL2RenderingContext.prototype
          const shaderRoles = new WeakMap(), programs = new WeakMap()
          const activePrograms = new WeakMap(), uniforms = new WeakMap()
          const native = {
            shaderSource: prototype.shaderSource, attachShader: prototype.attachShader,
            getUniformLocation: prototype.getUniformLocation, useProgram: prototype.useProgram,
            uniform1f: prototype.uniform1f, uniform1i: prototype.uniform1i, drawArrays: prototype.drawArrays,
          }
          let compiled = 0
          let latestDraw
          let originalCanvas
          let timelineRewound = false
          prototype.shaderSource = function (shader, source) {
            if (source.includes("float layeredNoise(vec2 fragPx)") && source.includes("float rayPattern")) {
              shaderRoles.set(shader, source.includes("if (product > 0.5)"))
              compiled++
            }
            return native.shaderSource.call(this, shader, source)
          }
          prototype.attachShader = function (program, shader) {
            const result = native.attachShader.call(this, program, shader)
            if (shaderRoles.has(shader)) programs.set(program, { specialized: shaderRoles.get(shader) })
            return result
          }
          prototype.getUniformLocation = function (program, name) {
            const uniform = native.getUniformLocation.call(this, program, name)
            if (uniform && programs.has(program) && (name === "uTime" || name === "uColorCount")) {
              uniforms.set(uniform, name)
            }
            return uniform
          }
          prototype.useProgram = function (program) {
            const result = native.useProgram.call(this, program)
            activePrograms.set(this, programs.get(program))
            return result
          }
          prototype.uniform1f = function (uniform, value) {
            const result = native.uniform1f.call(this, uniform, value)
            const program = activePrograms.get(this)
            if (program && uniforms.get(uniform) === "uTime") program.time = value
            return result
          }
          prototype.uniform1i = function (uniform, value) {
            const result = native.uniform1i.call(this, uniform, value)
            const program = activePrograms.get(this)
            if (program && uniforms.get(uniform) === "uColorCount") program.gradientColors = value
            return result
          }
          const selector = '[data-offline-background="massage-lab-prismatic-burst"] canvas'
          prototype.drawArrays = function (...args) {
            const result = native.drawArrays.apply(this, args)
            const program = activePrograms.get(this)
            if (program && this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) {
              // A later draw can catch up before the polling assertion reads the phase.
              if (latestDraw && program.time < latestDraw.time) timelineRewound = true
              latestDraw = { ...program, canvas: this.canvas }
            }
            return result
          }
          window.readPrismState = (rememberCanvas = false) => {
            if (rememberCanvas) originalCanvas = latestDraw?.canvas
            const canvas = document.querySelector(selector)
            return {
              specialized: latestDraw?.specialized, gradientColors: latestDraw?.gradientColors,
              time: latestDraw?.time, sameCanvas: Boolean(latestDraw && latestDraw.canvas === originalCanvas),
              timelineRewound, canvasMounted: Boolean(canvas), compiled, backing: canvas && [canvas.width, canvas.height],
              bridgeStatuses: window.clockEffectStatuses,
            }
          }
          if (failCompile) {
            const getShaderParameter = prototype.getShaderParameter
            prototype.getShaderParameter = function (shader, parameter) {
              if (parameter === this.COMPILE_STATUS && shaderRoles.get(shader) === true) {
                window.prismCompileRejected = true
                return false
              }
              return getShaderParameter.call(this, shader, parameter)
            }
          }
          return window.atmoShowClockEffect("massage-lab-prismatic-burst", firstColor, "#ec4899", motion,
            false, false, false, fullscreen)
        }, { firstColor, fullscreen, failCompile, motion, ua })
      }
      const prismState = () => effectPage.evaluate(() => window.readPrismState())
      const requirePrismBridgeReady = () => expect.poll(readClockStatusesAfterTimers, {
        message: "Installed Prismatic Burst reports a verified paint",
        timeout: 12_000,
      }).toEqual(["ready"])
      await showPrism("#8a5cf6", false)
      await expect(prismCanvas).toBeVisible({ timeout: 12_000 })
      await expect.poll(prismState, { timeout: 12_000 })
        .toMatchObject({ specialized: false, gradientColors: 4 })
      await requirePrismBridgeReady()
      // A software GPU may spend several seconds on the first queued frame.
      // Measure continuing motion only after the native bridge verifies a draw.
      const initialPrismTime = (await prismState()).time
      await expect.poll(async () => (await prismState()).time, {
        message: "Installed Prismatic Burst advances after the first verified paint",
        timeout: 12_000,
      }).toBeGreaterThan(initialPrismTime + 0.1)
      let previousPrismTime = await effectPage.evaluate(() => window.readPrismState(true).time)
      for (const fullscreen of [true, false, true]) {
        await effectPage.evaluate(enabled => window.atmoSetPrismaticBurstFullscreen(enabled), fullscreen)
        await expect.poll(async () => (await prismState())?.specialized).toBe(fullscreen)
        await requirePrismBridgeReady()
        const state = await prismState()
        assert.equal(state.sameCanvas, true)
        assert.equal(state.gradientColors, 4)
        assert.equal(state.timelineRewound, false, "Fullscreen switches retain Prismatic Burst shader time on every submitted draw")
        assert.ok(state.time >= previousPrismTime)
        previousPrismTime = state.time
      }
      await effectPage.setViewportSize({ width: 824, height: 384 })
      await expect.poll(async () => (await prismState())?.specialized).toBe(false)
      await requirePrismBridgeReady()
      await effectPage.setViewportSize({ width: 823, height: 384 })
      await expect.poll(async () => (await prismState())?.specialized).toBe(true)
      await requirePrismBridgeReady()
      assert.equal((await prismState()).timelineRewound, false, "Prismatic Burst resize switches retain shader time")
      await showPrism("#125fa0", true)
      await expect.poll(async () => (await prismState())?.specialized).toBe(false)
      await showPrism("#8a5cf6", true)
      await expect.poll(async () => (await prismState())?.specialized).toBe(true)
      await showPrism("#8a5cf6", true, { failCompile: true })
      await expect.poll(() => effectPage.evaluate(() => window.prismCompileRejected)).toBe(true)
      await expect.poll(async () => (await prismState())?.specialized).toBe(false)
      await requirePrismBridgeReady()
      await showPrism("#8a5cf6", true, { ua: "158.0.8127.93" })
      await expect.poll(async () => (await prismState())?.specialized).toBe(false)
      await showPrism("#8a5cf6", true, { motion: false })
      await expect.poll(async () => (await prismState())?.time).toBe(0)
      await expect.poll(async () => (await prismState())?.specialized).toBe(false)
      await effectPage.setViewportSize(prismViewport)

      stage("Installed Constellations checks start")
      // Exercise the packaged WebView bridge and inspect only draws the renderer submits.
      const galaxyViewport = effectPage.viewportSize()
      await effectPage.setViewportSize({ width: 823, height: 384 })
      const showGalaxy = async () => {
        await openEffectPage()
        await effectPage.evaluate(() => {
          Object.defineProperty(window, "devicePixelRatio", { value: 3.75 })
          Object.defineProperty(navigator, "userAgent", { value: "Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36" })
          const prototype = WebGLRenderingContext.prototype
          const shaders = new WeakMap(), programs = new WeakMap(), active = new WeakMap()
          const clockUniforms = new WeakSet(), framebuffers = new WeakMap()
          const native = {
            shaderSource: prototype.shaderSource, attachShader: prototype.attachShader, useProgram: prototype.useProgram,
            getUniformLocation: prototype.getUniformLocation, uniform1f: prototype.uniform1f,
            bindFramebuffer: prototype.bindFramebuffer, drawArrays: prototype.drawArrays, createBuffer: prototype.createBuffer,
          }
          let latest, firstCanvas
          let ownedDraws = 0, packedDraws = 0, packedProgramAttempts = 0
          let timelineRewound = false
          let recoveryPaintArmed = false, recoveryPaint
          let failRestoreBuffer = false, recoveryAllocations = 0
          let staleFramePending = false, staleFrameObserved = false
          const timestampBeforeMount = performance.now()
          const scheduleFrame = window.requestAnimationFrame.bind(window)
          window.requestAnimationFrame = callback => scheduleFrame(timestamp => {
            if (!staleFramePending) return callback(timestamp)
            const previousDraws = ownedDraws
            // A blocked software renderer can deliver a RAF timestamp from
            // before the synchronous resize paint. Exercise that ordering.
            callback(timestampBeforeMount)
            if (ownedDraws !== previousDraws) {
              staleFramePending = false
              staleFrameObserved = true
            }
          })
          window.armStaleGalaxyFrame = () => { staleFramePending = true }
          window.staleGalaxyFrameObserved = () => staleFrameObserved
          const selector = '[data-offline-background="massage-lab-galaxy"] canvas'

          // Leave genuine WebGL events and animation frames on the browser
          // clock. Hold only the native bridge's pending-recovery deadline.
          const scheduleTimeout = window.setTimeout.bind(window)
          const cancelTimeout = window.clearTimeout.bind(window)
          const deadlines = new Map()
          let deadlineId = 0
          window.setTimeout = (callback, delay, ...args) => {
            if (delay !== 3_000 || document.querySelector(selector)?.closest("[data-active-renderer]")?.dataset.activeRenderer !== "webgl-pending") {
              return scheduleTimeout(callback, delay, ...args)
            }
            const id = --deadlineId
            deadlines.set(id, { delay, fire: () => callback(...args) })
            return id
          }
          window.clearTimeout = id => {
            if (!deadlines.delete(id)) cancelTimeout(id)
          }
          window.galaxyDeadlineCount = () => deadlines.size
          window.runGalaxyDeadlinesThrough = elapsed => {
            for (const [id, timer] of [...deadlines]) {
              if (timer.delay <= elapsed) {
                deadlines.delete(id)
                timer.fire()
              }
            }
          }

          prototype.createBuffer = function () {
            if (recoveryPaintArmed && this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) {
              recoveryAllocations++
              if (failRestoreBuffer) {
                failRestoreBuffer = false
                return null
              }
            }
            return native.createBuffer.call(this)
          }
          prototype.shaderSource = function (shader, source) {
            if (source.includes("uniform highp sampler2D uStarMetadata;")) {
              shaders.set(shader, true)
              if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) packedProgramAttempts++
            } else if (source.includes("float glossLocal = tri(uStarSpeed")) shaders.set(shader, false)
            return native.shaderSource.call(this, shader, source)
          }
          prototype.attachShader = function (program, shader) {
            if (shaders.has(shader)) programs.set(program, { packed: shaders.get(shader) })
            return native.attachShader.call(this, program, shader)
          }
          prototype.useProgram = function (program) {
            active.set(this, programs.get(program))
            return native.useProgram.call(this, program)
          }
          prototype.getUniformLocation = function (program, name) {
            const location = native.getUniformLocation.call(this, program, name)
            if (location && name === "uTime" && programs.has(program)) clockUniforms.add(location)
            return location
          }
          prototype.uniform1f = function (location, value) {
            const draw = active.get(this)
            if (draw && clockUniforms.has(location)) draw.time = value
            return native.uniform1f.call(this, location, value)
          }
          prototype.bindFramebuffer = function (target, framebuffer) {
            if (target === this.FRAMEBUFFER) framebuffers.set(this, framebuffer)
            return native.bindFramebuffer.call(this, target, framebuffer)
          }
          prototype.drawArrays = function (mode, first, count) {
            const result = native.drawArrays.call(this, mode, first, count)
            const draw = active.get(this)
            if (draw && !this.isContextLost() && !framebuffers.get(this) && mode === this.TRIANGLES && first === 0 && count === 6 &&
                this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) {
              firstCanvas ??= this.canvas
              // Retain a rewind seen between polls. A brief reset can otherwise
              // catch up before the assertion observes the requested program.
              if (latest && draw.time < latest.time - 0.05) timelineRewound = true
              ownedDraws++
              if (draw.packed) packedDraws++
              latest = { ...draw, timelineRewound, sameCanvas: this.canvas === firstCanvas,
                ownedDraws, packedDraws, packedProgramAttempts, backing: [this.canvas.width, this.canvas.height] }
              if (recoveryPaintArmed && !draw.packed) {
                recoveryPaintArmed = false
                const { drawingBufferWidth: width, drawingBufferHeight: height } = this
                const row = new Uint8Array(width * 4)
                let visiblePixels = 0
                for (const fraction of [0.27, 0.5, 0.73]) {
                  this.readPixels(0, Math.floor(height * fraction), width, 1, this.RGBA, this.UNSIGNED_BYTE, row)
                  for (let index = 0; index < row.length; index += 4) {
                    if (row[index + 3] > 0 && Math.max(row[index], row[index + 1], row[index + 2]) > 0) visiblePixels++
                  }
                }
                recoveryPaint = { ...latest, visiblePixels, recoveryAllocations }
              }
            }
            return result
          }
          window.readGalaxyAtlasDraw = () => latest
          window.armGalaxyRecoveryRead = failBuffer => {
            recoveryPaint = undefined
            recoveryPaintArmed = true
            failRestoreBuffer = failBuffer
            recoveryAllocations = 0
          }
          window.readGalaxyRecoveryPaint = () => recoveryPaint
          return window.atmoShowClockEffect("massage-lab-galaxy", "#00ff55", "#00ff55", true,
            false, false, false, null, false)
        })
      }
      await showGalaxy()
      const galaxyDraw = () => effectPage.evaluate(() => window.readGalaxyAtlasDraw())
      await expect.poll(galaxyDraw, { timeout: 12_000 })
        .toMatchObject({ packed: false, sameCanvas: true, backing: [1646, 768] })
      await expect.poll(async () => (await galaxyDraw())?.time).toBeGreaterThan(0.25)
      await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(true))
      await expect.poll(galaxyDraw, { timeout: 12_000 })
        .toMatchObject({ packed: true, timelineRewound: false, sameCanvas: true, backing: [1646, 768] })

      // Native fullscreen is still requested, but this geometry was not admitted.
      await effectPage.setViewportSize({ width: 824, height: 384 })
      await expect.poll(galaxyDraw, { timeout: 12_000 })
        .toMatchObject({ packed: false, timelineRewound: false, sameCanvas: true, backing: [1648, 768] })
      await effectPage.evaluate(() => window.armStaleGalaxyFrame())
      await expect.poll(() => effectPage.evaluate(() => window.staleGalaxyFrameObserved())).toBe(true)
      assert.equal((await galaxyDraw()).timelineRewound, false, "A queued RAF must retain the synchronous resize phase")
      const galaxyCanvas = effectPage.locator('[data-offline-background="massage-lab-galaxy"] canvas')
      const galaxyState = () => galaxyCanvas.evaluate(canvas => ({
        renderer: canvas.closest("[data-active-renderer]")?.dataset.activeRenderer,
        lost: canvas.getContext("webgl").isContextLost(),
        visibility: getComputedStyle(canvas).visibility,
      }))
      const loseGalaxyContext = () => settlesWithin(galaxyCanvas.evaluate(canvas => new Promise((resolve, reject) => {
        const loss = canvas.getContext("webgl").getExtension("WEBGL_lose_context")
        if (!loss) return reject(new Error("WEBGL_lose_context is unavailable"))
        canvas.addEventListener("webglcontextlost", event => {
          resolve({ trusted: event.isTrusted, lost: canvas.getContext("webgl").isContextLost(),
            lastVisibleDraw: window.readGalaxyAtlasDraw() })
        }, { once: true })
        window.restoreGalaxyContext = () => loss.restoreContext()
        loss.loseContext()
      })), 12_000, "Constellations did not report genuine WebGL context loss")
      const requirePackedGalaxy = async () => {
        await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(true))
        await expect.poll(galaxyDraw, { timeout: 12_000 })
          .toMatchObject({ packed: true, timelineRewound: false, sameCanvas: true, backing: [1646, 768] })
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"])
      }

      await effectPage.setViewportSize({ width: 823, height: 384 })
      await requirePackedGalaxy()
      const galaxyDeadlineCount = () => effectPage.evaluate(() => window.galaxyDeadlineCount())
      const loseAndExpectPendingGalaxy = async () => {
        const lost = await loseGalaxyContext()
        assert.equal(lost.trusted, true)
        assert.equal(lost.lost, true)
        await expect.poll(galaxyDeadlineCount).toBe(1)
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "A genuine packed loss must not immediately fail native Clock")
        await expect.poll(galaxyState).toEqual({ renderer: "webgl-pending", lost: true, visibility: "hidden" })
        return lost.lastVisibleDraw
      }
      const restoreGalaxy = async (beforeLoss, failBuffer = false) => {
        await effectPage.evaluate(failBuffer => {
          window.armGalaxyRecoveryRead(failBuffer)
          window.restoreGalaxyContext()
        }, failBuffer)
        await expect.poll(galaxyState, { timeout: 12_000 })
          .toEqual({ renderer: "webgl", lost: false, visibility: "visible" })
        await expect(galaxyCanvas).toBeVisible()
        const recoveredPaint = () => effectPage.evaluate(() => window.readGalaxyRecoveryPaint())
        await expect.poll(recoveredPaint).toMatchObject({
          packed: false, timelineRewound: false, sameCanvas: true, backing: [1646, 768],
        })
        const painted = await recoveredPaint()
        assert.ok(painted.visiblePixels > 2, "The original canvas must paint visible authored stars after restoration")
        assert.ok(painted.time > beforeLoss.time, "Context restoration must keep the original shader clock")
        assert.equal(painted.packedDraws, beforeLoss.packedDraws, "Authored pixels must precede any further packed draw")
        assert.equal(painted.packedProgramAttempts, beforeLoss.packedProgramAttempts,
          "Authored pixels must precede any further packed program attempt")
        assert.equal(painted.recoveryAllocations, failBuffer ? 2 : 1)
        await expect.poll(galaxyDeadlineCount).toBe(0)
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"])
        return painted
      }

      const firstLoss = await loseAndExpectPendingGalaxy()
      assert.equal(firstLoss.packed, true)
      await effectPage.evaluate(() => window.runGalaxyDeadlinesThrough(2_999))
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Pending loss keeps the already-ready Clock alive")
      await expect.poll(galaxyState).toEqual({ renderer: "webgl-pending", lost: true, visibility: "hidden" })
      const firstRecovery = await restoreGalaxy(firstLoss, true)
      await expect.poll(galaxyDraw, { timeout: 6_000 })
        .toMatchObject({ packed: true, timelineRewound: false, sameCanvas: true, backing: [1646, 768],
          packedProgramAttempts: firstRecovery.packedProgramAttempts + 1 })
      assert.ok((await galaxyDraw()).packedDraws > firstRecovery.packedDraws)

      const secondLoss = await loseAndExpectPendingGalaxy()
      assert.equal(secondLoss.packed, true)
      const secondRecovery = await restoreGalaxy(secondLoss)
      // Keep the same mounted context and re-enter the measured profile.
      // Continued authored draws prove the exhausted atlas budget stays spent.
      await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(false))
      await effectPage.setViewportSize({ width: 824, height: 384 })
      await expect.poll(galaxyDraw).toMatchObject({ packed: false, sameCanvas: true, backing: [1648, 768] })
      await effectPage.setViewportSize({ width: 823, height: 384 })
      await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(true))
      const reentryProfile = {
        packed: false, timelineRewound: false, sameCanvas: true, backing: [1646, 768],
        packedDraws: secondRecovery.packedDraws, packedProgramAttempts: secondRecovery.packedProgramAttempts,
      }
      await expect.poll(galaxyDraw).toMatchObject(reentryProfile)
      const reentryBaseline = await galaxyDraw()
      const reentryStarted = performance.now()
      // Software WebGL on the hosted runner can render this authored profile
      // slowly. This verifies liveness and switchback; cadence is measured on devices.
      await expect.poll(async () => {
        const draw = await galaxyDraw()
        const drawsSinceReentry = draw.ownedDraws - reentryBaseline.ownedDraws
        return { ...draw, drawsSinceReentry, continued: drawsSinceReentry >= 12 }
      }, { timeout: 18_000 }).toMatchObject({ ...reentryProfile, continued: true })
      stage("Authored Constellations re-entry completed twelve draws in " + Math.round(performance.now() - reentryStarted) + "ms")
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"])

      // Exercise an independent ready WebView with a genuine loss held past
      // the visible deadline. No synthetic context events substitute for GPU loss.
      await showGalaxy()
      await requirePackedGalaxy()
      await loseAndExpectPendingGalaxy()
      await effectPage.evaluate(() => window.runGalaxyDeadlinesThrough(2_999))
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Galaxy remains ready before the visible bridge deadline")
      await effectPage.evaluate(() => window.runGalaxyDeadlinesThrough(3_000))
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready", "failed"], "Galaxy fails once at the visible bridge deadline")
      await expect.poll(galaxyState).toMatchObject({ lost: true, visibility: "hidden" })
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready", "failed"])
      // The measured Note 8 uses bounded star geometry on the same WebView
      // canvas. The native fullscreen update and viewport gate must both hold.
      await effectPage.setViewportSize({ width: 846, height: 412 })
      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { value: 3.5 })
        Object.defineProperty(navigator, "userAgent", {
          value: "Mozilla/5.0 (Linux; Android 9; SM-N950U1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36",
        })
        const selector = '[data-offline-background="massage-lab-galaxy"] canvas'
        const prototype = WebGL2RenderingContext.prototype
        const draw = prototype.drawArrays
        const drawInstanced = prototype.drawArraysInstanced
        const bind = prototype.bindFramebuffer
        const targets = new WeakMap()
        let clockCanvas, instanced = 0, lastInstanced = 0, renderer
        prototype.bindFramebuffer = function (target, buffer) {
          if (target === this.FRAMEBUFFER) targets.set(this, buffer)
          return bind.call(this, target, buffer)
        }
        prototype.drawArraysInstanced = function (...args) {
          const result = drawInstanced.apply(this, args)
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) instanced++
          return result
        }
        prototype.drawArrays = function (...args) {
          const result = draw.apply(this, args)
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector) && !targets.get(this)) {
            clockCanvas ??= this.canvas
            renderer = instanced === lastInstanced ? "authored" : "scatter"
            lastInstanced = instanced
          }
          return result
        }
        window.readNote8Constellations = () => ({
          renderer, instanced, sameCanvas: document.querySelector(selector) === clockCanvas,
          backing: clockCanvas && [clockCanvas.width, clockCanvas.height],
        })
        return window.atmoShowClockEffect("massage-lab-galaxy", "#00ff55", "#00ff55", true,
          false, false, false, null, false)
      })
      const readNote8Constellations = () => effectPage.evaluate(() => window.readNote8Constellations())
      await expect.poll(readNote8Constellations, { timeout: 12_000 })
        .toMatchObject({ renderer: "authored", instanced: 0, sameCanvas: true, backing: [1692, 824] })
      await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(true))
      await expect.poll(readNote8Constellations, { timeout: 12_000 })
        .toMatchObject({ renderer: "scatter", sameCanvas: true, backing: [1692, 824] })
      await effectPage.setViewportSize({ width: 847, height: 412 })
      await expect.poll(readNote8Constellations, { timeout: 12_000 })
        .toMatchObject({ renderer: "authored", sameCanvas: true, backing: [1694, 824] })
      await effectPage.setViewportSize({ width: 846, height: 412 })
      await expect.poll(readNote8Constellations, { timeout: 12_000 })
        .toMatchObject({ renderer: "scatter", sameCanvas: true, backing: [1692, 824] })
      await effectPage.evaluate(() => window.atmoSetConstellationsFullscreen(false))
      await expect.poll(readNote8Constellations, { timeout: 12_000 })
        .toMatchObject({ renderer: "authored", sameCanvas: true, backing: [1692, 824] })
      await expect.poll(readClockStatusesAfterTimers, { timeout: 12_000 }).toEqual(["ready"])
      // Native creates a new effect WebView for a saved palette change. Its
      // one-shot bridge must select the authored context even in fullscreen.
      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { value: 3.5 })
        Object.defineProperty(navigator, "userAgent", {
          value: "Mozilla/5.0 (Linux; Android 9; SM-N950U1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36",
        })
        const getContext = HTMLCanvasElement.prototype.getContext
        const requested = new Set()
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          if (this.matches('[data-offline-background="massage-lab-galaxy"] canvas')) requested.add(type)
          return Reflect.apply(getContext, this, [type, ...options])
        }
        window.readAlternateConstellationsContexts = () => [...requested]
        return window.atmoShowClockEffect("massage-lab-galaxy", "#ff1744", "#ff1744", true,
          false, false, false, null, true)
      })
      await expect.poll(() => effectPage.evaluate(() => window.readAlternateConstellationsContexts()),
        { timeout: 12_000 }).toEqual(["webgl"])
      await expect.poll(readClockStatusesAfterTimers, { timeout: 12_000 }).toEqual(["ready"])
      for (const fallback of ["draw", "unavailable", "program-failure"]) {
        // A WebView may reject only the optional WebGL2 context. Its native
        // bridge should still report the authored WebGL scene as ready.
        await openEffectPage()
        await effectPage.evaluate(fallback => {
          Object.defineProperty(window, "devicePixelRatio", { value: 3.5 })
          Object.defineProperty(navigator, "userAgent", {
            value: "Mozilla/5.0 (Linux; Android 9; SM-N950U1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36",
          })
          const selector = '[data-offline-background="massage-lab-galaxy"] canvas'
          const getContext = HTMLCanvasElement.prototype.getContext
          const createProgram = WebGLRenderingContext.prototype.createProgram
          const draw = WebGLRenderingContext.prototype.drawArrays
          const attempts = []
          let draws = 0
          HTMLCanvasElement.prototype.getContext = function (type, ...options) {
            if (this.matches(selector) && (type === "webgl2" || type === "webgl")) {
              attempts.push(type)
              if (type === "webgl2" || fallback === "unavailable") {
                this.dispatchEvent(new WebGLContextEvent("webglcontextcreationerror"))
                return null
              }
            }
            return Reflect.apply(getContext, this, [type, ...options])
          }
          WebGLRenderingContext.prototype.createProgram = function () {
            if (fallback === "program-failure" && this.canvas instanceof HTMLCanvasElement
              && this.canvas.matches(selector)) return null
            return createProgram.call(this)
          }
          WebGLRenderingContext.prototype.drawArrays = function (...args) {
            const result = draw.apply(this, args)
            if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) draws++
            return result
          }
          window.readConstellationsFallback = () => ({ attempts, drew: draws > 0 })
          return window.atmoShowClockEffect("massage-lab-galaxy", "#00ff55", "#00ff55", true,
            false, false, false, null, true)
        }, fallback)
        await expect.poll(() => effectPage.evaluate(() => window.readConstellationsFallback()), {
          timeout: 12_000,
        }).toEqual({ attempts: ["webgl2", "webgl"], drew: fallback === "draw" })
        await expect.poll(readClockStatusesAfterTimers, { timeout: 12_000 })
          .toEqual(fallback === "draw" ? ["ready"] : ["failed"])
      }
      // A failed optional float upload must not poison the first authored draw.
      for (const note8 of [true, false]) {
        const viewport = note8 ? { width: 846, height: 412 } : { width: 823, height: 384 }
        await effectPage.setViewportSize(viewport)
        await openEffectPage()
        await effectPage.evaluate(note8 => {
          Object.defineProperty(window, "devicePixelRatio", { value: note8 ? 3.5 : 3.75 })
          Object.defineProperty(navigator, "userAgent", {
            value: note8
              ? "Mozilla/5.0 (Linux; Android 9; SM-N950U1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36"
              : "Mozilla/5.0 (Linux; Android 16; SM-S908U1; wv) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36",
          })
          const selector = '[data-offline-background="massage-lab-galaxy"] canvas'
          const own = gl => gl.canvas instanceof HTMLCanvasElement && gl.canvas.matches(selector)
          const prototype = note8 ? WebGL2RenderingContext.prototype : WebGLRenderingContext.prototype
          const { texImage2D, checkFramebufferStatus, drawArrays, getError } = prototype
          let rejectedUpload = false, incomplete = false, drainedBeforeDraw = false, firstDraw
          prototype.texImage2D = function (...args) {
            if (!rejectedUpload && own(this) && args.length === 9 && args[7] === this.FLOAT) {
              rejectedUpload = true
              // An invalid width queues a real GL error and leaves the attachment unallocated.
              args[3] = -1
            }
            return texImage2D.apply(this, args)
          }
          prototype.checkFramebufferStatus = function (target) {
            const status = checkFramebufferStatus.call(this, target)
            if (rejectedUpload && own(this)) incomplete ||= status !== this.FRAMEBUFFER_COMPLETE
            return status
          }
          prototype.getError = function () {
            const error = getError.call(this)
            if (rejectedUpload && !firstDraw && own(this) && error === this.INVALID_VALUE) drainedBeforeDraw = true
            return error
          }
          prototype.drawArrays = function (...args) {
            const result = drawArrays.apply(this, args)
            if (incomplete && !firstDraw && own(this) && this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
              const { drawingBufferWidth: width, drawingBufferHeight: height } = this
              const row = new Uint8Array(width * 4)
              this.readPixels(0, Math.floor(height / 2), width, 1, this.RGBA, this.UNSIGNED_BYTE, row)
              firstDraw = {
                viewport: [...this.getParameter(this.VIEWPORT)],
                visible: row.some((channel, index) => index % 4 !== 3 && channel > 0 && row[index - index % 4 + 3] > 0),
              }
            }
            return result
          }
          window.readConstellationsAllocationFallback = () => ({ rejectedUpload, incomplete, drainedBeforeDraw, firstDraw })
          return window.atmoShowClockEffect("massage-lab-galaxy", "#00ff55", "#00ff55", true,
            false, false, false, null, true)
        }, note8)
        const readFallback = () => effectPage.evaluate(() => window.readConstellationsAllocationFallback())
        await expect.poll(async () => (await readFallback()).firstDraw, { timeout: 12_000 })
          .toEqual({ viewport: [0, 0, viewport.width * 2, viewport.height * 2], visible: true })
        await expect.poll(readClockStatusesAfterTimers, { timeout: 12_000 }).toEqual(["ready"])
        assert.deepEqual(await readFallback(), {
          rejectedUpload: true, incomplete: true, drainedBeforeDraw: true,
          firstDraw: { viewport: [0, 0, viewport.width * 2, viewport.height * 2], visible: true },
        })
      }
      await effectPage.setViewportSize({ width: 846, height: 412 })
      // A failed seed pass must restore the viewport before the authored draw.
      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { value: 3.5 })
        Object.defineProperty(navigator, "userAgent", {
          value: "Mozilla/5.0 (Linux; Android 9; SM-N950U1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36",
        })
        const selector = '[data-offline-background="massage-lab-galaxy"] canvas'
        const prototype = WebGL2RenderingContext.prototype
        const draw = prototype.drawArrays
        const getError = prototype.getError
        let rejectSeed = false, rejected = false, authoredViewport
        prototype.drawArrays = function (...args) {
          const result = draw.apply(this, args)
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(selector)) {
            const viewport = [...this.getParameter(this.VIEWPORT)]
            if (this.getParameter(this.FRAMEBUFFER_BINDING)) {
              if (!rejected && viewport[2] === 208 && viewport[3] === 52) rejectSeed = true
            } else if (rejected) {
              authoredViewport ??= viewport
            }
          }
          return result
        }
        prototype.getError = function () {
          if (!rejectSeed) return getError.call(this)
          rejectSeed = false
          rejected = true
          return this.INVALID_OPERATION
        }
        window.readFailedConstellationsSeed = () => ({ rejected, authoredViewport })
        return window.atmoShowClockEffect("massage-lab-galaxy", "#00ff55", "#00ff55", true,
          false, false, false, null, true)
      })
      await expect.poll(() => effectPage.evaluate(() => window.readFailedConstellationsSeed()), { timeout: 12_000 })
        .toEqual({ rejected: true, authoredViewport: [0, 0, 1692, 824] })
      await expect.poll(readClockStatusesAfterTimers, { timeout: 12_000 }).toEqual(["ready"])
      await effectPage.setViewportSize(galaxyViewport)

      stage("Installed Descent checks start")
      // Descent only enables instancing at the measured installed viewport.
      // Use Chromium's device metrics so the CSS resolution query sees the DPR.
      const metrics = await context.newCDPSession(effectPage)
      const setDescentViewport = width => metrics.send("Emulation.setDeviceMetricsOverride", {
        width, height: 412, deviceScaleFactor: 3.5, mobile: false,
      })
      const showDescent = async (main, orb, motion, enabled, holdViewportNotification = false) => {
        await openEffectPage()
        if (!motion) await effectPage.evaluate(installDescentWireWitness)
        await effectPage.evaluate(({ main, orb, motion, enabled, holdViewportNotification }) => {
          Object.defineProperty(navigator, "userAgent", { value: "Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36" })
          if (holdViewportNotification) {
            const matchMedia = window.matchMedia.bind(window)
            window.matchMedia = query => {
              const media = matchMedia(query)
              if (query === "(width: 846px) and (height: 412px) and (resolution: 3.5dppx)") {
                // Leave the installed gate's React state at its initial match through the real resize.
                media.addEventListener = () => {}
              }
              return media
            }
          }
          // Count acquisition before the compositor builds its asynchronous atlas.
          window.clockDescentAcquisitions = []
          const getContext = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (...args) {
            if (args[0] === "webgl" && this.hasAttribute("data-descent-composite-surface")) {
              window.clockDescentAcquisitions.push(innerWidth)
            }
            return getContext.apply(this, args)
          }
          return window.atmoShowClockEffect("massage-lab-hole", main, orb, motion, false, false, enabled)
        }, { main, orb, motion, enabled, holdViewportNotification })
      }
      const descent = effectPage.locator('[data-offline-background="massage-lab-hole"] > *')
      const descentGpu = descent.locator('canvas[data-webgl-context-fallback="canvas-2d"]')
      const authoredDescent = descent.locator("canvas[data-descent-authored-surface]")
      const expectAuthoredDescent = async () => {
        await expect(authoredDescent).toBeVisible()
        await expect.poll(() => authoredDescent.evaluate(canvas => canvas.width)).toBeGreaterThan(300)
        await expect(descentGpu).toHaveCount(0)
      }
      const expectPaintedDescentWires = () => expect.poll(() => authoredDescent.evaluate(canvas => {
        const blit = window.clockDescentWireBlit
        return blit?.canvas === canvas && blit.changed
      })).toBe(true)
      let descentFailed = false
      try {
        await setDescentViewport(846)
        await showDescent("#737373", "#FFFFFF", true, false)
        await expectAuthoredDescent()
        const descentEpoch = await effectPage.evaluate(() => performance.timeOrigin)
        await effectPage.evaluate(() => window.atmoSetDescentFullscreen(true))
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
        await expect(descentGpu).toHaveCount(1)
        const sameSizeResize = await settlesWithin(authoredDescent.evaluate(async canvas => {
          const scene = canvas.closest("[data-active-renderer]")
          const compositeSelector = "canvas[data-descent-composite-surface]"
          const composite = scene.querySelector(compositeSelector)
          const initialAcquisitions = window.clockDescentAcquisitions.length
          if (!composite?.isConnected || initialAcquisitions === 0) {
            throw new Error("Expected an active Descent compositor before the same-size resize")
          }
          const dimensions = ["width", "height"]
          let writes = 0
          for (const dimension of dimensions) {
            const native = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dimension)
            Object.defineProperty(canvas, dimension, {
              configurable: true,
              get: () => native.get.call(canvas),
              set: value => {
                writes++
                native.set.call(canvas, value)
              },
            })
          }
          try {
            // Reassigning either backing dimension discards pixels, even at the same size.
            window.dispatchEvent(new Event("resize"))
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
            return {
              authoredBackingResets: writes,
              sameCompositor: composite.isConnected && scene.querySelector(compositeSelector) === composite,
              newAcquisitions: window.clockDescentAcquisitions.length - initialAcquisitions,
            }
          } finally {
            for (const dimension of dimensions) delete canvas[dimension]
          }
        }), 12_000, "Descent same-size resize frames did not settle")
        assert.deepEqual(sameSizeResize, { authoredBackingResets: 0, sameCompositor: true, newAcquisitions: 0 },
          "Same-size resize retains the authored backing and running Descent compositor")
        await setDescentViewport(847)
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d")
        const acquisitions = await settlesWithin(effectPage.evaluate(async () => {
          // Both enabled and disabled paths briefly show Canvas on resize.
          for (let frame = 0; frame < 4; frame++) await new Promise(resolve => requestAnimationFrame(resolve))
          return window.clockDescentAcquisitions
        }), 12_000, "Descent ineligible viewport frame check did not settle")
        assert.ok(acquisitions.includes(846), "Instrumentation sees the eligible GPU acquisition")
        assert.ok(!acquisitions.includes(847), "Ineligible geometry cannot start the compositor")
        await expectAuthoredDescent()
        await setDescentViewport(846)
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
        assert.equal(await effectPage.evaluate(() => performance.timeOrigin), descentEpoch)
        await effectPage.evaluate(installDescentWireWitness)
        await descentGpu.evaluate(canvas => canvas.getContext("webgl").getExtension("WEBGL_lose_context").loseContext())
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d")
        await expect(authoredDescent).toBeVisible()
        await expectPaintedDescentWires()
        const descentStatuses = await readClockStatusesAfterTimers()
        assert.deepEqual(descentStatuses, ["ready"])

        await showDescent("#F083B7", "#79E5FA", true, true)
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")

        await showDescent("#F083B7", "#79E5FA", false, true)
        await expect(descent).toHaveAttribute("data-descent-motion-paused", "")
        await expectAuthoredDescent()
        await expectPaintedDescentWires()
        assert.deepEqual(await effectPage.evaluate(() => window.clockDescentAcquisitions), [])

        await showDescent("#F083B8", "#79E5FA", true, true)
        await expectAuthoredDescent()

        await showDescent("#737373", "#FFFFFF", true, true, true)
        await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
        await setDescentViewport(847)
        await expect.poll(() => descent.evaluate(scene => scene.getBoundingClientRect().width)).toBe(847)
        const delayedAcquisitions = await settlesWithin(effectPage.evaluate(async () => {
          for (let frame = 0; frame < 8; frame++) await new Promise(resolve => requestAnimationFrame(resolve))
          return window.clockDescentAcquisitions
        }), 12_000, "Descent stale eligibility frame check did not settle")
        assert.ok(delayedAcquisitions.includes(846), "The held gate started from an eligible viewport")
        assert.ok(!delayedAcquisitions.includes(847), "A stale installed gate cannot acquire WebGL at 847 px")
        await expectAuthoredDescent()

        for (const recover of [true, false]) {
          await setDescentViewport(846)
          await showDescent("#737373", "#FFFFFF", true, true)
          await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
          await expect.poll(readClockStatusesAfterTimers).toEqual(["ready"])
          await effectPage.evaluate(() => {
            const isContextLost = CanvasRenderingContext2D.prototype.isContextLost
            const schedule = window.setTimeout
            const clear = window.clearTimeout
            const deadlines = new Map()
            let nextDeadline = 0
            CanvasRenderingContext2D.prototype.isContextLost = function () {
              return this.canvas.hasAttribute?.("data-descent-authored-surface") || isContextLost.call(this)
            }
            // Hold only the native handoff deadline while the actual resized
            // Canvas is unavailable and the renderer continues attempting draws.
            window.setTimeout = (callback, delay, ...args) => {
              if (delay !== 750) return schedule(callback, delay, ...args)
              const id = --nextDeadline
              deadlines.set(id, () => callback(...args))
              return id
            }
            window.clearTimeout = id => {
              if (id < 0) deadlines.delete(id)
              else clear(id)
            }
            window.clockDescentPendingDeadlines = () => deadlines.size
            window.clockRestoreDescentContext = () => {
              CanvasRenderingContext2D.prototype.isContextLost = isContextLost
              document.querySelector("canvas[data-descent-authored-surface]").dispatchEvent(new Event("contextrestored"))
            }
            window.clockExpireDescentFallback = () => {
              for (const [id, expire] of deadlines) {
                deadlines.delete(id)
                expire()
              }
            }
            window.clockResetDescentProbe = () => {
              CanvasRenderingContext2D.prototype.isContextLost = isContextLost
              window.setTimeout = schedule
              window.clearTimeout = clear
            }
          })
          let resizeAssertionFailed = false
          try {
            await setDescentViewport(847)
            await expect(descent).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
            await expect(descentGpu).toHaveCount(0)
            await expect.poll(() => effectPage.evaluate(() => window.clockDescentPendingDeadlines())).toBe(1)
            assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Descent waits for the resized authored Canvas")
            if (recover) {
              await effectPage.evaluate(installDescentWireWitness)
              await effectPage.evaluate(() => window.clockRestoreDescentContext())
              await expectAuthoredDescent()
              await expectPaintedDescentWires()
              await expect.poll(() => effectPage.evaluate(() => window.clockDescentPendingDeadlines())).toBe(0)
              assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Resized Descent paints before its native recovery deadline")
            } else {
              await effectPage.evaluate(() => window.clockExpireDescentFallback())
              assert.deepEqual(await readClockStatusesAfterTimers(), ["ready", "failed"], "The unavailable resized Descent Canvas reaches the native recovery deadline")
            }
          } catch (error) {
            resizeAssertionFailed = true
            throw error
          } finally {
            try {
              await settlesWithin(effectPage.evaluate(() => window.clockResetDescentProbe()), 12_000,
                "Descent resize probe cleanup did not settle")
            } catch (error) {
              if (!resizeAssertionFailed) throw error
              console.warn("Descent resize probe cleanup unavailable", error instanceof Error ? error.message : String(error))
            }
          }
        }
      } catch (error) {
        descentFailed = true
        throw error
      } finally {
        // Keep the render assertion and try each restore step independently.
        let cleanupFailure
        for (const [label, cleanup] of [
          ["Clear Descent device metrics", () => metrics.send("Emulation.clearDeviceMetricsOverride")],
          ["Detach Descent metrics session", () => metrics.detach()],
          ["Restore Descent viewport", () => effectPage.setViewportSize(rasterViewport)],
        ]) {
          try {
            await settlesWithin(cleanup(), 5_000, label + " timed out")
          } catch (error) {
            if (descentFailed || cleanupFailure) console.warn(label + " cleanup unavailable", error.message)
            else cleanupFailure = error
          }
        }
        if (cleanupFailure) throw cleanupFailure
      }

      const roleCases = [
        {
          id: "massage-lab-aerial-rays", source: ["#020617", "#A0D2FF"], backdrop: "--ml-light-rays-background",
          color: "--ml-light-rays-color", backdropSource: "#020617",
        },
        {
          id: "massage-lab-background-lines", source: ["#050505", "#46A5CA"], backdrop: "--ml-background-lines-background",
          color: "--ml-background-line-color", backdropSource: /^radial-gradient/, line: true, foregroundOnly: true,
        },
        {
          id: "massage-lab-collision-beams", source: ["#050505", "#6366F1"], backdrop: "--ml-collision-background",
          color: "--ml-collision-beam-color", backdropSource: /^radial-gradient/, accent: "--ml-collision-accent-color",
          foregroundOnly: true,
        },
        {
          id: "massage-lab-glowing-stars", source: ["#050505", "#666666"], backdrop: "--ml-glowing-stars-background",
          color: "--ml-glowing-stars-star-color", backdropSource: /gradient/, foregroundOnly: true,
        },
      ]
      stage("Decorative Clock color and catalog checks start")
      for (const row of roleCases) {
        await openEffectPage()
        const host = effectPage.locator('[data-offline-background="' + row.id + '"] > *')
        const colorNode = row.line ? host.locator("path").first() : host
        const readColor = (node, property) => node.evaluate((element, property) =>
          getComputedStyle(element).getPropertyValue(property).trim().toLowerCase(), property)
        await effectPage.evaluate(({ id, source }) => window.atmoShowClockEffect(id, ...source, true), row)
        await expect(host).toBeVisible()
        const backdrop = await readColor(host, row.backdrop)
        if (typeof row.backdropSource === "string") assert.equal(backdrop, row.backdropSource)
        else assert.match(backdrop, row.backdropSource)
        assert.equal(await readColor(colorNode, row.color), row.source[1].toLowerCase())
        const readLineColors = () => host.locator("path").evaluateAll(paths => paths.map(path =>
          getComputedStyle(path).getPropertyValue("--ml-background-line-color").trim().toLowerCase()))
        const authoredLineColors = row.line ? await readLineColors() : []
        if (row.line) {
          assert.equal(authoredLineColors.length, 26)
          assert.equal(authoredLineColors[6], "#a534a0")
          assert.ok(new Set(authoredLineColors).size > 6, "Signal Comets retains its authored color cycle")
        }

        if (row.foregroundOnly) {
          await openEffectPage()
          await effectPage.evaluate(({ id, source }) => window.atmoShowClockEffect(id, source[0], "#79E5FA", true), row)
          await expect(host).toBeVisible()
          assert.equal(await readColor(host, row.backdrop), backdrop)
          assert.equal(await readColor(colorNode, row.color), "#79e5fa")
          if (row.line) {
            const expected = authoredLineColors.map(color => color === row.source[1].toLowerCase() ? "#79e5fa" : color)
            assert.deepEqual(await readLineColors(), expected, "The saved foreground changes only Line 1 of the authored cycle")
          }
        }

        await openEffectPage()
        await effectPage.evaluate(id => window.atmoShowClockEffect(id, "#F083B7", "#79E5FA", true), row.id)
        await expect.poll(() => readColor(host, row.backdrop)).toBe("#f083b7")
        assert.equal(await readColor(colorNode, row.color), "#79e5fa")
        if (row.line) {
          const resolvedCycle = ["#79e5fa", "#8c2f2f", "#4fae4d", "#d6590c", "#811010", "#247afb"]
          assert.deepEqual(await readLineColors(), Array.from({ length: 26 }, (_, index) =>
            resolvedCycle[index % resolvedCycle.length]), "The approved custom-backdrop cycle is preserved")
        }
        if (row.accent) assert.equal(await readColor(host, row.accent), "#a855f7")
      }

      await openEffectPage()
      await effectPage.evaluate(() =>
        window.atmoShowClockEffect("massage-lab-background-lines", "#F083B7", "#79E5FA", false))
      const pausedComets = effectPage.locator('[data-offline-background="massage-lab-background-lines"] > *')
      await expect(pausedComets).toHaveAttribute("data-background-motion", "paused")
      await expect.poll(() => pausedComets.locator("svg").evaluate(svg => {
        const tracks = svg.getAnimations({ subtree: true })
        return tracks.length === 26 && tracks.every(track => track.playState === "paused")
      })).toBe(true)
      const frozenComets = await pausedComets.screenshot()
      await settlesWithin(effectPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))), 12_000, "Paused Signal Comets frame check did not settle")
      assert.ok(frozenComets.equals(await pausedComets.screenshot()), "Saved Motion Off preserves the painted frame")
      const cometsSvg = pausedComets.locator("svg")
      await cometsSvg.evaluate(svg => { svg.style.visibility = "hidden" })
      const backdropOnly = await pausedComets.screenshot()
      await cometsSvg.evaluate(svg => { svg.style.removeProperty("visibility") })
      const rgba = image => sharp(image).removeAlpha().raw().toBuffer()
      const [withStrokes, backdropPixels] = await Promise.all([rgba(frozenComets), rgba(backdropOnly)])
      assert.ok(withStrokes.some((channel, index) => Math.abs(channel - backdropPixels[index]) > 10),
        "Saved Motion Off still paints visible Signal Comets strokes")

      // Match the measured WebView backing without changing the production gate.
      const cometsViewport = effectPage.viewportSize()
      await effectPage.setViewportSize({ width: 384, height: 823 })
      for (const colors of [["#050505", "#46A5CA"], ["#F083B7", "#79E5FA"]]) {
        await openEffectPage()
        const cometsDocument = await effectPage.evaluate(async ([primary, secondary]) => {
          Object.defineProperty(window, "devicePixelRatio", { value: 3.75 })
          Object.defineProperty(navigator, "userAgent", { value: "Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36" })
          const root = document.getElementById("root")
          root.style.height = "823.46875px"
          root.style.bottom = "auto"
          await window.atmoShowClockEffect("massage-lab-background-lines", primary, secondary, true, false)
          return performance.timeOrigin
        }, colors)
        const liveComets = effectPage.locator('[data-offline-background="massage-lab-background-lines"] > *')
        const liveCometsCanvas = liveComets.locator("canvas")
        await expect(liveComets.locator("svg path")).toHaveCount(26)
        await expect(liveCometsCanvas).toHaveCount(0)
        await expect.poll(readClockStatusesAfterTimers).toContain("ready")
        await effectPage.evaluate(() => window.atmoSetSignalCometsFullscreen(true))
        await expect(liveComets).toHaveAttribute("data-active-renderer", "webgl")
        await expect(liveCometsCanvas).toHaveAttribute("height", "3088")
        assert.ok(!(await readClockStatusesAfterTimers()).includes("failed"), "Entering fullscreen keeps native Signal Comets alive")
        await effectPage.evaluate(() => window.atmoSetSignalCometsFullscreen(false))
        await expect(liveComets.locator("svg")).toBeVisible()
        await expect(liveCometsCanvas).toHaveCount(0)
        await expect.poll(() => liveComets.locator("svg").evaluate(svg =>
          svg.getAnimations({ subtree: true }).filter(track => track.playState === "running").length)).toBe(26)
        assert.ok(!(await readClockStatusesAfterTimers()).includes("failed"), "Leaving fullscreen keeps native Signal Comets alive")
        assert.equal(await effectPage.evaluate(() => performance.timeOrigin), cometsDocument)
      }
      await effectPage.setViewportSize(cometsViewport)

      for (const edited of [false, true]) {
        const colors = edited ? ["#F083B7", "#79E5FA"] : ["#020617", "#1A1A2E"]
        await openEffectPage()
        await effectPage.evaluate(colors => window.atmoShowClockEffect("massage-lab-3d-globe", ...colors, true), colors)
        const globe = effectPage.locator('[data-offline-background="massage-lab-3d-globe"]')
        // Packaged Globe uses the realistic renderer with the marker disabled.
        await expect(globe.locator("canvas")).toHaveCount(1)
        await expect.poll(() => effectPage.evaluate(() => window.clockGlobeColors)).toMatchObject({
          u_backgroundColor: edited ? [240, 131, 183] : [2, 6, 23],
          u_globeColor: edited ? [121, 229, 250] : [26, 26, 46],
          u_atmosphereColor: [77, 166, 255],
        })
        const simulationColors = edited ? colors : ["#020A0D", "#007C84"]
        await openEffectPage()
        await effectPage.evaluate(colors => window.atmoShowClockEffect("massage-lab-pixel-liquid", ...colors, false), simulationColors)
        await expect.poll(() => effectPage.evaluate(() => window.clockPaintedBackdrops["massage-lab-pixel-liquid"])).toBe(simulationColors[0].toLowerCase())
      }

      const bubbles = effectPage.locator('[data-offline-background="massage-lab-bubble"] > *')
      for (const [backdrop, foreground] of [["#2E1065", "#1271FF"], ["#2E1065", "#79E5FA"], ["#F083B7", "#79E5FA"]]) {
        await openEffectPage()
        await effectPage.evaluate(([backdrop, foreground]) =>
          window.atmoShowClockEffect("massage-lab-bubble", backdrop, foreground, false), [backdrop, foreground])
        await expect(bubbles).toBeVisible()
        const palette = await bubbles.evaluate(element => {
          const style = getComputedStyle(element)
          const color = name => style.getPropertyValue(name).toLowerCase().replace(/\s/g, "")
          return { backdrop: color("--ml-bubble-background"), orbOne: color("--ml-bubble-color-one"), orbTwo: color("--ml-bubble-color-two") }
        })
        assert.equal(palette.backdrop, backdrop === "#F083B7" ? "#f083b7" : "linear-gradient(135deg,#2e10650%,#1e3a8a100%)")
        assert.equal(palette.orbOne, foreground === "#79E5FA" ? "rgba(121,229,250,0.8)" : "rgba(18,113,255,0.8)")
        assert.equal(palette.orbTwo, "rgba(221,74,255,0.8)")
      }

      for (const [backdrop, expected] of [["#050505", /^radial-gradient/], ["#F083B7", /^#f083b7$/]]) {
        await openEffectPage()
        const beams = effectPage.locator('[data-offline-background="massage-lab-background-beams"] > *')
        await effectPage.evaluate(backdrop =>
          window.atmoShowClockEffect("massage-lab-background-beams", backdrop, "#79E5FA", false), backdrop)
        const palette = () => beams.evaluate(element => {
          const style = getComputedStyle(element)
          return {
            backdrop: style.getPropertyValue("--ml-background-beams-background").trim().toLowerCase(),
            glow: style.getPropertyValue("--ml-background-beams-glow-color").replace(/\s/g, ""),
          }
        })
        await expect.poll(async () => (await palette()).backdrop).toMatch(expected)
        assert.equal((await palette()).glow, "rgba(121,229,250,0.12)")
      }

      // Fireflies' entrance fade can finish after the native ready signal.
      // Once the fade settles, saved Motion Off keeps a nonblank particle still.
      // Resizing paints the field at the new size without restarting animation.
      // Also simulate the Note 8 keeping the transferred placeholder empty.
      const firefliesViewport = effectPage.viewportSize()
      const firefliesId = "massage-lab-sparkles"
      for (const { motion, droppedCommit } of [
        { motion: false, droppedCommit: false }, { motion: true, droppedCommit: false },
        { motion: false, droppedCommit: true }, { motion: true, droppedCommit: true },
      ]) {
        await effectPage.setViewportSize({ width: 400, height: 195 })
        await openEffectPage()
        if (droppedCommit) await effectPage.evaluate(installFirefliesCommitProbe)
        await effectPage.evaluate(({ id, motion }) =>
          window.atmoShowClockEffect(id, "#F083B7", "#79E5FA", motion), { id: firefliesId, motion })
        const layer = effectPage.locator(`[data-offline-background="${firefliesId}"] > div`).first()
        const canvas = layer.locator("canvas")
        await expect(layer).toHaveCSS("opacity", "0.86")
        // tsParticles can transfer the displayed Canvas to an OffscreenCanvas.
        // Copy its bitmap instead of requesting its potentially detached context.
        const frame = () => canvas.evaluate(element => {
          const { width, height } = element
          const snapshot = document.createElement("canvas")
          snapshot.width = width
          snapshot.height = height
          const context = snapshot.getContext("2d")
          context.drawImage(element, 0, 0)
          const pixels = context.getImageData(0, 0, width, height).data
          return { bitmap: snapshot.toDataURL(), hasParticles: pixels.some((value, index) => index % 4 === 3 && value > 0) }
        })
        let firstFrame
        await expect.poll(async () => {
          firstFrame = await frame()
          return firstFrame.hasParticles
        }).toBe(true)
        await expect.poll(readClockStatusesAfterTimers).toEqual(["ready"])
        if (droppedCommit) {
          const receipt = () => canvas.evaluate(element => window.readFirefliesCommitProbe(element))
          const committed = await receipt()
          assert.ok(committed.suppressedClears >= (motion ? 3 : 1), "Owned startup draws were deliberately unpresented")
          assert.deepEqual(committed.ownedSize, [400, 195])
          assert.deepEqual(committed.resets, [{ axis: "width", size: committed.ownedSize }],
            "One same-size reset committed the transferred canvas")
          assert.equal(committed.pending, false)
          assert.deepEqual(await canvas.evaluate(element => [element.width, element.height]), committed.ownedSize)
          if (motion) {
            await expect.poll(async () => {
              const next = await frame()
              return next.hasParticles && next.bitmap !== firstFrame.bitmap && (await receipt()).committedClears > committed.committedClears
            }, { message: "The recovered Fireflies keep drawing different visible particle frames" }).toBe(true)
            assert.deepEqual((await receipt()).resets, committed.resets, "The running canvas does not reset again")
          } else {
            assert.equal(committed.committedClears, 1, "One public draw committed the recovered still")
            await new Promise(resolve => setTimeout(resolve, 350))
            assert.deepEqual(await frame(), firstFrame)
            assert.deepEqual(await receipt(), committed, "The recovered still does not redraw or reset while idle")
          }
        } else if (motion) {
          await expect.poll(async () => {
            const next = await frame()
            return next.hasParticles && next.bitmap !== firstFrame.bitmap
          }, { message: "Fireflies draws a second different visible particle frame" }).toBe(true)
        } else {
          await new Promise(resolve => setTimeout(resolve, 350))
          assert.deepEqual(await frame(), firstFrame)
          await effectPage.setViewportSize({ width: 430, height: 210 })
          await expect.poll(() => canvas.evaluate(element => element.width)).toBe(430)
          await expect.poll(async () => (await frame()).hasParticles).toBe(true)
          const resized = await frame()
          await new Promise(resolve => setTimeout(resolve, 350))
          assert.deepEqual(await frame(), resized)
        }
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Fireflies stays ready after the motion check")
      }
      await effectPage.setViewportSize(firefliesViewport)

      // Orbits stores one color. The duplicated slot carries no second role.
      for (const color of ["#000000", "#F083B7"]) {
        await openEffectPage()
        await effectPage.evaluate(color => window.atmoShowClockEffect("massage-lab-vortex", color, "#79E5FA", true), color)
        await expect.poll(() => effectPage.evaluate(() => window.clockPaintedBackdrops["massage-lab-vortex"])).toBe(color.toLowerCase())
      }

      // A ready WebView is only the first frame. Check continuing draws in a
      // wide viewport where each of these backgrounds has an active On control.
      const originalViewport = effectPage.viewportSize()
      await effectPage.setViewportSize({ width: 846, height: 412 })
      for (const id of [
        "massage-lab-vortex", "massage-lab-dotted-glow", "massage-lab-photon-beam",
        "massage-lab-wavy-background", "massage-lab-wave-current", "massage-lab-color-bends", "massage-lab-lightfall",
        "massage-lab-3d-globe", "massage-lab-galaxy",
      ]) {
        for (const motion of [true, false]) {
          await openEffectPage()
          await effectPage.evaluate(({ id, motion }) => {
            window.clockDrawTarget = id
            window.clockTargetDraws = 0
            return window.atmoShowClockEffect(id, "#F083B7", "#79E5FA", motion)
          }, { id, motion })
          await expect.poll(() => effectPage.evaluate(() => window.clockEffectStatuses.map(receipt => receipt.status)), {
            message: id + " reaches native Clock readiness",
            timeout: 8_000,
          }).toContain("ready")
          const canvas = effectPage.locator('[data-offline-background="' + id + '"] canvas').first()
          await expect(canvas).toBeVisible()
          await expect.poll(() => effectPage.evaluate(() => window.clockTargetDraws)).toBeGreaterThan(0)
          if (id === "massage-lab-wavy-background") {
            // A clear or a backdrop fill cannot satisfy the authored wave check.
            await expect.poll(() => effectPage.evaluate(() => [...window.clockWaveStrokeColors])).toContain("#79e5fa")
            assert.ok(await canvas.evaluate(element => {
              if (element.hidden || element.width <= 1 || element.height <= 1) return false
              const context = element.getContext("2d")
              const backdrop = context.getImageData(0, 0, 1, 1).data
              const row = context.getImageData(0, Math.floor(element.height / 2), element.width, 1).data
              for (let offset = 0; offset < row.length; offset += 4) {
                if (row[offset + 3] && [0, 1, 2].some(channel => Math.abs(row[offset + channel] - backdrop[channel]) > 12)) {
                  return true
                }
              }
              return false
            }), "Custom Wave flow paints visible authored strokes")
          }
          if (motion) {
            await settlesWithin(expect.poll(() => effectPage.evaluate(async () => {
              const initial = window.clockTargetDraws
              await new Promise(resolve => setTimeout(resolve, 180))
              return window.clockTargetDraws > initial
            }), { message: id + " keeps drawing with Motion On" }).toBe(true),
            12_000, `${id} Motion On draw check did not settle`)
          } else {
            if (id === "massage-lab-vortex") {
              // Clearing a hidden canvas counts as a draw in the probe. Prove
              // the native Motion Off path actually paints the saved backdrop.
              assert.ok(await effectPage.evaluate(() =>
                document.documentElement.hasAttribute("data-packaged-clock-motion-off")))
              await expect.poll(() => effectPage.evaluate(effect =>
                window.clockPaintedBackdrops[effect], id)).toBe("#f083b7")
            }
            const continuingDraws = await settlesWithin(effectPage.evaluate(async () => {
              await new Promise(resolve => setTimeout(resolve, 150))
              const initial = window.clockTargetDraws
              await new Promise(resolve => setTimeout(resolve, 650))
              return window.clockTargetDraws - initial
            }), 12_000, `${id} Motion Off draw check did not settle`)
            assert.equal(continuingDraws, 0, id + " stays quiet through the full Motion Off interval")
            if (id === "massage-lab-vortex" || id === "massage-lab-wavy-background") {
              const recovery = await settlesWithin(canvas.evaluate(async element => {
                const context = element.getContext("2d")
                const still = element.toDataURL()
                const scale = context.getTransform().a
                // A Canvas2D restore clears the backing and resets drawing state.
                element.width = element.width
                const cleared = element.toDataURL()
                element.dispatchEvent(new Event("contextrestored"))
                const restored = element.toDataURL()
                const drawsAfterRestore = window.clockTargetDraws
                for (let index = 0; index < 4; index++) {
                  await new Promise(resolve => requestAnimationFrame(resolve))
                }
                return {
                  erased: still !== cleared,
                  sameStill: restored === still && element.toDataURL() === restored,
                  sameScale: context.getTransform().a === scale,
                  idle: window.clockTargetDraws === drawsAfterRestore,
                }
              }), 12_000, `${id} Canvas restoration frames did not settle`)
              assert.deepEqual(recovery, { erased: true, sameStill: true, sameScale: true, idle: true },
                id + " restores the original still without restarting paused motion")
            }
            if (id === "massage-lab-vortex") {
              const restoredAfterHiding = await settlesWithin(canvas.evaluate(async element => {
                const still = element.toDataURL()
                Object.defineProperty(document, "hidden", { configurable: true, value: true })
                let erasedWhileHidden = false
                try {
                  document.dispatchEvent(new Event("visibilitychange"))
                  element.width = element.width
                  element.dispatchEvent(new Event("contextrestored"))
                  erasedWhileHidden = element.hidden && element.toDataURL() !== still
                } finally {
                  delete document.hidden
                  document.dispatchEvent(new Event("visibilitychange"))
                }
                const restored = element.toDataURL()
                const drawsAfterShowing = window.clockTargetDraws
                for (let index = 0; index < 4; index++) {
                  await new Promise(resolve => requestAnimationFrame(resolve))
                }
                return {
                  sameStill: erasedWhileHidden && !element.hidden && restored === still && element.toDataURL() === restored,
                  idle: window.clockTargetDraws === drawsAfterShowing,
                }
              }), 12_000, "Hidden Vortex restoration frames did not settle")
              assert.deepEqual(restoredAfterHiding, { sameStill: true, idle: true },
                "Vortex restores its still after hiding and remains idle across later frames")
            }
          }
          assert.ok(!(await readClockStatusesAfterTimers()).includes("failed"), id + " stays ready during the motion check")
        }
      }
      const shimmer = effectPage.locator('[data-offline-background="massage-lab-dotted-glow"] > *')
      const shimmerGpu = shimmer.locator("canvas[data-dotted-glow-clock-webgl]")
      for (const motion of [false, true]) {
        await openEffectPage()
        await effectPage.evaluate(motionEnabled => {
          Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
          const createBitmap = window.createImageBitmap
          const isContextLost = CanvasRenderingContext2D.prototype.isContextLost
          CanvasRenderingContext2D.prototype.isContextLost = function () {
            return this.canvas.matches('[data-offline-background="massage-lab-dotted-glow"] canvas')
              || isContextLost.call(this)
          }
          window.createImageBitmap = async (source, ...args) => {
            const bitmap = await createBitmap.call(window, source, ...args)
            if (source instanceof HTMLCanvasElement && !source.isConnected && args[0]?.premultiplyAlpha === "premultiply") {
              await new Promise(resolve => { window.releaseShimmerAtlas = resolve })
            }
            return bitmap
          }
          return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", motionEnabled)
        }, motion)
        await expect(shimmer).toHaveAttribute("data-active-renderer", "unavailable")
        await expect.poll(() => effectPage.evaluate(() => typeof window.releaseShimmerAtlas)).toBe("function")
        assert.deepEqual(await readClockStatusesAfterTimers(), [],
          "Shimmer leaves the native Clock pending while the only usable renderer is loading")
        // Batch completion is the only trigger after the authored Canvas fails.
        await effectPage.evaluate(() => window.releaseShimmerAtlas())
        await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
        await expect(shimmerGpu).toBeVisible()
        await expect.poll(readClockStatusesAfterTimers, { timeout: 8_000 }).toEqual(["ready"])
        if (motion) {
          const draws = await settlesWithin(shimmerGpu.evaluate(async canvas => {
            const instancing = canvas.getContext("webgl").getExtension("ANGLE_instanced_arrays")
            const paint = instancing.drawArraysInstancedANGLE
            let count = 0
            instancing.drawArraysInstancedANGLE = function (...args) {
              count++
              return paint.apply(this, args)
            }
            try {
              for (let frame = 0; frame < 6; frame++) {
                await new Promise(resolve => requestAnimationFrame(resolve))
              }
              return count
            } finally {
              instancing.drawArraysInstancedANGLE = paint
            }
          }), 12_000, "Shimmer batch frames did not settle")
          assert.ok(draws > 1, "Shimmer keeps drawing after the delayed atlas becomes available")
        }
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"],
          "Shimmer stays ready for the native Clock after the first GPU frame")
      }

      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
        return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", false)
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await shimmerGpu.evaluate(canvas => {
        // Deliver GPU loss before visibilitychange can detach the surface.
        Object.defineProperty(document, "hidden", { configurable: true, value: true })
        canvas.getContext("webgl").getExtension("WEBGL_lose_context").loseContext()
      })
      await expect(shimmerGpu).toHaveCount(0)
      await expect(shimmer.locator("canvas[hidden]")).toHaveCount(1)
      await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
      await settlesWithin(effectPage.evaluate(() => new Promise(resolve => window.setTimeout(resolve, 850))),
        12_000, "Hidden Shimmer recovery wait did not settle")
      await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Hidden recovery stays pending past the visible deadline")
      await effectPage.evaluate(() => {
        Reflect.deleteProperty(document, "hidden")
        document.dispatchEvent(new Event("visibilitychange"))
      })
      await expect(shimmer.locator("canvas")).toBeVisible()
      await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d")
      assert.equal(await shimmer.locator("canvas").evaluate(canvas => {
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data
        return pixels.some((value, index) => index % 4 === 3 && value > 0)
      }), true, "Visibility restores painted dots after WebGL context loss")
      const hiddenRecovery = await readClockStatusesAfterTimers()
      assert.ok(hiddenRecovery.includes("ready"))
      assert.ok(!hiddenRecovery.includes("failed"))

      const loseShimmerWithFramesHeld = async () => {
        await openEffectPage()
        await effectPage.evaluate(() => {
          Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
          const request = window.requestAnimationFrame
          const cancel = window.cancelAnimationFrame
          const pending = new Set()
          let nextFrame
          window.requestAnimationFrame = callback => {
            const id = request(time => { pending.delete(id); callback(time) })
            pending.add(id)
            return id
          }
          window.cancelAnimationFrame = id => { pending.delete(id); cancel(id) }
          window.clockHoldShimmerFrames = () => {
            for (const id of pending) cancel(id)
            pending.clear()
            window.requestAnimationFrame = callback => { nextFrame = callback; return 1 }
            window.cancelAnimationFrame = () => { nextFrame = undefined }
          }
          window.clockReleaseShimmerFrame = () => {
            window.requestAnimationFrame = request
            window.cancelAnimationFrame = cancel
            nextFrame?.(performance.now())
          }
          return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", true)
        })
        await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
        await effectPage.evaluate(() => {
          const canvas = document.querySelector("canvas[data-dotted-glow-clock-webgl]")
          if (!canvas?.isConnected) throw new Error("WebGL loss must reach the native capture listener")
          window.clockShimmerLostSurface = canvas
          // Let the browser deliver loss on the attached surface before any fallback paint.
          window.clockHoldShimmerFrames()
          Object.defineProperty(document, "hidden", { configurable: true, value: true })
          canvas.getContext("webgl").getExtension("WEBGL_lose_context").loseContext()
        })
        await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
        assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"])
      }

      await loseShimmerWithFramesHeld()
      await effectPage.evaluate(() => {
        const scene = document.querySelector('[data-offline-background="massage-lab-dotted-glow"] > *')
        const getContext = HTMLCanvasElement.prototype.getContext
        const schedule = window.setTimeout
        const clear = window.clearTimeout
        const heldDeadlines = new Set()
        let replacementPaintedAtCancellation
        const witnessedContexts = new WeakSet()
        const paintedSurfaces = new WeakSet()
        let nextHeldDeadline = 0
        let releasedFrame = false
        window.clockShimmerReplacementHasDots = canvas => paintedSurfaces.has(canvas)
        // Hold only the native 750 ms deadline while the genuine replacement paints.
        window.setTimeout = (callback, delay, ...args) => {
          if (delay !== 750) return schedule(callback, delay, ...args)
          heldDeadlines.add(--nextHeldDeadline)
          return nextHeldDeadline
        }
        window.clearTimeout = timer => {
          if (!heldDeadlines.delete(timer)) return clear(timer)
          // The pending renderer can rearm the deadline on visibility changes.
          // Witness the paint at cancellation for the actual WebGL replacement.
          if (scene.dataset.activeRenderer === "webgl") {
            const replacement = scene.querySelector("canvas[data-dotted-glow-clock-webgl]")
            replacementPaintedAtCancellation = Boolean(replacement?.isConnected
              && replacement !== window.clockShimmerLostSurface && paintedSurfaces.has(replacement))
          }
        }
        window.finishShimmerSuccessDeadline = () => {
          window.setTimeout = schedule
          window.clearTimeout = clear
          HTMLCanvasElement.prototype.getContext = getContext
          return { remaining: heldDeadlines.size, replacementPaintedAtCancellation }
        }
        // Release the first visible paint only after the resized batch can finish setup.
        HTMLCanvasElement.prototype.getContext = function (...args) {
          const context = getContext.apply(this, args)
          if (args[0] === "webgl" && context && this.hasAttribute("data-dotted-glow-clock-webgl")
            && this !== window.clockShimmerLostSurface && !witnessedContexts.has(context)) {
            witnessedContexts.add(context)
            const instanced = context.getExtension("ANGLE_instanced_arrays")
            if (instanced) {
              const draw = instanced.drawArraysInstancedANGLE
              instanced.drawArraysInstancedANGLE = function (...drawArgs) {
                const result = draw.apply(this, drawArgs)
                const { canvas, drawingBufferWidth: width, drawingBufferHeight: height } = context
                if (width && height && !context.getParameter(context.FRAMEBUFFER_BINDING)) {
                  // Read the replacement's frame before the compositor can clear the drawing buffer.
                  const pixels = new Uint8Array(width * height * 4)
                  context.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, pixels)
                  if (pixels.some((alpha, index) => index % 4 === 3 && alpha > 0)) {
                    paintedSurfaces.add(canvas)
                    instanced.drawArraysInstancedANGLE = draw
                  }
                }
                return result
              }
            }
            if (!releasedFrame) {
              releasedFrame = true
              window.setTimeout(window.clockReleaseShimmerFrame, 0)
            }
          }
          return context
        }
        Reflect.deleteProperty(document, "hidden")
        document.dispatchEvent(new Event("visibilitychange"))
        if (heldDeadlines.size !== 1) throw new Error("Expected the visible Shimmer recovery deadline")
        scene.style.width = "847px"
        window.dispatchEvent(new Event("resize"))
        scene.style.removeProperty("width")
        window.dispatchEvent(new Event("resize"))
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await expect(shimmerGpu).toBeVisible()
      assert.equal(await effectPage.evaluate(() => window.clockShimmerLostSurface.isConnected), false)
      await expect.poll(() => shimmerGpu.evaluate(canvas => window.clockShimmerReplacementHasDots(canvas)),
        { message: "The replacement Shimmer GPU surface paints visible dots" }).toBe(true)
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "A painted replacement GPU keeps native Clock ready")
      assert.deepEqual(await effectPage.evaluate(() => window.finishShimmerSuccessDeadline()),
        { remaining: 0, replacementPaintedAtCancellation: true },
        "Shimmer replacement paints visible dots before canceling the native deadline")

      await loseShimmerWithFramesHeld()
      const expectHealthyPendingCanvas = async () => {
        await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
        await expect(shimmerGpu).toHaveCount(0)
        assert.equal(await shimmer.locator("canvas").evaluate(canvas => {
          const context = canvas.getContext("2d")
          return Boolean(context && !context.isContextLost?.())
        }), true)
      }
      await expectHealthyPendingCanvas()
      await effectPage.evaluate(() => {
        // Control only the timers armed by the visibility event. The paint stays held.
        const schedule = window.setTimeout
        const clear = window.clearTimeout
        const timers = new Map()
        let nextTimer = 0
        window.setTimeout = (callback, delay, ...args) => {
          const id = --nextTimer
          timers.set(id, { delay, fire: () => callback(...args) })
          return id
        }
        window.clearTimeout = id => {
          if (id < 0) timers.delete(id)
          else clear(id)
        }
        try {
          Reflect.deleteProperty(document, "hidden")
          document.dispatchEvent(new Event("visibilitychange"))
        } finally {
          window.setTimeout = schedule
        }
        window.clockRunShimmerTimersThrough = elapsed => {
          try {
            for (const [id, timer] of timers) {
              if (timer.delay <= elapsed) {
                timers.delete(id)
                timer.fire()
              }
            }
          } finally {
            if (elapsed >= 750) window.clearTimeout = clear
          }
        }
      })
      await expect(shimmer.locator("canvas")).toBeVisible()
      await expectHealthyPendingCanvas()
      await effectPage.evaluate(() => window.clockRunShimmerTimersThrough(749))
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "The visible Shimmer fallback remains ready at 749 ms")
      await effectPage.evaluate(() => window.clockRunShimmerTimersThrough(750))
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready", "failed"], "The visible pending Shimmer fallback reaches the native bridge deadline at 750 ms")
      await expectHealthyPendingCanvas()

      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
        return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", false)
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await expect.poll(readClockStatusesAfterTimers).toEqual(["ready"])
      await shimmerGpu.evaluate(canvas => {
        const fallback = canvas.previousElementSibling.getContext("2d")
        Object.defineProperty(fallback, "isContextLost", { value: () => true })
        canvas.getContext("webgl").getExtension("WEBGL_lose_context").loseContext()
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "unavailable")
      await expect.poll(readClockStatusesAfterTimers).toEqual(["ready", "failed"])

      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
        return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", false)
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await settlesWithin(shimmerGpu.evaluate(async canvas => {
        const fallback = canvas.previousElementSibling.getContext("2d")
        Object.defineProperty(fallback, "isContextLost", { value: () => true })
        const loss = canvas.getContext("webgl").getExtension("WEBGL_lose_context")
        const lost = new Promise(resolve => canvas.addEventListener("webglcontextlost", resolve, { once: true }))
        Object.defineProperty(document, "hidden", { configurable: true, value: true })
        document.dispatchEvent(new Event("visibilitychange"))
        if (canvas.isConnected) throw new Error("Shimmer must detach before this loss")
        loss.loseContext()
        await lost
      }), 12_000, "Detached Shimmer did not report genuine WebGL context loss")
      await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d-pending")
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Detached loss waits for the visible fallback")
      await effectPage.evaluate(() => {
        Reflect.deleteProperty(document, "hidden")
        document.dispatchEvent(new Event("visibilitychange"))
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "unavailable")
      await expect.poll(readClockStatusesAfterTimers).toEqual(["ready", "failed"])

      await openEffectPage()
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
        return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", false)
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await expect.poll(readClockStatusesAfterTimers).toEqual(["ready"])
      const healthyShimmerGpu = await shimmerGpu.elementHandle()
      await healthyShimmerGpu.evaluate(canvas => {
        const fallback = canvas.previousElementSibling
        Object.defineProperty(fallback.getContext("2d"), "isContextLost", { value: () => true })
        fallback.dispatchEvent(new Event("contextlost", { cancelable: true }))
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "webgl")
      await expect(shimmerGpu).toBeVisible()
      assert.equal(await healthyShimmerGpu.evaluate(canvas => canvas.isConnected), true)
      assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Shimmer keeps its healthy GPU frame when the hidden Canvas is lost")
      await effectPage.evaluate(() => {
        Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 })
        window.dispatchEvent(new Event("resize"))
      })
      await expect(shimmer).toHaveAttribute("data-active-renderer", "unavailable")
      await expect.poll(readClockStatusesAfterTimers).toEqual(["ready", "failed"])

      for (const { motion, recover, handoff } of [
        { motion: true, recover: true },
        { motion: false, recover: true },
        { motion: false, recover: false },
        { motion: false, recover: true, handoff: "loss-while-hidden" },
        { motion: false, recover: false, handoff: "loss-while-hidden" },
        { motion: false, recover: false, handoff: "loss-before-hide" },
      ]) {
        await openEffectPage()
        await effectPage.evaluate(({ motion, handoff }) => {
          Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: handoff ? 3.5 : 2 })
          window.clockDrawTarget = "massage-lab-dotted-glow"
          window.clockTargetDraws = 0
          return window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", motion)
        }, { motion, handoff })
        const fallback = shimmer.locator("canvas[data-dotted-glow-clock-canvas]")
        await expect(shimmer).toHaveAttribute("data-active-renderer", handoff ? "webgl" : "canvas-2d")
        const readDots = (includeBitmap = false) => fallback.evaluate((canvas, includeBitmap) => {
          const context = canvas.getContext("2d")
          return {
            scaled: context.getTransform().a === 2,
            visible: context.getImageData(0, 0, canvas.width, canvas.height).data.some(
              (value, index) => index % 4 === 3 && value > 0),
            ...(includeBitmap && { bitmap: canvas.toDataURL() }),
          }
        }, includeBitmap)
        await expect.poll(readClockStatusesAfterTimers).toEqual(["ready"])
        await fallback.evaluate((canvas, { motion, handoff }) => {
          const hide = () => {
            Object.defineProperty(document, "hidden", { configurable: true, value: true })
            document.dispatchEvent(new Event("visibilitychange"))
          }
          // Hiding removes the GPU surface while its renderer marker persists.
          if (handoff === "loss-while-hidden") hide()
          const context = canvas.getContext("2d")
          let lost = true
          Object.defineProperty(context, "isContextLost", { value: () => lost })
          canvas.width = canvas.width + 1
          canvas.width = canvas.width - 1
          window.restoreShimmerContext = () => {
            lost = false
            canvas.dispatchEvent(new Event("contextrestored"))
          }
          if (!motion) {
            // A paused Canvas has no animation tick to notice the loss. Hold
            // its visible recovery deadline and let the event drive recovery.
            const schedule = window.setTimeout
            const clear = window.clearTimeout
            let expire
            window.setTimeout = (callback, delay, ...args) => {
              if (delay !== 750) return schedule(callback, delay, ...args)
              if (expire) throw new Error("Paused Shimmer scheduled duplicate recovery deadlines")
              expire = () => callback(...args)
              return -1
            }
            window.clearTimeout = timer => {
              if (timer === -1) expire = undefined
              else clear(timer)
            }
            window.hasPausedShimmerDeadline = () => Boolean(expire)
            window.expirePausedShimmerDeadline = () => {
              const callback = expire
              expire = undefined
              callback()
            }
            canvas.dispatchEvent(new Event("contextlost", { cancelable: true }))
            if (handoff) {
              if (handoff === "loss-before-hide") hide()
              Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 })
              window.dispatchEvent(new Event("resize"))
            }
          }
        }, { motion, handoff })
        if (handoff) {
          await expect(shimmerGpu).toHaveCount(0)
          assert.equal(await effectPage.evaluate(() => window.hasPausedShimmerDeadline()), false)
          assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "A hidden Shimmer handoff does not fail")
          await effectPage.evaluate(() => {
            Reflect.deleteProperty(document, "hidden")
            document.dispatchEvent(new Event("visibilitychange"))
          })
        }
        await expect(shimmer).toHaveAttribute("data-active-renderer", motion ? "unavailable" : "canvas-2d-pending")
        assert.deepEqual(await readDots(), { scaled: false, visible: false })
        if (!motion) {
          await expect.poll(() => effectPage.evaluate(() => window.hasPausedShimmerDeadline())).toBe(true)
          assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Paused Shimmer waits for Canvas recovery")
          if (!recover) {
            if (handoff === "loss-while-hidden") {
              await effectPage.evaluate(() => {
                Object.defineProperty(document, "hidden", { configurable: true, value: true })
                document.dispatchEvent(new Event("visibilitychange"))
              })
              assert.equal(await effectPage.evaluate(() => window.hasPausedShimmerDeadline()), false)
              assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Rehiding Shimmer cancels its visible deadline")
              await effectPage.evaluate(() => {
                Reflect.deleteProperty(document, "hidden")
                document.dispatchEvent(new Event("visibilitychange"))
              })
              await expect.poll(() => effectPage.evaluate(() => window.hasPausedShimmerDeadline())).toBe(true)
            }
            await effectPage.evaluate(() => window.expirePausedShimmerDeadline())
            await expect.poll(readClockStatusesAfterTimers).toEqual(["ready", "failed"])
            if (handoff) await expect(shimmer).toHaveAttribute("data-active-renderer", "unavailable")
            continue
          }
        }
        await effectPage.evaluate(() => window.restoreShimmerContext())
        await expect(shimmer).toHaveAttribute("data-active-renderer", "canvas-2d")
        let restoredBitmap
        await expect.poll(async () => {
          const { scaled, visible, bitmap } = await readDots(motion)
          if (scaled && visible) restoredBitmap = bitmap
          return { scaled, visible }
        }).toEqual({ scaled: true, visible: true })
        if (motion) {
          await expect.poll(async () => {
            const frame = await readDots(true)
            return frame.visible && frame.bitmap !== restoredBitmap
          }, { timeout: 3_000 }).toBe(true)
        } else {
          const still = await settlesWithin(fallback.evaluate(async canvas => {
            const before = canvas.toDataURL()
            const beforeDraws = window.clockTargetDraws
            await new Promise(resolve => setTimeout(resolve, 200))
            return {
              unchangedPixels: canvas.toDataURL() === before,
              continuedDraws: window.clockTargetDraws - beforeDraws,
            }
          }), 12_000, "Restored Shimmer still frame check did not settle")
          assert.deepEqual(still, { unchangedPixels: true, continuedDraws: 0 },
            "Restored Shimmer stays still without drawing again with Motion Off")
          assert.equal(await effectPage.evaluate(() => window.hasPausedShimmerDeadline()), false)
          assert.deepEqual(await readClockStatusesAfterTimers(), ["ready"], "Restored paused Shimmer cancels native failure")
        }
      }

      await effectPage.emulateMedia({ reducedMotion: "reduce" })
      await openEffectPage()
      await effectPage.evaluate(() => window.atmoShowClockEffect("massage-lab-dotted-glow", "#050505", "#E6EEFF", true))
      await expect(shimmer.locator("canvas")).toBeVisible()
      const frozenDots = await settlesWithin(shimmer.locator("canvas").evaluate(async canvas => {
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data
        const before = canvas.toDataURL()
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return { hasDots: pixels.some((value, index) => index % 4 === 3 && value > 0), unchanged: canvas.toDataURL() === before }
      }), 12_000, "Reduced-motion Shimmer frame check did not settle")
      assert.deepEqual(frozenDots, { hasDots: true, unchanged: true })
      await effectPage.setViewportSize(originalViewport)

      stage("Decorative Clock saved motion checks start")
      // Exercise the saved native toggle independently of the OS media query.
      // CSS keyframes and GPU frame loops use different mechanisms.
      await effectPage.emulateMedia({ reducedMotion: "no-preference" })
      for (const id of [
        "massage-lab-bubble", "massage-lab-floating-lines", "massage-lab-lightning",
        "massage-lab-faulty-terminal", "massage-lab-liquid-ether", "massage-lab-pixel-liquid",
        "massage-lab-prismatic-burst", "massage-lab-evil-eye",
        "massage-lab-spotlight", "massage-lab-lamp-effect",
        "massage-lab-collision-beams", "massage-lab-glowing-stars",
      ]) {
        for (const motion of [true, false]) {
          await openEffectPage()
          if (id === "massage-lab-evil-eye") await effectPage.evaluate(installEmberColdBoundsProbe)
          await effectPage.evaluate(({ id, motion }) => {
            if (!motion && ["massage-lab-lightning", "massage-lab-liquid-ether", "massage-lab-faulty-terminal"].includes(id)) {
              document.body.classList.add("chimer-running")
              if (["massage-lab-lightning", "massage-lab-liquid-ether"].includes(id)) window.clockCheckStillId = id
            }
            if (id === "massage-lab-evil-eye") return window.atmoShowClockEffect(id, "#ff6f37", "#000000", motion)
            return window.atmoShowClockEffect(id, "#D194C6", "#729EF4", motion)
          }, { id, motion })
          await expect.poll(() => effectPage.evaluate(() => window.clockEffectStatuses.map(receipt => receipt.status)), {
            message: `The packaged Clock reports ${id} ready with motion ${motion ? "on" : "off"}`,
            // Match PackagedClockEffect's startup budget on software-rendered CI runners.
            timeout: 8_000,
          }).toContain("ready")
          const surface = effectPage.locator('[data-offline-background="' + id + '"]')
          if (id === "massage-lab-evil-eye") {
            await expect(surface.locator("canvas")).toBeVisible({ timeout: 8_000 })
            await expect.poll(() => effectPage.evaluate(motion => {
              const { usableBounds, phases } = window.emberColdBounds
              const validPhases = motion
                ? phases.length === 4 && phases.every((time, index) => index === 0 || time > phases[index - 1])
                : phases.length > 0 && phases.every(time => time === 0)
              return Boolean(usableBounds && window.clockHasStillFrame && validPhases)
            }, motion), {
              timeout: 8_000,
              message: "Ember Iris must paint after one zero measurement and follow its saved motion setting",
            }).toBe(true)
            if (!motion) {
              const continuedDraws = await settlesWithin(effectPage.evaluate(async () => {
                const before = window.emberColdBounds.draws
                await new Promise(resolve => window.setTimeout(resolve, 200))
                return window.emberColdBounds.draws - before
              }), 12_000, "Ember Iris Motion Off draw check did not settle")
              assert.equal(continuedDraws, 0, "Ember Iris must stop drawing after its recovered Motion Off frame")
            }
          }
          if (id === "massage-lab-bubble") {
            const animations = await surface.evaluate(element => element.getAnimations({ subtree: true }).map(animation => animation.playState))
            assert.deepEqual(animations, Array(5).fill(motion ? "running" : "paused"), "Bubbles keyframes follow native motion")
          } else if (id === "massage-lab-spotlight" || id === "massage-lab-lamp-effect") {
            const artwork = surface.locator(":scope > *")
            // A mounted wrapper and its fallback gradient can hide an unrevealed effect.
            await expect(artwork).toHaveCSS("opacity", "1")
            const animations = await artwork.evaluate(element =>
              element.getAnimations({ subtree: true }).map(animation => animation.playState))
            assert.equal(animations.includes("running"), motion, `${id} follows the saved motion switch`)
            if (!motion && id === "massage-lab-lamp-effect") {
              const reveal = await artwork.evaluate(element => {
                const layers = [...element.firstElementChild.children]
                return [layers[0], layers[1], layers.at(-1)].map(layer => {
                  const { opacity, clipPath } = getComputedStyle(layer)
                  return { opacity, clipPath }
                })
              })
              assert.deepEqual(reveal, Array(3).fill({ opacity: "1", clipPath: "none" }),
                "Paused Lamp Glow retains both beams and its illuminated line")
            }
          } else if (id === "massage-lab-collision-beams" || id === "massage-lab-glowing-stars") {
            const artwork = surface.locator(":scope > *")
            await expect.poll(() => artwork.evaluate(element => element.getAnimations({ subtree: true }).length))
              .toBeGreaterThan(0)
            const readArtwork = waitForSelection => settlesWithin(artwork.evaluate(async (element, { id, motion, waitForSelection }) => {
              const animations = () => element.getAnimations({ subtree: true })
              const visible = selector => [...element.querySelectorAll(selector)]
                .some(layer => Number(getComputedStyle(layer).opacity) > 0)
              if (id === "massage-lab-collision-beams") {
                return {
                  paused: animations().every(animation => animation.playState === "paused"),
                  hasAnimations: animations().length > 0,
                  visibleArt: motion || (visible("[style*='--ml-collision-beam-height']")
                    && [...element.querySelectorAll("[style*='--ml-collision-particle-x']")].some(layer =>
                      Number(getComputedStyle(layer).opacity) > 0
                      && Number(getComputedStyle(layer.parentElement).opacity) > 0)),
                }
              }
              // Count every grid cell to preserve the identity of selected glow slots.
              const glows = () => [...element.querySelectorAll(":scope > div > span")].flatMap((cell, index) => {
                const layer = cell.children[1]
                return layer?.getAnimations().some(animation => animation.effect?.target === layer)
                  ? [{ layer, index }] : []
              })
              const selected = glows()
              if (waitForSelection) await new Promise(resolve => setTimeout(resolve, 3_250))
              const later = glows()
              return {
                paused: animations().every(animation => ["paused", "finished"].includes(animation.playState)),
                hasAnimations: animations().length > 0,
                visibleArt: motion || (selected.length > 0 && selected.length === later.length
                  && selected.every(({ layer }, index) => layer === later[index].layer
                    && Number(getComputedStyle(layer).opacity) > 0)),
                selectedIndices: later.map(({ index }) => index),
              }
            }, { id, motion, waitForSelection }), 12_000, `${id} artwork check did not settle`)
            const expected = { paused: !motion, hasAnimations: true, visibleArt: true }
            const { selectedIndices, ...beforeMedia } = await readArtwork(!motion)
            assert.deepEqual(beforeMedia, expected,
              `${id} keeps its authored artwork visible and follows saved motion`)
            if (!motion) {
              await effectPage.emulateMedia({ reducedMotion: "reduce" })
              if (id === "massage-lab-glowing-stars") {
                await settlesWithin(effectPage.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve))), 12_000, "Glowing Stars reduced-motion frame did not settle")
              }
              const { selectedIndices: reducedIndices, ...afterMedia } = await readArtwork(false)
              assert.deepEqual(afterMedia, expected,
                `${id} keeps the same static artwork with system reduced motion`)
              if (id === "massage-lab-glowing-stars") {
                assert.deepEqual(reducedIndices, selectedIndices, "Reduced motion preserves the selected glow layers")
              }
              await effectPage.emulateMedia({ reducedMotion: "no-preference" })
            }
          } else if (id === "massage-lab-pixel-liquid") {
            const canvas = surface.locator("canvas")
            await expect(canvas).toBeVisible()
            const changed = await settlesWithin(canvas.evaluate(async element => {
              const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
              await nextFrame()
              await nextFrame()
              const first = element.toDataURL()
              for (let frame = 0; frame < 8; frame++) await nextFrame()
              return first !== element.toDataURL()
            }), 12_000, "Simulation frame progression did not settle")
            assert.equal(changed, motion, "Simulation's visible frame follows native Motion Off")
            if (!motion) {
              const unchanged = await settlesWithin(canvas.evaluate(async element => {
                const before = element.toDataURL()
                await new Promise(resolve => setTimeout(resolve, 450))
                window.dispatchEvent(new Event("resize"))
                await new Promise(resolve => requestAnimationFrame(resolve))
                return before === element.toDataURL()
              }), 12_000, "Paused Simulation resize frame did not settle")
              assert.equal(unchanged, true, "A same-size resize preserves Simulation's paused frame")
              const restored = await settlesWithin(canvas.evaluate(async element => {
                const before = element.toDataURL()
                element.dispatchEvent(new Event("contextlost"))
                // Setting the backing size clears pixels and drawing state,
                // as a browser context restoration does.
                element.width = element.width
                const cleared = element.toDataURL()
                element.dispatchEvent(new Event("contextrestored"))
                await new Promise(resolve => requestAnimationFrame(resolve))
                return before !== cleared && before === element.toDataURL()
              }), 12_000, "Simulation restoration frame did not settle")
              assert.equal(restored, true, "Context restoration redraws the same frozen Simulation frame")
            }
          } else {
            await expect.poll(() => effectPage.evaluate(() => window.clockWebGlDraws), {
              message: `Initial packaged WebGL draw for ${id} with motion ${motion ? "on" : "off"}`,
            }).toBeGreaterThan(0)
            const laterDraws = await settlesWithin(effectPage.evaluate(async motion => {
              const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
              // Wait for initial layout before counting the continuing frames.
              await nextFrame()
              await nextFrame()
              const start = window.clockWebGlDraws
              // A moving renderer only needs one new draw as a witness. Still
              // keep the full observation for Motion Off to catch late draws.
              for (let frame = 0; frame < 8 && (!motion || window.clockWebGlDraws === start); frame++) await nextFrame()
              return window.clockWebGlDraws - start
            }, motion), 12_000, `${id} WebGL motion ${motion ? "on" : "off"} frames did not settle`)
            assert.equal(laterDraws > 0, motion, `Only keep drawing ${id} when native motion is on`)
            if (motion) {
              const continuingStatuses = await settlesWithin(effectPage.evaluate(async watchContext => {
                // Give the native bridge a separate observation after the draw.
                // Faulty Terminal can report context loss on a later frame.
                if (watchContext) {
                  for (let frame = 0; frame < 8; frame++) await new Promise(resolve => requestAnimationFrame(resolve))
                } else {
                  await new Promise(resolve => window.setTimeout(resolve, 300))
                }
                return window.clockEffectStatuses.map(({ status }) => status)
              }, id === "massage-lab-faulty-terminal"), 12_000, `${id} native readiness observation did not settle`)
              assert.ok(continuingStatuses.includes("ready") && !continuingStatuses.includes("failed"),
                id + " stays ready after the first continuing draw")
            }
            if (!motion && ["massage-lab-lightning", "massage-lab-liquid-ether"].includes(id)) {
              assert.equal(await effectPage.evaluate(() => window.clockHasStillFrame), true,
                `Paused ${id} keeps a visible frame`)
            }
            if (!motion && id === "massage-lab-liquid-ether") {
              const repeatedDraws = await settlesWithin(effectPage.evaluate(async () => {
                const before = window.clockWebGlDraws
                window.dispatchEvent(new Event("resize"))
                await new Promise(resolve => requestAnimationFrame(resolve))
                return window.clockWebGlDraws - before
              }), 12_000, "Paused Liquid Ether resize frame did not settle")
              assert.equal(repeatedDraws, 0, "An unchanged paused viewport reuses its frame")
              const visibilityDraws = await settlesWithin(effectPage.evaluate(async () => {
                const before = window.clockWebGlDraws
                Object.defineProperty(document, "hidden", { configurable: true, value: true })
                try {
                  document.dispatchEvent(new Event("visibilitychange"))
                } finally {
                  delete document.hidden
                }
                document.dispatchEvent(new Event("visibilitychange"))
                await new Promise(resolve => requestAnimationFrame(resolve))
                return window.clockWebGlDraws - before
              }), 12_000, "Paused Liquid Ether visibility frame did not settle")
              assert.equal(visibilityDraws, 0, "A paused frame stays the same when the Clock becomes visible again")
            }
          }
          assert.ok(!(await readClockStatusesAfterTimers()).includes("failed"), id + " stays ready during the motion check")
        }
      }
      stage("Decorative Clock saved motion checks passed")
      assert.deepEqual(foreign, [])
      assert.deepEqual(errors, [])
    } catch (error) {
      rendererTestFailed = true
      if (evidence) {
        try {
          await mkdir(evidence, { recursive: true })
          const diagnostics = await Promise.allSettled([
            settlesWithin(effectPage.evaluate(() => ({
              renderer: document.querySelector("[data-offline-background]")?.getAttribute("data-offline-background") ?? null,
              prism: window.readPrismState?.(),
            })), 3_000, "Packaged renderer state could not be read in time").catch(() => ({ renderer: null }))
              .then(details => writeFile(path.join(evidence, "packaged-renderer-failure.json"), JSON.stringify({
                ...details, message: error.message, errors, foreign,
              }, null, 2))),
            effectPage.screenshot({ path: path.join(evidence, "packaged-renderer-failure.png"), timeout: 3000 }),
          ])
          for (const result of diagnostics) {
            if (result.status === "rejected") console.warn("Packaged renderer diagnostics unavailable", result.reason)
          }
        } catch (diagnosticError) {
          console.warn("Packaged renderer diagnostics unavailable", diagnosticError.message)
        }
      }
      throw error
    } finally {
      stage("Closing decorative Clock page")
      await closeOfflineFixture(effectPage, "Decorative Clock page", rendererTestFailed)
      stage("Decorative Clock page cleanup finished")
    }
  } catch (error) {
    testFailed = true
    // A crashed or unresponsive page must not replace the test's failure.
    const body = page.isClosed() ? completedCatalogBody
      : await page.locator("body").innerText({ timeout: 3_000 }).catch(() => completedCatalogBody)
    console.error(JSON.stringify({ errors, foreign, body }))
    throw error
  } finally {
    await closeOfflineFixtures([
      [context, "Offline Clock context"],
      [browser, "Offline Clock browser"],
    ], testFailed)
  }
})
