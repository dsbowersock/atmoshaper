import { chromium } from 'playwright'
import { createRequire } from 'node:module'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { webpack } = require('next/dist/compiled/webpack/webpack')

/** Use the native app's bundled webpack and pinned Tone ESM alias. The
 * synthetic document and every asset are serviced exclusively by test routes. */
export async function withToneFixture(entry, run) {
  const output = await mkdtemp(join(tmpdir(), 'atmo-tone-fixture-'))
  let browser
  try {
    const compiler = webpack({
      mode: 'development', target: 'web', devtool: false,
      entry: fileURLToPath(entry), output: { path: output, filename: 'fixture.js' },
      optimization: { minimize: false },
      resolve: { alias: {
        'tone$': require.resolve('tone/build/esm/index.js'),
        'regenerator-runtime/runtime.js$': fileURLToPath(new URL('../../lib/atmosphere/regenerator-runtime-shim.js', import.meta.url)),
      } },
      module: { rules: [{ test: /\.m?js$/, resolve: { fullySpecified: false } }] },
    })
    await new Promise((resolve, reject) => {
      compiler.run((error, stats) => compiler.close(() => {
        if (error || stats?.hasErrors()) reject(error ?? new Error(stats.toString({ all: false, errors: true })))
        else resolve()
      }))
    })
    const body = await readFile(join(output, 'fixture.js'))
    browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
    const origin = 'http://127.0.0.1:3044'
    await run(browser, async (routeAsset) => {
      const page = await browser.newPage({ serviceWorkers: 'block' })
      await page.route('**/*', async route => {
        const url = route.request().url()
        if (url === origin + '/fixture.js') return route.fulfill({ contentType: 'text/javascript', body })
        if (url === origin + '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script src="/fixture.js"></script>' })
        if (url.startsWith(origin + '/') && routeAsset) return routeAsset(route, origin)
        return route.abort()
      })
      await page.goto(origin + '/')
      return page
    })
  } finally {
    await browser?.close()
    await rm(output, { recursive: true, force: true })
  }
}
