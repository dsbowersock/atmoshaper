# Oxalis 1 baseline (#280)

Station `generative-fm-oxalis-1`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `oxalis-1-hold` / cold | 1/1 | 0 | 16,913.32 / 16,913.32 | 10,778.60 / 10,778.60 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `oxalis-1-hold` / cold | 0 / 10,750 | 2,937 / 2,937 | 2,083 / 1,181 | 219 / 26 | 17.25 / 16.12 | 30 / 127.02 / 3,027 | 28 / 125.93 / 6,422 |

- `oxalis-1-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 29 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `oxalis-1-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.45 s; contiguous rendered coverage 45.26 s; all captured windows 1,820.65 s. Peak 0.06545, maximum adjacent sample difference 0.00549; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 184 below-threshold windows (includes controls and opening). Missing 11520 and overlapping 11520 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 643,543,040, and final flushed raw bytes 644,188,160. By window-start clock, 16 quiet windows began before Play, 166 from Play to first detected signal, and two after Stop; none began during the post-onset Play-to-Stop interval.
  - Indexed 72 original-gain excerpts in `generative-fm-oxalis-1-01-cold-listening/index.json`, with 167 below-threshold windows and 90 frame-boundary candidates in the index, grouped into one quiet region and 83 frame-discontinuity groups. The original raw capture SHA-256 `d1a176f887396cd259a5b5bbdb077d64d91db37cfcf1172617ca81d16e91ae21` matched decompressed readback `d1a176f887396cd259a5b5bbdb077d64d91db37cfcf1172617ca81d16e91ae21`. Compressed file `generative-fm-oxalis-1-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist: `context-0-003-below-threshold-window-end.wav` (opening-to-audible boundary), `context-0-004-capture-discontinuity.wav` (first 128-frame pair), `context-0-070-representative-unflagged.wav`, `context-0-071-representative-unflagged.wav` and `context-0-072-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end.wav`, `context-0-004-capture-discontinuity.wav` and `context-0-070-representative-unflagged.wav`. The owner reported “No audible problems heard”. This positive observation applies to the three named original-gain Oxalis 1 excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize preparation investigation for measured 10.750 s activation and 28 offline render events on this cold source-only piano/glock station. Preserve the shared Oxalis five-note scheduling and variable glock accents in any compatible rendering comparison. The 16.913 s first detected signal follows readiness by 6.135 s, so opening-rest classification remains open. The scheduled 30-minute wall-clock hold has strict frame coverage gaps and no detected full-scale, large-adjacent difference or post-onset quiet window starts. Modern cold/warm, cache and native conditions remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
