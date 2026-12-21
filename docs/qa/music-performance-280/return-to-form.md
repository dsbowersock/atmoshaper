# Return to Form baseline (#280)

Station `generative-fm-return-to-form`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `return-to-form-cached` / media-cached | 1/1 | 0 | 20,314.82 / 20,314.82 | 20,136.00 / 20,136.00 | 0 / 0 / 0 | 0 |
| `return-to-form-cached` / cold | 1/1 | 1 | 22,421.68 / 22,421.68 | 22,248.40 / 22,248.40 | 0 / 0 / 0 | 0 |
| `return-to-form-cached` / warm | 1/1 | 0 | 20,698.05 / 20,698.05 | 20,522.50 / 20,522.50 | 0 / 0 / 0 | 0 |
| `return-to-form-hold` / cold | 1/1 | 0 | 23,282.52 / 23,282.52 | 23,127.30 / 23,127.30 | 0 / 0 / 0 | 0 |
| `return-to-form-normal-1` / cold | 1/1 | 1 | 79,507.94 / 79,507.94 | 79,339.20 / 79,339.20 | 0 / 0 / 0 | 0 |
| `return-to-form-normal-5` / cold | 1/1 | 1 | 32,012.00 / 32,012.00 | 31,840.80 / 31,840.80 | 0 / 0 / 0 | 0 |
| `return-to-form-reference` / cold | 20/20 | 17 | 22,066.80 / 23,274.03 | 21,877.00 / 23,104.80 | 0 / 0 / 0 | 0 |
| `return-to-form-reference` / warm | 20/20 | 20 | 20,054.90 / 20,738.82 | 19,871.40 / 20,558.90 | 0 / 0 / 0 | 0 |
| `return-to-form-unprepared-1` / cold | 1/1 | 1 | 80,129.32 / 80,129.32 | 79,941.30 / 79,941.30 | 0 / 0 / 0 | 0 |
| `return-to-form-unprepared-25` / cold | 1/1 | 1 | 23,297.80 / 23,297.80 | 23,130.30 / 23,130.30 | 0 / 0 / 0 | 0 |
| `return-to-form-unprepared-5` / cold | 1/1 | 1 | 33,169.12 / 33,169.12 | 32,998.50 / 32,998.50 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `return-to-form-cached` / media-cached | 0 / 20,098 | 79 / 79 | 2,004 / 1,438 | 199 / 106 | 0.01 / 0.00 | 24 / 114.86 / 3,692 | 18 / 102.74 / 15,010 |
| `return-to-form-cached` / cold | 0 / 22,194 | 82 / 82 | 1,256 / 1,252 | 225 / 20 | 17.28 / 16.15 | 24 / 114.86 / 2,634 | 18 / 102.74 / 15,506 |
| `return-to-form-cached` / warm | 0 / 20,499 | 65 / 65 | 1,381 / 1,347 | 17 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 16 / 102.74 / 15,817 |
| `return-to-form-hold` / cold | 0 / 23,063 | 2,972 / 2,972 | 1,331 / 1,303 | 228 / 23 | 16.83 / 15.70 | 24 / 114.86 / 2,786 | 18 / 102.74 / 15,331 |
| `return-to-form-normal-1` / cold | 0 / 79,297 | 185 / 185 | 1,175 / 1,156 | 191 / 26 | 11.00 / 9.87 | 24 / 114.86 / 2,919 | 18 / 102.74 / 15,536 |
| `return-to-form-normal-5` / cold | 0 / 31,796 | 108 / 108 | 1,270 / 1,150 | 225 / 26 | 16.83 / 15.70 | 24 / 114.86 / 2,678 | 18 / 102.74 / 15,412 |
| `return-to-form-reference` / cold | 0 / 21,836 | 83 / 85 | 1,279 / 1,255 | 225 / 20 | 17.32 / 16.19 | 24 / 114.86 / 2,784 | 18 / 102.74 / 15,280 |
| `return-to-form-reference` / warm | 0 / 19,848 | 61 / 63 | 1,394 / 1,371 | 17 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 16 / 102.74 / 15,104 |
| `return-to-form-unprepared-1` / cold | 143 / 79,752 | 177 / 177 | 1,151 / 1,151 | 162 / 0 | 10.64 / 9.52 | 24 / 114.86 / 2,625 | 18 / 102.74 / 15,573 |
| `return-to-form-unprepared-25` / cold | 54 / 23,028 | 83 / 83 | 1,247 / 1,160 | 196 / 0 | 16.83 / 15.70 | 24 / 114.86 / 2,539 | 18 / 102.74 / 15,524 |
| `return-to-form-unprepared-5` / cold | 82 / 32,876 | 103 / 103 | 1,255 / 1,171 | 196 / 0 | 16.83 / 15.70 | 24 / 114.86 / 2,500 | 18 / 102.74 / 15,648 |

