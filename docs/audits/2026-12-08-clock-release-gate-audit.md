# Clock release gate audit for PR #262

The initial audit compared application and test head `f49320620969f018ef3ebd5f108b5bb20f218e45` with base `14f0c27d4ca2410bf79a4b3a3d05cced60dbdc18`. The [parent spec](https://github.com/dsbowersock/atmoshaper/issues/247) and [Clock performance plan](../superpowers/plans/2026-12-06-clock-background-performance.md) define the release requirements. The [integrated evidence](2026-12-07-clock-release-candidate-261.md) preserves the per-ID matrix and individual run scope.

**Passed** indicates evidence for the stated condition. **Failed** indicates measured or implemented behavior outside the requirement. **Needs evidence** indicates missing or insufficient verification. An **allowed exception** records a verified scope decision, such as evaluating the ordinary web Clock before proposing a separate legacy implementation. The owner approved steady 30 fps on older and newer devices when playback is visibly smooth and runs at the intended speed. The display’s active refresh rate remains the preferred target where practical.

| Ticket | Passed or allowed scope | Failed or needs evidence |
| --- | --- | --- |
| [#247](https://github.com/dsbowersock/atmoshaper/issues/247) | **Passed** 84-ID inventory and rendering review, ordinary fullscreen mount and legibility in both orientations, offline browser suite, measured picker selection, and 81 eligible guest trial lifecycles. **Allowed** a steady, visibly smooth 30 fps at intended speed on older and newer devices, recorded/static picker when comparison supports it, and testing the regular website before considering a separate legacy Clock. | **Failed** demanding Note 8 CSS Bubbles, installed Note 8 Convergence, Moto X stock Hypercube, Note 8 DNA smoothness, and installed Note 8 Skybreak with alternate colors. **Needs evidence** broader sustained physical WebView and browser coverage. The updated Signal Comets renderer passed the tested Moto X stock web and S22 Ultra installed alternate profiles. The scoped Arc Currant and 96-line, 96-disc Descent Canvas fallback tests also passed. |
| [#248](https://github.com/dsbowersock/atmoshaper/issues/248) | **Passed** targeted Note 8 and newer-device comparisons, demanding bars and blur on the Note 8, controls and saved behavior regression suites, and shared Music regression checks. [Equalizer](2026-12-07-clock-equalizer-candidate.md) | **Needs evidence** matched physical startup/resource costs for all compared hosts and settings where observable. |
| [#249](https://github.com/dsbowersock/atmoshaper/issues/249) | **Passed** separate renderer comparisons, sustained Note 8 default Bubbles and Moto X demanding Roaming Sweep, newer installed samples, and tested preservation of controls and presets. [Comparisons](2026-12-07-clock-bubbles-roaming-sweep.md) | **Failed** Note 8 demanding CSS Bubbles cadence. The latest customized GPU candidate sustained 59.85 presentations per second in its ending sample and changed the glow in matched phases. It remains outside the integration branch. **Needs evidence** fidelity-preserving customized rendering and a passing sustained repeat. |
| [#250](https://github.com/dsbowersock/atmoshaper/issues/250) | **Passed** separate active-renderer comparisons, elapsed-time Descent regression checks, sustained optimized Descent on Note 8 and Moto X, and demanding Starlight on Moto X. [Descent and Starlight](2026-12-07-clock-descent-starlight.md) | **Passed** 96-line, 96-disc Canvas fallback sustained on the Note 8 and Moto X. The [combined-overlay runs](#descent-canvas-fallback-with-combined-overlays) apply to Chrome 119 landscape. **Needs evidence** optimized/fallback parity and cadence on physical installed hosts, and intended visual motion under representative newer-device load. |
| [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | **Passed** individual CSS/DOM inventory and dispositions, representative inputs, alternatives examined for suspect renderers. | **Failed** Moto X landscape Hypercube and Note 8 DNA smoothness at authored settings. **Passed** the scoped sustained and matched Signal Comets tests for Moto X stock website Clock and S22 Ultra alternate installed Clock. **Needs evidence** sustained checks in the remaining configurations. |
| [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | **Passed** unique catalog IDs, overlapping direct Compose paths accounted for, Android packaged browser and installed emulator checks for offline access, settings, and motion, and the exact installed Note 8 alternate Simulation retest below. [Canvas and native](2026-12-07-clock-canvas-native-review.md) | **Needs evidence** sustained physical ordinary browser, packaged WebView, Previous Tools, and direct Compose sessions at applicable settings. |
| [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | **Passed** WebGL IDs 1–23 and dispositions, representative controls and screening, and Arc Currant missing-scene correction. [First half](2026-12-07-clock-webgl-first-half.md) | **Needs evidence** sustained representative physical verification for the batch. Stock Arc Currant passed the scoped landscape checks on Moto X and S22 Ultra. Moto X portrait held the presentation floor and matched the authored speed and appearance. Its explicit Motion Off check passed. S22 Ultra stock portrait passed the measured build’s [sustained cadence and matched speed checks](#s22-ultra-stock-arc-currant-portrait-receipt). The measured Moto X demanding profile passed sustained presentation and matched speed checks in both orientations. Other demanding configurations and hosts remain open. |
| [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | **Passed** WebGL IDs 24–46 without overlap, per-effect dispositions and representative-settings screening. [Second half](2026-12-07-clock-webgl-second-half.md) | **Needs evidence** sustained physical presentation, motion and support across remaining recorded profiles and hosts. |
| [#255](https://github.com/dsbowersock/atmoshaper/issues/255) | **Passed** Moto X Android/Chrome readback, ordinary Clock startup, controls, fullscreen and saved state, representative warmed successes and limitations recorded. **Allowed** defer a separate legacy Clock based on working basic behavior and effect-specific limits. [Below Android 9](2026-12-07-clock-web-below-android-9.md) | **Needs evidence** for broader Android 7/8 compatibility claims, beyond the required Moto X example. |
| [#256](https://github.com/dsbowersock/atmoshaper/issues/256) | **Passed** centered-live CSS/Canvas/WebGL prototypes, video/poster comparison, later Note 8 and S22 warm picker evidence, rapid switching, motion policies and fallback/lifecycle checks. [Picker comparison](2026-12-07-clock-picker-preview-comparison.md) | **Needs evidence** newer physical cold open and sustained browsing with input and visible Clock pacing measurements. |
| [#257](https://github.com/dsbowersock/atmoshaper/issues/257) | **Passed** recorded/still rollout and fallback coverage across the catalog, offline artwork, motion preferences, selection and access, and lifecycle regression checks. [Picker rollout](2026-12-07-clock-picker-rollout.md) | **Needs evidence** full physical picker coverage in applicable installed hosts and constrained networks. |
| [#258](https://github.com/dsbowersock/atmoshaper/issues/258) | **Passed** explicit guest start, 30 seconds from readiness, expiry and explicit exit, previous selection restoration, and synthetic credit/entitlement checks. | **Passed** ordinary WebGL 1 trial rendering on the tested Note 8 browser, with WebGL 2 disabled, for Scanline, Electric Storm, and Fluid Infusion. **Needs evidence** for newer physical trials and renderer parity in browsers without bitmap worker support. The previous WebGL 2 path is retained for those browsers and disclosed in the purchase guidance. |
| [#259](https://github.com/dsbowersock/atmoshaper/issues/259) | **Passed** temporary controls, presets and reset, unchanged stored settings and access, and synthetic individual, credit and collection journeys. | **Needs evidence** completion of the affected ordinary-host parity and physical checks under the parent. |
| [#260](https://github.com/dsbowersock/atmoshaper/issues/260) | **Passed** Android 9 installation floor, separate below-Android-9 browser guidance, measured Android 9 browser and Android 16 installed profiles, available live preview, and synthetic purchase continuation with unchanged entitlements. | Observations apply to the tested device, renderer, effect, and settings. The guide directs customers with other configurations to the fullscreen preview when available. |
| [#261](https://github.com/dsbowersock/atmoshaper/issues/261) | **Passed** 84-ID accounting, full-catalog two-orientation browser sweep, CI pinned signed offline browser check, 81 expiry/restoration cases, and picker/trial/acquisition integration. | **Failed** demanding Note 8 Bubbles, Note 8 installed Convergence, Moto X stock Hypercube, Note 8 DNA smoothness, and installed Note 8 Skybreak with alternate colors. **Needs evidence** broader sustained physical and installed renderer verification, including warm profiles across the Note 8 and S22 Ultra. |

## Physical evidence needed for release

Keep the production Clock, installed Compose Clock, packaged WebView, and Previous Tools observations identifiable. For each remaining animated profile, capture actual presentations and Clock visibility at fixed viewport, settings, refresh, orientation, and power conditions. Record any long pauses and verify intended speed with comparable captures. Pair any candidate change with the same baseline and a static control. The older-device gate requires visually smooth sustained motion at the intended speed and at least 30 fps in the measured setup.

- Moto X browser: investigate the measured Hypercube cadence failure and verify other demanding renderer profiles where applicable.
- Galaxy Note 8 browser: test demanding custom Bubbles with matched blend, blur, and motion. The [Descent correction-range retest](#descent-correction-range-retest) covers the forced 96-line, 96-disc Canvas profile in Chrome 119 landscape. Broader installed Descent comparisons are still open.
- Galaxy Note 8 and S22 Ultra installed app: fill the sustained packaged and Previous Tools host matrix; verify moving and motion-off frames, all Clock digits, saved controls, fullscreen, and restoration. Existing fixture mounts and selected warm cases cover only their listed effects and profiles.
- Newer physical reference: finish the missing cold/sustained picker comparisons and verify warm production/installed motion at the active display refresh where practical.

The Windows ADB forward initially returned EOF. It was restored for the Moto X and Note 8 and each device was verified before targeted testing. The S22 Ultra was unavailable during the follow-up.

## Corrections and independent checks

The purchase guidance now includes the measured Moto X Canvas fallback for Descent and distinguishes the earlier Moto X CSS Bubbles result from the customized CSS observation on the Note 8. It still offers a live trial for unverified setups and leaves checkout available for use on another device. The production browser QA build and all six targeted Chromium 148 desktop/mobile cases passed, covering the guide, collection disclosure, and Descent trial recovery.

A Chromium 148 diagnostic reused the existing Descent clipping region across consecutive clipped disc draws. The 12 matched synthetic frames were byte-identical. The 120-frame rounds were roughly 106–110 ms for the grouped clip and 144–147 ms for per-disc clipping, with readbacks in both variants. This is a local drawing-path lead. The ordinary fallback and the phone's compositor still need matched verification. Replacing the particle path with direct rectangle fills changed sampled pixels and was rejected.

The existing Moto X Arc Currant raster-floor probe reached about 30 presentations/s with simplified artwork, but 60 gaps exceeded 40 ms in 6.6 seconds. This failed steady-motion acceptance even before restoring the approved artwork. The production shader is retained while geometry, rendering and composition alternatives are tested.

### Reconnected-device and review follow-up

- Note 8, production website at `e54190f4`, Chrome 119. At 96 lines and 96 discs, cancelling the system glow animation visibly restored animated Canvas with the Clock digits present. Clearing the preference restored instanced WebGL and kept the digits visible. The restored renderer reached 59.56 presentations/s in the short trace, with 16.73 ms p95 and one gap over 40 ms. This closes the earlier missing preference-change repeat. The short trace measures the restored GPU path.
- Moto X, production website at `e54190f4`, Chrome 119. Arc Currant's authored landscape baselines repeatedly averaged approximately 10 presentations/s. A shader rewrite reached 12.12/s at 155.57 ms p95. Lowering the backing to DPR 1.25 reached 19.35/s at 79.27 ms p95. DPR 0.75 reached 31.99/s but had 79 gaps over 40 ms in the short sample and 52.81 ms p95. Three fixed-phase background bands showed small changes from the baseline. DPR 0.625 with a 30 fps submission schedule reached only 24.16/s. None qualifies for the performance floor or a shipping renderer change.
- The compatibility guide now includes the tested settings behind the reported Note 8 and S22 Ultra results. The same scoped limitations appear in the picker guide and in purchase notices. Existing owners can read them from the picker without starting acquisition.
- The `e54190f4` hosted offline test completed the 84-renderer sweep and timed out waiting five seconds for Arc Currant's packaged motion-on receipt. The same head passed locally with pinned Chromium 148. The targeted packaged motion checks now use the native Clock's eight-second startup budget. This applies to test readiness. The physical steady-motion requirement is unchanged.

### Installed Electric Storm correction

A Note 8 Home Clock sweep mounted all 14 test cases across Scanline, Electric Storm, Fluid Infusion, Arc Currant, Bubbles, and Descent. The same captured background bands moved in the other motion-on profiles and stayed still in the paused Arc Currant and Bubbles profiles. Electric Storm's authored and alternate motion-on bands were unchanged between both captures. The Clock digits stayed visible in the inspected frames.

A second Note 8 portrait test held the Electric Storm shader at matched phases. The old precision showed almost no bolt at 1 second and none in the measured bands at 3 or 9 seconds. A full high-precision probe restored it in all three captures, whereas raising only the flicker hash's precision left the fault. The shader now uses high precision when supported. The same authored shader math compiled to pixel-identical output in 12 matched desktop Chromium frames covering both orientations, defaults and demanding controls. The installed probe also recorded continuing draw calls when the saved Motion setting was off. The offline motion check reproduced that failure and passed after the renderer began honoring the saved preference. The exact-binary Note 8 repeat is recorded below. Newer-device acceptance remains open.

The saved Motion Off correction also keeps Electric Storm visible at a fixed authored phase for nonzero speed. An offline pixel probe reproduced the empty paused frame and verified a visible bolt after the change. Scanline and Fluid Infusion had the same saved-motion omission. In the original packaged fixture, both kept drawing at the same counts after Motion Off as with Motion On. The renderers now honor the saved preference through their existing still-rendering paths. The pinned offline suite passes the on/off checks for all three effects and still covers the 84-background offline catalog.

The Note 8 demanding custom Bubbles hold reached 5.56 presentations/s after 20 minutes with 283.87 ms p95. Three smaller CSS filter surfaces stayed near 6 presentations/s and offered no sustained benefit over the paired control. With 96 Descent lines and discs and WebGL deliberately unavailable, the normal Note 8 Canvas path presented 15.05 and 17.26 frames per second on either side of the grouped-clip candidate at 15.13. Demanding custom Bubbles remains below the floor. The same Descent browser profile passed the later correction-range retest. Broader installed Descent verification remains open. [Descent retest](#descent-correction-range-retest)

In the follow-up, paused Fluid Infusion renders one step of its own simulation with the selected palette. The saved Motion Off checks now also confirm that an active Clock route cannot restart those renderers. The browser fixture reads a colored frame for paused Electric Storm and Fluid Infusion, then verifies that the frame loops stop.

The production Moto X Clock held Arc Currant at authored settings for 20 minutes and reached 12.80 presentations/s in the ending sample, with 80.64 ms p95 and 83 gaps over 40 ms. This was the original baseline. The later stock portrait and landscape Moto X retests passed after the renderer correction. Untested Arc Currant profiles are outside those results.

The isolated APK from `e15052dc` passed nine installed Note 8 Home Clock cases across Electric Storm, Scanline, and Fluid Infusion. The normal and alternate palettes showed motion, the paused captures kept their scenes and showed no background pixel changes in the sampled bands, and the Clock digits remained legible in the inspected captures. The Android debug fixture was removed and foreground, rotation, radio, and display state were restored.

The correction also reuses the paused Fluid Infusion frame at an unchanged size and keeps it frozen through a visibility change. A duplicate resize and a hide/show sequence previously submitted 74 and 37 extra WebGL draws, respectively. The pinned offline fixture now observes zero in each case.

### Review corrections

The Descent trial now returns to recovery if a resize leaves its Canvas wire layer unavailable, then resumes with its original deadline after a complete redraw. Scanline starts a fresh pixel probe after returning from a hidden startup. Fluid Infusion accepts renderable half-float WebGL 2 targets on devices missing full-float support. The Electric Storm deadline checks use a controlled clock, and the Starlight check compares the attached halo texture’s actual storage with the expected downscaled viewport. These changes address the CodeRabbit findings on `e15052dc`.


### Additional installed and trial checks

On `b08aa126`, the Note 8 Home Clock passed 21 fullscreen landscape captures across Scanline, Filament Waves, Neon Survey, Halo, Arc Currant, Bubbles, Roaming Sweep, Equalizer, and Starlight. Two palettes moved in each effect, and the three explicitly paused profiles stayed still in the sampled background bands. The inspected Clock digits stayed legible. In Previous Tools, Scanline, Electric Storm, Fluid Infusion, and Descent all moved with both tested palettes. Their Motion Off checks retained the static underlay, with no changes in the sampled edge regions. Two direct Compose journey tests passed for Solid Color reentry and recreation and In Transition's retained radial gradient. The temporary packages and tabs were removed, and device state was restored.

Scanline, Electric Storm, and Fluid Infusion verify a fullscreen trial with the ordinary Clock WebGL 1 renderer when bitmap workers are available. The worker checks actual rendered color. If bitmap verification APIs are absent or the bitmap worker fails, the trial uses the previous WebGL 2 verifier on a fresh canvas within the existing deadline. Fluid Infusion uses renderable half-float targets when 32-bit float blending is unavailable. On the Note 8, the WebGL 1 candidate started on all three effects with WebGL 2 disabled, showed the Clock and effect, expired after approximately 30 seconds, and restored the prior selection and saved settings. These receipts cover the tested browser, effects and settings. The older-device cadence results and publishable Android performance tiers remain open.


### December 9 Descent and Arc Currant physical retest

- **Descent on Galaxy Note 8, Chrome 119.** The updated Canvas fallback used 96 wire lines and 96 discs in fullscreen landscape with WebGL deliberately unavailable. After 1,200.36 seconds the ending sample was 47.49 compositor presentations per second with a 33.43 ms p95 and a 35.24 ms maximum gap. No ending gap exceeded 40 ms. The original glow clock ran at playback rate 1, and five matched device phases had a 99th-percentile channel difference of at most 5 out of 255 in the measured background bands. The browser preference restored the authored static glow and clearing it restored the animated glow. A simulated auxiliary Canvas loss returned to the original particle drawing while digits remained visible.
- **Stock Arc Currant on Moto X Pure Edition, Chrome 119.** The updated online renderer ran for 1,201.40 seconds in landscape at 732 × 412 CSS pixels. The ending native sample measured 59.82 presentations per second with a 16.88 ms p95 and a 33.14 ms largest gap. No ending gap exceeded 40 ms. Matched phase comparisons retained the line geometry and colors. Warm captures showed movement with legible digits.
- **Stock Arc Currant on Galaxy S22 Ultra.** The ordinary landscape browser Clock ran for 1,201.68 seconds and measured 60.00 Chrome compositor presentations per second in its ending sample with a 16.67 ms p95. The separate stock fullscreen purchase trial used the updated renderer, kept digits visible, expired after 30.10 seconds and retained the original saved settings. Its fixture made no commerce requests. The tested phone sessions restored rotation and closed their temporary tabs.
- **Demanding Descent Canvas fallback on Moto X Pure Edition, Chrome 119.** The earlier 96-line, 96-disc fallback at 732 × 412 CSS pixels repeated at 20.34 and 20.53 compositor presentations per second with p95 gaps of 59.86 and 56.45 ms. The normal instanced WebGL renderer has a separate passing receipt. The later [combined-overlay run](#descent-canvas-fallback-with-combined-overlays) reached 41.06 presentations per second.
- **Demanding Bubbles on Galaxy Note 8 remains open.** The authored CSS renderer stayed below the motion floor. Short Canvas experiments improved cadence and reproduced unfiltered colors closely, while the combined glow filters changed the visible output in two matched phases. Customized Bubbles still uses the authored renderer.

### Installed S22 Ultra Bubbles with alternate colors

The Galaxy S22 Ultra (SM-S908U1, Android 16) ran the offline Home Clock WebView from `b988a518` with colors `#F083B7` and `#79E5FA` for 1,200.49 seconds. The ending Chrome compositor sample measured 58.39 presentations per second at a 60 Hz active display mode. Its p95 gap was 25.12 ms, its longest gap was 32.23 ms, and no gap exceeded 40 ms. Digits stayed legible in the captured frames. The fixture made no external requests. The separate test app was removed and the original foreground, radio, and rotation state were verified. The installed surface accepts a color pair and the motion setting, so this receipt applies to that alternate-color profile.

### Descent Canvas fallback with combined overlays

The fullscreen website rendered the wire, particles, scanlines, and tint on one Canvas when WebGL was deliberately unavailable. Both phones used Chrome 119 in landscape with 96 lines and 96 discs and the original colors.

| Verified profile | Ending sample | p95 gap | Longest gap | Gaps over 40 ms |
| --- | ---: | ---: | ---: | ---: |
| Moto X Pure Edition, 732 × 412 CSS pixels, DPR 3.5, 1,216.37-second hold | 41.06 presentations/s | 25.79 ms | 38.00 ms | 0 |
| Galaxy Note 8, 846 × 412 CSS pixels, DPR 3.5, 1,214.36-second hold | 59.85 presentations/s | 16.74 ms | 20.35 ms | 0 |

The CSS phase advanced at playback rate 1 during both holds. Clock digits remained legible. In five phase-matched images on each phone, the measured background bands had a 99th-percentile channel difference of at most 11 out of 255. The desktop and mobile trial checks confirmed that losing the composed Canvas returns to the authored wire and glow and retains the trial deadline.

### Installed Falling Sky on Galaxy Note 8

The signed offline Home Clock fixture retained the authored dark backdrop with both the supplied and alternate meteor palettes. The alternate head and tail colors were visible on the authored backdrop. The installed animation ran with Motion on and paused when Motion was off. Matched two-frame captures showed thin streaks against the dark field and readable digits in all three profiles. The isolated app was removed and the original display, foreground, radios, and rotation were restored. This run checked physical appearance and motion controls.

### Stock Arc Currant in Moto X portrait

The production-browser test used Chrome 119 on the Moto X Pure Edition in ordinary portrait fullscreen at 412 × 732 CSS pixels and DPR 3.5. The stock atlas activated, and the Clock continued drawing with readable digits and the selected background through the 1,200.11-second hold. Across 26 presentation samples the rate stayed above 58.48 presentations per second. The final sample measured 60.32 per second with a p95 gap of 16.98 ms. The largest ending gap was 17.52 ms. Three end-of-hold captures showed the moving bands with legible digits. The original tab and rotation were restored. In a separate same-viewport test on the same renderer source, the ordinary shader with atlas allocation denied advanced at 0.99934 times elapsed time. The atlas advanced at 1.00030 times elapsed time. Three pairs at the same motion phases differed by at most 5 of 255 at p99, with a maximum individual channel difference of 16. A separate ordinary Clock check confirmed that explicit Motion Off retained the saved Arc Currant selection, showed legible digits, and held the static image across two captures with a maximum channel difference of 1 out of 255. Motion On restored moving playback. The original tab and rotation were restored.


### Demanding Arc Currant on Moto X

At 732 × 412 CSS pixels and DPR 3.5 in Chrome 119 landscape fullscreen, the original renderer produced about 6.95 presentations per second in the short screen with 12 top, 16 middle, and 12 bottom lines and 1.6× speed. The atlas held the same profile for 1,200.738 seconds. All 26 presentation samples were at least 58.90 per second. The ending sample measured 59.82 per second, p95 16.86 ms, with a largest gap of 33.22 ms and no gap over 40 ms. Five gaps exceeded 40 ms across the sampled windows, with a largest gap of 49.79 ms.

The matched speed check measured the candidate at 1.60046 times elapsed seconds against the 1.6× authored setting. Three captures at matching motion phases differed by at most 5 of 255 at p99, with a maximum individual channel difference of 16. The time digits and saved selection stayed visible, and the original tab and rotation were restored. The 16-line-per-band, 4× corner held 59.88 presentations per second in a separate 91-second screen. Sustained acceptance applies to the measured 12/16/12 preset.


### Moto X CSS background performance screen

The ordinary Clock ran in Chrome 119 landscape fullscreen at 732 × 412 CSS pixels and DPR 3.5 with the supplied settings. Three recent native presentation windows were sampled after 15, 30, and 45 seconds. An idle Solid Color control had no new presentations, and both animated effects showed changing pixels with legible digits. The temporary browser tab was removed and rotation restored.

| Default effect | Presentations/s | p95 gap | Gaps over 40 ms per window |
| --- | ---: | ---: | ---: |
| Hypercube | 22.00–28.83 | 49.69–132.54 ms | 25–40 |
| Signal Comets | 6.76–7.95 | 248.24–331.18 ms | 33–35 |

Both default profiles fall below the approved 30 fps floor on this device and browser.


### Installed Simulation on Galaxy Note 8

The installed Home Clock used WebView 119 in landscape at 846 × 412 CSS pixels and DPR 3.5, with alternate colors and the supplied simulation geometry and speed. The original Canvas issued 24.83 actual renderer callbacks per second in its ending trace. Profiling identified repeated Canvas cell paints as the main renderer cost. The updated renderer keeps the authored simulation and glow, combines the cells in an optional GPU pass, and uses the original Canvas when that pass is unavailable.

The final build held the same profile for 1,201.49 seconds. The ending trace measured 41.86 actual animation callbacks per second with a 31.18 ms p95 gap. One renderer callback gap exceeded 40 ms, at 41.13 ms. The separate compositor series measured 41.84 presentations per second with a 29.08 ms p95 gap and a 38.30 ms maximum. No ending presentation gap exceeded 40 ms. In five matched physical phases from the same cell pass, the pixel difference was at most 1 out of 255 at p99 and 3 out of 255 at peak.

The final package kept the Clock digits legible. Explicit Motion Off held identical canvas pixels in two captures, and Motion On restored visible changes. The signed fixture was removed, and the original foreground, radios, rotation, and display were restored. This pass covers the tested landscape geometry, settings, and palette.


### Arc Currant portrait motion on Moto X and Galaxy S22 Ultra

On the Moto X, the same demanding 12/16/12 line profile at saved 1.6× speed ran in ordinary Chrome 119 fullscreen portrait at 412 × 732 CSS pixels and DPR 3.5. The atlas advanced at 1.60093 times elapsed time. Three matched captures differed by at most 4 out of 255 at p99 and 16 at peak. The hold lasted 1,201.14 seconds with 27 cadence samples. The ending sample measured 59.84 presentations per second, 16.81 ms p95, and a largest gap of 33.10 ms. None of the ending gaps exceeded 40 ms. Five isolated gaps exceeded 40 ms across the sampled windows. The Clock stayed legible and retained the selected profile. The original tab and rotation were restored.

At the S22 Ultra's tested portrait viewport of 384 × 796 CSS pixels and DPR 3.75, the stock shader advanced at 0.99995 times elapsed time and the atlas at 0.99998. Three matched captures differed by at most 5 out of 255 at p99 and 15 at peak, with legible digits. The sustained result below covers that stock geometry.

### S22 Ultra stock Arc Currant portrait receipt

On Galaxy S22 Ultra, the ordinary fullscreen Chrome build tested at recorded integration base `73683983` used the stock Arc Currant atlas at 384 × 796 CSS pixels, DPR 3.75, and active 60 Hz. The atlas backing was 768 × 1592. The run held for 1,201.174 seconds with 25 periodic visibility receipts. The ending 365-event compositor sample measured 60.00 presentations per second, with a 16.671 ms p95 gap and 16.674 ms longest gap. No ending gap exceeded 40 ms. The Clock stayed legible, and the original tab and rotation were restored.

The saved device receipt is `s22-arc-stock-portrait-sustained/native-arc-presentation.json`, SHA-256 `1409683b6a7a17360bf217d24c35281b28de96ac3b15567e09fb0d46d68d4b59`. This measurement applies to the recorded stock path and build. The packed palette, demanding settings, and newer installed comparisons are tracked separately.

### Installed Home Clock palette checks

In 24 S22 Ultra portrait cases at the previous packaged build, Skybreak, Signal Comets, and Firework Dust mounted with legible digits. Their saved two-color pairs left the seventh browser palette slot unset. The resulting orange filled the backdrop and obscured those effects. The corrected Home Clock maps its two saved values to the corresponding renderer roles and uses authored colors for the rest. An unchanged pair uses the authored palette and gradients. Local comparisons with the authored renderer matched all nine tested source phases across the three effects.

On the Note 8, the isolated corrected package verified both palettes for all three effects in fullscreen landscape. It retained the saved foreground colors, authored gradients where applicable, and Signal Comets' original line color cycle under Source. Dithered Smoke also changed pixels with both palettes in that wider viewport. Its earlier still portrait capture matches the existing compact viewport policy. These are scoped palette, layout, readability, and motion checks. The original app, display, radios, and rotation were restored.


### Descent correction-range retest

The reviewed Canvas fallback repeated the 96-line, 96-disc profile in ordinary Chrome 119 fullscreen landscape on the Galaxy Note 8. The hold lasted 1,214.38 seconds at 846 × 412 CSS pixels and DPR 3.5. The ending compositor sample measured 59.79 presentations per second with a 16.75 ms p95 gap and a 19.44 ms longest gap. No ending gap exceeded 40 ms. The authored phase advanced at playback rate 1. Five reference and candidate captures had p99 channel differences of at most 11 out of 255, with a maximum channel difference of 16. The Clock remained legible and the original tab and rotation were restored.

### Authored palette replay for the installed Home Clock

A replay of the earlier installed package confirmed visible substitutions in 20 effects, including backdrops that fell through to an unrelated swatch. The verified package restores each affected renderer's two saved roles and the remaining authored colors. Local Chromium comparisons of the exact APK matched the canonical Source renderer inputs in all 20 effects at both sampled phases. All mounted successfully. Nineteen effects had zero pixels differ by more than 20 out of 255 in the first comparisons. Pale Blue Dot was pixel-identical on the repeated comparison.

The replay also verified 51 edited role values across 11 effects. It confirmed that Orbits retains its single backdrop role when only the duplicate second value changes. The signed browser continued to mount all 84 backgrounds. These are rendering and stored-color checks. The physical palette and sustained performance checks remain scoped separately.

The Note 8 package completed 14 fullscreen landscape cases across Pale Blue Dot, Simulation, Bubbles, Equalizer, Roaming Sweep, and Orbits. All six mounted with their Source and edited settings. The globe kept its authored atmosphere with the two saved roles, and Bubbles, Equalizer, and Roaming Sweep rendered the expected backdrop values. Simulation and Bubbles also mounted with Motion Off. The tested Clock was legible. The original foreground, rotation, display, and radios were restored and the fixture was removed. These short checks cover installed appearance and controls for the sampled profiles.

### Installed Dithered Smoke

On Galaxy Note 8 Android 9 with WebView 119, the alternate palette ran in the installed Home Clock fullscreen landscape at 846 × 412 CSS pixels and DPR 3.5 for 1,201.79 seconds. The ending sample measured 44.22 compositor presentations per second and 44.23 renderer callbacks per second. The p95 gaps were 26.98 ms and 26.51 ms respectively. The longest ending presentation gap was 34.98 ms. The captured background moved and the Clock digits stayed legible. The existing compact viewport policy shows a still. The isolated fixture was removed and device state was restored.

### Saved Motion Off and Simulation recovery

The signed browser fixture reproduced seven installed Home Clock effects continuing to draw after Motion Off. Orbits and Shimmer now keep the painted Canvas frame. Convergence, Tidal Glass, Prismatic Ribbons, Lightfall, and Pale Blue Dot use their own static rendering paths and can redraw at a new size. The signed browser test rendered all 84 effects and exercised both settings for the seven affected renderers. Simulation also repaints its frozen field after Canvas context restoration. The regression test clears the backing store and confirms that restoration produces the same frozen pixels. The fullscreen trial reports a still when the operating system stops Simulation's independent animation loop during a running timer.


### Installed Note 8 Shimmer with matched Source shadows

The Galaxy Note 8 used installed Home Clock, WebView 119.0.6045.67, and an 846 × 412 CSS pixel landscape viewport at DPR 3.5 with a 1692 × 824 backing surface. The batch uses the normal Canvas context when preparing dot sprites. The separately tested software-backed atlas made some dim-to-glowing Source dots brighter. The normal context restored the authored coverage while retaining the one-draw animation.

Source measured 59.42 compositor presentations per second in its opening sample. The alternate palette held 1,213.14 seconds, with 45.79 presentations per second in its ending sample, a 24.10 ms p95 gap, and a 39.45 ms maximum gap. The six alternate checkpoints had no sampled gaps over 40 ms. Matched background bands on Source, alternate and paused frames had a p99 channel difference of zero. Saved Motion Off recorded zero continuing draws and identical repeat pixels. Actual WebGL context loss recovered to the same authored Canvas phase. Controls and digits remained visible, and cleanup restored the original foreground, display and rotation without changing radios.

These results cover the stock dot settings and the two measured palettes in installed landscape Home Clock. Portrait, higher dot density and different effects still need their applicable evidence.

### S22 Ultra installed palette and Signal Comets pacing

The isolated package from `154e326b` passed 20 fullscreen portrait checks on the Galaxy S22 Ultra. The set covered authored and alternate colors for Skybreak, Signal Comets, Firework Dust, Pale Blue Dot, Simulation, Bubbles, Equalizer, Roaming Sweep, and Orbits, plus saved Motion Off for Simulation and Bubbles. The captured native digits remained legible.

Signal Comets with alternate colors used WebView 158.0.8127.92 at 384 × 823 CSS pixels, DPR 3.75, and 60 Hz. The authored path measured 26.65 presentations per second at startup. After 1,202.80 seconds it measured 23.05 presentations per second with a 129.22 ms p95 gap. Its 26 tracks advanced at the intended 1× timeline speed. The profile failed the steady 30 fps requirement, and its measured limit appears in the picker and purchase guidance.

A separate short diagnostic compared authored, WebGL, and restored authored rendering at 26.64, 44.52, and 27.17 presentations per second. Its WebGL p95 gap was 38.71 ms. A real context loss restored all 26 authored tracks at their original rate. Physical appearance matching and a sustained WebGL run are still open for this diagnostic. Each fixture restored the original app, rotation, and radios.

### Note 8 installed catalog and Firework Dust

The isolated Note 8 Home Clock mounted all 81 packaged defaults from `154e326b` in fullscreen landscape through the native startup deadline, including Shadows on a targeted repeat. The correction build at `10b532e5` verified the three direct Compose backgrounds. Lava Lamp moved and the sampled background pixels of In Transition and Solid Color stayed still. Nine separate Previous Tools profiles for Descent, Shimmer, and Tidal Glass verified authored and alternate colors and saved Motion Off.

The same correction build verified Signal Comets, Firework Dust, and Star Lattice with their authored colors, with foreground-only edits, and with edited backdrops. On the Note 8, foreground-only Firework Dust retained its authored gradient and ran for 1,285.53 seconds at 846 × 412 CSS pixels in WebView 119. The ending sample reached 49.68 presentations per second. Its p95 gap was 26.26 ms and its longest was 31.71 ms. All recorded windows stayed within 40 ms. The physical result covers the tested palette and installed landscape profile.

The actual native Backgrounds picker on that build presented all 84 catalog entries while scrolling. Selecting Descent and then cancelling discarded the draft and preserved the saved appearance. The fixture restored the original foreground, display, radios, and rotation.

### S22 Ultra installed visual follow-up

The isolated S22 Ultra app repeated six fullscreen portrait cases at 384 × 823 CSS pixels and DPR 3.75 on WebView 158.0.8127.92. Skybreak, Signal Comets, and Firework Dust mounted with their authored and alternate palettes in the fixture associated with `b5023fbb`. The alternate Signal Comets case used the 1440 × 3088 WebGL backing. In the short callback samples, the other five cases stayed near 16.7 ms at p95, while authored Signal Comets reached 66.7 ms p95 and 100 ms maximum on its CSS path. Those callback samples do not measure sustained compositor presentation. The subsequent authored-color run in the `cf9706ac` fixture measured 28.76 compositor presentations per second at startup, with a 100.61 ms p95 gap, a 128.10 ms maximum, and 69 gaps over 40 ms. A battery safeguard ended the run before the sustained sample.

A separate signed fixture from `cf9706ac` verified readable digits and visible alternate-palette Signal Comets strokes with saved Motion Off. Its 26 authored tracks remained paused. Both rechecks removed their isolated fixtures, restored foreground and rotation, and confirmed unchanged radios. No external origins were attempted.

### Calibrated Signal Comets renderers

On the Moto X Pure Edition, ordinary Chrome 119 used fullscreen landscape at 732 × 412 CSS pixels and DPR 3.5 with the authored default settings. The updated renderer held for 1,208.38 seconds and ended at 50.34 presentations per second. The ending p95 gap was 33.46 ms and the longest was 49.94 ms. Three matched phases retained the stroke shape, palette and glow, with localized antialiasing differences. A follow-up verified two normal reopens, recovery after real WebGL loss and saved Motion Off.

On the S22 Ultra, the installed Home Clock in fullscreen portrait used the 1440 × 3088 backing and the measured alternate palette. Four registered physical phase comparisons retained the stroke and glow. The integrated renderer held for 1,200.59 seconds and ended at 56.79 presentations per second, with a 31.99 ms p95, a 38.45 ms maximum and no ending gaps over 40 ms. After leaving fullscreen, all 26 tracks resumed within 33.4 ms of the expected phase on their original shared CSS clock. Reentering restored the accelerated path on the same page. A real WebGL loss restored the 26 authored tracks. The saved Motion Off retest verified the authored CSS tracks stay paused. Other geometries, palettes and browser modes retain their applicable authored paths.

A separate Note 8 Shimmer correction test used the actual installed fullscreen Clock. Saved Motion Off kept the authored dots visible and frozen under emulated system reduced motion. A real WebGL context loss during a simulated hidden-page interval recovered the authored Canvas after visibility returned. These tests changed only the isolated development fixture.


### Remaining compatibility observations

The guide and affected purchase review disclose these additional Note 8 profiles. In Android 9 with Chrome 119, default fullscreen landscape DNA averaged 39.35 and 40.18 compositor presentations per second across two short windows. The p95 intervals were about 50 ms, and both samples showed repeated pauses. In the installed Clock with WebView 119, fullscreen landscape Convergence with alternate colors averaged 10.21 presentations per second in the two-minute sample, with a 104 ms p95 interval. Installed fullscreen landscape Skybreak with alternate colors fell from 36.10 to 24.59 presentations per second after 1,271 seconds. Its ending p95 interval was 55.07 ms, and its seven animated tracks ran at the intended speed. These measurements describe the tested profiles. The notice retains checkout continuation and the trial option wherever it is available.
