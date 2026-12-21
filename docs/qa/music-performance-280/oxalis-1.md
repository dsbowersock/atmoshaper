# Oxalis 1 baseline (#280)

Station `generative-fm-oxalis-1`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `oxalis-1-cached` / media-cached | 1/1 | 1 | 16,605.11 / 16,605.11 | 10,468.20 / 10,468.20 | 0 / 0 / 0 | 0 |
| `oxalis-1-cached` / cold | 1/1 | 1 | 18,052.24 / 18,052.24 | 11,912.80 / 11,912.80 | 0 / 0 / 0 | 0 |
| `oxalis-1-cached` / warm | 1/1 | 1 | 15,667.74 / 15,667.74 | 9,529.70 / 9,529.70 | 0 / 0 / 0 | 0 |
| `oxalis-1-hold` / cold | 1/1 | 0 | 16,913.32 / 16,913.32 | 10,778.60 / 10,778.60 | 0 / 0 / 0 | 0 |
| `oxalis-1-normal-1` / cold | 1/1 | 1 | 84,464.00 / 84,464.00 | 78,333.70 / 78,333.70 | 0 / 0 / 0 | 0 |
| `oxalis-1-normal-5` / cold | 1/1 | 1 | 28,965.30 / 28,965.30 | 22,825.20 / 22,825.20 | 0 / 0 / 0 | 0 |
| `oxalis-1-reference` / cold | 20/20 | 16 | 17,371.83 / 18,083.68 | 11,238.30 / 11,943.30 | 0 / 0 / 0 | 0 |
| `oxalis-1-reference` / warm | 20/20 | 14 | 15,002.10 / 15,484.86 | 8,868.70 / 9,346.80 | 0 / 0 / 0 | 0 |
| `oxalis-1-unprepared-1` / cold | 1/1 | 0 | 83,203.51 / 83,203.51 | 77,063.50 / 77,063.50 | 0 / 0 / 0 | 0 |
| `oxalis-1-unprepared-25` / cold | 1/1 | 1 | 17,501.91 / 17,501.91 | 11,365.90 / 11,365.90 | 0 / 0 / 0 | 0 |
| `oxalis-1-unprepared-5` / cold | 1/1 | 1 | 28,452.88 / 28,452.88 | 22,320.60 / 22,320.60 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `oxalis-1-cached` / media-cached | 0 / 10,431 | 64 / 64 | 2,280 / 1,715 | 190 / 114 | 0.00 / 0.00 | 30 / 127.02 / 4,169 | 28 / 125.93 / 7,811 |
| `oxalis-1-cached` / cold | 0 / 11,876 | 69 / 69 | 2,094 / 2,056 | 216 / 21 | 17.64 / 16.51 | 30 / 127.02 / 3,813 | 28 / 125.93 / 7,965 |
| `oxalis-1-cached` / warm | 0 / 9,515 | 44 / 44 | 2,285 / 1,582 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 27 / 125.93 / 8,248 |
| `oxalis-1-hold` / cold | 0 / 10,750 | 2,937 / 2,937 | 2,083 / 1,181 | 219 / 26 | 17.25 / 16.12 | 30 / 127.02 / 3,027 | 28 / 125.93 / 6,422 |
| `oxalis-1-normal-1` / cold | 0 / 78,296 | 181 / 181 | 2,010 / 1,878 | 182 / 26 | 12.05 / 10.92 | 30 / 127.02 / 3,465 | 28 / 125.93 / 7,086 |
| `oxalis-1-normal-5` / cold | 0 / 22,790 | 93 / 93 | 2,081 / 2,057 | 216 / 25 | 17.40 / 16.28 | 30 / 127.02 / 3,408 | 28 / 125.93 / 7,419 |
| `oxalis-1-reference` / cold | 0 / 11,203 | 67 / 68 | 2,022 / 1,664 | 216 / 21 | 17.74 / 16.61 | 30 / 127.02 / 3,235 | 28 / 125.93 / 7,397 |
| `oxalis-1-reference` / warm | 0 / 8,853 | 43 / 46 | 2,306 / 1,921 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 27 / 125.93 / 7,459 |
| `oxalis-1-unprepared-1` / cold | 158 / 76,862 | 175 / 175 | 2,022 / 1,344 | 152 / 0 | 11.07 / 9.94 | 30 / 127.02 / 3,139 | 28 / 125.93 / 7,547 |
| `oxalis-1-unprepared-25` / cold | 73 / 11,256 | 63 / 63 | 2,050 / 1,185 | 186 / 0 | 17.25 / 16.12 | 30 / 127.02 / 3,288 | 28 / 125.93 / 7,331 |
| `oxalis-1-unprepared-5` / cold | 111 / 22,170 | 84 / 84 | 2,022 / 1,158 | 186 / 0 | 17.25 / 16.12 | 30 / 127.02 / 3,382 | 28 / 125.93 / 7,575 |

