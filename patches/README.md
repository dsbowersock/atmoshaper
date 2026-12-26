# Package patches

## `metal-fx` 1.0.4

The installed 1.0.4 distribution can serialize negative SVG mask dimensions
when an attention-ring renderer collapses below twice its inset. The local
patch clamps those inner mask dimensions to zero in both the CommonJS and ESM
bundles so transient zero-size layout cannot create invalid SVG geometry.

The equivalent fix is not present in the installed upstream distribution.
Remove this patch only after upgrading to an upstream release that clamps both
bundles and after the collapsed-ring browser regression passes without the
patch.

## Generative.fm priority pieces 5.2.0

These patches preserve the pinned live scores in both ESM and CommonJS. They
address defects recorded in the original station performance audit.

- Pinwheels copies the octave pool before the two-successor branch pops values.
  Repeated successors previously exhausted the module-level array and generated
  notes without octaves.
- Awash awaits the existing constructor-started Reverb impulse for both
  guitar and ocean drum preparation. Tone 14.9.17 starts the impulse rendering
  asynchronously; the original package could start offline wet rendering
  with no convolver buffer and lose an entire note. The real 11-role pinned
  ESM/CommonJS probe recorded the D#4 guitar at a peak below 1e-17 with
  nonzero source PCM. Await `ready` for that same impulse and retain the
  authored decay, wet mix, tail lengths and random generation. The exact
  actual-source probe is `scripts/music-performance/rank-293-awash-real.mjs`.
- Above the Rain uses the existing pitched prerender utility for the seven
  authored chorus keys. The compatible source media omits F5 and A5, so the
  original direct buffer lookup failed when the middle layer selected them.
- Animalia Chordata prepares the only ordinal selected by the existing
  `Math.round(rng() * 0.5)` expression for `[0, 1)` RNG values. Every source
  recording remains in the media manifest and verified packs. The short
  underwater substitution needs the existing 30-second Reverb response beyond
  the three-second playback offset and a positive recurrence. Recordings at
  or below that offset are placed at three seconds before the unchanged effect,
  then rendered to 12.3 seconds. Longer short recordings retain their timing
  and are rendered to 9.3 seconds; source buffers of at least nine seconds
  retain their original duration. Both short variants preserve the measured
  audible decay without adding gain. The old baseline
  yielded silence; this correction requires its own listening qualification.

- Documentary Films schedules trombone echoes relative to their phrase, as it
  already does for the trumpet. Absolute timestamps previously put later
  echoes in the past on an advancing or reused audio context. Check removal
  with `npm run music:performance:rank-294-regression` on both distributions.

- Pulse-code Modulation keeps an empty chord's intentional rest and next
  chord transition. A melodic branch selects a note only when the current
  chord has an eligible pitch class. Valid choices retain the original
  probabilities, timing and random-number consumption.
- Western Medicine reverses a private copy only for a reversed attack.
  Tone's in-place buffer reversal previously also changed the retained sample
  and could change a still-playing overlapping attack of that sample.
- Stream of Consciousness tracks delayed reverse-piano sources until their
  start callback. Stage cleanup disposes those pending sources rather than
  stopping them prematurely, and cancelled callbacks cannot restart them.

Remove a patch only after confirming the replacement package corrects the defect
and passing its applicable music-performance regression on both distributions.
Use `npm run music:performance:priority-regression` for ranks 1–3 and
`npm run music:performance:rank-292-regression` for the three rank 4–11 fixes.

## Drones II 5.2.0

The pinned score already has a list of playing voices and a retirement routine,
but newly scheduled sources were never added to that list. Both distributions
now track each source until its natural end and drain the list once when the
stage retires. This leaves its existing schedule, sample selection, modulation
and media unchanged. Verify the deterministic installed-package lifecycle test
and `node scripts/music-performance/rank-297-regression.mjs` with real Tone in
both distributions before accepting the patch. Revisit it when upgrading the
package.

## Didgeridoobeats 5.2.0

The recording ordinal selected by the pinned score is independent of the index
of a currently active audio source. The original completion handler removed the
wrong source when those indices differed; the subsequent stage stop could retire
an already ended voice while leaving the surviving voice outside its cleanup
list. The ESM and CommonJS patch uses the existing computed active-source index
for removal and leaves all authored selection, timing and envelope rules intact.
The actual Tone score regression reproduces the original ownership failure and
checks the surviving source is stopped with both distribution formats.

Remove this patch after an upstream correction passes
`npm run music:performance:rank-20-27-regression -- --station didgeridoobeats`.

## Tone.js 14.9.17 native audio worklet

The Android asset build keeps `script-src 'self'`. Tone's FeedbackCombFilter
and BitCrusher processors normally load a Blob URL assembled from the pinned
worklet registry, which the native player CSP rejects. For the Android bundle,
the build registers the pinned processor source in the immutable local
asset `native-tone-worklet.js` and records its bytes in the existing bundle
proof. The ESM patch accepts only the native build's exact compile-time asset
URL; other builds use Tone's original Blob path. The Android player permits
only the new exact local script alongside its existing bundled scripts.

Verify the packaged processor waveform and source-only Freeverb station in
`tests/native-website-browser.test.mjs`, and the actual native connected and
saved paths, before accepting this compatibility correction. Revisit the patch
when upgrading Tone or changing the worklet registry.

## standardized-audio-context 25.3.77 native worklet wrapper

The packaged browser proof showed that giving Tone the fixed same-origin path
alone still fails: the pinned standardized-audio-context factory fetches the
module, wraps it in code for cross-browser compatibility, then creates another
Blob URL. The native-only factory branch accepts just the compiled fixed
Tone asset, registers it directly in the underlying AudioWorklet and preserves
the existing backup offline context for real-time contexts. Its original
ongoing/resolved request deduplication is also retained. The generated registry
pre-applies the existing Chromium empty-input-channel normalization and includes
a fixed private verification sentinel, constructed after registration to detect
an invalid module. The build verifies the two original processor names and
that they do not post or transfer process buffers. Unsupported native worklets
fail closed. Web and all other module URLs still use the original wrapper path.

`tests/native-tone-worklet-registration.test.mjs` exercises the pinned factory
and generated wrapper's behavior. The real packaged browser and installed
native tests remain the runtime evidence.
