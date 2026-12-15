# Clock WebGL background audit, first half

[Issue #253](https://github.com/dsbowersock/atmoshaper/issues/253) covers WebGL entries 1–23 in enabled Clock registry order, from Endless Perspective through Polar Aurora. [Issue #254](https://github.com/dsbowersock/atmoshaper/issues/254) starts at entry 24, Charged Foam (`massage-lab-plasma`), and ends at entry 46, Pale Blue Dot (`massage-lab-3d-globe`). The [catalog baseline](2026-12-06-clock-background-baseline.md) and [packaged delivery audit](2026-12-07-clock-catalog-delivery.md) carry the full split.

Prismatic, Arc Currant and Polar Aurora have the clearest repeated leads for physical traces. Ferrofluid, Lightfall and Fluid Infusion are the next group. Retain the current renderers while confirming actual presentation and investigating those leads. This audit records measurement and follow-up without adopting a quality trade-off.

## Individual renderer decisions

Every assigned renderer uses WebGL 1 and ships its own effect code. Each runs a single full-screen triangle or quad per draw, except Tidal Glass's indexed mesh and Fluid Infusion's multi-pass solver. The original external rendering frameworks are absent from these implementations. Ember Iris and Nomad generate textures locally, and Fluid Infusion allocates render-target textures and a generated palette. Each entry produced a short Note 8 screen at defaults.

The local settings are direct inputs to the real renderer components. Pointer sweeps exercise opt-in paths where supported, and the Nomad case includes clicks. Higher slider values sometimes change only uniforms and visual detail. They do not necessarily increase operations per pixel.

| # | Background and stable ID | Current rendering and representative demanding settings | Disposition |
| ---: | --- | --- | --- |
| 1 | **Endless Perspective** `massage-lab-retro-grid` | One ray/plane intersection shader with derivative anti-aliasing and grid detail fades, over a CSS background. Requires `OES_standard_derivatives`. Angle 78°, cell size 12 px and opacity 1. [Source](../../components/backgrounds/effects/massage-lab-retro-grid-background.tsx) | **Retain.** Default isolated and desktop callbacks were regular. Check distant fine-line stability and the derivative fallback during resize and device rotation. |
| 2 | **Tidal Glass** `massage-lab-wave-current` | Static vertex and index buffers carry the displaced 128-segment wave mesh. Vertices evaluate the moving field and fragments shade the palette. X/Y speeds 0.09 and amplitude 64. [Source](../../components/backgrounds/effects/massage-lab-wave-current-background.tsx) | **Retain.** Isolated callbacks were regular. Profile geometry and canvas backing separately if the full Clock tail repeats. Mesh changes can alter the crest silhouette. |
| 3 | **Electric Glow** `massage-lab-electric-mist` | Procedural fractal noise distorts and shades one fullscreen layer. Detail 4, distortion 8 and brightness 95. [Source](../../components/backgrounds/effects/massage-lab-electric-mist-background.tsx) | **Retain.** No repeatable baseline scheduling issue. Compare custom noise detail and motion on the installed WebView before a resolution experiment. |
| 4 | **Celestial Breath** `massage-lab-astral-flow` | One fragment program with layered noise and animated domain flow. Speed 3, flow min 8 and max 12. [Source](../../components/backgrounds/effects/massage-lab-astral-flow-background.tsx) | **Retain pending full Clock repeat.** The isolated phone and desktop were regular. Use a matched static control to investigate the full Clock tail. |
| 5 | **Clouded Cosmos** `massage-lab-deep-space-nebula` | Procedural cloud layers use six-octave noise in a single pass. Speed 5 and highlight input `#eaa0cc`. [Source](../../components/backgrounds/effects/massage-lab-deep-space-nebula-background.tsx) | **Retain.** The observed desktop tail and full Clock tail warrant a check through several cloud phases. Keep cloud detail and drift speed in any comparison. |
| 6 | **Connective Pulse** `massage-lab-grid-bloom` | Grid evaluation uses simplex noise for distortion, per-cell glow and final alpha. Grid scale 32, rotation speed 3 and distortion 0.5. [Source](../../components/backgrounds/effects/massage-lab-grid-bloom-background.tsx) | **Retain.** Grid scale changes visible density with the same pass count. Check finer lines during movement at high display scale and in portrait. |
| 7 | **Reflective Currents** `massage-lab-chrome-flow` | Domain-warped simplex noise and neighboring samples produce gradient lighting in a single pass. Speed 2 and time scale 1. [Source](../../components/backgrounds/effects/massage-lab-chrome-flow-background.tsx) | **Retain pending full Clock repeat.** The isolated Note 8 and desktop were regular. Check whether the full Clock tail persists at default and whether shader activity or Clock composition explains it. |
| 8 | **Fluid Filament** `massage-lab-ferrofluid` | Layered procedural noise forms the fluid surface, rim, shimmer and glow in one pass. Scale 4, turbulence 2, fluidity 0.4, shimmer 4 and glow 5. [Source](../../components/backgrounds/effects/massage-lab-ferrofluid-background.tsx) | **Physical trace lead.** Full Clock median reached 33.4 ms and the local high-DPR screen showed gaps at both settings. Evaluate equivalent noise reuse and require matching rim shape, shimmer, and contrast. |
| 9 | **Lightfall** `massage-lab-lightfall` | Two bounded streak loops and background glow inside one fragment pass, with optional cursor glow. Streak count 16, density 2, glow 3 and cursor interaction. [Source](../../components/backgrounds/effects/massage-lab-lightfall-background.tsx) | **Physical trace lead.** Full Clock median reached 33.4 ms, and the software screen worsened with demanding controls. Separate streak budgets from cursor glow. Any early-outs need to preserve streak and falloff tails. |
| 10 | **Fluid Infusion** `massage-lab-liquid-ether` | Advection, force, optional viscous solve, divergence, Poisson pressure solve, pressure correction and color mapping. Seven render-target textures are allocated. Needs a supported renderable float or half-float format. Use resolution 0.7, viscosity 65, 48 viscosity and 48 pressure iterations, BFECC and pointer forces. [Source](../../components/backgrounds/effects/massage-lab-liquid-ether-background.tsx) | **Physical trace and engine-support lead.** The full Clock median reached 33.4 ms. Check target format, filter, resolution and solver iterations on the Android WebView. Compare flow timing and interaction before changing simulation quality or rate. |
| 11 | **Prismatic** `massage-lab-prism` | Up to 100 signed-distance raymarch steps per fragment, followed by bloom, noise and hue conversion in the same draw. Hover rotation, glow and bloom 3, noise 1, hover strength 4 and time scale 2. [Source](../../components/backgrounds/effects/massage-lab-prism-background.tsx) | **Priority physical trace.** Isolated, full Clock and historical desktop defaults all showed long gaps. Investigate invariant work and backing cost. Fewer samples or lower render resolution can affect shape, highlights, noise and hover feedback. |
| 12 | **Shadows** `massage-lab-dark-veil` | One CPPN shader produces the pattern, then warp, noise and scanlines color the same pass. Resolution 1, warp 2, noise and scanline intensity 1. [Source](../../components/backgrounds/effects/massage-lab-dark-veil-background.tsx) | **Retain pending full Clock repeat.** Full Clock p95 differed from both historical defaults. Test the existing resolution slider independently before attributing gaps to the CPPN. |
| 13 | **Monolight** `massage-lab-light-pillar` | Quality selects raymarch steps (24/40/80), wave iterations, precision, backing scale and cadence. Requested high quality (mobile user agents already select low), pointer interaction, intensity 3, pillar width 8 and glow 0.03. [Source](../../components/backgrounds/effects/massage-lab-light-pillar-background.tsx) | **Device-dependent lead.** Note 8 defaults were regular in isolation; historical desktop offline was slower. Record effective quality and exercise each supported selection on the actual engines before attributing an apparent improvement to a shader change. |
| 14 | **Silk** `massage-lab-silk` | One continuous procedural pattern combines transformed bands, trigonometry and grain. Speed 2, scale 2, noise 2 and rotation 1. [Source](../../components/backgrounds/effects/massage-lab-silk-background.tsx) | **Retain pending full Clock repeat.** Isolated and historical desktop screens were regular. Check a matched static control and grain at different backings if the full Clock tail repeats. |
| 15 | **Arc Currant** `massage-lab-floating-lines` | Three enabled wave groups can each shade up to 32 lines per fragment, with per-line highlight, pointer bend and parallax. Enable all three groups at 20 lines each, pointer bend and parallax. [Source](../../components/backgrounds/effects/massage-lab-floating-lines-background.tsx) | **Priority physical trace.** Long gaps repeated across the two phone screens and desktop offline. Isolate line count and fill cost. Candidate bounds or shader variants must preserve line glow, additive overlap, mouse falloff and blending. |
| 16 | **Lateral Rays** `massage-lab-side-rays` | One analytic pass combines two moving ray fields. Intensity 2, spread 2, speed 2 and tilt 25. [Source](../../components/backgrounds/effects/massage-lab-side-rays-background.tsx) | **Retain pending full Clock repeat.** Isolated defaults were regular. Compare corners and customer-selected tilt and blend while measuring the combined Clock surface. |
| 17 | **Cascading Rays** `massage-lab-light-rays` | One analytic fragment pass accumulates two ray sources, with optional noise, distortion and cursor following. Enable follow and pulse, noise 0.5, distortion 1 and speed 2. [Source](../../components/backgrounds/effects/massage-lab-light-rays-background.tsx) | **Retain.** Full Clock p95 was 50.1 ms with regular isolated defaults. Compare noise enabled and disabled and test pointer activity during Clock control interaction. |
| 18 | **Nomad** `massage-lab-pixel-blast` | The shader uses five-octave noise, shape masking, click ripples, and an optional Canvas 2D touch texture for liquid warp. Requires the derivative extension to initialize. Enable liquid and ripples, triangle shapes, noise 0.6, density 2 and jitter 0.8. [Source](../../components/backgrounds/effects/massage-lab-pixel-blast-background.tsx) | **Retain pending interaction trace.** Defaults were regular in isolation. Test concurrent liquid upload, clicks, and Clock navigation on device and check the visible fallback when WebGL initialization fails. |
| 19 | **Prismatic Ribbons** `massage-lab-color-bends` | Iterative coordinate warp and a bounded band loop mix up to eight custom colors in one pass. Eight colors, five iterations, warp 3, noise 1 and mouse influence 3. [Source](../../components/backgrounds/effects/massage-lab-color-bends-background.tsx) | **Trace demanding settings if they reproduce.** Default isolated runs were regular. Compare source RGB with eight colors and maximum warps before evaluating a shader variant. |
| 20 | **Ember Iris** `massage-lab-evil-eye` | Startup generates one seeded multioctave noise texture. One fragment pass samples it three times to animate flame and iris. Intensity 3, noise scale 4, flame speed 3 and pupil follow 2 with interaction. [Source](../../components/backgrounds/effects/massage-lab-evil-eye-background.tsx) | **Retain.** Check cold texture generation separately from ongoing texture samples. Any reuse needs to preserve deterministic texture and release resources when the host changes. |
| 21 | **Filament Waves** `massage-lab-line-waves` | Analytic periodic patterns produce two warped sets of lines in one draw. Inner and outer counts 96, warp 3 and mouse influence 4. [Source](../../components/backgrounds/effects/massage-lab-line-waves-background.tsx) | **Retain.** Counts adjust pattern frequency without per-line geometry. Check dense line aliasing, warp and input response in portrait during extended use. |
| 22 | **Deep Search** `massage-lab-radar` | Analytic rings and spokes plus a moving sweep, lobes and optional offset in one pass. Forty rings and spokes, 12 lobes, sweep speed 4 and mouse offset. [Source](../../components/backgrounds/effects/massage-lab-radar-background.tsx) | **Retain pending full Clock repeat.** The historical isolated and desktop defaults were regular. Confirm high-frequency details and the sweep’s intended speed before any change. |
| 23 | **Polar Aurora** `massage-lab-soft-aurora` | A fullscreen pass evaluates two aurora layers, each using three octaves of 3D gradient noise with eight corner samples per octave. Scale 4, brightness 3, octave decay 1, band spread 4 and mouse shift. [Source](../../components/backgrounds/effects/massage-lab-soft-aurora-background.tsx) | **Priority physical trace.** The full Clock median reached 50.1 ms, and both historical screens ranked it above the control. Test equivalent gradient evaluation and require matching noise, temporal movement and color at the same phase. |

## Physical and historical browser screens

The December 6 isolated preview ran on a Galaxy Note 8 with Android 9, Chrome 119 and a 60 Hz display at 846 × 412 CSS pixels, device pixel ratio 3.5, fullscreen landscape. The comparison desktop used fresh headless Chromium instances and the synthetic offline Focus Clock at 390 × 844 CSS pixels. The [December 7 full Clock sweep](2026-12-07-note8-clock-catalog.md) used the development Clock at `3b35ab98`, a previously selected ID, a navigation per effect, programmatic fullscreen entry after the background host was ready, and about 2.2 seconds of sampling. Its readiness measure includes page navigation and the Clock shell. It cannot isolate renderer startup, cold web transfer, or first visible moving frame. All 23 reached host readiness and returned fullscreen samples.

The gaps are between animation callbacks. The short windows and occasional same-scale stalls in Solid Color limit comparisons. Solid Color was 16.7 ms at p95 with a maximum of 250.6 ms in the full Clock. A maximum alone provides little guidance about effect cost. Arc Currant, Prismatic and Polar Aurora still stood out by their full Clock medians, their isolated phone tails, and their relative positions in the historical desktop screen.

| # | Note 8 isolated p50 / p95 (ms) | Historical offline desktop p95 (ms) | Note 8 full Clock readiness (ms) | Full Clock callback count | Full Clock p50 / p95 / max (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 16.7 / 16.7 | 16.7 | 5,246 | 93 | 16.7 / 33.4 / 217.1 |
| 2 | 16.7 / 16.7 | 16.8 | 5,482 | 82 | 16.7 / 50.1 / 217.1 |
| 3 | 16.7 / 16.7 | 16.8 | 5,402 | 90 | 16.7 / 33.4 / 200.5 |
| 4 | 16.7 / 16.7 | 16.7 | 5,182 | 72 | 16.7 / 150.4 / 200.5 |
| 5 | 16.7 / 16.7 | 33.3 | 5,442 | 80 | 16.7 / 33.4 / 250.5 |
| 6 | 16.7 / 16.7 | 16.7 | 5,306 | 83 | 16.7 / 66.8 / 233.8 |
| 7 | 16.7 / 16.7 | 16.8 | 5,414 | 69 | 16.7 / 167.1 / 283.9 |
| 8 | 16.7 / 33.4 | 16.7 | 5,370 | 61 | 33.4 / 83.5 / 200.4 |
| 9 | 16.7 / 33.4 | 16.7 | 5,307 | 58 | 33.4 / 167.0 / 200.4 |
| 10 | 16.7 / 33.4 | 16.7 | 6,094 | 67 | 33.4 / 66.8 / 200.5 |
| 11 | 33.4 / 84.0 | 50.1 | 5,603 | 35 | 50.1 / 183.8 / 217.2 |
| 12 | 16.7 / 16.7 | 16.8 | 5,474 | 75 | 16.7 / 200.4 / 267.2 |
| 13 | 16.7 / 16.7 | 116.7 | 6,167 | 87 | 16.7 / 33.4 / 267.2 |
| 14 | 16.7 / 16.7 | 16.7 | 5,981 | 72 | 16.7 / 150.3 / 233.8 |
| 15 | 33.4 / 66.8 | 316.7 | 5,355 | 43 | 33.4 / 167.0 / 217.1 |
| 16 | 16.7 / 16.7 | 16.7 | 5,650 | 75 | 16.7 / 150.3 / 250.5 |
| 17 | 16.7 / 16.7 | 16.7 | 5,329 | 68 | 16.7 / 50.1 / 217.2 |
| 18 | 16.7 / 16.7 | 16.7 | 5,312 | 73 | 16.7 / 167.0 / 217.1 |
| 19 | 16.7 / 16.7 | 16.7 | 5,268 | 72 | 16.7 / 183.7 / 200.4 |
| 20 | 16.7 / 16.7 | 16.7 | 5,474 | 86 | 16.7 / 50.1 / 218.1 |
| 21 | 16.7 / 16.7 | 16.7 | 5,305 | 82 | 16.7 / 50.1 / 200.5 |
| 22 | 16.7 / 16.7 | 16.7 | 5,471 | 74 | 16.7 / 150.3 / 233.9 |
| 23 | 33.4 / 50.1 | 33.4 | 5,297 | 42 | 50.1 / 183.3 / 200.5 |

## Local landscape default and demanding screen

Headless Chromium 148.0.7778.96 ran with ANGLE SwiftShader on an Intel Core i5-14500 desktop. The standalone fixture loaded the actual renderer modules from `ce9bb319` in a shared local bundle, with a fresh browser context per case. The landscape viewport matched the Note 8 at 846 × 412 CSS pixels and DPR 3.5. This fixture used the desktop user agent. It sampled callback gaps beginning around 400 ms after the first draw submission, for at least 1.3 seconds. Very slow scenes crossed that window with as few as two gaps, so their p95 should be read alongside the count.

First draw measures elapsed navigation time to the renderer’s first draw submission to the screen framebuffer. The draw marker does not establish first pixel presentation. Main-thread task time is the Chromium CDP task-duration delta during the sample. JS heap is the final Chromium CDP reading and excludes graphics allocations. All 46 WebGL cases submitted draws without a reported page or console error. Solid Color recorded 79 gaps, 16.7 ms p95 and 9 ms of task time.

| # | First draw (ms) | Callback count | Callback p95 (ms) | Main-thread task (ms) | JS heap (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 95 / 101 | 78 / 78 | 16.7 / 16.7 | 23 / 35 | 2.91 / 2.97 |
| 2 | 88 / 87 | 78 / 78 | 16.8 / 16.7 | 21 / 29 | 4.99 / 5.06 |
| 3 | 85 / 90 | 78 / 78 | 16.8 / 16.8 | 17 / 21 | 2.75 / 2.83 |
| 4 | 93 / 94 | 78 / 78 | 16.7 / 16.7 | 21 / 32 | 2.77 / 2.84 |
| 5 | 95 / 95 | 78 / 78 | 16.8 / 16.7 | 20 / 23 | 2.75 / 2.82 |
| 6 | 110 / 91 | 78 / 78 | 16.7 / 16.8 | 17 / 22 | 2.76 / 2.81 |
| 7 | 83 / 89 | 78 / 78 | 16.7 / 16.7 | 21 / 23 | 2.76 / 2.83 |
| 8 | 96 / 97 | 39 / 38 | 50.1 / 50.1 | 13 / 16 | 2.75 / 2.81 |
| 9 | 93 / 90 | 16 / 7 | 166.6 / 200 | 7 / 11 | 2.76 / 2.85 |
| 10 | 107 / 101 | 57 / 14 | 33.4 / 233.4 | 22 / 14 | 3.04 / 3.12 |
| 11 | 83 / 89 | 7 / 5 | 333.3 / 416.6 | 4 / 11 | 2.73 / 2.81 |
| 12 | 84 / 96 | 42 / 42 | 50 / 50.1 | 12 / 19 | 2.74 / 2.81 |
| 13 | 125 / 140 | 4 / 5 | 333.4 / 550 | 4 / 9 | 2.72 / 2.8 |
| 14 | 89 / 82 | 78 / 78 | 16.7 / 16.8 | 20 / 28 | 2.76 / 2.84 |
| 15 | 88 / 94 | 2 / 3 | 2783.2 / 2483.3 | 2 / 12 | 2.74 / 2.83 |
| 16 | 92 / 72 | 78 / 78 | 16.7 / 16.7 | 20 / 28 | 2.74 / 2.83 |
| 17 | 83 / 81 | 78 / 78 | 16.7 / 16.7 | 23 / 25 | 2.77 / 2.84 |
| 18 | 103 / 83 | 32 / 24 | 66.7 / 66.7 | 10 / 18 | 2.76 / 3.09 |
| 19 | 93 / 86 | 56 / 27 | 33.4 / 66.7 | 14 / 13 | 2.79 / 2.85 |
| 20 | 102 / 107 | 78 / 79 | 16.8 / 16.8 | 17 / 22 | 3.02 / 2.92 |
| 21 | 92 / 71 | 78 / 78 | 16.7 / 16.7 | 19 / 22 | 2.74 / 2.83 |
| 22 | 94 / 86 | 78 / 78 | 16.8 / 16.8 | 20 / 24 | 2.74 / 2.81 |
| 23 | 103 / 117 | 21 / 16 | 100.1 / 333.3 | 7 / 15 | 2.71 / 2.8 |

Each pair is default / demanding. Heavy shader rows often had low renderer main-thread task time as callbacks slowed. Software graphics work and scheduling outside the measured renderer main thread can explain that combination. Check graphics and presentation traces on hardware before assigning the exact cost.

Fluid Infusion submitted 37 draws per renderer frame at defaults and 101 at the demanding test settings. The approximate pixel storage for its seven RGBA targets is 9.3 MiB at default solver resolution and 18.2 MiB at resolution 0.7, assuming the 32-bit float format. The half-float path halves those target estimates. Driver allocations, the display backing, palette and composition buffers are extra. The backing size and iteration count can change different parts of its workload.

### Backing-resolution control

The fixture exposed a DPR of approximately 1 to five renderer modules while keeping the CSS viewport, browser DPR, options and pointer actions. This reduced their measured canvas backing from 1692 × 824 to about 846 × 412. The change did not alter Fluid Infusion’s solver target dimensions, which are based on CSS pixels and its own resolution input. Both conditions used the same software renderer. Cells report default / demanding.

| Effect | Baseline callback p95 (ms) | Lower backing callback p95 (ms) | Lower backing callback count |
| --- | ---: | ---: | ---: |
| Prismatic | 333.3 / 416.6 | 116.8 / 116.7 | 14 / 19 |
| Monolight | 333.4 / 550 | 116.6 / 233.3 | 17 / 7 |
| Arc Currant | 2783.2 / 2483.3 | 983.2 / 1000 | 4 / 7 |
| Polar Aurora | 100.1 / 333.3 | 50 / 66.6 | 60 / 55 |
| Fluid Infusion | 33.4 / 233.4 | 66.6 / 183.4 | 48 / 10 |

The lower backing improved the raymarch and procedural scenes in this software comparison. Arc Currant still had too few intervals at either backing for a stable percentile. Its result supports isolating the cost of its line loops alongside resolution on hardware. Fluid Infusion retains the solver workload at the smaller display backing. Lower backing reduces spatial detail and this diagnostic does not establish visual parity, so it does not change shipping defaults.

## Packaged delivery

The independent package build at `a94bf123` emitted one distinct lazy chunk per assigned effect. These 23 groups total 2,478,107 raw bytes and 513,601 bytes when each generated file is deflated independently. The deflate calculation gives a consistent compression estimate. Final APK size and production web transfer require measurements from their own artifacts. The group sizes exclude the initial shared runtime. Source inspection found no separately fetched texture among these 23 effects. Nomad, Ember Iris and Fluid Infusion build their textures at runtime. [Package compiler and full inventory](2026-12-07-clock-catalog-delivery.md)

| # | Raw group bytes | Deflated chunk bytes |
| ---: | ---: | ---: |
| 1 | 109,733 | 22,415 |
| 2 | 105,058 | 21,895 |
| 3 | 101,654 | 21,292 |
| 4 | 102,535 | 21,467 |
| 5 | 100,190 | 20,693 |
| 6 | 103,292 | 21,481 |
| 7 | 100,719 | 21,045 |
| 8 | 108,588 | 22,469 |
| 9 | 112,155 | 23,212 |
| 10 | 127,625 | 25,374 |
| 11 | 109,338 | 22,697 |
| 12 | 109,473 | 24,701 |
| 13 | 109,587 | 22,717 |
| 14 | 99,621 | 20,624 |
| 15 | 114,875 | 23,232 |
| 16 | 103,430 | 21,430 |
| 17 | 106,931 | 22,033 |
| 18 | 117,108 | 24,463 |
| 19 | 108,905 | 22,531 |
| 20 | 108,891 | 22,411 |
| 21 | 106,636 | 22,051 |
| 22 | 105,245 | 21,474 |
| 23 | 106,518 | 21,894 |

## Remaining acceptance

Confirm presentation deadlines, longest freezes and visible motion in extended, warmed-up physical fullscreen sessions in portrait and landscape. Run a static control near each suspect effect, and record settings changes, switching and input response. Run the newer physical reference and Moto X Pure Edition browser journeys, the installed Compose Clock with its packaged WebView, and Previous Tools. Android tier or browser guidance needs those results. Collect cold and warm web request accounting, GPU and process memory, and the measured APK size where available.

Use paired captures at matched phase for any change, with both default and demanding inputs and saved settings replay. Arc Currant and Polar Aurora require inspecting highly textured regions during motion. Prismatic needs its source bloom, fine edges, motion and hover feedback checked. For Fluid Infusion, compare effective target format and viscosity-on and viscosity-off behavior when measuring memory. The default disables viscosity but still allocates two viscosity targets. Deferring those two allocations is a potential memory improvement, with runtime switching and recovery to verify.
