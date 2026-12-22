import test from "node:test"
import assert from "node:assert/strict"
import { readFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect } from "@playwright/test"
import { buildOfflineCore } from "../scripts/build-offline-core.mjs"
import { offlineAudioCatalog, sha256 } from "../lib/offline-media.js"

const root = fileURLToPath(new URL("..", import.meta.url))
const core = path.join(root, "output/offline-acceptance-media/core")
const entry = "https://appassets.androidplatform.net/assets/core/index.html"
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain" }
const evidence = process.env.ATMOSHAPER_OFFLINE_EVIDENCE_DIR

test("atomic station replacement rejects an older reader's same-revision repair", async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: "block" })
    await page.route("**/*", async route => {
      const url = new URL(route.request().url())
      assert.equal(url.origin, "https://appassets.androidplatform.net")
      if (url.pathname === "/storage-fixture.html") return route.fulfill({ contentType: "text/html", body: "<title>Storage fixture</title>" })
      const filename = path.resolve(root, "." + url.pathname)
      assert.ok(filename.startsWith(path.join(root, "lib") + path.sep) && filename.endsWith(".js"))
      return route.fulfill({ contentType: "text/javascript", body: await readFile(filename) })
    })
    await page.goto("https://appassets.androidplatform.net/storage-fixture.html")
    // This URL belongs to the intercepted page origin, not Node's module tree.
    const result = await page.evaluate(async (browserModuleUrl) => {
      const { createOfflineMediaStore, downloadOfflinePack, offlinePackExpectation, readVerifiedOfflinePack, sha256, OFFLINE_MEDIA_DB } = await import(browserModuleUrl)
      const store = createOfflineMediaStore()
      const base = "https://media.atmoshaper.com/atmosphere/generative-fm/fixture/"
      const sample = base + "sample.ogg"
      const item = { id: "station", kind: "station", station: { runtime: {
        hostedSampleIndexFormatUrls: { opus: base + "index.json" },
        hostedManifestFormatUrls: { opus: base + "manifest.json" },
        sampleNameGroups: ["instrument"],
      } } }
      const createPack = async text => {
        const bytes = new TextEncoder().encode(text)
        return downloadOfflinePack(item, { async put() {} }, { fetchImpl: async url => {
          if (url.endsWith("index.json")) return Response.json({ instrument: { C4: sample } })
          if (url.endsWith("manifest.json")) return Response.json({ assets: [{ publicUrl: sample, sizeBytes: bytes.length }] })
          return new Response(bytes)
        } })
      }
      const original = await createPack("OggS first station"), repair = await createPack("OggS fixed station")
      await store.list()
      // Emulate an earlier APK writing the original v1 pack and summary,
      // without the new commit token, in the ordinary strict transaction.
      const oldWrite = pack => new Promise((resolve, reject) => {
        const open = indexedDB.open(OFFLINE_MEDIA_DB, 2)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction(["packs", "metadata"], "readwrite", { durability: "strict" })
          tx.objectStore("packs").put(pack)
          tx.objectStore("metadata").put({ id: pack.id, bytes: pack.bytes, revision: pack.revision })
          tx.oncomplete = () => { open.result.close(); resolve() }
          tx.onabort = () => { open.result.close(); reject(tx.error) }
        }
      })
      const attempt = async expected => {
        try { await store.replace(original, expected); return false }
        catch (error) { return /changed/.test(error.message) }
      }
      await oldWrite(original)
      const earlier = await readVerifiedOfflinePack(item.id, store)
      const stale = offlinePackExpectation(earlier)
      await oldWrite(repair)
      const olderRepairWon = await attempt(stale)
      const repaired = await readVerifiedOfflinePack(item.id, store)
      // A modern commit gets a new token even when the payload is identical.
      await store.replace(repaired, offlinePackExpectation(repaired))
      const tokenBefore = await store.get(item.id)
      await store.put(tokenBefore)
      const tokenAfter = await store.get(item.id)
      const sameBytesCommitWon = await attempt(offlinePackExpectation(tokenBefore))
      const revisionBytes = new TextEncoder().encode(JSON.stringify({ id: item.id, kind: "station",
        files: repaired.files.map(({ url, bytes, type }) => ({ url, bytes, type })), sampleIndex: repaired.sampleIndex }))
      return { sameRevision: original.revision === repair.revision, legacyVersion: earlier.version,
        olderRepairWon, repairedHash: repaired.files[0].sha256,
        sameBytesCommitWon, tokenChanged: tokenBefore.commitToken !== tokenAfter.commitToken,
        legacyDigestCompatible: await sha256(revisionBytes) === tokenAfter.revision,
        finalHash: (await readVerifiedOfflinePack(item.id, store)).files[0].sha256 }
    }, "/lib/offline-media.js")
    const repairHash = await sha256(new TextEncoder().encode("OggS fixed station"))
    assert.deepEqual(result, { sameRevision: true, legacyVersion: 1, olderRepairWon: true,
      repairedHash: repairHash, sameBytesCommitWon: true,
      tokenChanged: true, legacyDigestCompatible: true, finalHash: repairHash })
  } finally { await browser.close() }
})

