# Little Bells baseline (#280)

Station `generative-fm-little-bells`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `little-bells-hold` / cold | 1/1 | 0 | 7,594.02 / 7,594.02 | 749.30 / 749.30 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `little-bells-hold` / cold | 0 / 645 | 2,920 / 2,920 | 1,042 / 1,012 | 179 / 5 | 14.00 / 12.87 | 11 / 24.87 / 1,289 | 0 / 0.00 / 0 |

- `little-bells-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `little-bells-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,801.11 s; contiguous rendered coverage 17.12 s; all captured windows 1,812.11 s. Peak 0.06038, maximum adjacent sample difference 0.04646; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 100 below-threshold windows (includes controls and opening). Missing 11008 and overlapping 11008 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 640,424,960, and final flushed raw bytes 641,070,080.
  - Indexed 69 original-gain excerpts in `generative-fm-little-bells-01-cold-listening/index.json`, with 80 below-threshold windows and 86 capture-boundary candidates, grouped into three quiet regions and 81 frame-discontinuity groups. The original raw capture SHA-256 `1c066873c5f94fb00215dac8162d1f7e412d94e544bf77ae4bd8060ee6ff080a` matched decompressed readback `1c066873c5f94fb00215dac8162d1f7e412d94e544bf77ae4bd8060ee6ff080a`. Compressed file `generative-fm-little-bells-01-context-0.f32le.zst`. Each current event remains pending listener disposition except for the scoped owner receipt below. Current owner shortlist: `context-0-001-below-threshold-window.wav` (opening), `context-0-003-below-threshold-window+capture-discontinuity.wav` (quiet region and paired frame anomaly), `context-0-002-capture-discontinuity.wav` (first 128-frame pair), `context-0-068-representative-unflagged.wav` and `context-0-069-representative-unflagged.wav`.

December 21 owner listening on the current repeat hold covered `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav` and `context-0-068-representative-unflagged.wav`. Using Dell laptop speakers (owner-reported), the owner reported “No audible issues heard”. This is a positive observation for three named original-gain current-run excerpts. Other candidates and strict frame-coordinate coverage remain open.

The earlier [#276 harness demonstration](../2026-12-20-music-performance-harness.md) had 30 minutes of scheduled Little Bells playback with zero clipping or large-change candidates and a paired 128-frame render overlap/gap. On December 20 the owner listened to its seven flagged/sustained excerpts through Dell laptop speakers (owner-reported) and reported “I don’t hear any problems”. That positive historical listening receipt applies to the seven earlier excerpts. The current exact-source capture and its three-clip listener receipt remain separate, as do any physical device observations.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. The exact-source hold had readiness 0.749 s and signal 7.594 s. Hosted rendered glockenspiel avoided offline instrument renders in this sample. The generator schedules probabilistic chord attacks at repeated intervals and feedback delay, making an intentional opening pause a plausible explanation for part of the signal lag. Exact note scheduling/listener classification remains open. Recommend preserving current rendered delivery while measuring cold/warm distribution and listening evidence. Both historical and current digital holds have strict frame-coordinate coverage gaps. Modern reference, media-cached, verified downloaded and physical-device acceptance remain pending for this exact cohort baseline. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