- `return-to-form-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 20. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 9. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 13. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 9. Outcomes completed: 17, capture-incomplete: 3. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 20. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 14. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 13. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `return-to-form-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 40 reference attempts crossed the digital threshold and missed their respective first-signal targets. The warm median retained 23/23 sample URLs, no transfer and no decode, yet 16 offline renders (102.74 MiB) consumed a median 15.104 s aggregate render time. Median readiness remained approximately 0.184 s ahead of signal, supporting preparation as the dominant measured contributor. The cold-start and warm distributions include changing extended-host workload.

Cold 20 attempts: 17 completed, 3 capture-incomplete; 1,024 missing and 1,024 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows. Warm 20 attempts: 20 completed; 2,432 missing and 2,432 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows. These frame counts cover the entire observation window series, while completed outcomes reflect the requested post-onset hold coverage.

The independent media-cached page recorded 106/108 cache hits, 5345 total transferred bytes and 243 transferred media bytes; 0/23 in-memory sample URLs, 24 decode events and 18 offline renders. Signal 20.315 s, readiness 20.136 s, outcome `capture-incomplete`.

- `return-to-form-unprepared-25` observed first signal 23.298 s, readiness 23.130 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `return-to-form-unprepared-5` observed first signal 33.169 s, readiness 32.998 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `return-to-form-unprepared-1` observed first signal 80.129 s, readiness 79.941 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `return-to-form-normal-5` observed first signal 32.012 s, readiness 31.841 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- `return-to-form-normal-1` observed first signal 79.508 s, readiness 79.339 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- Host workload receipt: DAKS shared baseline host; Eyes Closed and Lullaby extended browser holds active at launch, other cohort extended holds may follow; maintenance heavy I/O ended 09:31:24 and light checks ended 09:33:15 UTC before this campaign; serialized station reference lock excludes other short/native campaigns.

## Thirty-minute digital hold and audio candidates

- `return-to-form-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.95 s; contiguous rendered coverage 1.44 s; all captured windows 1,826.13 s. Peak 0.06272, maximum adjacent sample difference 0.00438; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 232 below-threshold windows (includes controls and opening). Missing 8832 and overlapping 8832 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe/browser errors, expected and available snapshot bytes both 646,123,520, and final flushed raw bytes 646,768,640. By window-start clock, two quiet windows began before Play, 228 during opening and two after Stop; zero began during the post-onset Play-to-Stop interval.
  - Indexed 55 original-gain excerpts in `generative-fm-return-to-form-01-cold-listening/index.json`, with 229 below-threshold windows and 68 frame-boundary candidates in the index, grouped into one quiet region and 65 frame-discontinuity groups. The original raw capture SHA-256 `773761f1dfc4a4cfc8ebab4575b9eb4730845ae4f5517c3a5be81f18307981e9` matched decompressed readback `773761f1dfc4a4cfc8ebab4575b9eb4730845ae4f5517c3a5be81f18307981e9`. Compressed file `generative-fm-return-to-form-01-context-0.f32le.zst`. Other event dispositions remain pending. Owner shortlist: `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening/first paired boundary), `context-0-051-capture-discontinuity.wav` (largest 384-frame within-window pair), `context-0-053-representative-unflagged.wav`, `context-0-054-representative-unflagged.wav` and `context-0-055-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, `context-0-051-capture-discontinuity.wav`, `context-0-053-representative-unflagged.wav`, `context-0-054-representative-unflagged.wav`. The owner evaluated clicks, pops, distortion and abrupt changes and reported “No issues heard”. This positive observation applies to the four named original-gain Return to Form excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Awash and Meditation extended browser holds active; Meditation measured nonzero output and stabilized preparation before this guarded launch; host preflight >=10GiB; maintenance heavy I/O completed 09:31:24 and checks 09:33:15 UTC; serialized station locks exclude other short/native campaigns; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `return-to-form-native-fresh-cold` | False / False | — | — | — / 0 | — | — |
| `return-to-form-native-warm-replay` | False / False | — | — | — / — | — | — |
| `return-to-form-native-downloaded-cold` | False / False | — | — | — / 5 | — | 3,656,505 |
| `return-to-form-native-downloaded-warm` | False / False | — | — | — / — | — | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `return-to-form-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, no-signal, short-hold`. PCM frames 1,580,995, initial coverage False, post-onset seconds —, packet candidates 0, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 70,035/133,816/—; CPU pre/peak/post (%) 0/116/—.
    - webView PSS pre/peak/post-Stop (KiB) —/356,156/—; CPU pre/peak/post (%) —/24/—.
- `return-to-form-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,586,690, initial coverage False, post-onset seconds —, packet candidates 5, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 80,776/154,437/—; CPU pre/peak/post (%) 0/92/—.
    - webView PSS pre/peak/post-Stop (KiB) —/342,801/—; CPU pre/peak/post (%) —/60/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.
