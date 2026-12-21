# Little Bells baseline (#280)

Station `generative-fm-little-bells`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `little-bells-cached` / media-cached | 1/1 | 1 | 7,292.35 / 7,292.35 | 318.70 / 318.70 | 0 / 0 / 0 | 0 |
| `little-bells-cached` / cold | 1/1 | 1 | 8,281.21 / 8,281.21 | 742.30 / 742.30 | 0 / 0 / 0 | 0 |
| `little-bells-cached` / warm | 1/1 | 0 | 22,874.84 / 22,874.84 | 58.40 / 58.40 | 0 / 0 / 0 | 0 |
| `little-bells-hold` / cold | 1/1 | 0 | 7,594.02 / 7,594.02 | 749.30 / 749.30 | 0 / 0 / 0 | 0 |
| `little-bells-normal-1` / cold | 1/1 | 1 | 38,257.62 / 38,257.62 | 15,917.30 / 15,917.30 | 0 / 0 / 0 | 0 |
| `little-bells-normal-5` / cold | 1/1 | 1 | 13,338.22 / 13,338.22 | 3,392.00 / 3,392.00 | 0 / 0 / 0 | 0 |
| `little-bells-reference` / cold | 20/20 | 16 | 7,883.74 / 8,265.42 | 701.50 / 778.60 | 0 / 0 / 0 | 0 |
| `little-bells-reference` / warm | 20/20 | 15 | 21,664.01 / 22,933.42 | 88.00 / 95.70 | 0 / 0 / 0 | 0 |
| `little-bells-unprepared-1` / cold | 1/1 | 0 | 31,670.84 / 31,670.84 | 14,886.30 / 14,886.30 | 0 / 0 / 0 | 0 |
| `little-bells-unprepared-25` / cold | 1/1 | 1 | 3,518.10 / 3,518.10 | 860.30 / 860.30 | 0 / 0 / 0 | 0 |
| `little-bells-unprepared-5` / cold | 1/1 | 1 | 10,944.14 / 10,944.14 | 3,571.40 / 3,571.40 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `little-bells-cached` / media-cached | 0 / 279 | 38 / 38 | 1,403 / 1,140 | 170 / 93 | 0.01 / 0.00 | 11 / 24.87 / 1,270 | 0 / 0.00 / 0 |
| `little-bells-cached` / cold | 0 / 705 | 40 / 40 | 977 / 930 | 183 / 13 | 14.00 / 12.88 | 11 / 24.87 / 1,479 | 0 / 0.00 / 0 |
| `little-bells-cached` / warm | 0 / 4 | 47 / 47 | 964 / 956 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `little-bells-hold` / cold | 0 / 645 | 2,920 / 2,920 | 1,042 / 1,012 | 179 / 5 | 14.00 / 12.87 | 11 / 24.87 / 1,289 | 0 / 0.00 / 0 |
| `little-bells-normal-1` / cold | 0 / 15,851 | 106 / 106 | 894 / 850 | 140 / 12 | 6.04 / 4.91 | 11 / 24.87 / 1,972 | 0 / 0.00 / 0 |
| `little-bells-normal-5` / cold | 0 / 3,356 | 58 / 58 | 956 / 930 | 183 / 13 | 14.05 / 12.93 | 11 / 24.87 / 1,288 | 0 / 0.00 / 0 |
| `little-bells-reference` / cold | 0 / 661 | 40 / 43 | 858 / 819 | 176 / 6 | 13.97 / 12.84 | 11 / 24.87 / 1,277 | 0 / 0.00 / 0 |
| `little-bells-reference` / warm | 0 / 4 | 45 / 48 | 850 / 831 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `little-bells-unprepared-1` / cold | 166 / 14,683 | 82 / 82 | 882 / 880 | 124 / 0 | 5.72 / 4.59 | 11 / 24.87 / 1,332 | 0 / 0.00 / 0 |
| `little-bells-unprepared-25` / cold | 167 / 638 | 33 / 33 | 961 / 884 | 167 / 0 | 14.06 / 12.93 | 11 / 24.87 / 1,430 | 0 / 0.00 / 0 |
| `little-bells-unprepared-5` / cold | 134 / 3,391 | 50 / 50 | 940 / 940 | 167 / 0 | 13.42 / 12.29 | 11 / 24.87 / 1,414 | 0 / 0.00 / 0 |

