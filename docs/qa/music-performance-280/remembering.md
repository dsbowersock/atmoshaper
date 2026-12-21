# Remembering baseline (#280)

Station `generative-fm-remembering`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `remembering-hold` / cold | 1/1 | 0 | 15,724.21 / 15,724.21 | 15,530.80 / 15,530.80 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `remembering-hold` / cold | 0 / 15,495 | 2,994 / 2,994 | 1,293 / 1,287 | 225 / 23 | 16.83 / 15.70 | 24 / 114.86 / 2,824 | 15 / 63.89 / 9,799 |

- `remembering-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 5. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `remembering-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.64 s; contiguous rendered coverage 59.42 s; all captured windows 1,819.12 s. Peak 0.06851, maximum adjacent sample difference 0.00801; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 168 below-threshold windows (includes controls and opening). Missing 9472 and overlapping 9472 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe and browser errors, expected and available snapshot bytes both 643,148,800, and final flushed raw bytes 643,793,920. By window-start clock, 12 quiet windows began before Play, 154 during opening and two after Stop. None began during the post-onset Play-to-Stop interval.
  - Indexed 57 original-gain excerpts in `generative-fm-remembering-01-cold-listening/index.json`, with 155 below-threshold windows and 76 frame-boundary candidates in the index, grouped into one quiet region and 66 frame-discontinuity groups. The original raw capture SHA-256 `63abff5f8196035a45fafb25dcaac02f629d616602e31d23f8353cb3098fb6d0` matched decompressed readback `63abff5f8196035a45fafb25dcaac02f629d616602e31d23f8353cb3098fb6d0`. Compressed file `generative-fm-remembering-01-context-0.f32le.zst`. Other event dispositions remain pending. Owner shortlist: `context-0-003-below-threshold-window-end.wav` (opening-to-music), `context-0-004-capture-discontinuity.wav` (first 128-frame pair), `context-0-055-representative-unflagged.wav`, `context-0-056-representative-unflagged.wav` and `context-0-057-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end.wav`, `context-0-004-capture-discontinuity.wav`, `context-0-055-representative-unflagged.wav`, `context-0-056-representative-unflagged.wav`. The owner evaluated clicks, pops, distortion and abrupt changes and reported “No issues heard”. This positive observation applies to the four named original-gain Remembering excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize the observed 15.495 s activation, 15 offline render events and source-only manifest for a compatible prepared piano path in later ranking. The generator schedules repeated randomized piano phrases and buffered reverb. First detected signal followed readiness by 0.193 s, focusing this single startup miss largely on preparation. The 30-minute observed post-onset interval has strict frame-coordinate coverage gaps but zero post-onset quiet-window starts and no clipping or large-change candidates. Modern cold/warm, cache/network and verified native conditions remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
