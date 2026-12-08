# Web Clock below Android 9

[#255](https://github.com/dsbowersock/atmoshaper/issues/255) under [#247](https://github.com/dsbowersock/atmoshaper/issues/247) evaluates the ordinary browser Clock on the Moto X Pure Edition. **The ordinary browser Clock worked, with sustained motion verified for specific effects.** The XT1575 ran Android 7.0/API 24 and Chrome 119.0.6045.193.

## Verified platform requirements

- The Android APK declares `minSdk 28`. Android 9 is API 28, and Android enforces the minimum when installing the app. [AtmoShaper Android build configuration](../../native/android/app/build.gradle#L13) · [Android SDK levels](https://developer.android.com/tools/releases/platforms#9) · [Minimum SDK behavior](https://developer.android.com/guide/topics/manifest/uses-sdk-element#min)
- The web build pins Next.js `16.4.6` in the manifest and lockfile. The checked-in project has no Browserslist target override. Next.js defaults to Chrome 111+, Edge 111+, Firefox 111+, and Safari 16.4+. These are framework browser targets. The installed engine and renderer results determine what can be claimed for an individual device. [Package manifest](../../package.json) · [Lockfile](../../package-lock.json) · [Pinned Next.js browser targets](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/shared/lib/modern-browserslist-target.js) · [Next.js browser support](https://nextjs.org/docs/architecture/supported-browsers)
- The Galaxy Note 8 result was Android 9 with Chrome 119. The Android 16 emulator exercised the installed Clock. The Moto X Pure Edition and S22 Ultra completed separate physical browser runs. [Note 8 web Clock screen](2026-12-07-note8-clock-catalog.md) · [Android emulator checkpoint](../project-log.md#2026-12-06--clock-background-integration-checkpoint)

## Physical acceptance run

The regular Clock at `7667f410` reached a usable view in 3.8 seconds on the
first load and 2.5 seconds on repeat. The minute advanced in visible
fullscreen. Time format, the picker, Solid Color, Lava Lamp, the background
animation preference and saved selection were all exercised. The regular
Clock used synthetic entitlement access for the premium samples. The phone
reported 60 Hz and used 732 × 412 landscape and 412 × 732 portrait CSS
viewports at DPR 3.5. Battery temperature read 27.2 °C before the warmed
runs and reached 42.0 °C during the later Descent run.

The original Arc Currant scene looked nearly black while reporting a live
WebGL context. A compiled local correction disables multisampling for its
single fullscreen triangle. It restored the colored lines in direct Android
captures and in all 16 regions of the shader drawing buffer. Six fixed-phase
desktop framebuffer comparisons were byte-identical. The recovered Moto
scene averaged 10.06 presentations/s at landscape defaults and 8.34 in
portrait. The corrected build showed the previously missing lines. Matched physical appearance in motion and the steady 30 fps gate remain open.

### Repeat procedure

Use an authorized preview with a production build. Record the tested commit, origin, date, Moto model, Android version and API level, browser name and full installed version, and engine version if exposed. Read Android and browser versions from the phone. Record orientation, effective viewport, device pixel ratio, refresh rate, network, power source, Battery Saver and initial temperature or observed thermal state. Use the installed browser as found and record any second browser as a separate environment.

1. Open the regular `/clock` entry from a fresh browser context. Record time to visible Clock and to responsive controls. Confirm the displayed time advances across a minute boundary. Reload and record warm-cache startup. If startup stops, record the last visible state and first reproducible network, TLS, JavaScript, or hydration error when diagnostic tooling exposes it. [Web Clock entry](../../app/clock/page.tsx)
2. Reveal Clock controls, switch between `12h` and `24h`, and confirm the displayed time follows the selection. Open and close the Background picker, select Solid Color and an accessible animated effect, and verify their changes appear in the Clock. Pause and resume Background animation and reload to verify the saved selection. Use a test account with existing access when a required sample is locked. Record access-blocked cases separately.
3. Use **Toggle fullscreen** in portrait and landscape. Verify browser fullscreen entry and exit, display legibility, controls, and recovery when the browser or Android exits fullscreen. Record any unavailable browser API, fallback behavior, orientation restriction, or clipped UI. Record immersive page layout separately from browser fullscreen.
4. Run the static control and each animated sample below in the actual Clock. Check approved defaults and choose a representative demanding setting where the Clock exposes one. Record the exact settings. Compare the same build and settings in portrait and landscape. Take a short initial sample and a comparable sample after at least 20 minutes of uninterrupted fullscreen use per animated default in the primary landscape run. Record actual elapsed time and thermal change. Check controls and intended motion speed while warmed up.
5. Record presented-frame rate, median and p95 presentation gap, longest freeze, visible stalls, and renderer errors where diagnostics are available. A steady 30 fps qualifies on older hardware when motion remains visibly smooth and runs at the intended speed. Keep recordings outside tracing intervals. If only callback counts or visual observation are available, label them accordingly and leave measured pacing pending. [Remote Chrome debugging](https://developer.chrome.com/docs/devtools/remote-debugging/) · [Performance plan and pacing criteria](../superpowers/plans/2026-12-06-clock-background-performance.md#measurement-sequence)

| Sample | Renderer in web Clock | Moto result |
| --- | --- | --- |
| Solid Color (`solid-color`) | Static CSS/DOM control | Legible in both orientations |
| Bubbles (`massage-lab-bubble`) | Animated CSS/DOM | 3.67 presentations/s at defaults after 20 minutes. The browser was interrupted changing demanding orientation. |
| Descent (`massage-lab-hole`) | Canvas | 11.10 presentations/s at defaults after 20 minutes. Demanding profiles remained below 2/s in both orientations. |
| Arc Currant (`massage-lab-floating-lines`) | WebGL | The original had a missing scene despite a high compositor count. The compiled correction restored the lines and remained below 30 fps. |

Record the exact result for each orientation, settings set, and cold or warmed-up run with available evidence. Keep startup and controls, browser fullscreen, and each renderer's sustained motion as distinct results. A successful representative sample supports guidance for that device, browser, and tested effects. [Catalog and stable IDs](2026-12-06-clock-background-baseline.md)

## Browser guidance and legacy decision

The APK requires Android 9 or later. On an older phone, open the regular web Clock in the installed browser to check whether the Clock loads and its controls respond. For Chrome, AtmoShaper's web framework targets version 111 and later. The tested Moto configuration supports basic Clock use. In later 20-minute runs with the integrated renderers, demanding Roaming Sweep
reached 40.92 presentations/s and demanding Starlight reached 59.85/s in
the ending Chrome samples. These observations apply to the tested Moto
configuration and settings. The broader Android 7 and 8 browser tier
remains unverified. [Integrated Clock results](2026-12-07-clock-release-candidate-261.md#integrated-clock-performance-follow-up)

The observed failures affected individual renderers. Defer a separate legacy implementation while ordinary Clock controls and static display remain usable on the tested configuration. If the limitation applies only to browser fullscreen or individual effects, record that specific condition for compatibility guidance. [Compatibility decision](../decisions/0006-clock-background-compatibility-and-live-test.md)
