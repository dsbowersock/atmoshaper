# Clock Descent and Starlight comparison

Issue [#250](https://github.com/dsbowersock/atmoshaper/issues/250) covers Descent (`massage-lab-hole`) and Starlight (`massage-lab-light-speed`). The [physical baseline](../superpowers/plans/2026-12-06-clock-background-performance.md#verification-checkpoint) used Chrome 119 on the Galaxy Note 8, Android 9, in landscape fullscreen. Its median and p95 presentation gaps were 50.1 and 83.6 ms for Descent and 233.7 and 233.8 ms for Starlight. Both were isolated renderer previews.

## Descent

Descent now advances its rings with elapsed animation time at the original 60 Hz speed. The particles keep their original 60 Hz movement and respawn order across ordinary missed frames, with interpolation between ticks on faster displays. A delayed callback advances the scene without drawing the missed frames. When catch-up exceeds twice the particle area height plus one reference tick, the renderer reseeds the particles instead of replaying time past the slowest particle’s scene traversal. This bounds the recovery work after a multi-second stall. Ring phase continues from elapsed time. A pause or resize starts a fresh timing interval. The existing Canvas renderer, color controls, ring and line counts, glow and scanlines remain in use.

The controlled browser test reproduced the original callback-dependent speed on desktop and mobile Chromium. The corrected ring moved 0.1% of its starting radius during a 16.67 ms step, 0.05% during an 8.33 ms step and 1% during a single 166.67 ms gap. Default and demanding Canvas PNGs matched byte for byte at frames 1, 10 and 45 of a controlled 60 Hz sequence with the same particle seed. The demanding scenario sets 96 lines, 96 discs and custom stroke and particle colors.

## Starlight

Canvas draws a radial backdrop and up to 200 individual gradient rays with rounded ends, additive blending and a per-ray shadow. The cache candidate reuses a same-scale bitmap of the unchanged backdrop. The shadow control disables only the ray shadows to isolate their cost. Cached and uncached Canvas images matched under reduced motion for default and demanding scenes in desktop and mobile Chromium. Rays continued to move when motion was restored. The demanding scenario sets 200 particles, 8× warp speed, intensity 6, radius 35, cylinder length 220 and a custom light color.

Retain the existing renderer. In the desktop trace, the shadow control shortened the intervals between animation presentation events and altered the glow. Caching the backdrop added an opaque surface of approximately 3 MiB at the sampled scale and did not consistently improve pacing. Both controls remain opt-in on the development fixture. Starlight's existing 50 ms elapsed-time cap can still slow the effect at the measured frame gaps. Sustained device acceptance and a faster renderer that preserves the ray glow remain open.

## Desktop compositor traces

Each row is a separate roughly 3.6-second sample in fresh headless Chromium 148.0.7778.96 at 846 × 412 CSS pixels and device pixel ratio 2. Values are milliseconds between `AnimationFrame::Presentation` events. The short Starlight baseline and cache samples contain few intervals. Whole-page `Display::FrameDisplayed` events included recomposited content between Canvas updates, so they would overstate Starlight's animation cadence. The measurements screen the renderer and do not establish a device tier.

| Effect and setting | Reference or variant | Intervals | Median | p95 | Longest |
| --- | --- | ---: | ---: | ---: | ---: |
| Descent default | Fixed frame | 75 | 46.17 | 51.09 | 56.80 |
| Descent default | Elapsed time | 74 | 46.34 | 51.50 | 53.71 |
| Descent demanding | Fixed frame | 74 | 45.68 | 51.16 | 53.59 |
| Descent demanding | Elapsed time | 74 | 45.34 | 51.88 | 58.44 |
| Starlight default | Existing renderer | 8 | 384.67 | 423.15 | 423.41 |
| Starlight default | Cached backdrop | 8 | 348.92 | 402.80 | 411.80 |
| Starlight default | No ray shadows | 92 | 37.02 | 41.85 | 43.32 |
| Starlight demanding | Existing renderer | 7 | 400.84 | 418.40 | 458.22 |
| Starlight demanding | Cached backdrop | 6 | 418.48 | 448.62 | 458.83 |
| Starlight demanding | No ray shadows | 75 | 43.47 | 64.02 | 125.44 |

## Repeat on physical devices

Use the development fixture at `/dev/clock/background-performance` with `effect=massage-lab-hole` or `effect=massage-lab-light-speed`. Select `variant=baseline` or `variant=candidate`, and `settings=default` or `settings=custom`. Starlight also accepts `variant=shadow-control` for cost isolation. Before capturing `variant=gpu-shadows`, verify that its `data-active-renderer` reads `canvas-2d-webgl-shadows`. A `canvas-2d` receipt indicates the original Canvas shadows are active.

Repeat the paired captures in comparable thermal and fullscreen conditions on the Galaxy Note 8, the Moto X Pure Edition where its browser can load Clock, and a newer Android reference. Include the normal web Clock and applicable installed and packaged WebView paths. Verify sustained motion at the intended rate, matched appearance in motion and preservation of saved settings. The elapsed-time change alone does not establish the 30 fps floor for Descent. Neither Canvas effect has completed physical acceptance on this source.

## Galaxy Note 8 compositor event comparison

Tested Android 9 and Chrome 119 at 846 × 412 CSS pixels, device pixel ratio 3.5, with Battery Saver off and USB power connected. Each result is a short 6.5-second trace of the corresponding development renderer fixture in settled landscape fullscreen. Gaps are between Chrome `Display::FrameDisplayed` events. These whole-page compositor events can include recompositions between Canvas updates. The Note 8 traces have no verified one-to-one match with Canvas updates, so the event gaps describe compositor activity.

| Scene and settings | Variant | Gaps | Median (ms) | p95 (ms) | Longest (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Descent default | Fixed increment | 79 | 83.46 | 116.91 | 250.47 |
| Descent default | Elapsed time | 82 | 66.83 | 100.20 | 217.07 |
| Descent custom | Fixed increment | 83 | 66.83 | 116.91 | 233.82 |
| Descent custom | Elapsed time | 80 | 66.83 | 133.63 | 200.39 |
| Starlight default | Existing | 26 | 250.40 | 283.80 | 300.48 |
| Starlight default | Cached backdrop | 25 | 250.41 | 283.78 | 283.81 |
| Starlight custom | Existing | 21 | 283.90 | 333.95 | 367.32 |
| Starlight custom | Cached backdrop | 21 | 283.84 | 317.30 | 367.29 |
| Starlight default | No-ray-shadow control | 210 | 33.40 | 33.45 | 133.60 |

Descent retains its elapsed-time correction to address visible speed under dropped frames. Its Note 8 compositor event gaps changed in both directions across the tested settings. Starlight’s cache left the median compositor event gaps effectively unchanged. Removing ray shadows coincided with shorter compositor event gaps at defaults and changed the approved glow. Matched Canvas draws and presentations would be needed to quantify the effect on animation cadence. The existing Starlight renderer stays selected in the normal Clock. Physical matched visuals, longer sessions, and a newer device remain pending.
