# Buttafingers baseline (#280)

Station `generative-fm-buttafingers`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `buttafingers-cached` / media-cached | 1/1 | 1 | 3,357.46 / 3,357.46 | 2,067.90 / 2,067.90 | 0 / 0 / 0 | 0 |
| `buttafingers-cached` / cold | 1/1 | 1 | 3,989.60 / 3,989.60 | 2,731.70 / 2,731.70 | 0 / 0 / 0 | 0 |
| `buttafingers-cached` / warm | 1/1 | 1 | 2,935.10 / 2,935.10 | 1,616.30 / 1,616.30 | 0 / 1 / 0 | 0 |
| `buttafingers-hold` / cold | 1/1 | 0 | 4,099.87 / 4,099.87 | 2,856.70 / 2,856.70 | 0 / 0 / 0 | 0 |
| `buttafingers-normal-1` / cold | 1/1 | 1 | 39,147.68 / 39,147.68 | 37,842.00 / 37,842.00 | 0 / 0 / 0 | 0 |
| `buttafingers-normal-5` / cold | 1/1 | 1 | 9,569.93 / 9,569.93 | 8,246.20 / 8,246.20 | 0 / 0 / 0 | 0 |
| `buttafingers-reference` / cold | 20/20 | 20 | 4,016.87 / 4,424.85 | 2,722.50 / 3,171.40 | 0 / 0 / 0 | 0 |
| `buttafingers-reference` / warm | 20/20 | 20 | 2,999.41 / 3,219.00 | 1,665.40 / 1,826.60 | 0 / 10 / 0 | 0 |
| `buttafingers-unprepared-1` / cold | 1/1 | 1 | 38,857.91 / 38,857.91 | 37,527.70 / 37,527.70 | 0 / 0 / 0 | 0 |
| `buttafingers-unprepared-25` / cold | 1/1 | 1 | 3,839.11 / 3,839.11 | 2,450.10 / 2,450.10 | 0 / 0 / 0 | 0 |
| `buttafingers-unprepared-5` / cold | 1/1 | 1 | 8,328.27 / 8,328.27 | 7,100.50 / 7,100.50 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `buttafingers-cached` / media-cached | 0 / 1,978 | 34 / 34 | 1,242 / 1,198 | 176 / 93 | 0.00 / 0.00 | 11 / 25.83 / 515 | 8 / 2.20 / 457 |
| `buttafingers-cached` / cold | 0 / 2,660 | 38 / 38 | 1,031 / 994 | 189 / 7 | 15.41 / 14.29 | 11 / 25.83 / 598 | 8 / 2.20 / 470 |
| `buttafingers-cached` / warm | 0 / 1,573 | 17 / 17 | 1,040 / 1,040 | 7 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 6 / 2.20 / 472 |
| `buttafingers-hold` / cold | 0 / 2,764 | 3,187 / 3,187 | 1,121 / 1,118 | 192 / 10 | 14.52 / 13.39 | 11 / 25.83 / 539 | 8 / 2.20 / 352 |
| `buttafingers-normal-1` / cold | 0 / 37,770 | 100 / 100 | 914 / 910 | 146 / 13 | 6.30 / 5.18 | 11 / 25.83 / 444 | 8 / 2.20 / 347 |
| `buttafingers-normal-5` / cold | 0 / 8,173 | 52 / 52 | 1,007 / 1,007 | 189 / 13 | 13.88 / 12.75 | 11 / 25.83 / 441 | 8 / 2.20 / 337 |
| `buttafingers-reference` / cold | 0 / 2,646 | 36 / 37 | 1,028 / 999 | 189 / 7 | 15.39 / 14.26 | 11 / 25.83 / 569 | 8 / 2.20 / 416 |
| `buttafingers-reference` / warm | 0 / 1,613 | 17 / 19 | 1,043 / 1,037 | 7 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 6 / 2.20 / 427 |
| `buttafingers-unprepared-1` / cold | 168 / 37,277 | 96 / 96 | 909 / 908 | 130 / 0 | 6.30 / 5.18 | 11 / 25.83 / 485 | 8 / 2.20 / 434 |
| `buttafingers-unprepared-25` / cold | 56 / 2,320 | 34 / 34 | 998 / 976 | 173 / 0 | 14.52 / 13.39 | 11 / 25.83 / 502 | 8 / 2.20 / 449 |
| `buttafingers-unprepared-5` / cold | 62 / 6,927 | 42 / 42 | 975 / 970 | 154 / 0 | 11.02 / 9.89 | 11 / 25.83 / 721 | 8 / 2.20 / 382 |

