# Buttafingers baseline (#280)

Station `generative-fm-buttafingers`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `buttafingers-hold` / cold | 1/1 | 0 | 4,099.87 / 4,099.87 | 2,856.70 / 2,856.70 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `buttafingers-hold` / cold | 0 / 2,764 | 3,187 / 3,187 | 1,121 / 1,118 | 192 / 10 | 14.52 / 13.39 | 11 / 25.83 / 539 | 8 / 2.20 / 352 |

- `buttafingers-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 64. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `buttafingers-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.20 s; contiguous rendered coverage 19.20 s; all captured windows 1,807.54 s. Peak 0.05602, maximum adjacent sample difference 0.01480; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 57 below-threshold windows (includes controls and opening). Missing 8832 and overlapping 8832 render frames. Capture discontinuities are separate from audible playback defects. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 638,883,840, and final flushed raw bytes 639,564,800.
  - Indexed 63 original-gain excerpts in `generative-fm-buttafingers-01-cold-listening/index.json`, with 40 below-threshold windows and 70 capture-boundary candidates in the Play-to-Stop index, grouped into one quiet region and 64 frame-discontinuity groups. The original raw capture SHA-256 `c15bbf1124322be6d1166dc8ffd4eeed33ca808c0a99eb5b596ca6d38fcebbe6` matched decompressed readback `c15bbf1124322be6d1166dc8ffd4eeed33ca808c0a99eb5b596ca6d38fcebbe6`. Compressed file `generative-fm-buttafingers-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. The opening/quiet and first boundary excerpt is `context-0-001-below-threshold-window+capture-discontinuity.wav`; largest 256-frame paired within-window boundary candidate is in `context-0-042-capture-discontinuity.wav`. Representative unflagged excerpts are `context-0-061-representative-unflagged.wav`, `context-0-062-representative-unflagged.wav` and `context-0-063-representative-unflagged.wav`.

December 21 owner listening covered three exact original-gain excerpts: `context-0-001-below-threshold-window+capture-discontinuity.wav`, `context-0-042-capture-discontinuity.wav` and `context-0-062-representative-unflagged.wav`. The owner reported “No audible problems heard” for Buttafingers and Splash. This is a scoped positive listening observation for the named Buttafingers clips; all other candidate events and strict capture coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. The single cold signal crossed at 4.100 s with readiness 2.857 s and 2.764 s activation, a measured startup miss. The generator creates pitch-shifted wine-glass samplers with swelling three-second envelopes and prerenderable clave buffers. The eight offline render events and source-only hosted manifest make preparation cost a candidate to measure against cached and downloaded playback. The current 30-minute wall-clock run has incomplete frame coverage and needs repeat capture; modern cold/warm distributions, media-cached and verified saved observations are pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
