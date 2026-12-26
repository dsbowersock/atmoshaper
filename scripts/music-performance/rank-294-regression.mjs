import assert from 'node:assert/strict'
import { withToneFixture } from './tone-fixture.mjs'

// The pinned RNG .5 emits two notes per phrase, every 31 seconds.
const expectedPhrase = octave => [0, 31, 62, 93].flatMap(elapsed => [
  { note: `D${octave}`, elapsed }, { note: `D#${octave}`, elapsed },
])
const phraseTrace = attacks => attacks.map(({ note, elapsed }) => ({ note, elapsed }))

await withToneFixture(new URL('./rank-294-regression-page.js', import.meta.url), async (_browser, newPage) => {
  const failures = []
  for (const distribution of ['esm', 'cjs']) {
    for (const initialClock of [0, 90]) {
      const page = await newPage()
      try {
        const attacks = await page.evaluate(options => window.documentaryTiming(options), { distribution, initialClock })
        const trombone = attacks.filter(attack => attack.note.endsWith('1'))
        const trumpet = attacks.filter(attack => /[23]$/.test(attack.note))
        console.log(JSON.stringify({ distribution, initialClock, trombone, trumpet }))
        assert.deepEqual(phraseTrace(trombone), expectedPhrase(1), 'Trombone phrase notes or recurrence changed')
        assert.deepEqual(phraseTrace(trumpet), expectedPhrase(3), 'Trumpet phrase notes or recurrence changed')
        // At RNG .5 the pinned delay is 22.5 seconds, the trombone phrase
        // spacing is 10 seconds and the initial attack includes +1 second.
        if (!trombone.every((attack, index) => attack.relativeTime === 23.5 + (index % 2) * 10)) failures.push(`${distribution} @ ${initialClock}s`)
        assert.ok(trumpet.every((attack, index) => attack.relativeTime === 1 + (index % 2) * 10), 'Trumpet phrase timing changed')
      } finally { await page.close() }
    }
  }
  assert.deepEqual(failures, [], 'Trombone echoes must be relative to every phrase, including reused context')
})