- `little-bells-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 10. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes capture-incomplete: 4, completed: 16. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 10 / 10. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 15, capture-incomplete: 5. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `little-bells-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 20 cold and 20 warm starts independently observed digital signal and readiness, including 16 cold and 15 warm completed five-second post-onset holds. Cold signal p50/p95 7.884/8.265 s compared with readiness 0.702/0.779 s. Warm signal p50/p95 21.664/22.933 s followed readiness 0.088/0.096 s. All starts missed the approved first-music target. Warm reuse hit 10/10 selected sample URLs and performed no offline rendering, as did cold. All-window paired missing/overlap counts were 2,304 each for cold and 9,472 each for warm; the requested post-onset interval completeness remains separately recorded. The generator's `makeChordInterval` schedules Tone.Transport repeats at `now()` with 20- and 22-second periods and probabilistic chord notes, including first-play selection. The warm delay despite fast readiness makes scheduling/time-base and authored opening analysis a priority distinct from sample preparation; the measured results alone do not isolate the causal delay.

The cached-media fresh page observed 93/95 media-cache hits and 7,360 page bytes transferred (243 media bytes), 11 decode and zero offline renders. Its signal/readiness 7.292/0.319 s still missed the first-music target, but the five-second hold completed. All three deliberately held-index screens released one real station index at Play (`usedPrewarm=false`); signal/readiness pairs 3.518/0.860 s at 25 Mbps, 10.944/3.571 s at 5 Mbps and 31.671/14.886 s at 1 Mbps. The 1 Mbps hold was capture-incomplete. Normal-prewarm 5/1 Mbps screens recorded 13.338/3.392 and 38.258/15.917 s and completed their requested intervals. These are individual screens under the shared host. The exact long hold and its strict capture status remain separate.

## Thirty-minute digital hold and audio candidates

- `little-bells-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,801.11 s; contiguous rendered coverage 17.12 s; all captured windows 1,812.11 s. Peak 0.06038, maximum adjacent sample difference 0.04646; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 100 below-threshold windows (includes controls and opening). Missing 11008 and overlapping 11008 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 640,424,960, and final flushed raw bytes 641,070,080.
  - Indexed 69 original-gain excerpts in `generative-fm-little-bells-01-cold-listening/index.json`, with 80 below-threshold windows and 86 capture-boundary candidates, grouped into three quiet regions and 81 frame-discontinuity groups. The original raw capture SHA-256 `1c066873c5f94fb00215dac8162d1f7e412d94e544bf77ae4bd8060ee6ff080a` matched decompressed readback `1c066873c5f94fb00215dac8162d1f7e412d94e544bf77ae4bd8060ee6ff080a`. Compressed file `generative-fm-little-bells-01-context-0.f32le.zst`. Each current event remains pending listener disposition except for the scoped owner receipt below. Current owner shortlist: `context-0-001-below-threshold-window.wav` (opening), `context-0-003-below-threshold-window+capture-discontinuity.wav` (quiet region and paired frame anomaly), `context-0-002-capture-discontinuity.wav` (first 128-frame pair), `context-0-068-representative-unflagged.wav` and `context-0-069-representative-unflagged.wav`.

December 21 owner listening on the current repeat hold covered `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav` and `context-0-068-representative-unflagged.wav`. Using Dell laptop speakers (owner-reported), the owner reported “No audible issues heard”. This is a positive observation for three named original-gain current-run excerpts. Other candidates and strict frame-coordinate coverage remain open.

The earlier [#276 harness demonstration](../2026-12-20-music-performance-harness.md) had 30 minutes of scheduled Little Bells playback with zero clipping or large-change candidates and a paired 128-frame render overlap/gap. On December 20 the owner listened to its seven flagged/sustained excerpts through Dell laptop speakers (owner-reported) and reported “I don’t hear any problems”. That positive historical listening receipt applies to the seven earlier excerpts. The current exact-source capture and its three-clip listener receipt remain separate, as do any physical device observations.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. The exact-source hold had readiness 0.749 s and signal 7.594 s. Hosted rendered glockenspiel avoided offline instrument renders in this sample. The generator schedules probabilistic chord attacks at repeated intervals and feedback delay, making an intentional opening pause a plausible explanation for part of the signal lag. Exact note scheduling/listener classification remains open. Recommend preserving current rendered delivery while measuring cold/warm distribution and listening evidence. Both historical and current digital holds have strict frame-coordinate coverage gaps. The modern reference, cached-media and constrained network screens confirm first-signal delays, including warm replay. Verified downloaded and connected native conditions and physical-device acceptance remain open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