- `buttafingers-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 57. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 41. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 10. Tone start/schedule p50 (ms) 0 / 32. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 64. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 40. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 37. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 41. Outcomes completed: 20. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 10 / 10. Tone start/schedule p50 (ms) 0 / 34. Outcomes completed: 20. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 44. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 44. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `buttafingers-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 10 / 0. Tone start/schedule p50 (ms) 0 / 52. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 20 cold and warm attempts independently observed signal and readiness with completed 5-second digital holds. Both distributions miss their respective targets. Capture completeness here refers to the required post-onset interval. Across all sampled windows the cold and warm campaigns retained 1,664 and 4,480 paired missing/overlap render coordinates, respectively; no clipping or large-delta windows occurred. Cache smoke observed 93 hits among 95 media requests, page-network bytes 3,363 and media bytes 243, no decoded sample URL memory hits, 11 decode events and eight offline render events in a fresh JavaScript/audio context. The cached-media onset remained 3.357 s. The prepared index was deliberately held and released by Play in all three screens (`usedPrewarm=false`). Their 25/5/1 Mbps signal/readiness pairs were 3.839/2.450 s, 8.328/7.101 s and 38.858/37.528 s. The separate normal-prewarm 5/1 Mbps screens were 9.570/8.246 s and 39.148/37.842 s. All five screen captures completed their 8-second digital holds. The high-level station hold remained separately incomplete because of frame-coordinate candidates.

## Thirty-minute digital hold and audio candidates

- `buttafingers-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.20 s; contiguous rendered coverage 19.20 s; all captured windows 1,807.54 s. Peak 0.05602, maximum adjacent sample difference 0.01480; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 57 below-threshold windows (includes controls and opening). Missing 8832 and overlapping 8832 render frames. Capture discontinuities are separate from audible playback defects. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 638,883,840, and final flushed raw bytes 639,564,800.
  - Indexed 63 original-gain excerpts in `generative-fm-buttafingers-01-cold-listening/index.json`, with 40 below-threshold windows and 70 capture-boundary candidates in the Play-to-Stop index, grouped into one quiet region and 64 frame-discontinuity groups. The original raw capture SHA-256 `c15bbf1124322be6d1166dc8ffd4eeed33ca808c0a99eb5b596ca6d38fcebbe6` matched decompressed readback `c15bbf1124322be6d1166dc8ffd4eeed33ca808c0a99eb5b596ca6d38fcebbe6`. Compressed file `generative-fm-buttafingers-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. The opening/quiet and first boundary excerpt is `context-0-001-below-threshold-window+capture-discontinuity.wav`; largest 256-frame paired within-window boundary candidate is in `context-0-042-capture-discontinuity.wav`. Representative unflagged excerpts are `context-0-061-representative-unflagged.wav`, `context-0-062-representative-unflagged.wav` and `context-0-063-representative-unflagged.wav`.

December 21 owner listening covered three exact original-gain excerpts: `context-0-001-below-threshold-window+capture-discontinuity.wav`, `context-0-042-capture-discontinuity.wav` and `context-0-062-representative-unflagged.wav`. Using Dell laptop speakers (owner-reported), the owner reported “No audible problems heard” for Buttafingers and Splash. This is a scoped positive listening observation for the named Buttafingers clips; all other candidate events and strict capture coverage remain open.