- `oxalis-1-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 4. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 4. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 29. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 4. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 4. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 29 / 29. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 14, capture-incomplete: 6. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `oxalis-1-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

The reference cold and warm digital signal distributions both miss the respective startup targets. Median 29/29 sample URLs were retained in warm memory with no decoding or transferred bytes, yet 27 offline renders (125.93 MiB) consumed a median 7.459 s of render time. The roughly 6.13 s interval from readiness to first threshold across measured conditions is an authored-opening candidate for further listening classification.

Cold 20 attempts: 16 completed, 4 capture-incomplete; 2,432 missing and 2,432 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows. Warm 20 attempts: 14 completed, 6 capture-incomplete; 3,584 missing and 3,584 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows.

The independent media-cached page recorded 114/115 cache hits, 1341 total transferred bytes and 243 transferred media bytes; 0/29 in-memory sample URLs, 30 decode events and 28 offline renders. Signal 16.605 s, readiness 10.468 s, outcome `completed`.

- `oxalis-1-unprepared-25` observed first signal 17.502 s, readiness 11.366 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `oxalis-1-unprepared-5` observed first signal 28.453 s, readiness 22.321 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `oxalis-1-unprepared-1` observed first signal 83.204 s, readiness 77.064 s, outcome `capture-incomplete`, prewarm `False`, held-index release by Play `True`.
- `oxalis-1-normal-5` observed first signal 28.965 s, readiness 22.825 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- `oxalis-1-normal-1` observed first signal 84.464 s, readiness 78.334 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- Host workload receipt: DAKS shared baseline host; Animalia Chordata and Impact extended browser holds at launch, additional cohort long holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC (disk/network I/O); serialized station reference lock excludes other short/native campaigns.

## Thirty-minute digital hold and audio candidates

- `oxalis-1-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.45 s; contiguous rendered coverage 45.26 s; all captured windows 1,820.65 s. Peak 0.06545, maximum adjacent sample difference 0.00549; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 184 below-threshold windows (includes controls and opening). Missing 11520 and overlapping 11520 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 643,543,040, and final flushed raw bytes 644,188,160. By window-start clock, 16 quiet windows began before Play, 166 from Play to first detected signal, and two after Stop; none began during the post-onset Play-to-Stop interval.
  - Indexed 72 original-gain excerpts in `generative-fm-oxalis-1-01-cold-listening/index.json`, with 167 below-threshold windows and 90 frame-boundary candidates in the index, grouped into one quiet region and 83 frame-discontinuity groups. The original raw capture SHA-256 `d1a176f887396cd259a5b5bbdb077d64d91db37cfcf1172617ca81d16e91ae21` matched decompressed readback `d1a176f887396cd259a5b5bbdb077d64d91db37cfcf1172617ca81d16e91ae21`. Compressed file `generative-fm-oxalis-1-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist: `context-0-003-below-threshold-window-end.wav` (opening-to-audible boundary), `context-0-004-capture-discontinuity.wav` (first 128-frame pair), `context-0-070-representative-unflagged.wav`, `context-0-071-representative-unflagged.wav` and `context-0-072-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end.wav`, `context-0-004-capture-discontinuity.wav` and `context-0-070-representative-unflagged.wav`. The owner reported “No audible problems heard”. This positive observation applies to the three named original-gain Oxalis 1 excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Beneath Waves and Neuroplasticity extended browser holds active at launch; other cohort holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC; short and native campaigns excluded by ordered locks; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `oxalis-1-native-fresh-cold` | True / False | 20,095 | 26,471–26,523 | 8.692 / 0 | — | — |
