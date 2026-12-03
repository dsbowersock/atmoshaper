import path from "node:path"
import { createRequire } from "node:module"
import { test } from "node:test"
import { chromium, expect } from "@playwright/test"

const require = createRequire(import.meta.url)
const root = path.resolve(import.meta.dirname, "..")

test("service category picker filters, selects by keyboard, and preserves explicit save choices", { timeout: 60_000 }, async () => {
  const { webpack } = require("next/dist/compiled/webpack/webpack")
  const compiler = webpack({
    mode: "development",
    target: "web",
    devtool: false,
    entry: path.join(root, "tests/fixtures/service-category-picker-harness.tsx"),
    output: { path: path.join(root, "test-results/service-category-fixture"), filename: "fixture.js" },
    resolve: { alias: { "@": root }, extensions: [".tsx", ".ts", ".js", ".mjs"] },
    module: { rules: [{ test: /\.tsx?$/, use: path.join(root, "tests/helpers/secondary-display-browser-loader.cjs") }] },
    plugins: [{ apply(owner) { owner.hooks.shouldEmit.tap("InMemoryCategoryFixture", () => false) } }],
  })
  const bundle = await new Promise((resolve, reject) => compiler.run((error, stats) => {
    const failure = error ?? (stats.hasErrors() ? new Error(stats.toString({ all: false, errors: true })) : null)
    const source = !failure && stats.compilation.getAsset("fixture.js").source.source()
    compiler.close(closeError => failure || closeError ? reject(failure || closeError) : resolve(source))
  }))

  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? chromium.executablePath(),
    args: ["--disable-background-networking", "--disable-component-update", "--disable-sync", "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>"],
  })
  try {
    const page = await browser.newPage({ serviceWorkers: "block" })
    const origin = "http://127.0.0.1:43934"
    await page.route("**/*", route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || route.request().method() !== "GET") return route.abort()
      if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle })
      if (url.pathname === "/") return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><div id='root'></div><script src='/fixture.js'></script>",
      })
      return route.abort()
    })

    await page.goto(origin)
    const search = page.getByRole("searchbox", { name: "Category (optional)" })
    const save = page.getByRole("button", { name: "Save service" })
    const submitted = page.getByLabel("Submitted category")
    await expect(page.getByText("Wellness", { exact: true })).toBeVisible()
    await search.fill("  RESTOR  ")
    await expect(page.getByRole("list", { name: "Category suggestions" }).getByRole("button")).toHaveCount(1)
    await search.press("Tab")
    await expect(page.getByRole("button", { name: "Massage / Restorative" })).toBeFocused()
    await page.keyboard.press("Enter")
    await save.click()
    await expect(submitted).toHaveText(JSON.stringify({ kind: "select", id: "restorative" }))

    await search.fill("  Deep work ")
    await page.getByRole("button", { name: "Create “Deep work” under Massage" }).click()
    await save.click()
    await expect(submitted).toHaveText(JSON.stringify({ kind: "create", name: "Deep work", parentId: "massage" }))

    await page.getByRole("button", { name: "Clear category" }).click()
    await save.click()
    await expect(submitted).toHaveText(JSON.stringify({ kind: "clear" }))
  } finally {
    await browser.close()
  }
})
