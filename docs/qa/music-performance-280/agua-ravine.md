# Agua Ravine baseline (#280)

Station `generative-fm-agua-ravine`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-hold` / cold | 1/1 | 0 | 28,498.76 / 28,498.76 | 27,296.90 / 27,296.90 | 0 / 0 / 0 | 0 |
| `agua-ravine-reference` / cold | 20/20 | 16 | 31,368.06 / 46,488.09 | 30,220.50 / 31,003.80 | 0 / 0 / 0 | 0 |
| `agua-ravine-reference` / warm | 20/20 | 16 | 28,075.87 / 39,757.79 | 27,005.80 / 27,728.40 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-hold` / cold | 0 / 27,272 | 2,998 / 2,998 | 3,663 / 1,281 | 222 / 26 | 17.91 / 16.78 | 35 / 148.28 / 2,689 | 58 / 354.58 / 19,530 |
| `agua-ravine-reference` / cold | 0 / 30,181 | 101 / 129 | 3,325 / 2,844 | 219 / 21 | 18.44 / 17.31 | 35 / 148.28 / 3,814 | 58 / 354.58 / 22,590 |
| `agua-ravine-reference` / warm | 0 / 26,991 | 80 / 97 | 4,310 / 2,546 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 57 / 354.58 / 22,826 |

- `agua-ravine-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

- `agua-ravine-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 34 / 34. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

The 20 cold and 20 warm normal-prewarm attempts observed signal and readiness in all cases, with four incomplete 5-second digital holds in each condition. Total missing/overlapping render frames were 1,408 each for cold and 1,536 each for warm; no full-scale or large-adjacent-sample-difference windows occurred. Warm preparation retained a median 34/34 sample URLs and no decode work or transferred media bytes, while rerendering 57 offline renders (354.58 MiB). This supports costly instrument activation as a measurable baseline contribution; cold and warm observed readiness remain far above the startup goal. Some raw signal values follow readiness by tens of seconds, consistent with variable authored phrase timing as a candidate explanation requiring opening-rest listening.

## Thirty-minute digital hold and audio candidates

- `agua-ravine-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.45 s; contiguous rendered coverage 29.09 s; all captured windows 1,830.81 s. Peak 0.06225, maximum adjacent sample difference 0.00539; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 683 below-threshold windows (includes controls and opening). Missing 12672 and overlapping 12672 render frames. Capture discontinuities are separate from audible playback defects.
  - Indexed 84 original-gain excerpts in `generative-fm-agua-ravine-01-cold-listening/index.json`, with candidate windows {'below-threshold-window': 680, 'capture-discontinuity': 100} and interval groups {'below-threshold-window': 4, 'capture-discontinuity': 95}. The original raw capture SHA-256 `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348` matched decompressed readback `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348`. Compressed file `generative-fm-agua-ravine-01-context-0.f32le.zst`. The snapshot expected and observed 647,055,360 bytes; the flushed raw file contained 647,664,640 bytes, retaining its additional trailing frames. Events without the following owner-scoped listening receipt remain pending disposition.
  - December 20, 2026: the owner listened to four original-gain indexed Agua Ravine excerpts, `context-0-003-below-threshold-window-end.wav` (opening), `context-0-052-below-threshold-window-end+capture-discontinuity.wav`, `context-0-048-capture-discontinuity.wav`, and `context-0-082-representative-unflagged.wav`, alongside Drone. The owner reported “I don’t hear any problems or issues with either of these”. The four excerpts have a positive listening observation; the remaining candidate events and missing render-frame coverage remain open.

## Installed Android connected and downloaded observations

Guarded API 36 emulator `sdk_gphone64_x86_64`, Android 16, WebView 133.0.6943.137, four virtual CPUs, 2 GiB guest RAM (`vm.heapSize=228M`). The clean-source debug preview APK SHA-256 was `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Each receipt is one engineering screen. Other cohorts' extended browser captures overlapped the synthetic fixture; the native and short-reference locks excluded other startup campaigns. The connected path used configured emulator console 25 Mbps / 40 ms. Actual UI verified Ready offline for the Opus pack of 4,788,720 bytes; the cold saved attempt force-stopped the app and entered airplane mode with Wi-Fi and mobile data both disabled. The pack was retained for saved-warm priming.

| Condition / receipt | Complete / attempts | Readiness upper bound | PCM first-signal candidate (ms) | WebView peak PSS / CPU | Observed outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| `agua-ravine-native-fresh-cold` | 0/1 | unavailable | unavailable | 2,180,262 KiB / 104% | No detected output; 33.10 s PCM; late initial coverage. |
| `agua-ravine-native-downloaded-cold` | 0/1 | unavailable | 30,536–30,565 | 2,352,933 KiB / 104% | First signal candidate, 0.577 s of later PCM, 200 packet timestamp candidates, page closed. |
| `agua-ravine-native-downloaded-warm` | 0/1 | unavailable | unavailable (prime 27,037–27,062) | Prime 1,995,985 KiB / 104% | Candidate signal in offline primer; prime failed before replay, 0.794 s PCM after the candidate. |

The connected attempt sampled app PSS 59,781 KiB before Play and 134,924 KiB peak, app peak CPU 100%. The downloaded cold attempt sampled app PSS 146,544 KiB before Play and 151,267 KiB peak, app peak CPU 40%. The warm primer sampled app PSS 147,752 KiB before Play and 151,846 KiB peak, app peak CPU 32%. Post-Stop metrics are unavailable after the page closed. Full per-attempt PCM, packet, resource and download verification receipts are preserved locally with SHA-verified compressed raw WAV and original-gain indexed clips (`attempt-1-listening/index.json`, and `attempt-1-prime-listening/index.json` for the primer).

Guest logcat (`agua-ravine-native-guest-kill-events-stream.log`) provides causal evidence for all three failures. The Android low-memory killer terminated the app-attributed WebView renderer at 22:05:59, 22:08:46 and 22:10:09 UTC, respectively, under swap pressure and thrashing of 321%, 304% and 325%. Chromium reported renderer crashes immediately after those kills. The connected renderer had 1,115,888 KiB RSS and 1,570,272 KiB swap at termination; the downloaded-cold renderer had 1,053,800 KiB RSS and 1,546,876 KiB swap; the downloaded primer had 891,844 KiB RSS and 1,575,952 KiB swap. Host available memory at the time was approximately 10 GiB. This is a confirmed preparation-resource failure on the 2 GiB guest profile. A separately guarded four-GiB profile using the same APK is approved for follow-up when host scheduling permits. Same-Service warm reuse, valid native startup distribution and physical-device operation remain open. Intercepted native media responses use no-store, so a retained native media-cache condition remains unavailable.

## Baseline disposition

Open. Prioritize Agua Ravine for investigation of 27.272 s activation, 58 offline renders and high observed peak RSS (3.58 GiB sampled process RSS sum). The source instrument groups have no hosted rendered equivalents in the current manifest, and the generator supports prerendered piano and vibraphone keys. The 15/30-second reverb tails and phrase scheduling should be preserved in a prepared-sample comparison. The single 30-minute wall-clock run has incomplete digital frame coverage and warrants a repeated hold. Plan a 90-minute concurrent-feature run once the baseline capture and listeners are reconciled. Modern cold/warm distributions confirm 0/20 starts within the approved thresholds; cached and constrained-network observations are in progress. The 2 GiB guest renderer-kill failures increase the priority for preparation-resource investigation; verified saved pack integrity was observed and playback under the constrained guest remains incomplete. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
