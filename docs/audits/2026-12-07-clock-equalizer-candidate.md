# Equalizer rendering candidate

Issue [#248](https://github.com/dsbowersock/atmoshaper/issues/248) belongs to [Clock background performance #247](https://github.com/dsbowersock/atmoshaper/issues/247). Equalizer is saved as `massage-lab-aurora-bars`. The website Clock, Chimer, and Music use the same renderer.

The desktop result supports a physical trial. The Canvas candidate removed ongoing layout work and improved callback cadence at 80 bars with 18 px blur. It increased measured main-thread task time, including at 24 bars with blur disabled, and slightly softened the default bar edges at high device pixel ratio. The candidate requires an explicit development-only `equalizerCanvas=1` query parameter. Use `/dev/clock` for the current renderer and `/dev/clock?equalizerCanvas=1` for the candidate in a local development build. The development Clock uses synthetic access and separate local settings. The production fixture rendered the current CSS bars with the query present.

## Rendering comparison

The current renderer writes each bar's percentage height on every animation callback. CSS transitions each bar over 120 ms and applies the gradient, shadows, optional blur, and opacity per bar. The candidate uses a single Canvas at CSS-pixel resolution and draws cached bar images at continuously interpolated heights. It keeps the source wave and Music lift functions, the existing settings, and the same CSS background and vignette. The tile cache uses a nominal 24 MiB pixel budget. Generated tiles use no fetched asset or new package. Canvas support is checked before the development switch takes effect.

A local headless Chromium 159 renderer fixture ran at 846 × 412 CSS pixels and 3.5 device pixel ratio. Each sample ran for seven seconds with no screenshots or recording during measurement. Layout counts and cumulative main-thread task time are from Chrome DevTools Protocol performance counters. The frame intervals are animation callback gaps.

| Configuration | Current median / p95 / longest | Candidate median / p95 / longest | Current / candidate layouts | Current / candidate task time |
| --- | --- | --- | ---: | ---: |
| 24 bars, 0 px blur | 16.7 / 16.7 / 16.8 ms | 16.7 / 16.8 / 16.8 ms | 422 / 1 | 1.13 / 3.05 s |
| 80 bars, 18 px blur | 33.3 / 33.4 / 49.9 ms | 16.7 / 16.7 / 16.8 ms | 236 / 1 | 0.94 / 4.18 s |

The first sampled callback after navigation arrived at 122 / 131 ms for current and candidate defaults, and 132 / 127 ms at maximum settings in the final run. An earlier maximum-settings candidate sample started at 219 ms. Browser startup and short sample variance limit that comparison. Measure the first visible frame during actual Clock selection and use the presentation timeline to judge sustained motion on each physical device.

A separate 25-second run used the actual Clock development UI in browser fullscreen at 80 bars and 18 px blur, after a two-second fullscreen settle. Candidate callback p95 improved from 66.7 to 16.8 ms, while the longest callback gap remained 83.3 ms. The current renderer's longest gap was 100.1 ms. Layout count dropped from 577 to 1, and cumulative main-thread task time increased from 7.83 to 18.69 s. The first renderer output marker appeared at 810 ms for current and 915 ms for candidate after navigation. This development-build measurement includes route and bundle startup. The output marker is a browser-script observation before presentation.

## Visual and settings checks

- Fixed-motion-phase screenshots used identical dimensions and settings. Mean absolute sRGB error per channel was 2.37 / 255 at defaults, 2.32 / 255 for 80 bars and 18 px blur, and 1.45 / 255 for a custom transparent gradient in the Music state. At defaults 3.74% of pixels differed by more than 24 in at least one channel, concentrated near sharp bar edges. The 80-bar and Music samples had no pixels over that threshold. Approve the appearance in motion on physical displays before enabling the candidate.
- In the actual Clock development UI, the controls showed 24 bars and 0 px blur, then rendered 80 bars with 18 px blur after keyboard input. Apply saved the values and they reloaded into the Clock and Visual panel. The browser entered fullscreen with the candidate still mounted.
- The renderer fixture exercised Music's active mode with identical custom colors and audio levels before and after, and confirmed that lowering the audio level changed the candidate frame. The existing shared Music integration tests also passed. Physical playback and extended motion remain part of acceptance.
- `npm run test:clock-entrypoints` passed 243 checks, `npm run test:offline-core-regression` passed 116, and TypeScript and focused ESLint passed.

## Physical acceptance

The owner’s original web Clock baseline on the Note 8 presented a median frame gap of 183.7 ms and a p95 of 200.4 ms. [Parent baseline and device conditions](../superpowers/plans/2026-12-06-clock-background-performance.md#verification-checkpoint)

A matched follow-up compared the current renderer and Canvas in the actual development Clock UI on a Galaxy Note 8 running Android 9 and Chrome 119. Each presentation trace ran for 6.5 seconds after fullscreen landscape settled at 846 × 412 CSS pixels and 3.5 device pixel ratio. The phone was on USB power with Battery Saver off. Battery temperature was 30.6 °C after testing.

| Configuration | Presented frame gaps | Median / p95 / longest |
| --- | ---: | ---: |
| Current, 24 bars and 0 px blur | 34 | 200.35 / 217.19 / 220.00 ms |
| Canvas, 24 bars and 0 px blur | 295 | 16.70 / 33.40 / 250.71 ms |
| Current, 80 bars and 18 px blur | 8 | 868.11 / 951.58 / 951.58 ms |
| Canvas, 80 bars and 18 px blur | 279 | 16.71 / 33.43 / 267.25 ms |

Each Canvas trace included six gaps over 40 ms. The observed gaps support extended physical testing at both workloads. Keep the development gate pending sustained smoothness, physical startup and matched-phase appearance checks, and comparable startup and presentation evidence from a newer reference device.

### Note 8 warmed demanding trial

The same Android 9 and Chrome 119 phone ran the development Canvas candidate continuously in 846 × 412 CSS-pixel landscape fullscreen for eight minutes with 80 bars and 18 px blur. The test held the Clock awake and confirmed its visible fullscreen renderer every 15 seconds. The baseline for comparison is the earlier short demanding presentation trace in this audit. Battery temperature read 33.4 °C before and 31.8 °C after with USB power attached. Each warmed trace sampled about 6.5 seconds of presentation.

| Sampling point | Presentation gaps | Median (ms) | p95 (ms) | Longest (ms) | Gaps over 40 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| After 90 seconds | 310 | 16.71 | 16.74 | 250.57 | 6 |
| After eight minutes | 309 | 16.71 | 16.73 | 250.59 | 6 |

Cadence stayed similar between the two sampled windows. Intermittent stalls persisted. The candidate remains development-only pending longer observation, matched physical fidelity, and a newer reference. The temporary tab and port were removed and the original Clock was reactivated.

### Twenty-minute demanding trial on both Samsung phones

A loopback optimization build activated the existing development-only Canvas
Equalizer for the demanding 80-bar, 18-pixel blur profile. Each handset held
the visible landscape Clock for at least 20 minutes. A separate 6.5-second
browser presentation trace followed the hold. The Galaxy Note 8 and S22
Ultra were tested at their active 60 Hz display modes.

| Phone | Original short sample, presentations/s | Canvas after 20 minutes, presentations/s | Warm median / p95 / longest |
| --- | ---: | ---: | ---: |
| Galaxy Note 8 | 2.22 | 59.88 | 16.70 / 16.73 / 18.63 ms |
| Galaxy S22 Ultra | 4.18 | 60.00 | 16.67 / 16.67 / 16.68 ms |

The S22 Ultra matched-phase Android screenshots had mean absolute channel
differences of 1.73/255 at defaults and 2.81/255 at 80 bars and 18 pixels of
blur. The comparison used the static phase with reduced motion. At defaults
the bar edges were slightly softer in the Canvas sample. In-motion visual
approval and installed-host evidence remain open. The ordinary Clock still
uses the CSS renderer. The original Note 8 browser Clock was restored.

## Clock integration candidate

Matched animated replay on the Note 8 and S22 Ultra used six timestamps per
profile. Across both phones the largest bar-height difference was 0.00109
percentage points. The 22 uncontaminated screenshot pairs had worst mean
absolute channel errors of 1.62–2.28 / 255 at defaults and 2.27–3.66 / 255
at 80 bars and 18 px blur. Default differences were concentrated around
sharp edges. These comparisons describe sampled frames at matching phases.

A separate signed, isolated Compose Clock APK exercised the packaged WebView
in portrait fullscreen at default settings. Short presentation samples
improved from 6.84 to 59.51/s on the Note 8 and from 27.89 to 58.52/s on the
S22 Ultra. The Note 8 p95 fell from 154.15 to 21.08 ms. The probes checked the
visible effect and startup deadline before removing the fixture. Native
fullscreen evidence at demanding settings and sustained installed Clock use
remain open, as do physical startup cost and CPU/GPU memory measurements.

The local renderer now accepts an explicit Clock opt-in after the host resolves
access. It uses the existing palette, bar count, speed, gap, blur and height
inputs. Existing ownership and settings records use the same identity and
fields. The Canvas displays after a successful frame. Initialization denial,
failed draws and context loss leave the authored DOM bars available. Clock's
paused WebView can render a stationary frame without an animation loop. The
normal Music visualizer and Chimer paths continue to use the authored bars.

An isolated production-mode Chromium component fixture verified moving pixels
at 24 bars and 0 px, output at 80 bars and 18 px, explicit pause, resize,
zero-size recovery, unmount, context loss, denied 2D context, passive bars and
response to Music audio level. This component fixture exercises the renderer
selection input. Signed access, saved controls and fullscreen still require
verification on the exact integrated Clock build.
