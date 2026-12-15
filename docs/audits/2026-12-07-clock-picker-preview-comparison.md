# Clock picker live preview comparison

The development Clock uses the regular Background panel and carousel. Open `/dev/clock?panel=background` for the recorded baseline or add `&pickerPreview=live` for one live centered card. Bubbles (`massage-lab-bubble`) exercises CSS, Pegboard (`massage-lab-dot-grid`) and Geometric Current (`massage-lab-shape-grid`) use Canvas 2D, and Ripple Grid (`massage-lab-ripple-grid`) uses WebGL. Pegboard responds to pointer input, while Geometric Current moves at source defaults without input. The production picker follows its existing recorded-preview policy.

The candidate starts with the approved poster over the registry fallback, keeps nearby cards on posters, and reveals the live renderer after the centered card settles and reports readiness. The preview uses source defaults and the development Clock's existing access. Navigation, the hidden tab, Animated previews off, reduced motion, and a covering acquisition dialog unmount the renderer. A module download already dispatched by the browser can finish, and a stale result has no mounted preview to update. Unsupported or failed starts stay on the poster. The startup budget is 1.6 seconds after the renderer mounts. A Canvas or WebGL context loss returns immediately to the poster and releases the renderer. Closing the picker restores the previous Clock background.

## DAKS browser comparison

Headless Chromium 148.0.7778.96 on Intel Core i5-14500 used a 1280 × 900 desktop profile and Playwright's Pixel 7 mobile profile on the same host. Each row used a fresh context and then reopened the picker twice in the same tab. Each context seeded synthetic local Clock preferences. The video path used real published vertical standard VP9 renditions. A synthetic connection signal held the quality tier fixed. Actual video motion was observed through two video-frame callbacks with increasing media time. Live readiness was observed when the first rendered presentation replaced the poster. Both paths used approved catalog poster URLs. [Media binding](../wiki/media-independence.md)

The initial desktop Bubbles run included a dev compile and was repeated once the route was warm. The samples below use that repeat. The cold measurements run from browser navigation, while warm measurements run from the reopen action. Software rendering, dev overhead, host scheduling and the small number of samples limit the timing comparison. Frame callback gaps describe renderer-thread scheduling in this setup. Physical display presentation, GPU cost and total memory remain unmeasured.

Values are **recorded / live**, in milliseconds. The preview column uses actual video motion and live readiness. The live Pegboard result measures readiness for interaction. The warm columns use the median of two reopen samples. The Next column is the median of three keyboard activations from dispatch to a different centered card.

| Profile and effect | Cold picker | Cold preview | Warm preview | Warm callback gap p95 | Warm main-thread tasks over 2 s | Next |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop Bubbles | 1002 / 1203 | 1303 / 1597 | 748 / 869 | 66.7 / 75.1 | 165 / 149 | 31 / 32 |
| Desktop Pegboard | 1200 / 973 | 1610 / 1323 | 425 / 461 | 66.7 / 50.0 | 127 / 127 | 28 / 21 |
| Desktop Geometric Current | 818 / 852 | 1420 / 1158 | 354 / 501 | 66.7 / 50.0 | 103 / 97 | 23 / 22 |
| Desktop Ripple Grid | 855 / 814 | 1030 / 1144 | 496 / 635 | 66.7 / 58.4 | 110 / 236 | 22 / 24 |
| Mobile Bubbles | 1212 / 1102 | 1437 / 1447 | 401 / 521 | 33.4 / 49.9 | 171 / 158 | 29 / 25 |
| Mobile Pegboard | 983 / 1049 | 1215 / 1368 | 471 / 531 | 33.4 / 33.3 | 190 / 201 | 30 / 43 |
| Mobile Geometric Current | 846 / 863 | 995 / 1125 | 202 / 328 | 33.4 / 16.8 | 168 / 147 | 23 / 22 |
| Mobile Ripple Grid | 963 / 1042 | 1180 / 1374 | 494 / 599 | 33.4 / 16.8 | 128 / 533 | 22 / 28 |

The approved standard VP9 files are 26,035 bytes for Bubbles, 52,828 bytes for Pegboard, 463,134 bytes for Geometric Current, and 622,716 bytes for Ripple Grid. Each returned HTTP 200. The video baseline also loads nearby animated previews. Chrome's two-second observation after readiness counted 344–4,503 kB of completed WebM transfer for the cold recorded screens. The live candidate transferred no WebM bytes and continued to request nearby posters. Reported JavaScript heap snapshots ranged from 25 to 54 MB across the short samples. These include the application and browser instrumentation. JavaScript renderer payload, sustained device GPU utilization, native memory, and retained heap still need a production-style comparison.

The existing picker is an opaque fullscreen modal. Both treatments suspend the covered Clock background. The Clock text continued to advance during the sample and all reopen cycles restored the selected Clock background on close. This verifies timekeeping and restoration through the picker and leaves simultaneous rendering and sustained physical responsiveness open.

### Emulated touch and offline repeat

A scripted sequence of three Chromium touch swipes on the Pixel 7 profile navigated Pegboard to the same final card (Threads) in both treatments. Online, the complete input sequence took 1,482 ms recorded and 1,193 ms live, including synthetic touch dispatch. The live renderer was absent while dragging. After priming each preview online, forcing the tab offline and reopening produced another video presentation in 314 ms and a new live presentation in 444 ms. The cache supplied the prior media and renderer resources. No WebM bytes crossed the network during either offline reopen. A cold offline navigation was not part of this comparison.