| `oxalis-1-native-warm-replay` | True / False | 10,754 | 17,217–17,266 | 8.729 / 2 | False | — |
| `oxalis-1-native-downloaded-cold` | True / False | 10,603 | 17,001–17,045 | 8.719 / 3 | — | 4,100,439 |
| `oxalis-1-native-downloaded-warm` | True / False | 10,664 | 17,047–17,096 | 8.697 / 1 | False | 4,100,439 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `oxalis-1-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing`. PCM frames 1,639,616, initial coverage False, post-onset seconds 8.692, packet candidates 0, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 67,609/130,685/130,280; CPU pre/peak/post (%) 0/108/0.
    - webView PSS pre/peak/post-Stop (KiB) —/1,236,897/—; CPU pre/peak/post (%) —/100/—.
- `oxalis-1-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 12,198 ms, first PCM candidate 18,682–18,726 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 942,206, initial coverage False, post-onset seconds 1.676, packet candidates 5, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 89,238/164,129/135,913; CPU pre/peak/post (%) 0/84/0.
    - webView PSS pre/peak/post-Stop (KiB) —/1,226,795/—; CPU pre/peak/post (%) —/100/—.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,223,969, initial coverage False, post-onset seconds 8.729, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 134,702/141,015/124,761; CPU pre/peak/post (%) 0/44/0.
    - webView PSS pre/peak/post-Stop (KiB) —/1,283,687/—; CPU pre/peak/post (%) —/104/—.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `oxalis-1-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,210,438, initial coverage False, post-onset seconds 8.719, packet candidates 3, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 156,986/162,866/117,368; CPU pre/peak/post (%) 0/56/0.
    - webView PSS pre/peak/post-Stop (KiB) 95,602/1,254,832/1,258,532; CPU pre/peak/post (%) 0/100/0.
- `oxalis-1-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 10,312 ms, first PCM candidate 16,678–16,722 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 863,463, initial coverage False, post-onset seconds 1.699, packet candidates 4, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 162,276/166,661/122,928; CPU pre/peak/post (%) 0/36/0.
    - webView PSS pre/peak/post-Stop (KiB) 97,473/1,239,539/1,248,954; CPU pre/peak/post (%) 0/100/0.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,217,989, initial coverage False, post-onset seconds 8.697, packet candidates 1, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 122,810/129,555/110,372; CPU pre/peak/post (%) 0/44/0.
    - webView PSS pre/peak/post-Stop (KiB) 1,248,987/1,437,158/1,440,142; CPU pre/peak/post (%) 0/100/0.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four paths observed output and more than eight seconds after the detected signal; every path had incomplete initial PCM coverage. Both warm paths recreated the service; the actual saved pack was 4,100,439 bytes verified in airplane mode. Chromium renderer crash detections at 09:32:14, 09:32:56 and 09:33:30 UTC fall between the corresponding connected cold, warm prime and replay end-of-hold and post-UI-Stop resource samples. The observations completed and Stop succeeded through the UI. These are teardown-interval diagnostics with their cause open. The maintenance workload and independent extended captures are recorded in the native profile.

Storage maintenance timing was subsequently confirmed: heavy archive/export/removal I/O ended at 09:31:24 UTC and lightweight checks ended at 09:33:15 UTC on December 21. The earlier profile text reflected the then-unknown end time and its original immutable receipt is retained. The web matrix overlapped the notified maintenance, and the native launch overlapped its closing stages only. No measured maintenance impact has been established.

## Baseline disposition

Open. Prioritize preparation investigation for measured 10.750 s activation and 28 offline render events on this cold source-only piano/glock station. Preserve the shared Oxalis five-note scheduling and variable glock accents in any compatible rendering comparison. The 16.913 s first detected signal follows readiness by 6.135 s, so opening-rest classification remains open. The scheduled 30-minute wall-clock hold has strict frame coverage gaps and no detected full-scale, large-adjacent difference or post-onset quiet window starts. Modern cold/warm and all cache/network screens confirm substantial signal delay even when the in-memory sample cache is retained. All four native connected/downloaded paths observed output; startup PCM coverage and same-context warm reuse remain unresolved. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
