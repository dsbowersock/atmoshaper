# Clock Bubbles and Roaming Sweep comparison

Issue [#249](https://github.com/dsbowersock/atmoshaper/issues/249) covers Bubbles (`massage-lab-bubble`) and Roaming Sweep (`massage-lab-background-beams`). The [Clock performance plan](../superpowers/plans/2026-12-06-clock-background-performance.md) records the physical baseline from source `57a76d35`. On the Galaxy Note 8 in Chrome 119, default Bubbles presented at median and p95 gaps of 50.1 and 66.9 ms. Default Roaming Sweep repeated at 634.5 and 667.9 ms. Those were short isolated fullscreen renderer previews in landscape.

## Roaming Sweep

The current SVG applies a CSS drop-shadow to each of its 50 paths. The candidate applies the same drop-shadow once to their group. Each path keeps its gradient, start delay, duration, width and color. Placing the shadow on the composited arcs can change glow close to overlapping pixels. The grouped glow remains an opt-in development comparison pending physical visual and pacing checks.

The desktop comparison ran one 3.5-second animation-callback sample per variant at each setting and viewport in headless Chromium 159.0.8154.6, using software rendering and device pixel ratio 2. The following table reports p95 callback gaps in milliseconds. The maximum callback gap for the candidate was 50.0 ms at the portrait default and 100.0 ms with demanding portrait settings. Callback cadence is a local screening measure. Physical presentation is tracked separately.

| CSS viewport | Settings | Per-path glow | Grouped glow |
| --- | --- | ---: | ---: |
| 390 × 844 | Default | 66.8 | 16.8 |
| 390 × 844 | Demanding | 133.4 | 16.7 |
| 390 × 844 | Zero-radius glow | 16.8 | 16.8 |
| 846 × 412 | Default | 66.7 | 16.8 |
| 846 × 412 | Demanding | 83.4 | 16.7 |
| 846 × 412 | Zero-radius glow | 33.4 | 16.7 |

At device pixel ratio 1, captures compared the same timeline position at 0.2, 4 and 12 seconds in both viewports. The default and zero-radius scenes were pixel-identical at all sampled phases. The demanding scene used 2 px arcs, 20 px glow, 1.8× speed, full intensity and custom colors. Its maximum RGB channel difference was 1 out of 255. The average per-pixel maximum channel difference ranged from 0.04 to 0.34 across the six demanding samples.

## Bubbles

Retain the SVG goo filter, CSS blur and existing orb geometry. Both tested alternatives failed to demonstrate a consistent performance improvement.

- Moving the CSS blur into a final sRGB SVG primitive left p95 at 50.1 ms in portrait and 100 ms in landscape at default settings. The default portrait median increased from 33.4 to 49.9 ms in that pair. The original also better preserves the pre-existing filter bounds and raster behavior.
- Shrinking each painted orb texture to the gradient's visible radius left portrait p95 unchanged in both the default and demanding comparisons. In demanding landscape, p95 increased from 133.4 to 200 ms. Default landscape improved from 100 to 83.3 ms in that pair. At device pixel ratio 2, matched-phase screenshots of the cropped variant had channel differences up to 9 out of 255, including the zero-blur control.

The demanding Bubbles settings used 80 px blur, 1.8× speed, 1.8× size, 0.6 intensity, blend strength 10 and custom colors. Zero-blur comparisons retained the SVG goo filter. A future replacement needs a sustained improvement at both the approved defaults and the demanding settings.

## Desktop compositor traces

Separate default-setting traces at 846 × 412 CSS pixels and device pixel ratio 2 used one fresh headless Chromium instance per variant. Each trace covered roughly 3.5 seconds of motion. Gaps below come from successive Chromium `Display::FrameDisplayed` timestamps. These traces show the headless compositor's timing. The later [Note 8 comparison](#repeat-the-physical-comparison) records physical-device presentation and its measured limits.

| Effect and variant | Frames | Median gap | p95 gap | Longest gap |
| --- | ---: | ---: | ---: | ---: |
| Bubbles baseline | 58 | 60.5 ms | 65.6 ms | 66.7 ms |
| Bubbles with final blur inside SVG | 53 | 60.4 ms | 106.3 ms | 124.4 ms |
| Roaming Sweep baseline | 43 | 77.2 ms | 125.3 ms | 149.9 ms |
| Roaming Sweep with grouped glow | 212 | 16.7 ms | 17.0 ms | 17.6 ms |

The development fixture passed four desktop and mobile Chromium checks covering customized Bubbles timing and blend, plus Roaming Sweep arc count, timing, width and filter placement.

## Repeat the physical comparison

Use the development-only renderer fixture at `/dev/clock/background-performance`. Pass `effect=massage-lab-background-beams` to choose Roaming Sweep and `variant=candidate` to enable grouped glow. Omit the variant for the current baseline. Pass `effect=massage-lab-bubble` for Bubbles. Both effects accept `settings=custom` and `settings=zero` for the demanding and zero-radius cases. With no settings query, the renderer uses its approved defaults. The fixture mounts one renderer with independent settings. Before capturing a candidate, verify its `data-active-renderer` inside the section for the requested variant. Bubbles must report `webgl` and the Roaming Sweep Canvas variant must report `canvas-2d`. A `css` or `svg` receipt indicates the respective fallback.

Record separate matched before-and-after presentation traces where a candidate exists. Compare older and newer physical Android browser and applicable packaged WebView hosts at the same display scale, orientation, settings and thermal conditions. Include extended fullscreen motion, matched-phase glow and blend captures, real Clock selection and control responsiveness, and saved preference and preset restoration. This ticket remains open for those checks and for a viable Bubbles improvement.


## Galaxy Note 8 comparison

The Note 8 ran Android 9 and Chrome 119 in landscape fullscreen at 846 × 412 CSS pixels and device pixel ratio 3.5. Each presentation column uses a separate 6.5-second Chrome trace and measures successive `Display::FrameDisplayed` events. The comparison used the development renderer fixture and the same viewport across modes. It did not run the complete Clock UI.

| Scene | Settings | Variant | Presentation gaps | Median (ms) | p95 (ms) | Longest (ms) |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Bubbles | Default | Existing | 48 | 116.87 | 233.73 | 333.88 |
| Bubbles | Custom | Existing | 21 | 283.79 | 467.49 | 484.10 |
| Roaming Sweep | Default | Existing | 9 | 651.11 | 784.72 | 784.72 |
| Roaming Sweep | Default | Grouped glow | 96 | 66.78 | 83.48 | 116.88 |
| Roaming Sweep | Custom | Existing | 8 | 734.47 | 884.72 | 884.72 |
| Roaming Sweep | Custom | Grouped glow | 91 | 66.79 | 83.50 | 133.56 |

Grouping the glow substantially improved Roaming Sweep in this short physical run. The remaining gaps exceed the steady-motion target, so grouped glow remains a development comparison. Bubbles still needs an improvement that preserves its blend and blur. Warm sessions, paired physical visuals through Clock, and a newer physical reference remain open. The test tab and its temporary port were removed and the original Clock was reactivated.


## Bubbles digit and presentation follow-up

On an S22 Ultra running Chrome at 60 Hz, the approved demanding Bubbles
profile repeatedly lost or clipped the digits while the expected time text
and five animations remained in the document. A split-filter candidate
still lost digits in 27 of 42 landscape captures on that phone. Moving the
digits to the browser top layer also reproduced clipping. Removing the
requested blur changed the approved appearance.

The smaller filter surface scales both blur stages and fixed-pixel path
offsets, then covers the original area with an inverse transform. This
preserves the saved blur, colors, blend and all five animation periods.
Across two desktop viewports, default and demanding profiles, and three
fixed phases each, the largest per-capture mean channel difference was
0.163/255. The largest single channel difference was 6/255.

The source CSS retest on the S22 Ultra had complete digits in all 72
direct Android captures covering demanding landscape and portrait and
default landscape. The Note 8 showed one wholly black fullscreen entry
frame under the browser's fullscreen message and complete digits in the
next frame. The Moto demanded run lost its page during capture, leaving no
valid pacing trace for that run.

| Device, demanding landscape | Original mean presentations/s | Scaled cold mean presentations/s | Scaled after 3 minutes |
| --- | ---: | ---: | ---: |
| Galaxy S22 Ultra at active 60 Hz | 14.97 | 46.29 | 21.30 |
| Galaxy Note 8 at active 60 Hz | 3.32 | 5.22 | 6.18 |

Presentation traces and direct screenshots were recorded in separate
intervals. These measurements support the digit correction on the tested
S22 profiles. They keep sustained cadence and full fullscreen transition
coverage open. The grouped-glow Roaming Sweep candidate remains a
development comparison.
