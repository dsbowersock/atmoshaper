# Remembering baseline (#280)

Station `generative-fm-remembering`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `remembering-cached` / media-cached | 1/1 | 1 | 13,905.11 / 13,905.11 | 13,757.10 / 13,757.10 | 0 / 0 / 0 | 0 |
| `remembering-cached` / cold | 1/1 | 1 | 14,811.77 / 14,811.77 | 14,643.30 / 14,643.30 | 0 / 0 / 0 | 0 |
| `remembering-cached` / warm | 1/1 | 1 | 12,950.54 / 12,950.54 | 12,801.10 / 12,801.10 | 0 / 0 / 0 | 0 |
| `remembering-hold` / cold | 1/1 | 0 | 15,724.21 / 15,724.21 | 15,530.80 / 15,530.80 | 0 / 0 / 0 | 0 |
| `remembering-normal-1` / cold | 1/1 | 1 | 72,016.26 / 72,016.26 | 71,876.60 / 71,876.60 | 0 / 0 / 0 | 0 |
| `remembering-normal-5` / cold | 1/1 | 1 | 24,929.15 / 24,929.15 | 24,791.20 / 24,791.20 | 0 / 0 / 0 | 0 |
| `remembering-reference` / cold | 20/20 | 18 | 15,166.02 / 15,853.35 | 15,007.20 / 15,710.10 | 0 / 0 / 0 | 0 |
| `remembering-reference` / warm | 20/20 | 16 | 13,122.37 / 13,630.75 | 12,963.40 / 13,475.70 | 0 / 0 / 0 | 0 |
| `remembering-unprepared-1` / cold | 1/1 | 1 | 73,691.78 / 73,691.78 | 73,553.50 / 73,553.50 | 0 / 0 / 0 | 0 |
| `remembering-unprepared-25` / cold | 1/1 | 1 | 15,176.66 / 15,176.66 | 15,023.20 / 15,023.20 | 0 / 0 / 0 | 0 |
| `remembering-unprepared-5` / cold | 1/1 | 1 | 25,468.05 / 25,468.05 | 25,306.00 / 25,306.00 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `remembering-cached` / media-cached | 0 / 13,709 | 63 / 63 | 1,619 / 1,614 | 217 / 128 | 0.01 / 0.00 | 24 / 114.86 / 2,773 | 15 / 63.89 / 9,725 |
| `remembering-cached` / cold | 0 / 14,607 | 67 / 67 | 1,226 / 1,214 | 222 / 20 | 17.32 / 16.19 | 24 / 114.86 / 2,755 | 15 / 63.89 / 9,432 |
| `remembering-cached` / warm | 0 / 12,778 | 41 / 41 | 1,362 / 1,261 | 14 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 13 / 63.89 / 9,441 |
| `remembering-hold` / cold | 0 / 15,495 | 2,994 / 2,994 | 1,293 / 1,287 | 225 / 23 | 16.83 / 15.70 | 24 / 114.86 / 2,824 | 15 / 63.89 / 9,799 |
| `remembering-normal-1` / cold | 0 / 71,839 | 162 / 162 | 1,128 / 1,118 | 188 / 25 | 10.50 / 9.38 | 24 / 114.86 / 2,721 | 15 / 63.89 / 9,418 |
| `remembering-normal-5` / cold | 0 / 24,754 | 88 / 88 | 1,210 / 1,199 | 222 / 26 | 16.82 / 15.70 | 24 / 114.86 / 2,683 | 15 / 63.89 / 9,429 |
| `remembering-reference` / cold | 0 / 14,972 | 65 / 68 | 1,214 / 1,210 | 222 / 20 | 17.31 / 16.19 | 24 / 114.86 / 2,758 | 15 / 63.89 / 9,634 |
| `remembering-reference` / warm | 0 / 12,948 | 43 / 46 | 1,338 / 1,254 | 14 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 13 / 63.89 / 9,559 |
| `remembering-unprepared-1` / cold | 268 / 73,237 | 169 / 169 | 1,122 / 1,118 | 159 / 0 | 10.50 / 9.38 | 24 / 114.86 / 3,057 | 15 / 63.89 / 9,815 |
| `remembering-unprepared-25` / cold | 151 / 14,837 | 59 / 59 | 1,167 / 1,150 | 193 / 0 | 16.83 / 15.70 | 24 / 114.86 / 2,898 | 15 / 63.89 / 9,670 |
| `remembering-unprepared-5` / cold | 57 / 25,208 | 83 / 83 | 1,171 / 1,164 | 193 / 0 | 16.83 / 15.70 | 24 / 114.86 / 2,832 | 15 / 63.89 / 9,770 |