## Installed Android connected and downloaded observations

Guarded API 36 synthetic fixture (Android 16, WebView 133.0.6943.137, four virtual CPUs). Default launch increased the persisted 2G AVD configuration to `hw.ramSize=2560`; guest `/proc/meminfo` reported 2,531,836 KiB total. The debug APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926` matched the clean-source proof of `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The connected/native reference lock excluded concurrent short campaigns; browser holds could overlap. Connected shaping was 25 Mbps / 40 ms. Both saved paths verified the 1,242,463-byte Opus pack and measured airplane=1, Wi-Fi=0 and mobile data=0. Persistent config pre/post SHA-256 matched `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`; the dedicated fixture shut down after the four conditions.

| Condition / receipt | Completed / attempts | Readiness / first signal | PCM frames / packet timestamp flags | WebView sampled peak PSS / CPU | Failure |
| --- | ---: | --- | ---: | ---: | --- |
| `buttafingers-native-fresh-cold` | 0/1 | unavailable / unavailable | 1,582,453 / 0 | 150,699 KiB / 4% | Player document closed |
| `buttafingers-native-warm-replay` | 0/1 | unavailable / unavailable | prime 1,585,714 / 5 | prime 151,074 KiB / 60% | Priming document closed before warm replay |
| `buttafingers-native-downloaded-cold` | 0/1 | unavailable / unavailable | 1,585,691 / 3 | 156,768 KiB / 100% | Player document closed |
| `buttafingers-native-downloaded-warm` | 0/1 | unavailable / unavailable | prime 1,585,501 / 3 | prime 155,046 KiB / 100% | Priming document closed before warm replay |

Each capture observed no threshold crossing and initial coverage missing. The connected cold and saved cold failed with `page.evaluate: Target page, context or browser has been closed`. Both warm primes had the same failure, yielding numbered replay-blocked receipts. App PSS before Play/peak was 68,932/138,730 KiB connected cold; 79,298/149,735 KiB connected primer; 140,166/145,103 KiB saved cold; and 140,223/144,361 KiB saved primer. App peak CPU was 72%, 100%, 24% and 28%, respectively. Post-Stop process samples are unavailable after document closure. Native intercept transfer, decode, render and local-read counters remain unavailable. Raw PCM and packet receipts for failed attempts and primers are preserved with lossless compressed SHA-verified raw WAV and indexed original-gain excerpts.

The exact task-owned guest logcat (`buttafingers-native-renderer-events-stream.log`) records Chromium renderer crash detections at 02:05:57 and 02:08:47 UTC with corresponding isolated WebView process death events for connected cold and connected prime. Additional WebView process death events occurred around saved paths. The captured logs contain no explicit WebView low-memory kill, so the cause remains unresolved. The app and service playback journey failed on this constrained emulator profile even though the saved download verified. A separately guarded larger-memory follow-up is authorized for a later slot to investigate repeatability. This evidence neither establishes native startup quantiles nor physical-device compatibility. Native cached-media condition remains unavailable due no-store intercepted responses.

## Baseline disposition

Open. The single cold signal crossed at 4.100 s with readiness 2.857 s and 2.764 s activation, a measured startup miss. The generator creates pitch-shifted wine-glass samplers with swelling three-second envelopes and prerenderable clave buffers. The eight offline render events and source-only hosted manifest make preparation cost a candidate to measure against cached and downloaded playback. The current 30-minute wall-clock run has incomplete frame coverage and needs repeat capture; the modern cold/warm distributions and cache/network screens are above their startup targets. Verified downloaded pack acquisition succeeded, but all constrained native playback conditions failed before readiness/signal and both warm replays were blocked at priming. Renderer closure requires investigation; causal memory pressure remains unproven. A larger-memory follow-up and physical-device compatibility remain open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
