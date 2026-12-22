import { chromium } from 'playwright'
import webpack from 'webpack'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const output = await mkdtemp(join(tmpdir(), 'atmo-priority-regression-'))
let browser
try {
  const compiler = webpack({
    mode: 'development', target: 'web', devtool: false,
    entry: fileURLToPath(new URL('./priority-regression-page.js', import.meta.url)),
    output: { path: output, filename: 'regression.js' },
    optimization: { minimize: false },
    resolve: { alias: { tone: 'tone/build/esm/index.js' } },
    module: { rules: [{ test: /\.m?js$/, resolve: { fullySpecified: false } }] },
  })
  await new Promise((resolve, reject) => {
    compiler.run((error, stats) => compiler.close(() => {
      if (error || stats?.hasErrors()) reject(error ?? new Error(stats.toString({ all: false, errors: true })))
      else resolve()
    }))
  })
  const body = await readFile(join(output, 'regression.js'))
  browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
  for (const distribution of ['esm', 'cjs']) {
    const page = await browser.newPage()
    try {
      await page.route('http://127.0.0.1:3044/**', route => route.fulfill(
        route.request().url().endsWith('.js') ? { contentType: 'text/javascript', body } :
          { contentType: 'text/html', body: '<!doctype html><script src="/regression.js"></script>' },
      ))
      await page.goto('http://127.0.0.1:3044/')
      const result = await page.evaluate(distribution => window.pinwheelsRegression(distribution), distribution)
      assert.ok(result.noteCount >= 800)
      assert.ok(result.elapsed > 1800, 'successor branches must span at least a 30-minute session')
      assert.ok(result.octaves.length >= 2)
      console.log(JSON.stringify({ distribution, station: 'pinwheels', ...result }))
      const aboveRain = await page.evaluate(distribution => window.aboveRainRegression(distribution), distribution)
      assert.deepEqual(aboveRain.keys, ['A5', 'C5', 'C6', 'D5', 'E5', 'F5', 'G5'])
      assert.ok(aboveRain.durations.F5 < 2 && aboveRain.durations.A5 < 2)
      console.log(JSON.stringify({ distribution, station: 'above-the-rain', ...aboveRain }))
      const animalia = await page.evaluate(distribution => window.animaliaRegression(distribution), distribution)
      console.log(JSON.stringify({ distribution, station: 'animalia-chordata', ...animalia }))
      assert.equal(animalia.starts.filter(row => row.offset === 3).length, 6)
      assert.ok(animalia.delays.every(delay => delay > 0))
    } finally { await page.close() }
  }
} finally {
  await browser?.close()
  await rm(output, { recursive: true, force: true })
}