- `remembering-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 18, capture-incomplete: 2. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 11. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `remembering-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 40 reference attempts crossed the signal threshold and exceeded the respective startup goal. The approximate 0.159 s interval between median readiness and median signal is consistent with preparation being the dominant measured delay. Warm replay retained 23/23 in-memory sample URLs and no decode work, yet a median 13 offline renders (63.89 MiB) consumed 9.559 s aggregate render time. The independently cached media page and every held-index and normal-prewarm screen also missed the target.

Cold 20 attempts: 18 completed, 2 capture-incomplete; 896 missing and 896 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows. Warm 20 attempts: 16 completed, 4 capture-incomplete; 1,920 missing and 1,920 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows.

The independent media-cached page recorded 128/129 cache hits, 7361 total transferred bytes and 243 transferred media bytes; 0/23 in-memory sample URLs, 24 decode events and 15 offline renders. Signal 13.905 s, readiness 13.757 s, outcome `completed`.

- `remembering-unprepared-25` observed first signal 15.177 s, readiness 15.023 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `remembering-unprepared-5` observed first signal 25.468 s, readiness 25.306 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `remembering-unprepared-1` observed first signal 73.692 s, readiness 73.553 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `remembering-normal-5` observed first signal 24.929 s, readiness 24.791 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- `remembering-normal-1` observed first signal 72.016 s, readiness 71.877 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- Host workload receipt: DAKS shared baseline host; Didgeridoobeats and Last Transit extended browser holds active at launch; other cohort extended holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC (disk/network I/O); serialized station reference lock excludes other short/native campaigns.

## Thirty-minute digital hold and audio candidates

- `remembering-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.64 s; contiguous rendered coverage 59.42 s; all captured windows 1,819.12 s. Peak 0.06851, maximum adjacent sample difference 0.00801; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 168 below-threshold windows (includes controls and opening). Missing 9472 and overlapping 9472 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe and browser errors, expected and available snapshot bytes both 643,148,800, and final flushed raw bytes 643,793,920. By window-start clock, 12 quiet windows began before Play, 154 during opening and two after Stop. None began during the post-onset Play-to-Stop interval.
  - Indexed 57 original-gain excerpts in `generative-fm-remembering-01-cold-listening/index.json`, with 155 below-threshold windows and 76 frame-boundary candidates in the index, grouped into one quiet region and 66 frame-discontinuity groups. The original raw capture SHA-256 `63abff5f8196035a45fafb25dcaac02f629d616602e31d23f8353cb3098fb6d0` matched decompressed readback `63abff5f8196035a45fafb25dcaac02f629d616602e31d23f8353cb3098fb6d0`. Compressed file `generative-fm-remembering-01-context-0.f32le.zst`. Other event dispositions remain pending. Owner shortlist: `context-0-003-below-threshold-window-end.wav` (opening-to-music), `context-0-004-capture-discontinuity.wav` (first 128-frame pair), `context-0-055-representative-unflagged.wav`, `context-0-056-representative-unflagged.wav` and `context-0-057-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end.wav`, `context-0-004-capture-discontinuity.wav`, `context-0-055-representative-unflagged.wav`, `context-0-056-representative-unflagged.wav`. The owner evaluated clicks, pops, distortion and abrupt changes and reported “No issues heard”. This positive observation applies to the four named original-gain Remembering excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Eyes Closed extended browser hold active at launch; other cohort holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC; short and native campaigns excluded by ordered locks; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `remembering-native-fresh-cold` | False / False | — | — | — / 0 | — | — |
| `remembering-native-warm-replay` | False / False | — | — | — / — | — | — |
| `remembering-native-downloaded-cold` | False / False | — | — | — / 4 | — | 3,656,505 |
| `remembering-native-downloaded-warm` | False / False | — | — | — / — | — | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `remembering-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, no-signal, short-hold`. PCM frames 1,580,923, initial coverage False, post-onset seconds —, packet candidates 0, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 67,859/141,095/—; CPU pre/peak/post (%) 0/84/—.
    - webView PSS pre/peak/post-Stop (KiB) —/316,729/—; CPU pre/peak/post (%) —/36/—.
- `remembering-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,338, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 79,761/146,350/—; CPU pre/peak/post (%) 0/68/—.
    - webView PSS pre/peak/post-Stop (KiB) —/288,391/—; CPU pre/peak/post (%) —/68/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.
