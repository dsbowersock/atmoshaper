# No Refrain baseline (#280)

Station `generative-fm-no-refrain`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `no-refrain-hold` / cold | 1/1 | 0 | 2,561.70 / 2,561.70 | 1,472.80 / 1,472.80 | 0 / 1 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `no-refrain-hold` / cold | 0 / 1,435 | 2,958 / 2,958 | 1,104 / 1,076 | 190 / 14 | 15.59 / 14.46 | 13 / 70.03 / 1,657 | 0 / 0.00 / 0 |

- `no-refrain-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `no-refrain-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.48 s; contiguous rendered coverage 123.82 s; all captured windows 1,806.43 s. Peak 0.07299, maximum adjacent sample difference 0.00580; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 44 below-threshold windows (includes controls and opening). Missing 8448 and overlapping 8448 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 638,561,280, and final flushed raw bytes 639,206,400. By window-start clock, 17 quiet windows began before Play, 25 from Play to first detected signal, and two after Stop; none began during the post-onset Play-to-Stop interval.
  - Indexed 56 original-gain excerpts in `generative-fm-no-refrain-01-cold-listening/index.json`, with 26 below-threshold windows and 67 capture-boundary candidates in the index, grouped into one quiet region and 63 frame-discontinuity groups. The original raw capture SHA-256 `a8beccf69e50c839f014190075443eb0b2746ca0f699a6ac10ca0e843c607a96` matched decompressed readback `a8beccf69e50c839f014190075443eb0b2746ca0f699a6ac10ca0e843c607a96`. Compressed file `generative-fm-no-refrain-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist: `context-0-001-below-threshold-window.wav` (opening), `context-0-002-capture-discontinuity.wav` (first 128-frame pair), `context-0-054-representative-unflagged.wav`, `context-0-055-representative-unflagged.wav` and `context-0-056-representative-unflagged.wav`.

December 21 owner listening covered `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav` and `context-0-055-representative-unflagged.wav`, alongside Substrate. Using Dell laptop speakers (owner-reported), the owner reported “I don’t hear any audible issues”. This is a positive listening observation for the three named original-gain No Refrain excerpts. Other candidates and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Cold signal 2.562 s misses the 2-second target but falls within the 3-second reference ceiling. Readiness 1.473 s and no observed offline rendering support preserving the current hosted rendered-piano delivery for comparison, with modern cold/warm distribution and cached/native measurements required before disposition. The single observed hold has strict frame-coordinate coverage gaps and no detected full-scale, large adjacent difference or post-onset quiet window starts. Current listening and sustained capture acceptance remain open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
