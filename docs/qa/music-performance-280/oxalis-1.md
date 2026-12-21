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

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize preparation investigation for measured 10.750 s activation and 28 offline render events on this cold source-only piano/glock station. Preserve the shared Oxalis five-note scheduling and variable glock accents in any compatible rendering comparison. The 16.913 s first detected signal follows readiness by 6.135 s, so opening-rest classification remains open. The scheduled 30-minute wall-clock hold has strict frame coverage gaps and no detected full-scale, large-adjacent difference or post-onset quiet window starts. Modern cold/warm and all cache/network screens confirm substantial signal delay even when the in-memory sample cache is retained. Native conditions remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