- `remembering-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,515, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 147,066/150,581/—; CPU pre/peak/post (%) 0/32/—.
    - webView PSS pre/peak/post-Stop (KiB) 90,197/322,262/—; CPU pre/peak/post (%) 0/112/—.
- `remembering-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,572, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 148,474/151,717/—; CPU pre/peak/post (%) 0/24/—.
    - webView PSS pre/peak/post-Stop (KiB) 90,542/319,697/—; CPU pre/peak/post (%) 0/104/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four default paths failed before readiness or observed first signal, with connected and saved warm priming failing before replay. The verified saved pack was 3,656,505 bytes in airplane mode. The connected cold and connected warm-primer Chromium renderer closures at 10:25:26 and 10:28:13 UTC have matching process-death logs; saved attempts likewise report target closure and process-death entries in the retained filtered stream. No explicit guest low-memory-killer event in that stream establishes memory as the cause. The four raw PCM traces contain approximately 1.58 million frames each and no signal candidate. Preparation, renderer compatibility and physical-device impact remain unresolved. A separate guarded four-GiB comparator is recorded below; the default failures remain valid.

## Four-GiB guarded Android comparator

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=4096` MiB, guest MemTotal 4013808 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Meditation and Moment sustained browser holds active and stabilized; four-GiB guard >=10GiB host availability; maintenance ended 09:33:15 UTC; short and native campaigns excluded by ordered locks; API 36 synthetic dedicated fixture, ephemeral -memory 4096 override; actual guest memory and persistent AVD config receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `remembering-4g-native-fresh-cold` | False / False | — | — | — / 0 | — | — |
| `remembering-4g-native-warm-replay` | False / False | — | — | — / — | — | — |
| `remembering-4g-native-downloaded-cold` | False / False | — | — | — / 4 | — | 3,656,505 |
| `remembering-4g-native-downloaded-warm` | False / False | — | — | — / — | — | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `remembering-4g-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, no-signal, short-hold`. PCM frames 1,582,504, initial coverage False, post-onset seconds —, packet candidates 0, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 76,601/143,845/—; CPU pre/peak/post (%) 0/100/—.
    - webView PSS pre/peak/post-Stop (KiB) —/314,204/—; CPU pre/peak/post (%) —/68/—.
- `remembering-4g-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,794, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 75,604/143,322/—; CPU pre/peak/post (%) 0/76/—.
    - webView PSS pre/peak/post-Stop (KiB) —/313,660/—; CPU pre/peak/post (%) —/80/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.
- `remembering-4g-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,398, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 137,299/139,142/—; CPU pre/peak/post (%) 0/36/—.
    - webView PSS pre/peak/post-Stop (KiB) 91,095/325,353/—; CPU pre/peak/post (%) 0/100/—.
- `remembering-4g-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,783, initial coverage False, post-onset seconds —, packet candidates 6, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 138,576/139,380/—; CPU pre/peak/post (%) 0/44/—.
    - webView PSS pre/peak/post-Stop (KiB) 90,653/325,106/—; CPU pre/peak/post (%) 0/96/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

The separately authorized four-GiB guest repeated all four native failures before readiness or first-signal observation, including both warm primers. Verified saved pack size remained 3,656,505 bytes. The connected cold and connected warm-primer renderer crash/process-death pairs occurred at 11:28:21 and 11:31:10 UTC, respectively. Saved journeys again reported target closure with WebView process-death events. No explicit guest low-memory-killer event in the filtered stream establishes memory as the cause. The larger profile produced similar sampled WebView resource peaks and identical symptom, so the preparation/renderer failure persists across tested guest capacities; its cause and physical-device behavior remain open. No application or media change occurred.

Storage maintenance timing was subsequently confirmed: heavy archive/export/removal I/O ended at 09:31:24 UTC and lightweight checks ended at 09:33:15 UTC on December 21. The earlier profile text reflected the then-unknown end time and its original immutable receipt is retained. Both the web and native short matrices started after maintenance ended. No measured maintenance impact has been established.

## Baseline disposition

Open. Prioritize the observed 15.495 s activation, 15 offline render events and source-only manifest for a compatible prepared piano path in later ranking. The generator schedules repeated randomized piano phrases and buffered reverb. First detected signal followed readiness by 0.193 s, focusing this single startup miss largely on preparation. The 30-minute observed post-onset interval has strict frame-coordinate coverage gaps but zero post-onset quiet-window starts and no clipping or large-change candidates. Modern cold/warm and complete cache/network screen evidence confirm preparation delay across all tested conditions. All four default native attempts failed before readiness and observed output; the larger guest repeated all four failures, and no causal LMKD line is established. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