- `return-to-form-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,450, initial coverage False, post-onset seconds —, packet candidates 5, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 148,608/152,040/—; CPU pre/peak/post (%) 4/48/—.
    - webView PSS pre/peak/post-Stop (KiB) 91,209/360,095/—; CPU pre/peak/post (%) 0/96/—.
- `return-to-form-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,398, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 146,628/151,356/—; CPU pre/peak/post (%) 0/40/—.
    - webView PSS pre/peak/post-Stop (KiB) 91,520/368,551/—; CPU pre/peak/post (%) 0/100/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four default paths failed before readiness or first signal. Both connected and saved warm primers closed their target before replay. The saved pack was verified at 3,656,505 bytes in airplane mode. Chromium renderer crash and matching process-death logs for connected cold and warm-primer attempts occurred at 11:09:09 and 11:11:59 UTC; saved attempts also report page closure and process-death entries. No explicit guest low-memory-killer line in the filtered stream establishes the cause. All four captures retained approximately 1.58 million PCM frames with no signal candidate. A separate guarded four-GiB comparison following repeated failure is recorded below.

## Four-GiB guarded Android comparator

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=4096` MiB, guest MemTotal 4013808 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Moment and Zed extended browser holds active and stabilized; Zed actual nonzero output confirmed before launch; four-GiB guard >=10GiB host availability; maintenance ended 09:33:15 UTC; short and native campaigns excluded by ordered locks; API 36 synthetic dedicated fixture, ephemeral -memory 4096 override; actual guest memory and persistent AVD config receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `return-to-form-4g-native-fresh-cold` | False / False | — | — | — / 0 | — | — |
| `return-to-form-4g-native-warm-replay` | False / False | — | — | — / — | — | — |
| `return-to-form-4g-native-downloaded-cold` | False / False | — | — | — / 4 | — | 3,656,505 |
| `return-to-form-4g-native-downloaded-warm` | False / False | — | — | — / — | — | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `return-to-form-4g-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, no-signal, short-hold`. PCM frames 1,585,455, initial coverage False, post-onset seconds —, packet candidates 0, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 76,898/142,696/—; CPU pre/peak/post (%) 0/108/—.
    - webView PSS pre/peak/post-Stop (KiB) —/353,152/—; CPU pre/peak/post (%) —/72/—.
- `return-to-form-4g-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,377, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 75,603/143,166/—; CPU pre/peak/post (%) 0/76/—.
    - webView PSS pre/peak/post-Stop (KiB) —/355,031/—; CPU pre/peak/post (%) —/68/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.
- `return-to-form-4g-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,517, initial coverage False, post-onset seconds —, packet candidates 4, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 138,918/139,457/—; CPU pre/peak/post (%) 4/44/—.
    - webView PSS pre/peak/post-Stop (KiB) 91,581/365,318/—; CPU pre/peak/post (%) 0/100/—.
- `return-to-form-4g-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate — ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity, no-signal, short-hold`. PCM frames 1,585,523, initial coverage False, post-onset seconds —, packet candidates 5, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 137,236/139,144/—; CPU pre/peak/post (%) 0/52/—.
    - webView PSS pre/peak/post-Stop (KiB) 91,744/357,406/—; CPU pre/peak/post (%) 0/108/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

The larger guest repeated all four failures before readiness or first signal, with both warm primers failing before replay. The exact offline pack again verified at 3,656,505 bytes. The connected cold and connected warm-primer renderer crash and matching process death occurred at 11:41:01 and 11:43:50 UTC, respectively. The saved conditions report matching target closure and retained WebView process-death events. No explicit isolated renderer low-memory-killer event in the filtered stream establishes memory as the cause. All four traces retained approximately 1.585 million frames with no threshold signal. The same symptom and similar sampled WebView peaks on both guest capacities warrant later causal reproduction; physical-device impact remains open.

## Baseline disposition

Open. Prioritize the measured 23.063 s activation, 18 offline render events and source-only piano manifest in later catalog ranking; first detected signal followed readiness by 0.155 s. Preserve the authored repeated timed patterns, piano reverb and feedback delay. The observed 30-minute post-onset output has strict frame-coordinate coverage gaps but zero post-onset quiet-window starts and no clipping or large-change candidates. Modern cold/warm and the complete cache/network matrix confirm the costly preparation at every tested condition. The four default native attempts failed before readiness and first signal; all four larger-guest attempts repeated the same failure. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
