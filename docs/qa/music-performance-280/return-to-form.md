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

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize the measured 23.063 s activation, 18 offline render events and source-only piano manifest in later catalog ranking; first detected signal followed readiness by 0.155 s. Preserve the authored repeated timed patterns, piano reverb and feedback delay. The observed 30-minute post-onset output has strict frame-coordinate coverage gaps but zero post-onset quiet-window starts and no clipping or large-change candidates. Modern cold/warm and the complete cache/network matrix confirm the costly preparation at every tested condition. Native conditions remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
