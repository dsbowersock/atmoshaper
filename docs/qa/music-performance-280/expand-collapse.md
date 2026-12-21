# Expand/Collapse baseline (#280)

Station `generative-fm-expand-collapse`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `expand-collapse-hold` / cold | 1/1 | 0 | 15,575.55 / 15,575.55 | 14,466.90 / 14,466.90 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `expand-collapse-hold` / cold | 0 / 14,397 | 2,958 / 2,958 | 1,728 / 1,369 | 212 / 26 | 16.83 / 15.70 | 24 / 114.86 / 3,521 | 70 / 176.92 / 9,671 |

- `expand-collapse-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 11. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `expand-collapse-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.89 s; contiguous rendered coverage 0.98 s; all captured windows 1,820.04 s. Peak 0.06645, maximum adjacent sample difference 0.00588; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 298 below-threshold windows (includes controls and opening). Missing 8960 and overlapping 8960 render frames. Capture discontinuities are separate from audible playback defects. The guarded raw recorder reported zero probe errors, expected and available snapshot bytes both 643,363,840, and final flushed raw bytes 643,937,280.
  - Indexed 66 original-gain excerpts in `generative-fm-expand-collapse-01-cold-listening/index.json`, with 279 below-threshold windows and 65 frame-boundary candidates in the Play-to-Stop index, grouped into 23 quiet regions and 65 discontinuity groups. The original raw capture SHA-256 `2f07c342561037a1a240385dcdfc3a6a4f2a364e0891e77462741f8631a2ad5c` matched decompressed readback `2f07c342561037a1a240385dcdfc3a6a4f2a364e0891e77462741f8631a2ad5c`. Compressed file `generative-fm-expand-collapse-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist comprises `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening and first boundary), `context-0-049-below-threshold-window+capture-discontinuity.wav` (later quiet passage), `context-0-009-capture-discontinuity.wav` (256-frame paired anomaly), `context-0-065-representative-unflagged.wav`, and `context-0-066-representative-unflagged.wav`.

December 21 owner listening covered `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, `context-0-049-below-threshold-window+capture-discontinuity.wav`, `context-0-009-capture-discontinuity.wav` and `context-0-065-representative-unflagged.wav`, alongside Eno Machine. Using Dell laptop speakers (owner-reported), the owner reported “No audible defects heard”. This positive observation applies to the four named original-gain Expand/Collapse clips; other flags and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize measured preparation investigation given 14.397 s activation and 70 offline render events in this cold sample. Generator source uses prerendered piano reverb plus reverse-buffer scheduling; the manifest serves source piano only, and any preparation candidate should preserve the forward/reversed buffer timing and feedback-delay character. The 30-minute wall-clock run has incomplete frame coverage. Modern cold/warm distributions, media-cached and verified saved observations remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
