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

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Drones II and 420Hz Gamma Waves long browser holds active at launch; other cohort holds may follow; ordinary resident processes; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `expand-collapse-native-fresh-cold` | True / False | 20,327 | 21,725–21,774 | 8.661 / 0 | — | — |
| `expand-collapse-native-warm-replay` | True / False | 11,485 | 12,342–12,389 | 8.659 / 2 | False | — |
| `expand-collapse-native-downloaded-cold` | True / False | 12,917 | 13,452–13,503 | 8.717 / 5 | — | 3,656,505 |
| `expand-collapse-native-downloaded-warm` | True / False | 12,054 | 13,523–13,569 | 8.618 / 2 | False | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `expand-collapse-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing`. PCM frames 1,399,178, initial coverage False, post-onset seconds 8.661, packet candidates 0, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 74,183/139,007/129,228; CPU pre/peak/post (%) 0/92/0.
    - webView PSS pre/peak/post-Stop (KiB) —/965,831/—; CPU pre/peak/post (%) —/96/—.
- `expand-collapse-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 12,319 ms, first PCM candidate 13,120–13,163 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 683,811, initial coverage False, post-onset seconds 1.585, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 89,573/165,232/137,905; CPU pre/peak/post (%) 0/64/0.
    - webView PSS pre/peak/post-Stop (KiB) —/909,517/—; CPU pre/peak/post (%) —/104/—.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 987,205, initial coverage False, post-onset seconds 8.659, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 137,898/144,029/142,893; CPU pre/peak/post (%) 0/48/0.
    - webView PSS pre/peak/post-Stop (KiB) —/960,566/—; CPU pre/peak/post (%) —/104/—.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `expand-collapse-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,039,241, initial coverage False, post-onset seconds 8.717, packet candidates 5, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 159,943/164,368/122,420; CPU pre/peak/post (%) 0/60/0.
    - webView PSS pre/peak/post-Stop (KiB) 95,274/882,871/891,345; CPU pre/peak/post (%) 0/104/0.
- `expand-collapse-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 12,767 ms, first PCM candidate 14,258–14,309 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 742,297, initial coverage False, post-onset seconds 1.688, packet candidates 4, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 160,222/164,290/123,961; CPU pre/peak/post (%) 0/56/0.
    - webView PSS pre/peak/post-Stop (KiB) 95,892/884,815/849,747; CPU pre/peak/post (%) 0/100/44.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,039,863, initial coverage False, post-onset seconds 8.618, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 124,068/131,267/124,679; CPU pre/peak/post (%) 0/48/0.
    - webView PSS pre/peak/post-Stop (KiB) 81,771/932,547/928,551; CPU pre/peak/post (%) 0/104/0.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four guarded native paths observed PCM and completed the requested playback observation without runner failure. The verified saved pack contained 3,656,505 bytes. All PCM captures missed initial attachment; the connected cold post-onset capture had zero packet timestamp candidates. Both warm replays recreated the service document. Connected trials and primer recorded Chromium renderer crash/process-exit events in scoped logcat at 08:37:05, 08:37:41 and 08:38:09 UTC. Each timestamp falls between that observation’s end-of-hold and post-Stop resource samples, with successful UI Stop and positive playback observation. The events are retained as teardown-interval diagnostics; causal renderer behavior and physical acceptance remain open.

## Baseline disposition

Open. Prioritize measured preparation investigation given 14.397 s activation and 70 offline render events in this cold sample. Generator source uses prerendered piano reverb plus reverse-buffer scheduling; the manifest serves source piano only, and any preparation candidate should preserve the forward/reversed buffer timing and feedback-delay character. The 30-minute wall-clock run has incomplete frame coverage. The modern cold/warm, cached and full configured-network trials confirm activation/startup misses. All four synthetic native connected/saved paths observed output, with incomplete PCM and recreated replay contexts. Native startup/strict continuity, same-context replay and physical-device acceptance remain open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
