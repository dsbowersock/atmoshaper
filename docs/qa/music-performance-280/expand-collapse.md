# Expand/Collapse baseline (#280)

Station `generative-fm-expand-collapse`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `expand-collapse-cached` / media-cached | 1/1 | 1 | 12,008.56 / 12,008.56 | 10,867.50 / 10,867.50 | 0 / 0 / 0 | 0 |
| `expand-collapse-cached` / cold | 1/1 | 1 | 13,140.43 / 13,140.43 | 12,539.80 / 12,539.80 | 0 / 0 / 0 | 0 |
| `expand-collapse-cached` / warm | 1/1 | 1 | 11,625.91 / 11,625.91 | 10,487.70 / 10,487.70 | 0 / 0 / 0 | 0 |
| `expand-collapse-hold` / cold | 1/1 | 0 | 15,575.55 / 15,575.55 | 14,466.90 / 14,466.90 | 0 / 0 / 0 | 0 |
| `expand-collapse-normal-1` / cold | 1/1 | 1 | 69,846.10 / 69,846.10 | 68,728.80 / 68,728.80 | 0 / 0 / 0 | 0 |
| `expand-collapse-normal-5` / cold | 1/1 | 1 | 22,732.89 / 22,732.89 | 21,622.00 / 21,622.00 | 0 / 0 / 0 | 0 |
| `expand-collapse-reference` / cold | 20/20 | 20 | 13,570.29 / 13,950.15 | 12,545.10 / 12,857.30 | 0 / 0 / 0 | 0 |
| `expand-collapse-reference` / warm | 20/20 | 18 | 11,519.33 / 12,068.80 | 10,422.90 / 10,926.60 | 0 / 0 / 0 | 0 |
| `expand-collapse-unprepared-1` / cold | 1/1 | 1 | 70,663.21 / 70,663.21 | 69,531.40 / 69,531.40 | 0 / 0 / 0 | 0 |
| `expand-collapse-unprepared-25` / cold | 1/1 | 1 | 13,807.80 / 13,807.80 | 12,693.20 / 12,693.20 | 0 / 0 / 0 | 0 |
| `expand-collapse-unprepared-5` / cold | 1/1 | 1 | 23,180.89 / 23,180.89 | 22,148.10 / 22,148.10 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `expand-collapse-cached` / media-cached | 0 / 10,831 | 57 / 57 | 1,930 / 1,928 | 183 / 106 | 0.01 / 0.00 | 24 / 114.86 / 2,942 | 70 / 176.92 / 8,424 |
| `expand-collapse-cached` / cold | 0 / 12,471 | 60 / 60 | 1,692 / 1,692 | 209 / 20 | 17.28 / 16.15 | 24 / 114.86 / 2,839 | 70 / 176.92 / 8,234 |
| `expand-collapse-cached` / warm | 0 / 10,471 | 39 / 39 | 2,481 / 1,594 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 69 / 176.92 / 8,311 |
| `expand-collapse-hold` / cold | 0 / 14,397 | 2,958 / 2,958 | 1,728 / 1,369 | 212 / 26 | 16.83 / 15.70 | 24 / 114.86 / 3,521 | 70 / 176.92 / 9,671 |
| `expand-collapse-normal-1` / cold | 0 / 68,671 | 155 / 155 | 1,665 / 1,192 | 175 / 25 | 10.50 / 9.38 | 24 / 114.86 / 2,458 | 70 / 176.92 / 7,261 |
| `expand-collapse-normal-5` / cold | 0 / 21,554 | 78 / 78 | 1,719 / 1,715 | 209 / 26 | 16.82 / 15.70 | 24 / 114.86 / 2,313 | 70 / 176.92 / 7,575 |
| `expand-collapse-reference` / cold | 0 / 12,476 | 60 / 62 | 1,722 / 1,708 | 209 / 20 | 17.32 / 16.19 | 24 / 114.86 / 2,746 | 70 / 176.92 / 8,249 |
| `expand-collapse-reference` / warm | 0 / 10,405 | 38 / 41 | 2,477 / 1,611 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 69 / 176.92 / 8,281 |
| `expand-collapse-unprepared-1` / cold | 242 / 69,248 | 152 / 152 | 1,641 / 1,187 | 146 / 0 | 10.50 / 9.38 | 24 / 114.86 / 2,475 | 70 / 176.92 / 7,149 |
| `expand-collapse-unprepared-25` / cold | 133 / 12,488 | 57 / 57 | 1,678 / 1,661 | 180 / 0 | 16.82 / 15.70 | 24 / 114.86 / 2,731 | 70 / 176.92 / 8,529 |
| `expand-collapse-unprepared-5` / cold | 58 / 22,043 | 73 / 73 | 1,688 / 1,688 | 180 / 0 | 16.82 / 15.70 | 24 / 114.86 / 2,647 | 70 / 176.92 / 8,438 |

