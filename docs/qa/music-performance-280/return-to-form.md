# Return to Form baseline (#280)

Station `generative-fm-return-to-form`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `return-to-form-hold` / cold | 1/1 | 0 | 23,282.52 / 23,282.52 | 23,127.30 / 23,127.30 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `return-to-form-hold` / cold | 0 / 23,063 | 2,972 / 2,972 | 1,331 / 1,303 | 228 / 23 | 16.83 / 15.70 | 24 / 114.86 / 2,786 | 18 / 102.74 / 15,331 |

- `return-to-form-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 13. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `return-to-form-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.95 s; contiguous rendered coverage 1.44 s; all captured windows 1,826.13 s. Peak 0.06272, maximum adjacent sample difference 0.00438; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 232 below-threshold windows (includes controls and opening). Missing 8832 and overlapping 8832 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe/browser errors, expected and available snapshot bytes both 646,123,520, and final flushed raw bytes 646,768,640. By window-start clock, two quiet windows began before Play, 228 during opening and two after Stop; zero began during the post-onset Play-to-Stop interval.
  - Indexed 55 original-gain excerpts in `generative-fm-return-to-form-01-cold-listening/index.json`, with 229 below-threshold windows and 68 frame-boundary candidates in the index, grouped into one quiet region and 65 frame-discontinuity groups. The original raw capture SHA-256 `773761f1dfc4a4cfc8ebab4575b9eb4730845ae4f5517c3a5be81f18307981e9` matched decompressed readback `773761f1dfc4a4cfc8ebab4575b9eb4730845ae4f5517c3a5be81f18307981e9`. Compressed file `generative-fm-return-to-form-01-context-0.f32le.zst`. Other event dispositions remain pending. Owner shortlist: `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening/first paired boundary), `context-0-051-capture-discontinuity.wav` (largest 384-frame within-window pair), `context-0-053-representative-unflagged.wav`, `context-0-054-representative-unflagged.wav` and `context-0-055-representative-unflagged.wav`.

December 21 owner listening through Dell laptop speakers (owner-reported) covered `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, `context-0-051-capture-discontinuity.wav`, `context-0-053-representative-unflagged.wav`, `context-0-054-representative-unflagged.wav`. The owner evaluated clicks, pops, distortion and abrupt changes and reported “No issues heard”. This positive observation applies to the four named original-gain Return to Form excerpts. Other candidate groups and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize the measured 23.063 s activation, 18 offline render events and source-only piano manifest in later catalog ranking; first detected signal followed readiness by 0.155 s. Preserve the authored repeated timed patterns, piano reverb and feedback delay. The observed 30-minute post-onset output has strict frame-coordinate coverage gaps but zero post-onset quiet-window starts and no clipping or large-change candidates. Modern cold/warm, cache/network and verified connected/downloaded native conditions remain pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
