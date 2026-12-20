# Agua Ravine baseline (#280)

Station `generative-fm-agua-ravine`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-hold` / cold | 1/1 | 0 | 28,498.76 / 28,498.76 | 27,296.90 / 27,296.90 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-hold` / cold | 0 / 27,272 | 2,998 / 2,998 | 3,663 / 1,281 | 222 / 26 | 17.91 / 16.78 | 35 / 148.28 / 2,689 | 58 / 354.58 / 19,530 |

- `agua-ravine-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `agua-ravine-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.45 s; contiguous rendered coverage 29.09 s; all captured windows 1,830.81 s. Peak 0.06225, maximum adjacent sample difference 0.00539; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 683 below-threshold windows (includes controls and opening). Missing 12672 and overlapping 12672 render frames. Capture discontinuities are separate from audible playback defects.
  - Indexed 84 original-gain excerpts in `generative-fm-agua-ravine-01-cold-listening/index.json`, with candidate windows {'below-threshold-window': 680, 'capture-discontinuity': 100} and interval groups {'below-threshold-window': 4, 'capture-discontinuity': 95}. The original raw capture SHA-256 `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348` matched decompressed readback `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348`. Compressed file `generative-fm-agua-ravine-01-context-0.f32le.zst`. The snapshot expected and observed 647,055,360 bytes; the flushed raw file contained 647,664,640 bytes, retaining its additional trailing frames. Each event remains pending listener disposition.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open. Prioritize Agua Ravine for investigation of 27.272 s activation, 58 offline renders and high observed peak RSS (3.58 GiB sampled process RSS sum). The source instrument groups have no hosted rendered equivalents in the current manifest, and the generator supports prerendered piano and vibraphone keys. The 15/30-second reverb tails and phrase scheduling should be preserved in a prepared-sample comparison. The single 30-minute wall-clock run has incomplete digital frame coverage and warrants a repeated hold. Plan a 90-minute concurrent-feature run once the baseline capture and listeners are reconciled. Modern cold/warm distributions, media-cached and verified saved observations are pending. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
