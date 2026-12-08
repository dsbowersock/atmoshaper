# Clock release-candidate acceptance

[#261](https://github.com/dsbowersock/atmoshaper/issues/261) verifies the integrated picker, configurable trial, and compatibility guidance under [#247](https://github.com/dsbowersock/atmoshaper/issues/247). This sweep uses application and test source `d015245790ab702e55a97d0e71f5f6d0c0a11927`. The acceptance checkout `ebd3210be83a3073432b40ae8f8c2ad27ef29860` adds the #259 documentation receipt to that source. The tables below retain that checkpoint. The December 8 follow-up records the integrated build and the limits of the physical measurements. [Integrated performance plan](../superpowers/plans/2026-12-06-clock-background-performance.md) · [Integrated candidate acceptance](#december-8-integrated-candidate-acceptance)

## Acceptance gates

| Gate | Evidence and status |
| --- | --- |
| Catalog dispositions and test profiles | All 84 enabled IDs reconcile with the base Clock registry and per-renderer reviews. The matrix gives default-settings evidence, a representative customization, and the renderer disposition. |
| Fullscreen and offline | See the host matrix. Browser and Android asset automation covers specific entry points. The Note 8 passed targeted physical installed Clock checks. Broader physical profile coverage remains open. |
| Sustained device performance | **Open.** The older-device floor is steady, visibly smooth 30 fps at the intended speed. The Note 8 results show substantial gaps. The Moto X Pure Edition and S22 Ultra completed targeted browser journeys and timing comparisons. Neither closes the performance gate. |
| Integrated picker and acquisition | **Passed synthetic web verification.** Desktop and mobile Chromium covered the picker, fullscreen trial settings, credits, and checkout. The fixture correction covers refund-pending geometry for a premium background. |
| Release review and sharing | **Open.** The first exact application range `57a76d35..3b35ab98` received completed Codex and CodeRabbit reviews. CodeRabbit completed `3b35ab98..0009dfbe` and its processed list matches all 50 changed paths. CodeRabbit then completed all 11 text files in `0009dfbe..6e16ea41`. The review gate accepted the two picker snapshots at `7667f410` through the owner-review policy in [#263](https://github.com/dsbowersock/atmoshaper/pull/263). The gate requires correction-range receipts and matching owner review at a new head. Physical gates remain open. [Review policy](../wiki/code-review.md) · [Draft PR #262](https://github.com/dsbowersock/atmoshaper/pull/262) |

## Host coverage

| Host | Defaults and fullscreen | Representative customization and offline |
| --- | --- | --- |
| Ordinary website Clock | Historical Note 8 synthetic-subscriber Clock tested all 84 defaults in 846 × 412 landscape fullscreen on Android 9 and Chrome 119. All mounted and reported short callbacks. Browser UI uses desktop and mobile Chromium profiles. | The browser trials exercise real controls and temporary state, and the individual audits include desktop renderers and device probes at the settings below. Whole-catalog website coverage in physical portrait and demanding settings is open. |
| Android Previous Tools Clock, desktop asset harness | All 84 defaults mounted through the Android asset entry point in fullscreen portrait and landscape in network-disabled Chromium. Arc Currant timed out at the landscape fullscreen control on the initial pass and passed alone on retry. | Production-mode assets and ephemeral signed access exercise authorized effects. The packaged browser journeys also browsed all 84 with built-in artwork and motion paused. The renderer smoke checks cover mounting and readiness. Installed WebView timing and whole-catalog demanding settings on that host remain open. [Picker rollout](2026-12-07-clock-picker-rollout.md) |
| Android Compose Clock, direct drawing | Lava Lamp, In Transition, and Solid Color use the three direct Compose paths. The matching baseline-to-candidate APK update preserved Clock appearance byte for byte. All eight installed Android 16 Clock journeys passed in airplane mode with Wi-Fi off. | The installed emulator exercised alternate color pairs, native motion gating, saved radial gradient geometry, color repaint, and switching and restoration. Physical default and demanding Compose checks remain open. [Canvas and Compose audit](2026-12-07-clock-canvas-native-review.md#compose-overlap) |
| Android Compose Clock, packaged WebView effects | The other 81 IDs use the packaged WebView bridge. The installed emulator verified premium denial without account access. | The bridge accepts two colors and motion. In the desktop asset harness, all 81 rendered a Ready status with both authored and alternate colors. Four WebGL scenes lost context immediately after Ready in the original browser configuration and passed targeted repeats with explicit SwiftShader. An installed Note 8 with Android 9 loaded all 81 premium IDs at defaults while offline using ephemeral signed access. Sustained physical timing and matched visuals remain open. [Bridge source](../../native/web/clock-effect.tsx) |
| Older web Clock below Android 9 | The APK minimum is Android 9, and the pinned browser target starts at Chrome 111. The ordinary Clock loaded on the Moto X Pure Edition with Android 7.0 and Chrome 119. Time format, the picker, free backgrounds, motion preference, saved selection, and browser fullscreen worked. | Older-device support claims remain limited to this observation. Several effects fall below the configured performance floor, and a demanding Bubbles run was interrupted. [Older web Clock audit](2026-12-07-clock-web-below-android-9.md) |

The package graph at `a94bf123` accounts for all 84 IDs across 203 files totaling 110,635,470 raw bytes in the packaged web asset tree, including shared imports and separate textures. Matched builds with the same compiler toolchain and debug signer produced 60,463,260 bytes at `57a76d35` and 60,493,876 bytes at `d0152457`, an increase of 30,616 bytes (0.051%). Their ordinary production-mode web asset trees each contained 203 files, with 110,719,605 main bytes and 110,813,817 candidate bytes. These are local debug APK sizes. [Packaged delivery audit](2026-12-07-clock-catalog-delivery.md)

## Physical motion and compatibility

The Note 8 reached 60 Hz at a 3.5 device pixel ratio with Battery Saver off and USB power connected. At `3b35ab98`, all 84 effects mounted in the fullscreen development Clock with synthetic subscriber access. The brief p95 callback gap exceeded 40 ms for 72 effects. The static scheduling controls also had isolated long gaps. The earlier isolated preview found 25 above 40 ms. Use the same matched Clock shell and static control in subsequent traces. [Note 8 Clock screen](2026-12-07-note8-clock-catalog.md) · [Frozen release-candidate replay](2026-12-07-note8-clock-release-candidate.md) · [Isolated renderer catalog](2026-12-06-clock-background-baseline.md)

The eight-minute demanding Equalizer run used the development-only Canvas candidate at 80 bars and 18 px blur. After eight minutes, a 6.5-second window recorded 16.73 ms at p95, six gaps over 40 ms, and a longest gap of 250.59 ms. The shipping CSS renderer was substantially slower in its short comparison. Roaming Sweep's grouped-glow experiment improved local and physical cadence while leaving long phone gaps. The scaled Bubbles surface preserves approved blur, geometry, and motion. The S22 Ultra displayed complete digits in all 72 source-CSS fixture captures at default and demanding settings. A Note 8 capture was black during fullscreen entry and showed complete digits on the next frame. The warm pacing tests still fell short. Descent's elapsed-time fix preserved controlled 60 Hz frames and corrected speed at dropped callbacks without resolving presentation cadence. With Starlight, removing ray shadows improved pacing and changed the approved glow. [Equalizer](2026-12-07-clock-equalizer-candidate.md#note-8-warmed-demanding-trial) · [Bubbles and Roaming Sweep](2026-12-07-clock-bubbles-roaming-sweep.md) · [Descent and Starlight](2026-12-07-clock-descent-starlight.md)

No Android performance tier has met the agreed floor across a sustained physical test. Complete warm fullscreen traces at the approved defaults and demanding settings, actual presentation and intended speed checks, matched visual and preset readbacks, and the installed Android screens on older and newer reference devices before sharing the catalog as accepted. The Moto ordinary-browser checks support basic use on the tested configuration. Correct rendering and sustained motion remain separate release gates. [Compatibility guidance decision](../decisions/0006-clock-background-compatibility-and-live-test.md)

## Integrated browser and offline verification

- **Picker.** Sixteen development-browser checks passed across desktop and mobile Chromium. Both profiles browsed all 84 cards, including 82 animated recordings and two stills, through locally routed media at the approved catalog URLs. They also covered reduced motion, the Animated previews preference, moving past a stalled recording, close and reopen, and fallback after a missing Canvas context or loss of a WebGL context in the development live-card experiment. The four signed-in locked and unavailable geometry checks passed on the production-style Browser QA build using the local loopback override. The earlier test had assigned a pending refund to free Lava Lamp and expected an unavailable action. The baseline `57a76d35` commerce policy returns Free for that fixture. The corrected test centers premium Endless Perspective and verifies the blocked action and compact geometry. The media fixture exercises carousel behavior and URL selection. Catalog-wide live CDN delivery and media fidelity remain open. [Picker rollout](2026-12-07-clock-picker-rollout.md)
- **Trials and acquisition.** All 24 selected production-style Browser QA checks passed across desktop and mobile Chromium. The tests cover guest entry, temporary settings and a preset, default reset, expiry 30 seconds from readiness, selected-background and saved-preset restoration, fullscreen and cart return focus, and access and credit preservation. Pale Blue Dot waits for its texture data and presents a fallback after a failed load. The credit path requires explicit confirmation. Individual and collection checkout expose the relevant Android observations before payment and allow continuing for another device. The intercepted checkout verifies the expected pending state and applies ownership only after the synthetic receipt is ready. No live provider or payment activity took place. [Browser journeys](../../tests/browser/background-commerce.spec.ts)
- **Offline.** The 243 Clock entrypoint tests, 15 native website contract tests, and 14 packaged website browser checks passed. The optional real-media browser check was skipped. The existing legacy signed-browser fixture mounted all 84 offline in one session and passed access expiry, revocation, and replay checks. The additional packaged sweeps used a separate ephemeral signed receipt, fresh desktop contexts, local assets, and an explicit fullscreen action on the shared Clock. The Compose bridge sweeps observed startup and an additional 250 ms in network-disabled desktop Chromium. [Legacy offline fixture](../../tests/offline-background-browser.test.mjs) · [Packaged browser journeys](../../tests/native-website-browser.test.mjs)

The Compose bridge had no missing local files, outside requests, or page exceptions in those runs. Scanline (`massage-lab-faulty-terminal`) reported Ready then Failed with a WebGL context-loss event at both color settings. Filament Waves (`massage-lab-line-waves`), Neon Survey (`massage-lab-grid-scan`), and Halo (`massage-lab-orb`) did so with the alternate color pair. The failures repeated in individual fresh browsers. The resulting bridge counts in that configuration were 80 of 81 without an observed failure at defaults and 77 of 81 at alternate colors. Five targeted retries with explicit SwiftShader passed, including Scanline under both color settings. These desktop observations establish a configuration-dependent result. Installed Android behavior remains open.

## Catalog dispositions

The baseline catalog has 21 CSS/DOM, 17 Canvas, and 46 WebGL entries, with three overlapping native Compose paths. The displayed family is the catalog classification. The settings are representative visual or workload variants, with the renderer and specific test surface detailed in each linked audit. For the three Compose entries, use the native setting readbacks in the [Compose audit](2026-12-07-clock-canvas-native-review.md#compose-overlap). For every other entry, a physical installed WebView test remains open. The Note 8 column uses the earlier fullscreen Clock's default callback p95. A callback percentile measures page scheduling, and static controls provide the shell's comparison budget. Retain records a renderer decision with the cited follow-up still applicable.
| Effect and stable ID | Family | Representative non-default setting | Note 8 default callback p95 (ms) | Renderer disposition |
| --- | --- | --- | ---: | --- |
| Lava Lamp `massage-lab-moving-gradient` | css-dom / native Compose | Main and orb colors are the only effect controls, so a custom two-color palette exercises the same steady workload. | 183.7 | Retain pending timing trace. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| In Transition `static-gradient` | css-dom / native Compose | Exercise a seven-stop off-center radial ellipse and the default linear geometry. | 16.7 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Solid Color `solid-color` | css-dom / native Compose | An alternate custom color changes style without changing work. | 16.7 | Retain as the scheduling control. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Endless Perspective `massage-lab-retro-grid` | webgl | Angle 78°, cell size 12 px and opacity 1. | 33.4 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Skybreak `massage-lab-aerial-rays` | css-dom | Exercise 20 rays, 80 px blur, 120 vh length, 2 s cycle setting and full opacity. | 50.1 | Limitation at demanding settings in local high-DPR screen. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| DNA `massage-lab-dna` | css-dom | Stress 81 rungs, base letters, 2× node and rotation speeds, 200% node size, 60% connector thickness and 1.5 vmin outline. | 1002.0 | Limitation in Note 8 default screen. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Hypercube `massage-lab-twisted-cubes` | css-dom | Stress 30 layers, speed 2, scale 1.2, depth spacing 70, zero opacity falloff and outline factor 0.02. | 1001.9 | Limitation in both historical hosts. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Tidal Glass `massage-lab-wave-current` | webgl | X/Y speeds 0.09 and amplitude 64. | 50.1 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Electric Glow `massage-lab-electric-mist` | webgl | Detail 4, distortion 8 and brightness 95. | 33.4 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Celestial Breath `massage-lab-astral-flow` | webgl | Speed 3, flow min 8 and max 12. | 150.4 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Clouded Cosmos `massage-lab-deep-space-nebula` | webgl | Speed 5 and highlight input `#eaa0cc`. | 33.4 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Connective Pulse `massage-lab-grid-bloom` | webgl | Grid scale 32, rotation speed 3 and distortion 0.5. | 66.8 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Reflective Currents `massage-lab-chrome-flow` | webgl | Speed 2 and time scale 1. | 167.1 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Starlight `massage-lab-light-speed` | canvas | 200 particles, 8× warp speed, intensity 6, radius 35, length 220, alternate color. | 283.9 | Use Clock WebGL rays and halo with the authored Canvas fallback. See the integrated sustained results. [#250](2026-12-07-clock-descent-starlight.md) |
| Fluid Filament `massage-lab-ferrofluid` | webgl | Scale 4, turbulence 2, fluidity 0.4, shimmer 4 and glow 5. | 83.5 | Physical trace lead. [#253](2026-12-07-clock-webgl-first-half.md) |
| Lightfall `massage-lab-lightfall` | webgl | Streak count 16, density 2, glow 3 and cursor interaction. | 167.0 | Physical trace lead. [#253](2026-12-07-clock-webgl-first-half.md) |
| Fluid Infusion `massage-lab-liquid-ether` | webgl | Use resolution 0.7, viscosity 65, 48 viscosity and 48 pressure iterations, BFECC and pointer forces. | 66.8 | Physical trace and engine-support lead. [#253](2026-12-07-clock-webgl-first-half.md) |
| Prismatic `massage-lab-prism` | webgl | Hover rotation, glow and bloom 3, noise 1, hover strength 4 and time scale 2. | 183.8 | Priority physical trace. [#253](2026-12-07-clock-webgl-first-half.md) |
| Shadows `massage-lab-dark-veil` | webgl | Resolution 1, warp 2, noise and scanline intensity 1. | 200.4 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Monolight `massage-lab-light-pillar` | webgl | Requested high quality (mobile user agents already select low), pointer interaction, intensity 3, pillar width 8 and glow 0.03. | 33.4 | Device-dependent lead. [#253](2026-12-07-clock-webgl-first-half.md) |
| Silk `massage-lab-silk` | webgl | Speed 2, scale 2, noise 2 and rotation 1. | 150.3 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Arc Currant `massage-lab-floating-lines` | webgl | Enable all three groups at 20 lines each, pointer bend and parallax. | 167.0 | Priority physical trace. [#253](2026-12-07-clock-webgl-first-half.md) |
| Lateral Rays `massage-lab-side-rays` | webgl | Intensity 2, spread 2, speed 2 and tilt 25. | 150.3 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Cascading Rays `massage-lab-light-rays` | webgl | Enable follow and pulse, noise 0.5, distortion 1 and speed 2. | 50.1 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Nomad `massage-lab-pixel-blast` | webgl | Enable liquid and ripples, triangle shapes, noise 0.6, density 2 and jitter 0.8. | 167.0 | Retain pending interaction trace. [#253](2026-12-07-clock-webgl-first-half.md) |
| Prismatic Ribbons `massage-lab-color-bends` | webgl | Eight colors, five iterations, warp 3, noise 1 and mouse influence 3. | 183.7 | Trace demanding settings if they reproduce. [#253](2026-12-07-clock-webgl-first-half.md) |
| Ember Iris `massage-lab-evil-eye` | webgl | Intensity 3, noise scale 4, flame speed 3 and pupil follow 2 with interaction. | 50.1 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Filament Waves `massage-lab-line-waves` | webgl | Inner and outer counts 96, warp 3 and mouse influence 4. | 50.1 | Retain. [#253](2026-12-07-clock-webgl-first-half.md) |
| Deep Search `massage-lab-radar` | webgl | Forty rings and spokes, 12 lobes, sweep speed 4 and mouse offset. | 150.3 | Retain pending full Clock repeat. [#253](2026-12-07-clock-webgl-first-half.md) |
| Polar Aurora `massage-lab-soft-aurora` | webgl | Scale 4, brightness 3, octave decay 1, band spread 4 and mouse shift. | 183.3 | Priority physical trace. [#253](2026-12-07-clock-webgl-first-half.md) |
| Charged Foam `massage-lab-plasma` | webgl | scale 4, speed 3, opacity 1. | 167.0 | Profile fill and loop cost first. [#254](2026-12-07-clock-webgl-second-half.md) |
| Folded Plasma `massage-lab-plasma-wave` | webgl | bend1 3, bend2 3, speed1 0.5, speed2 0.5. | 183.7 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Particle Drift `massage-lab-particles` | webgl | particleCount 1500, particleBaseSize 240, pixelRatio 2, moveParticlesOnHover true. | 133.6 | Retain. [#254](2026-12-07-clock-webgl-second-half.md) |
| Slats `massage-lab-gradient-blinds` | webgl | dpr 2, noise 1, distortAmount 5. | 200.4 | Trace the full Clock and the supported 2× setting. [#254](2026-12-07-clock-webgl-second-half.md) |
| Velvet Grain `massage-lab-grainient` | webgl | warpStrength 5, warpFrequency 20, grainAmount 1. | 150.3 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Neon Survey `massage-lab-grid-scan` | webgl | scanDuration 0.25, scanDelay 0, noiseIntensity 0.25, bloomOpacity 2. | 50.1 | Retain. [#254](2026-12-07-clock-webgl-second-half.md) |
| Emulsion `massage-lab-synthesis` | webgl | distortion 2, flowFrequency 10, glowIntensity 2. | 33.4 | Retain the procedural pass. [#254](2026-12-07-clock-webgl-second-half.md) |
| Rising Monoliths `massage-lab-beams` | webgl | beamNumber 48, beamWidth 3, noiseIntensity 4. | 66.8 | Retain. [#254](2026-12-07-clock-webgl-second-half.md) |
| Snowglobe `massage-lab-pixel-snow` | webgl | variant "snowflake", pixelResolution 640, farPlane 80, density 1. | 133.6 | Trace default and deep variants. [#254](2026-12-07-clock-webgl-second-half.md) |
| Electric Storm `massage-lab-lightning` | webgl | size 5, intensity 5, speed 5. | 167.0 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Kaleidoscope Rays `massage-lab-prismatic-burst` | webgl | rayCount 64, distort 50, intensity 5. | 500.3 | Highest physical priority. [#254](2026-12-07-clock-webgl-second-half.md) |
| Constellations `massage-lab-galaxy` | webgl | density 3, twinkleIntensity 1, glowIntensity 2, mouseInteraction true. | 300.6 | High physical priority. [#254](2026-12-07-clock-webgl-second-half.md) |
| Dithered Smoke `massage-lab-dither` | webgl | pixelSize 1, waveFrequency 8, mouseInteraction true. | 66.8 | Retain the paired passes. [#254](2026-12-07-clock-webgl-second-half.md) |
| Scanline `massage-lab-faulty-terminal` | webgl | chromaticAberration 8, dither 255, mouseReact true, pageLoadAnimation true. | 183.7 | High physical priority. [#254](2026-12-07-clock-webgl-second-half.md) |
| Ripple Grid `massage-lab-ripple-grid` | webgl | gridSize 30, glowIntensity 1, enableRainbow true. | 33.4 | Retain. [#254](2026-12-07-clock-webgl-second-half.md) |
| Dot Field `massage-lab-dot-field` | canvas | Spacing 6 → 4, sparkle on. | 33.4 | Retain the batched path. [#252](2026-12-07-clock-canvas-native-review.md) |
| Pegboard `massage-lab-dot-grid` | canvas | Gap 32 → 4, simulated pointer off → on. | 150.3 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Threads `massage-lab-threads` | webgl | amplitude 3, distance 1.5, enableMouseInteraction true. | 200.4 | High physical priority. [#254](2026-12-07-clock-webgl-second-half.md) |
| Soapfilm `massage-lab-iridescence` | webgl | speed 3, amplitude 1, mouseReact true. | 50.1 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Currents `massage-lab-waves` | canvas | X/Y spacing 10/32 → 8/8. | 83.5 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Mosaic Warp `massage-lab-grid-distortion` | webgl | grid 40, strength 0.6, cursorInteraction true, simulateCursorInteraction true. | 167.0 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Halo `massage-lab-orb` | webgl | hoverIntensity 1, forceHoverState true, rotateOnHover true. | 150.3 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Code Confetti `massage-lab-letter-glitch` | canvas | Glitch interval 50 → 16 ms, smoothing on. | 200.4 | Investigate the repeated glyph paint cost if the physical Clock reproduces the gap. [#252](2026-12-07-clock-canvas-native-review.md) |
| Mantra Drift `massage-lab-grid-motion` | css-dom | Exercise movement 600, easing duration 0.1 s, and pointer sweeps from edge to edge. | 33.4 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Geometric Current `massage-lab-shape-grid` | canvas | Square at 40 px → hexagon at 12 px. | 33.4 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Molten Mirror `massage-lab-liquid-chrome` | webgl | amplitude 1, frequencyX 12, frequencyY 12, interactive true. | 183.7 | High physical priority. [#254](2026-12-07-clock-webgl-second-half.md) |
| Chromatic Swirl `massage-lab-balatro` | webgl | pixelFilter 1200, isRotate true, mouseInteraction true, spinSpeed 14. | 33.4 | Retain. [#254](2026-12-07-clock-webgl-second-half.md) |
| Drift `massage-lab-novatrix` | webgl | amplitude 0.45, speed 3. | 150.3 | Retain for now. [#254](2026-12-07-clock-webgl-second-half.md) |
| Encrypted `massage-lab-matrix-rain` | canvas | Font 8 px, speed 1 → 2. | 50.1 | Retain the authored glyph stepping and trail. [#252](2026-12-07-clock-canvas-native-review.md) |
| Convergence `massage-lab-photon-beam` | canvas | Lanes/signals 12/12 → 64/64, bloom 3 → 6. | 183.7 | First Canvas follow-up. [#252](2026-12-07-clock-canvas-native-review.md) |
| Interstellar `massage-lab-aurora` | css-dom | Exercise speed 2, blur 30 px, reach 100% and full intensity. | 200.5 | Limitation in Note 8 default screen. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Shimmer `massage-lab-dotted-glow` | canvas | Spacing 14 → 8 px, glow strength 6 → 12. | 217.1 | Investigate per-dot blur on the physical Clock. [#252](2026-12-07-clock-canvas-native-review.md) |
| Fireflies `massage-lab-sparkles` | canvas | Density 84 → 220. | 217.1 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Color Drift `massage-lab-gradient-animation` | css-dom | Exercise blob size 120% and speed 2.5. | 1002.1 | Limitation in historical Note 8 screen. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Roaming Sweep `massage-lab-background-beams` | css-dom | 2 px arcs, 20 px glow, speed 1.8×, full intensity, custom colors. | 701.5 | Use sharp Canvas paths and a smaller glow surface in Clock with the authored SVG fallback. See the integrated sustained results. [#249](2026-12-07-clock-bubbles-roaming-sweep.md) |
| Firework Dust `massage-lab-collision-beams` | css-dom | Exercise speed 2, beam width 4 px, burst scale 2 and full intensity. | 250.5 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Signal Comets `massage-lab-background-lines` | css-dom | Exercise width 6 px, glow 24 px, sweep duration setting 4 s and full intensity. | 183.7 | Priority limitation in Note 8 default screen. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Star Lattice `massage-lab-glowing-stars` | css-dom | Stress 18 active stars, speed 2, 3 px size, glow strength 2 and full intensity. | 284.3 | Retain. p95 was short at historical defaults. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Falling Sky `massage-lab-meteors` | css-dom | Stress 48 meteors, speed 2, 5 px cores, 140 px tails and full intensity. | 1001.9 | Retain, prioritize high-count rerun. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Wish `massage-lab-shooting-stars` | css-dom | Stress density 0.00035, twinkle speed 2.5 and frequency 2. | 83.5 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Speckled Veil `massage-lab-reveal-dots` | canvas | Spacing 6 → 4 px, gradient off → on. | 233.8 | Investigate repeated dense-grid painting on the physical Clock, preserving the seeded fade and overlay. [#252](2026-12-07-clock-canvas-native-review.md) |
| Pale Blue Dot `massage-lab-3d-globe` | webgl | Graphic map, 10,000 samples, scale 0.75, atmosphere, wireframe and marker. | 50.1 | Retain the globe renderer and wait for source texture readiness. The cadence experiment stays local. [#254](2026-12-07-clock-webgl-second-half.md) |
| Spotlight `massage-lab-spotlight` | css-dom | Stress 900 × 1800 px beams, 420 px companion widths, 3 s oscillation and opacity 1.5. | 1002.5 | Retain pending an aspect-ratio trace. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Lamp Glow `massage-lab-lamp-effect` | css-dom | Stress 900 px beam and glow widths, 4 s pulse and glow opacity 0.95. | 217.2 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Ribbons `massage-lab-wavy-background` | canvas | Blur 10 → 20 px, wave width 50 → 90 px. | 150.3 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Orbits `massage-lab-vortex` | canvas | Particles 420 → 700. | 183.3 | Retain pending physical presentation for the more expensive profile. [#252](2026-12-07-clock-canvas-native-review.md) |
| Simulation `massage-lab-pixel-liquid` | canvas | Pixel size 8 → 4, detail medium → high. | 250.5 | Prioritize after Convergence and Shimmer. [#252](2026-12-07-clock-canvas-native-review.md) |
| Tile grid `massage-lab-tile-grid` | canvas | Tile 44 → 18 px, joints 3 → 1 px, active 14 → 60%. | 83.5 | Retain. [#252](2026-12-07-clock-canvas-native-review.md) |
| Hex grid `massage-lab-hex-grid` | canvas | Hex 48 → 18 px, joints 3 → 1 px, active 14 → 60%. | 801.5 | Investigate the cost of rebuilding the bevel and edge paths each draw. [#252](2026-12-07-clock-canvas-native-review.md) |
| Equalizer `massage-lab-aurora-bars` | css-dom | 24 bars and zero blur → 80 bars, 18 px blur. | 267.3 | Use the integrated Clock Canvas renderer with the authored CSS fallback. See the integrated sustained results. [#248](2026-12-07-clock-equalizer-candidate.md) |
| Bubbles `massage-lab-bubble` | css-dom | 80 px blur, 1.8× size and speed, intensity 0.6, blend strength 10, custom colors. | 300.0 | Retain. The two filter candidates failed to improve both profiles while preserving fidelity. [#249](2026-12-07-clock-bubbles-roaming-sweep.md) |
| Colorfield Drift `massage-lab-gradient` | css-dom | Exercise an opaque custom triadic palette, which changes colors while holding geometry and speed fixed. | 50.1 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Drifting Starfield `massage-lab-stars` | css-dom | Stress density 1.5, 18 s base drift, 0.12 parallax and pointer sweeps. | 50.1 | Retain. [#251](2026-12-07-clock-css-dom-backgrounds.md) |
| Descent `massage-lab-hole` | canvas | 96 lines, 96 discs, custom stroke and particle colors. | 167.0 | Use instanced geometry on the website Clock and its fullscreen trial, with the authored Canvas fallback and elapsed-time motion. [#250](2026-12-07-clock-descent-starlight.md) |

## Scope of the final review corrections

The local Standards and Spec reviews both identified timers starting from mount on some Canvas and WebGL effects that had yet to draw. The correction offers timed trials for 26 of the 81 premium Clock backgrounds where the visual presentation can be verified. The other 55 retain their purchases and their recorded or still gallery previews. Renderer-specific signals are needed before extending timed trials to them. The trial uses the Clock’s shared range and color controls. Controls and presets remain temporary, and signed-in and guest trials both use the current 30-second window.

The readiness and controls correction `59e41ba3` and test source through `76cb7d8b` passed 16 synthetic desktop and mobile commerce cases, 243 Clock entrypoint checks, TypeScript, and scoped lint. Six additional local browser probes verified painted Descent and Starlight and an unavailable Shimmer canvas without starting its countdown. The earlier 24 joined production-style commerce cases cover the correction’s underlying checkout and compatibility paths. The recorded picker media and Secondary Clock suites passed 45 and 50 checks respectively on integrated source `b4559ecd`, including the corrected assertions that previously failed hosted CI.

Codex flagged a live trial that kept reporting readiness after the WebGL context was lost. Correction `70f414f7` shows the unavailable fallback immediately on context loss. Ordinary renderer reinitialization instead keeps the controls available while the original countdown continues. The real Ripple Grid context-loss regression passed on desktop and mobile Chromium. It verified the Clock face, original expiry, restored Solid Color, and continued Ripple Grid lock. All 20 selected production-style trial and acquisition cases passed, along with 243 Clock entrypoint checks, 50 Secondary Clock checks, 49 renderer, readiness and picker checks, TypeScript, and scoped lint.

The next correction group handles reduced-motion trials when the effect cannot mount, Globe texture reloads, and a picker resize that cancels an active press. The browser regressions exercised both Chromium profiles. The trial suite passed 18 cases, the live-picker suite passed 12, and the reduced-motion picker tests passed four with local media. The packaged browser suite passed 14 synthetic cases, with its optional real-media test skipped. The two Linux picker snapshots also passed after updating the Android compatibility guide and reduced-motion notice from the reviewed hosted images. The gallery cards, labels, and access controls matched the earlier snapshots. [CodeRabbit review](https://github.com/dsbowersock/atmoshaper/pull/262#pullrequestreview-6214790507)

The following CodeRabbit pass reproduced a startup race when an idle Clock used the system motion setting. The renderer could return unavailable while the browser was still resolving the motion preference. The trial now waits for that preference without changing ordinary Clock motion initialization. Six production Browser QA cases passed on desktop and mobile Chromium. They cover system motion allowed, system motion reduced, and saved reduced motion. [CodeRabbit finding](https://github.com/dsbowersock/atmoshaper/pull/262#discussion_r4820474987)

The [Note 8 replay](2026-12-07-note8-clock-release-candidate.md) covered all 84 defaults on `d0152457` through the development subscriber Clock with synthetic subscriber access. Context-loss monitoring reported zero events. These replay results apply to `d0152457`. The later Bubbles filter-surface and Arc Currant multisampling corrections change normal Clock rendering and have separate device evidence. The temporary trial callbacks apply only to eligible previews. The [context-loss correction APK](2026-12-07-clock-catalog-delivery.md#same-toolchain-android-package-comparison) repeated the byte-preserving emulator update and eight installed Clock tests. Sustained physical presentation and oldest/newer target availability keep release acceptance open.

## Actual Clock and packaged renderer follow-up

The staged trial registry covers all 81 premium backgrounds subject to
presentation readiness. The shared WebGL path confirms visible pixels
before starting the deadline. A separately compiled, same-origin worker
examines a bounded sample. The existing regular Clock renderer does not
request that trial verification. Compact labels follow each renderer's
existing motion policy. Electric Storm's ordinary compact frame does not
contain a visible bolt, so its compact trial reports unavailable rather
than offering a different rendered scene.

The demanding Bubbles development renderer averaged 23.24 presentations/s
in a 6.5-second window after 20 minutes inside the actual Note 8
landscape Clock. The longest interval was 1,119.54 ms. The complete
digits appeared in all nine ending Android captures. The existing CSS
renderer measured 4.59/s in a separate short initial window with the same
settings. The compiled candidate reproduced the CSS comparison's
phase-specific right-edge color difference. A CSS paint-bounds probe
did not reduce it. Those measurements leave demanding Note 8 Bubbles
below acceptance.

A separate S22 Ultra APK comparison rendered default Bubbles at 59.07/s
after a 20-minute visible portrait hold. Both Samsungs then ran the
corrected Roaming Sweep and Starlight prototypes through the packaged
Clock WebView. In short landscape samples the Note 8 measured 43.27/s
and 51.83/s, and the S22 Ultra measured 60.00/s and 59.24/s. The signed
fixtures verified rendered digits and used synthetic access without
external requests. These prototypes still need sustained and matched
in-motion visual acceptance before replacing the installed renderers.

The Moto X Pure Edition completed 19 real-time fullscreen trial
lifecycles in the earlier candidate. Roaming Sweep and Starlight showed
intermittent black Android captures in their rechecks. The Moto later
became unstable, so this follow-up made no device changes or new Moto
performance claims. The oldest-device acceptance and compatibility
classification remain open.

Two packaged candidate holds then stayed visible for 20 minutes,
sampled independently. In the ending 6.5-second window, Note 8 Roaming
Sweep averaged 31.92 presentations/s with 49.10 ms p95, a 77.52 ms
maximum and 20 gaps above 40 ms. The average clears 30/s while the
gaps leave steady pacing unverified. S22 Ultra Starlight averaged
59.08/s with a 20.18 ms p95, a 30.16 ms maximum and no gaps above
40 ms. Both used the same signed scaled-glow fixture with synthetic
access and no external origins. The fixtures were removed afterward.

## Physical fullscreen trial inventory

The accumulated physical browser receipts cover real wall-clock expiry
for all 81 premium trials across the Moto X Pure Edition, Note 8, and
S22 Ultra on the recorded builds. Trials used synthetic access. Each
observed case verified a fullscreen Clock face, restoration of the
previous selection, and unchanged saved settings. The latest batches
added 21 Note 8 and 24 S22 Ultra cases on `f266b40b`, plus 11 S22 Ultra
cases on `c68db8e5`. The cases in these three batches expired within
29.77–30.15 seconds of observed readiness. These runs establish trial
lifecycle coverage across the catalog. Sustained frame pacing, full
visual acceptance, and packaged WebView coverage remain separate
physical gates. Executing the candidate registry returned all 81
enabled premium Clock IDs as eligible, including Electric Storm,
Scanline, and Fluid Infusion. The readiness check still controls when
each eligible trial can start its timer on the active device.

The corrected note for older phones remains in force. No device
commands were issued to the Moto X during this follow-up after the
reported restart. Temporary Samsung browser tabs and APKs were
removed. The original Note 8 Clock was verified in landscape
fullscreen, and the S22 Ultra rotation was restored.

A separate Note 8 Roaming Sweep experiment tested whether the hidden
source SVG was adding material compositor work. At matching settled
canvas dimensions and blur, three baseline trials reached
55.39–55.81 presentations/s. Detaching the 200 source animations with
the same Canvas clock and suppressing repeated style assignments
reached 55.79–56.13/s. Both variants had about 33.44 ms p95 intervals.
The change did not show a material benefit above normal interleaved
run variation. SVG fallback differed in controlled desktop snapshots,
so the variant stays diagnostic.

## Correction review

CodeRabbit completed all 78 selected paths in `ae1c6d76..a4d2aafb`.
GitHub Codex reviewed the same head and flagged the missing compact
Dither redraw. The subsequent group uses current framebuffer revisions
and bounded redraws for preview renderers that can continue as stills.
Soapfilm, Light Pillar, Light Rays, Lightfall, and Line Waves continue
drawing at supported viewports while visible and motion is allowed.
With app-level or idle reduced motion, those trial renderers stay
unmounted. The fullscreen trial uses its CSS fallback and displays
“Live preview unavailable.” The separate picker uses a poster when
motion is disabled.

After a verified trial starts, a tint that cannot produce a visible
frame leaves Reset available until the original deadline. Initial
capability failure and context loss remain terminal. The development
comparisons use the allocated WebGL drawing buffer and record the
active renderer through startup and fallback. Browser test fixes cover
actual sampled pixels, static stops, stale resize frames, deadline
retention, and delayed texture loading. [CodeRabbit review](https://github.com/dsbowersock/atmoshaper/pull/262#pullrequestreview-6233616724) · [Codex review](https://github.com/dsbowersock/atmoshaper/pull/262#pullrequestreview-6233502933)

## Installed decorative WebView viewport

The packaged Clock on the Galaxy Note 8 reported a 412 × 846 CSS-pixel viewport and a zero media-query height. On the Note 8 and S22 Ultra, Arc Currant showed a static frame because the compact motion query was active. Chromium can force a zero layout height for WebViews whose layout height is wrap-content. Set the decorative WebView's layout parameters to match its Compose parent in both dimensions. The Clock still controls the screen size, and the effect keeps its existing compact and reduced-motion rules. [Chromium layout source](https://chromium.googlesource.com/chromium/src/%2B/d0ef9df6be5983f6df7e4e050bbad4eb5030e7a2/android_webview/java/src/org/chromium/android_webview/AwLayoutSizer.java)

In installed portrait, the patched S22 Ultra measured 384 × 824 through CSS media queries and restored Arc Currant motion at 49.12 presentations/s in a short sample. The Note 8 used the same packaged web assets as its baseline and measured 412 × 846 through media queries. Arc Currant resumed at 27.34 presentations/s. A separate live renderer probe counted 37 WebGL draws before reduced motion, zero while it was active, and 36 after it was cleared. This verifies the layout correction and the motion preference. Steady older-device cadence remains open.

## Integrated Clock performance follow-up

The integrated Roaming Sweep renderer uses a sharp Canvas surface for its
paths and a smaller glow surface. The ordinary website Clock on the Moto X
Pure Edition sustained 40.92 presentations/s after a 20-minute landscape
hold at 1.8× speed, 2 px arcs, and 20 px glow. The 95th-percentile interval
was 25.35 ms and the longest interval was 44.95 ms, with three intervals
over 40 ms in the ending sample. The independent Android presentation
sample reached 40.23/s near the end of the hold. On the S22 Ultra, the
installed offline Clock WebView reached 59.87/s in its ending sample
with an alternate color pair and the authored numeric settings.
Matched phases on the Moto X preserved the path geometry, glow, and
custom palette. The SVG implementation remains the fallback.

Equalizer's integrated Canvas renderer sustained 59.85 presentations/s
on the Note 8 website Clock after a 20-minute landscape hold at 80 bars
and 18 px blur. Its ending sample measured 16.73 ms at the 95th
percentile, with an 18.06 ms longest interval. The S22 Ultra installed
WebView reached 57.62/s with 24 bars, zero blur, and an alternate color
pair. Its ending sample measured 21.80 ms at the 95th percentile and
the independent Android sample reached 52.45/s. These measured
configurations support individual compatibility observations. Equalizer
can recover to its authored CSS renderer when Canvas is unavailable.

The integrated Starlight renderer draws its ray core and halo together
in WebGL and recovers to the authored Canvas renderer on failure. The
ordinary website Clock on the Moto X Pure Edition sustained 59.85
presentations/s at a 20-minute demanding hold with 200 rays, 8× warp,
intensity 6, radius 35, and ray length 220. Its ending sample measured
20.93 ms at the 95th percentile and a 38.15 ms maximum. The
independent Android sample reached 59.84/s. The Android framebuffer
attachment correction keeps the halo storage associated with the
current canvas dimensions through initial mount and resize. The S22 Ultra's
installed offline Clock held the corrected WebGL renderer for 20 minutes.
At the active 60 Hz refresh rate, the ending WebView sample reached
54.71 presentations/s, with a 36.05 ms 95th-percentile gap and a 39.22 ms
maximum. A separate near-end Android app-layer sample reached 42.61/s
with a 50.00 ms 95th-percentile gap. The installed result remains below
full refresh. The packaged bridge regression verifies that it reports
ready with the first active frame and keeps the Clock visible after the
same effect repaints in Canvas following WebGL loss.

The production-style guest runner on `d6b06a2e` repeated all 81
eligible fullscreen previews through the acquisition entry point.
Each case rendered a Clock face, verified the fullscreen element,
advanced a virtual clock through the 30-second deadline, restored the
original background and saved settings, and made no unsolicited
commerce request. The earlier real-time phone trials remain a separate
receipt for timer behavior on hardware.

The newer physical picker comparison exercised Bubbles, Geometric Current,
and Ripple Grid in S22 Ultra Chrome. On warm reopen the first recorded motion
arrived in 225–360 ms and the centered live renderers reported readiness in
373–524 ms. Both variants measured about 16.8 ms at the 95th percentile for
page callbacks in these short samples. Each warm swipe changed the centered
card and closing restored the Clock. On the Note 8, a separate Bubbles touch
repeat changed the centered card and restored the Clock in both variants.
The video had a 66.8 ms callback p95 and the live card measured 434.2 ms
on that repeat. These physical observations support the recorded approach
for the production gallery with the existing poster and reduced-motion
behavior. [Picker comparison](2026-12-07-clock-picker-preview-comparison.md)

The authored-default Bubbles WebGL candidate reached 59.41 presentations/s
after 20 minutes in the Note 8's ordinary landscape Clock. Its ending
p95 was 16.74 ms with no gaps over 40 ms. The independent Android sample
reached 59.86/s. In the short paired comparison, CSS reached 13.55/s
before the candidate and 13.26/s afterward. Three matched physical
phases differed by at most three RGB levels in the measured edge strips.
The website Clock and its live trial use this renderer at exact
authored defaults. The trial retains its original CSS startup and
deadline. Customized settings and the WebGL fallback use authored CSS.

The wide-blur Bubbles comparison on the Note 8 reached 33.46
presentations/s after its 20-minute demanding hold. The ending sample
included six gaps above 40 ms and one of 1,202.19 ms. Matched custom
frames also exposed differences in the inner goo composite. The brief
improvement is insufficient for the demanding profile, which retains
the authored CSS renderer.

On the Note 8, two installed instrumentation checks timed out during
recreation with continuously animated artwork. A separate run on
`d6b06a2e` used Solid Color and disabled seconds updates so the
automation could observe the Activity lifecycle. Both checks passed
with a replacement Activity in the opposite orientation. They verified
Clock reopening, fullscreen controls, and persistence of the saved
time format. The original app remained outside the test package. The
fixture and test packages were removed and the rotation and animator
settings were restored.

The installed S22 Ultra portrait sweep on `9e9d3447` completed 21
fullscreen checks using the separately signed fixture. It paired the
authored and alternate colors on Scanline, Filament Waves, Neon Survey,
Halo, Arc Currant, Bubbles, Roaming Sweep, Equalizer, and Starlight. It
also exercised the saved motion-off setting on Arc Currant, Bubbles,
and Starlight. Paired Android captures showed the Clock digits in
every case. The test observed zero outside requests and restored the
foreground app, radio state, and rotation after removing the fixture.
The earlier signed all-catalog runs on both Samsungs mounted all 81
packaged effects. The newer sweep adds in-motion and alternate-color
evidence for the representative subset.

On the Moto X, Descent's full-resolution compositor candidate reached
33.32 presentations/s in a short default-settings sample, up from
12.31/s on the existing renderer. After 20 minutes it reached 28.38/s
in Chrome and 29.45/s on Android. The ending Chrome p95 was 43.30 ms,
with 27 gaps over 40 ms. A separate 96-line and 96-disc comparison
reached 26.92/s in Chrome and 27.14/s on Android with the candidate.
A narrower compositor still reached only 28.85/s in Chrome and
included a 223.16 ms gap. Those full-Canvas upload experiments remain
diagnostics.

The next Descent candidate draws the moving rings and particles in WebGL
around the cached authored wireframe, without uploading the full Canvas
each frame. The Moto X ordinary landscape Clock sustained 59.86
presentations/s at the authored defaults after 20 minutes. Its ending
p95 was 19.97 ms, with two gaps over 40 ms and a 43.27 ms maximum. The
independent Android sample reached 60.29/s. The Note 8 sustained 59.54/s
with 96 lines and 96 discs after 20 minutes. Its ending p95 was 16.74 ms
with one gap over 40 ms. The independent near-end Android sample was
59.38/s. Authored controls in the matching local fixture reached 15.42/s
at Moto defaults and 19.19/s at the demanding Note 8 profile.

Both phone captures retained the wireframe, glow and all Clock digits.
Across 28 matched frames in both palettes at the original wireframe
backing, the 99th-percentile RGB channel error was 4–7 out of 255,
with isolated edge differences up to 25. The website uses the instanced path where
available and repaints the authored Canvas after recoverable WebGL loss.
The fullscreen trial keeps its original deadline after recovery. The
packaged Clock uses its existing Canvas renderer.

The S22 Ultra motion-off captures exposed moving Bubbles and Arc Currant
artwork with the saved motion setting off. The packaged correction pauses
Bubbles' CSS animations and applies the saved preference to Arc Currant's
WebGL scheduling. The compiled bridge regression covers both motion
settings and keeps the selected effect visible when paused.

The rebuilt installed Clock on the S22 Ultra repeated all six paired
Arc Currant and Bubbles cases on `af866175`. Both alternate palettes
showed movement with motion enabled. The paused captures were identical
in both measured background bands, and the selected effects and Clock
digits remained visible. The fixture was removed and the foreground
app, radios, and rotation were restored.


## December 8 integrated candidate acceptance

On `a71635b120bfb3beb6bb9674494b80db90172bc5`, the ordinary production
Clock passed all 84 enabled backgrounds in portrait and landscape. Every
case mounted visible artwork and kept the time legible in fullscreen
using synthetic subscriber access. No graphics-context events or outside
origins were observed. All 81 eligible guest fullscreen trials passed on
the same build. The cases verified playable fullscreen, an expiry anchored
to renderer readiness, restoration of Solid Color, and unchanged saved
settings. The first concurrent run overloaded the test host. Its four
renderer-readiness misses passed when repeated serially.

On the Galaxy Note 8, the same production Clock used the instanced
Descent path with 96 lines and 96 discs. The short sample reached 59.55
presentations/s, with a 16.75 ms p95 and no gaps over 40 ms. The Moto X
Pure Edition used the same path at defaults and reached 60.02/s, with
20.92 ms p95 and one gap over 40 ms. Its independent Android layer
sample reached 59.86/s. These compiled-build samples supplement the
20-minute before-and-after evidence above. The Note 8 also tested
Bubbles, Descent, and Starlight in real guest fullscreen. The optimized
paths were visible and each trial closed about 30 seconds after
readiness. Each restored the previous selection and saved fixture.

The separately signed installed S22 Ultra build exercised authored and
alternate Descent colors with motion on and the alternate colors with
motion off. The moving captures changed in both measured background
bands. The paused capture pair was pixel-identical in those bands, with
all digits visible. The fixture observed no outside requests, then
restored the foreground app, radios, and rotation. Temporary browser tabs
were closed and the Note 8 original Clock was restored in landscape
fullscreen.

The sustained results apply to their recorded device, host, and
settings. Arc Currant on the Moto X Pure Edition, demanding customized
Bubbles on the Note 8, and Descent's authored Canvas fallback on older
hardware still have the limitations listed in the compatibility guidance.
Newer hardware was measured at its active 60 Hz. A broader Android
performance tier still needs wider physical coverage.