- `expand-collapse-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 11. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 20. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 5. Outcomes completed: 18, capture-incomplete: 2. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 11. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 12. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `expand-collapse-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 20 cold and warm observations independently detected signal and readiness, with 20 cold and 18 warm completed 5-second digital holds. The cold/warm distributions substantially miss the startup goals. Warm runs had 23/23 selected sample URL memory hits, no decode work and a median 69 offline rendering events. Cold had 70 renders. All-window paired missing/overlap coordinate counts total 640 each for cold and 1,792 each for warm; no clipping or large-change candidates occurred. The media-cached fresh page observed 106 media cache hits from 108 media requests, only 7,362 page-wide transferred bytes (243 media bytes), 24 decode events and 70 offline render events. Cache smoke signal/readiness 12.009/10.868 s remained slow. Held-index screens released one actual index request by Play in all three conditions (`usedPrewarm=false`) and measured signal/readiness 13.808/12.693, 23.181/22.148 and 70.663/69.531 s at 25/5/1 Mbps. Normal-prewarm 5/1 Mbps screens measured 22.733/21.622 and 69.846/68.729 s. All five screen holds completed. These short complete intervals are separate from the strict frame-coordinate coverage of the sustained hold.

## Thirty-minute digital hold and audio candidates

- `expand-collapse-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.89 s; contiguous rendered coverage 0.98 s; all captured windows 1,820.04 s. Peak 0.06645, maximum adjacent sample difference 0.00588; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 298 below-threshold windows (includes controls and opening). Missing 8960 and overlapping 8960 render frames. Capture discontinuities are separate from audible playback defects. The guarded raw recorder reported zero probe errors, expected and available snapshot bytes both 643,363,840, and final flushed raw bytes 643,937,280.
  - Indexed 66 original-gain excerpts in `generative-fm-expand-collapse-01-cold-listening/index.json`, with 279 below-threshold windows and 65 frame-boundary candidates in the Play-to-Stop index, grouped into 23 quiet regions and 65 discontinuity groups. The original raw capture SHA-256 `2f07c342561037a1a240385dcdfc3a6a4f2a364e0891e77462741f8631a2ad5c` matched decompressed readback `2f07c342561037a1a240385dcdfc3a6a4f2a364e0891e77462741f8631a2ad5c`. Compressed file `generative-fm-expand-collapse-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist comprises `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening and first boundary), `context-0-049-below-threshold-window+capture-discontinuity.wav` (later quiet passage), `context-0-009-capture-discontinuity.wav` (256-frame paired anomaly), `context-0-065-representative-unflagged.wav`, and `context-0-066-representative-unflagged.wav`.

December 21 owner listening covered `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, `context-0-049-below-threshold-window+capture-discontinuity.wav`, `context-0-009-capture-discontinuity.wav` and `context-0-065-representative-unflagged.wav`, alongside Eno Machine. Using Dell laptop speakers (owner-reported), the owner reported “No audible defects heard”. This positive observation applies to the four named original-gain Expand/Collapse clips; other flags and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize measured preparation investigation given 14.397 s activation and 70 offline render events in this cold sample. Generator source uses prerendered piano reverb plus reverse-buffer scheduling; the manifest serves source piano only, and any preparation candidate should preserve the forward/reversed buffer timing and feedback-delay character. The 30-minute wall-clock run has incomplete frame coverage. The modern cold/warm, cached and full configured-network trials confirm activation/startup misses. Native connected and verified saved observations remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