With simulated 150 ms network latency, 3 Mb/s download, and 3× CPU throttling, Pegboard’s cold panel was usable in about 8.6 seconds for both treatments. The first recorded motion arrived in 9,606 ms and live readiness in 9,254 ms. The warm reopen was 1,001 ms recorded and 1,058 ms live. The full synthetic touch sequence took 2,754 ms recorded and 2,680 ms live in the cold run. The CPU and network settings are synthetic. The images and recorded playback used published media.

## Local verification

Source `1a200b3d` passed all 10 focused picker tests across desktop and mobile Chromium, all 243 Clock entrypoint checks, TypeScript, and targeted ESLint. The browser checks exercised the real picker with synthetic inactive-tab and failed-Canvas signals, an actual WebGL context loss, OS reduced motion, Animated previews, close and reopen, movement of Geometric Current, and restoration of the selected Clock background.

## Remaining acceptance

Keep the recorded picker as the default for #257. Browser profiling showed that the live candidate can remove video transfer, with slower warm motion startup in several cases and higher main-thread task time for WebGL on the mobile profile. Use older and newer physical Android results and actual presentation traces before making a rollout decision. Track Android Compose and shared WebView separately. Emulation and simulated network conditions establish no Android compatibility tier.

## Galaxy Note 8 picker comparison

Tested the exact development picker source `1a200b3d` in Chrome 119 on Android 9. The landscape picker viewport was 798 × 332 CSS pixels at device pixel ratio 3.5. Each row is one run. Cold runs bypassed the HTTP cache. The warm runs followed a priming navigation with cache enabled.

The recorded result measures the first video-frame callback. The live result measures the layer’s readiness marker. Panel time includes local development Clock startup. The gap column measures page animation callbacks during a separate short interval. Catalog bytes include preview assets fetched by the visible picker and neighboring cards, separate from application JavaScript.

| Scene | Preview | Cache | Picker visible (ms) | Preview after picker (ms) | Callback gap p95 (ms) | Catalog bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Bubbles | video | cold | 8,681 | 2,686 | 50.1 | 341,516 |
| Bubbles | video | warm | 7,131 | 1,945 | 100.2 | 0 |
| Bubbles | live | cold | 7,224 | 2,422 | 450.8 | 60,215 |
| Bubbles | live | warm | 7,015 | 2,373 | 417.5 | 0 |
| Geometric Current | video | cold | 7,203 | 2,503 | 400.7 | 4,322,102 |
| Geometric Current | video | warm | 7,208 | 2,215 | 66.8 | 0 |
| Geometric Current | live | cold | 7,555 | 2,259 | 50.1 | 214,960 |
| Geometric Current | live | warm | 7,110 | 2,368 | 100.2 | 0 |
| Ripple Grid | video | cold | 7,120 | 2,327 | 417.4 | 2,232,172 |
| Ripple Grid | video | warm | 7,975 | 2,180 | 83.5 | 0 |
| Ripple Grid | live | cold | 7,361 | 2,354 | 66.8 | 213,410 |
| Ripple Grid | live | warm | 7,186 | 2,375 | 100.2 | 0 |

The warm recorded preview was ready sooner in all three paired runs and had lower callback p95. Cold live browsing transferred fewer catalog bytes. Every warm close restored the prior Clock effect. The synthesized physical swipe did not move the centered item in this harness. The separate desktop and emulated-mobile runs established carousel movement under scripted touch. Newer physical-device and longer picker browsing measurements remain open. The Note 8 original Clock was reactivated after removing the temporary tab and port.

## Galaxy S22 Ultra physical picker comparison

The S22 Ultra ran Chrome 158 with a 748 × 298 CSS-pixel picker at DPR 3.75. The local fixture supplied the approved preview media and verified their checksums. Cold navigation bypassed HTTP caching. Warm navigation followed a priming navigation in the same tab. The three scenes exercised CSS, Canvas 2D and WebGL.

| Scene | Cold panel, recorded / live | Cold preview after panel, recorded / live | Warm preview after panel, recorded / live | Warm swipe, recorded / live |
| --- | ---: | ---: | ---: | ---: |
| Bubbles | 1,331 / 1,265 ms | 592 / 444 ms | 225 / 373 ms | 742 / 613 ms |
| Geometric Current | 1,255 / 1,342 ms | 236 / 423 ms | 360 / 436 ms | 727 / 748 ms |
| Ripple Grid | 1,372 / 1,415 ms | 350 / 503 ms | 327 / 524 ms | 870 / 781 ms |

The recorded preview became ready sooner in all three warm pairs. The live preview became ready sooner in the cold Bubbles sample. All six warm swipes advanced the picker and each close restored the prior Clock. The short callback samples measured about 16.7–16.8 ms at p95 for both treatments. Local media fulfillment and short sampling limit conclusions about external transfer and sustained playback under input. Recorded previews remain the selected policy, with still images when animation is unavailable or explicitly disabled.

## Note 8 cold recorded picker under delayed media delivery

The ordinary Clock build `102a6849` used Chrome 119 on Android 9 with the tab cache and service worker bypassed. An isolated loopback fixture supplied the approved legacy WebM recordings and WebP posters for DNA and Hypercube from verified local bytes. The picker opened in 1,144 ms. DNA remained at video ready state 0 while its request was held. A trusted touch swipe advanced to Hypercube while DNA was still pending. The Hypercube video began decoding after the fixture's fixed 1.5-second response delay and reported advancing video frames at 2.000 and 2.083 seconds.

Closing removed the preview nodes, kept visible Clock digits and preserved the original Solid Color settings byte for byte. The temporary tab closed and the original foreground, display, rotation and radios were restored. This verifies the recorded picker with simulated response latency and the legacy asset source. Delivery of the published version 3 recordings remains a separate measurement.