test("real station and ambient downloads play after an offline restart without fetching audio", { timeout: 240000, skip: process.env.ATMOSHAPER_OFFLINE_REAL_MEDIA_TEST !== "1" }, async () => {
  await buildOfflineCore({ legacyAcceptance: true, outputName: "offline-acceptance-media" })
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })
  const errors = [], offlineRequests = []
  let offline = false
  await context.addInitScript(() => {
    window.__audioStarts = 0; window.__nonSilentStarts = 0
    window.__offlineMediaElements = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) { window.__offlineMediaElements.push(this); return play.apply(this, args) }
    const list = IDBObjectStore.prototype.getAll
    IDBObjectStore.prototype.getAll = function (...args) {
      if (this.name === "packs") throw new Error("Listing downloads must not deserialize audio buffers.")
      return list.apply(this, args)
    }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args)
      if (this.name === "packs" && window.__cancelNextPackCommit) {
        window.__cancelNextPackCommit = false
        Array.from(document.querySelectorAll("button")).find(button => button.textContent === "Cancel download")?.click()
      }
      return result
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) {
        window.__audioStarts++
        if (this.buffer && this.buffer.getChannelData(0).some(value => Math.abs(value) > 0.00001)) window.__nonSilentStarts++
      }
      return start.apply(this, args)
    }
  })
  await context.route("**/*", async route => {
    const url = new URL(route.request().url())
    if (url.origin === "https://media.atmoshaper.com") {
      if (offline) { offlineRequests.push(url.href); return route.abort() }
      return route.continue()
    }
    assert.equal(url.origin, "https://appassets.androidplatform.net")
    if (url.pathname === "/assets/core/seed.html") return route.fulfill({ contentType: "text/html", body: "Local storage upgrade fixture" })
    const filename = path.resolve(core, decodeURIComponent(url.pathname.slice("/assets/core/".length)))
    assert.ok(filename.startsWith(core + path.sep))
    await route.fulfill({ body: await readFile(filename), contentType: mime[path.extname(filename)] ?? "application/octet-stream" })
  })
  const page = await context.newPage()
  const legacy = await context.newPage()
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", value => { if (value.type() === "error") errors.push(value.text()) })
  try {
    // Seed an earlier-version synthetic download, then let the actual product
    // upgrade it. Payloads are retained; metadata listing never reads all blobs.
    await legacy.goto(entry.replace("index.html", "seed.html"))
    await legacy.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("atmoshaper.android.media.v1", 1)
      request.onupgradeneeded = () => request.result.createObjectStore("packs", { keyPath: "id" })
      request.onsuccess = () => {
        const tx = request.result.transaction("packs", "readwrite")
        tx.objectStore("packs").put({ id: "migration-fixture", bytes: 1048576, revision: "legacy-v1", files: [{ data: new ArrayBuffer(1048576) }] })
        // Intentionally retain the v1 connection to reproduce a real blocked
        // upgrade, then close it only after the product reports the failure.
        tx.oncomplete = () => { window.__legacyMediaDatabase = request.result; resolve() }; tx.onabort = () => reject(tx.error)
      }
    }))
    await page.goto(entry)
    await expect(page.getByRole("heading", { name: "Clock", exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Music", exact: true }).click()
    await expect(page.getByText("Downloads could not be loaded. Check device storage.", { exact: true })).toBeVisible()
    await legacy.evaluate(() => window.__legacyMediaDatabase.close())
    await legacy.close()
    const migrated = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("atmoshaper.android.media.v1", 2)
      request.onsuccess = () => {
        const tx = request.result.transaction(["metadata", "packs"], "readwrite")
        const found = tx.objectStore("metadata").get("migration-fixture"); let value
        found.onsuccess = () => { value = found.result; tx.objectStore("metadata").delete("migration-fixture"); tx.objectStore("packs").delete("migration-fixture") }
        tx.oncomplete = () => { request.result.close(); resolve(value) }; tx.onabort = () => reject(tx.error)
      }
    }))
    assert.deepEqual(migrated, { id: "migration-fixture", bytes: 1048576, revision: "legacy-v1" })
    await page.getByRole("button", { name: "Music", exact: true }).click()
    await page.getByLabel("Find a sound").fill("Little Bells")
    await page.evaluate(() => { window.__cancelNextPackCommit = true })
    await page.getByRole("button", { name: "Download Little Bells", exact: true }).click()
    await expect(page.getByText("Download cancelled. Saved packs are unchanged.", { exact: true })).toBeVisible({ timeout: 90000 })
    await page.reload()
    await page.getByLabel("Find a sound").fill("Little Bells")
    await expect(page.getByRole("button", { name: "Play Little Bells", exact: true })).toBeDisabled()
    await page.getByRole("button", { name: "Download Little Bells", exact: true }).click()
    await expect(page.getByText("Little Bells is ready offline.", { exact: true })).toBeVisible({ timeout: 90000 })
    await page.getByRole("button", { name: "Atmosphere sounds", exact: true }).click()
    // Pick the smallest actual published concept so this is real-media evidence,
    // without downloading hundreds of optional source files during acceptance.
    const catalog = JSON.parse(await readFile(path.join(root, "data/atmoshaper/production-audio-catalog.json")))
    const ambient = [...catalog.concepts].sort((a, b) => a.sources.reduce((sum, source) => sum + source.formats.find(format => format.id === "opus").byteSize, 0) - b.sources.reduce((sum, source) => sum + source.formats.find(format => format.id === "opus").byteSize, 0))[0]
    const ambientTitle = offlineAudioCatalog(catalog).find(item => item.id === ambient.id).title
    await page.getByLabel("Find a sound").fill(ambientTitle)
    await page.getByRole("button", { name: `Download ${ambientTitle}`, exact: true }).click()
    await expect(page.getByText(`${ambientTitle} is ready offline.`, { exact: true })).toBeVisible({ timeout: 90000 })
    offline = true; await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole("heading", { name: "Music & Atmosphere", exact: true })).toBeVisible()
    await page.getByLabel("Find a sound").fill("Little Bells")
    await page.getByRole("button", { name: "Play Little Bells", exact: true }).click()
    await expect(page.getByText("Little Bells is playing from this device.", { exact: true })).toBeVisible({ timeout: 60000 })
    await expect.poll(() => page.evaluate(() => window.__nonSilentStarts), { timeout: 45000 }).toBeGreaterThan(0)
    await page.getByRole("button", { name: "Clock", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Clock", exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Music", exact: true }).click()
    await expect(page.getByRole("button", { name: "Stop Little Bells", exact: true })).toBeVisible()
    await page.getByLabel("Little Bells volume", { exact: true }).fill("0.1")
    await page.getByRole("button", { name: "Atmosphere sounds", exact: true }).click()
    await page.getByRole("button", { name: "Stations", exact: true }).click()
    await expect(page.getByLabel("Little Bells volume", { exact: true })).toHaveValue("0.1")
    await page.getByRole("button", { name: "Atmosphere sounds", exact: true }).click()
    await page.getByLabel("Find a sound").fill(ambientTitle)
    await page.getByRole("button", { name: `Play ${ambientTitle}`, exact: true }).click()
    await expect(page.getByText(`${ambientTitle} is playing from this device.`, { exact: true })).toBeVisible({ timeout: 20000 })
    await expect.poll(() => page.evaluate(() => window.__offlineMediaElements.some(audio => audio.src.startsWith("blob:") && audio.readyState >= 2 && audio.currentTime > 0)), { timeout: 15000 }).toBe(true)
    if (evidence) { await mkdir(evidence, { recursive: true }); await page.screenshot({ path: path.join(evidence, "offline-music-phone.png") }) }
    await page.getByRole("button", { name: `Stop ${ambientTitle}`, exact: true }).click()
    await page.evaluate(id => new Promise((resolve, reject) => {
      const request = indexedDB.open("atmoshaper.android.media.v1", 2)
      request.onsuccess = () => {
        const tx = request.result.transaction("packs", "readwrite"), store = tx.objectStore("packs"), get = store.get(id)
        get.onsuccess = () => { const pack = get.result; pack.files[0].data = new ArrayBuffer(pack.files[0].bytes); store.put(pack) }
        tx.oncomplete = () => { request.result.close(); resolve() }; tx.onabort = () => reject(tx.error)
      }
    }), ambient.id)
    await page.getByRole("button", { name: `Play ${ambientTitle}`, exact: true }).click()
    await expect(page.getByText("Download damaged · Remove and download again", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: `Play ${ambientTitle}`, exact: true })).toBeDisabled()
    await page.getByRole("button", { name: "Remove download", exact: true }).click()
    await expect(page.getByRole("button", { name: `Play ${ambientTitle}`, exact: true })).toBeDisabled()
    await page.getByRole("button", { name: "Stop all audio", exact: true }).click()
    await expect(page.getByRole("button", { name: "Stop all audio", exact: true })).toHaveCount(0)
    assert.deepEqual(offlineRequests, [])
    assert.deepEqual(errors, [])
  } catch (error) {
    console.error(JSON.stringify({ errors, url: page.url(), body: await page.locator("body").innerText() }))
    throw error
  } finally { await context.close(); await browser.close() }
})
