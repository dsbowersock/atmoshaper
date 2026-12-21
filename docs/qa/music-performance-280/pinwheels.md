# Pinwheels baseline (#280)

Station `generative-fm-pinwheels`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinwheels-cached` / media-cached | 1/1 | 1 | 6,395.28 / 6,395.28 | 467.20 / 467.20 | 0 / 0 / 0 | 0 |
| `pinwheels-cached` / cold | 1/1 | 1 | 6,620.30 / 6,620.30 | 2,092.30 / 2,092.30 | 0 / 0 / 0 | 0 |
| `pinwheels-cached` / warm | 1/1 | 1 | 3,769.16 / 3,769.16 | 79.30 / 79.30 | 0 / 0 / 0 | 0 |
| `pinwheels-hold` / cold | 1/1 | 0 | 6,495.96 / 6,495.96 | 2,300.00 / 2,300.00 | 0 / 0 / 0 | 0 |
| `pinwheels-hold-repeat` / cold | 1/1 | 0 | 7,099.42 / 7,099.42 | 1,871.90 / 1,871.90 | 0 / 0 / 0 | 0 |
| `pinwheels-normal-1` / cold | 1/1 | 1 | 63,868.38 / 63,868.38 | 59,155.30 / 59,155.30 | 0 / 0 / 0 | 0 |
| `pinwheels-normal-5` / cold | 1/1 | 0 | 17,679.43 / 17,679.43 | 12,065.10 / 12,065.10 | 0 / 0 / 0 | 0 |
| `pinwheels-reference` / cold | 20/20 | 16 | 7,398.66 / 8,017.91 | 1,995.20 / 2,188.40 | 0 / 0 / 0 | 0 |
| `pinwheels-reference` / warm | 20/20 | 16 | 4,591.37 / 5,746.23 | 89.50 / 113.90 | 0 / 0 / 0 | 0 |
| `pinwheels-unprepared-1` / cold | 1/1 | 0 | 63,568.95 / 63,568.95 | 60,160.10 / 60,160.10 | 0 / 0 / 0 | 0 |
| `pinwheels-unprepared-25` / cold | 1/1 | 1 | 8,285.66 / 8,285.66 | 2,837.60 / 2,837.60 | 0 / 0 / 0 | 0 |
| `pinwheels-unprepared-5` / cold | 1/1 | 1 | 16,044.67 / 16,044.67 | 11,540.20 / 11,540.20 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinwheels-cached` / media-cached | 0 / 416 | 38 / 38 | 1,340 / 1,232 | 183 / 107 | 0.01 / 0.00 | 24 / 114.86 / 3,239 | 0 / 0.00 / 0 |
| `pinwheels-cached` / cold | 0 / 2,064 | 40 / 40 | 1,081 / 1,030 | 209 / 20 | 17.33 / 16.20 | 24 / 114.86 / 2,541 | 0 / 0.00 / 0 |
| `pinwheels-cached` / warm | 0 / 3 | 20 / 20 | 1,057 / 1,057 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `pinwheels-hold` / cold | 0 / 2,270 | 2,918 / 2,918 | 1,196 / 1,191 | 212 / 25 | 16.83 / 15.70 | 24 / 114.86 / 2,769 | 0 / 0.00 / 0 |
| `pinwheels-hold-repeat` / cold | 0 / 1,846 | 2,889 / 2,889 | 1,163 / 1,139 | 212 / 20 | 17.29 / 16.16 | 24 / 114.86 / 2,053 | 0 / 0.00 / 0 |
| `pinwheels-normal-1` / cold | 0 / 59,125 | 142 / 142 | 967 / 966 | 169 / 26 | 9.47 / 8.34 | 24 / 114.86 / 2,552 | 0 / 0.00 / 0 |
| `pinwheels-normal-5` / cold | 0 / 12,019 | 67 / 67 | 1,063 / 1,055 | 209 / 26 | 16.83 / 15.70 | 24 / 114.86 / 3,057 | 0 / 0.00 / 0 |
| `pinwheels-reference` / cold | 0 / 1,964 | 42 / 45 | 1,078 / 1,048 | 209 / 20 | 17.32 / 16.19 | 24 / 114.86 / 2,804 | 0 / 0.00 / 0 |
| `pinwheels-reference` / warm | 0 / 4 | 17 / 21 | 1,061 / 1,051 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `pinwheels-unprepared-1` / cold | 205 / 59,922 | 136 / 136 | 950 / 934 | 137 / 0 | 8.81 / 7.69 | 24 / 114.86 / 2,493 | 0 / 0.00 / 0 |
| `pinwheels-unprepared-25` / cold | 150 / 2,653 | 46 / 46 | 1,060 / 1,026 | 180 / 0 | 16.83 / 15.70 | 24 / 114.86 / 2,957 | 0 / 0.00 / 0 |
| `pinwheels-unprepared-5` / cold | 53 / 11,452 | 55 / 55 | 1,015 / 1,015 | 180 / 0 | 16.19 / 15.06 | 24 / 114.86 / 2,919 | 0 / 0.00 / 0 |

- `pinwheels-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 0. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-hold-repeat` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 23 / 23. Tone start/schedule p50 (ms) 0 / 0. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `pinwheels-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All reference attempts observed digital signal and readiness, but none met the respective first-signal startup target. The cold median first threshold followed readiness by approximately 5.4 s and the warm median by approximately 4.5 s. The warm median retained 23/23 sample URLs, no transfer, no decode and no offline renders; first-signal miss therefore persists despite near-immediate readiness. The authored opening remains a listening-classification item. The short reference includes no `No available buffers for note: NaN` error; the two 30-minute failures remain independent sustained evidence.

Cold 20 attempts: 16 completed, 4 capture-incomplete; 1,664 missing and 1,664 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows. Warm 20 attempts: 16 completed, 4 capture-incomplete; 1,792 missing and 1,792 overlapping render frames, 0 full-scale samples and 0 large-adjacent-change candidate windows.

The independent media-cached page recorded 107/108 cache hits, 7358 total transferred bytes and 243 transferred media bytes; 0/23 in-memory sample URLs, 24 decode events and 0 offline renders. Signal 6.395 s, readiness 0.467 s, outcome `completed`.

- `pinwheels-unprepared-25` observed first signal 8.286 s, readiness 2.838 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `pinwheels-unprepared-5` observed first signal 16.045 s, readiness 11.540 s, outcome `completed`, prewarm `False`, held-index release by Play `True`.
- `pinwheels-unprepared-1` observed first signal 63.569 s, readiness 60.160 s, outcome `capture-incomplete`, prewarm `False`, held-index release by Play `True`.
- `pinwheels-normal-5` observed first signal 17.679 s, readiness 12.065 s, outcome `capture-incomplete`, prewarm `True`, held-index release by Play `False`.
- `pinwheels-normal-1` observed first signal 63.868 s, readiness 59.155 s, outcome `completed`, prewarm `True`, held-index release by Play `False`.
- Host workload receipt: DAKS shared baseline host; Beneath Waves and Neuroplasticity extended browser holds active at launch, other cohort extended holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC (disk/network I/O); serialized station reference lock excludes other short/native campaigns.

## Thirty-minute digital hold and audio candidates

- `pinwheels-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.04 s; contiguous rendered coverage 6.33 s; all captured windows 1,809.98 s. Peak 0.06347, maximum adjacent sample difference 0.00656; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 12790 below-threshold windows (includes controls and opening). Missing 6272 and overlapping 6272 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 639,672,320, and final flushed raw bytes 640,353,280.
  - Indexed 37 original-gain excerpts in `generative-fm-pinwheels-01-cold-listening/index.json`, with 12,759 below-threshold windows and 51 frame-boundary candidates in the index, grouped into two quiet regions and 45 discontinuity groups. The original raw capture SHA-256 `345deee27e67ff28be5f979b92d769d15a749815e39b1ee261768fe284f634b6` matched decompressed readback `345deee27e67ff28be5f979b92d769d15a749815e39b1ee261768fe284f634b6`. Compressed file `generative-fm-pinwheels-01-context-0.f32le.zst`. Other event dispositions remain pending. Owner shortlist: `context-0-036-representative-unflagged.wav` (early music), `context-0-037-representative-unflagged.wav` (last audible passage), `context-0-026-below-threshold-window-begin+capture-discontinuity.wav` (transition into silence), `context-0-029-below-threshold-window-middle.wav` and `context-0-035-below-threshold-window-end.wav` (middle/late silent passages).

December 21 owner listening through Dell laptop speakers (owner-reported) covered the original hold’s `context-0-036-representative-unflagged.wav`, `context-0-037-representative-unflagged.wav`, `context-0-026-below-threshold-window-begin+capture-discontinuity.wav`, `context-0-029-below-threshold-window-middle.wav` and `context-0-035-below-threshold-window-end.wav`. The owner reported “I don’t hear any audible issues, and I don’t know what you mean if I hear the pinwheels transition or if silence is audible. That question doesn’t make sense to me”. The owner clarified, “I was just telling you that I didn’t hear any pops or clicks or anything”, and had not been paying attention for noise or silence. This records subjective pop/click listening for the supplied excerpts. Owner assessment of the prolonged stop or classification of silence remains open. The reproduced measured sustained-zero output and error remain unresolved.

## Sustained zero-output defect candidate

At 510.609855 seconds after the first detected signal, the digital destination output became continuously zero through the final Play-to-Stop interval. Window-start clock analysis counts 18 quiet windows before Play, 63 during opening, 12,695 after onset while Play was active, and 14 after Stop. All 12,695 consecutive active-tail windows (56,873,600 frames, 1,289.65 seconds of capture) have peak exactly zero and RMS zero. The last preceding above-threshold window contained 805 above-threshold frames, peak 0.00025519, raw file frame offset 23,018,240. The indexed active silence spans raw file time 522.057–1,811.673 seconds. The harness records only the initial trusted Play and Playing state followed by Stop at 1,813,893.10 ms; it records no user control changing the station before this Stop.

The same receipt's browser-error list reports `Error: No available buffers for note: NaN`. It preserves the error string; the harness did not timestamp individual page errors, so the exact error-to-silence ordering remains to be verified. This is a measured long zero-output/failure candidate while a live scheduled chain should continue, beyond the short authored pinwheel inter-note pauses. A separate 30-minute repeat on the exact current build/profile confirmed recurrence below.

Source hypothesis for the later ranked investigation: the installed generator `@generative-music/piece-pinwheels` version 5.2.0 (`dist/esm.js`, near lines 104 and 172–179) declares a shared `OCTAVES=[3,4,5]` array. On the two-successor branch it shuffles `OCTAVES` and pops two entries to construct tonic names; installed `shuffle-array` version 1.0.1 (`index.js`, near lines 15–23) uses the input array in-place with default options. Repeated successor branches can deplete the module-level octave array and eventually yield an undefined octave. This provides a concrete path to investigate alongside the observed invalid-note error and loss of output. The current measurements do not prove which branch produced the particular error. No generator or scheduling changes were applied.

## Repeated sustained output failure, December 21

The separate `pinwheels-hold-repeat` campaign ran the same station, exact browser build `B3hlpYW4BLc82tPPTT1b7` from source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, Chromium headless, default generator and output gain, 25 Mbps/30 ms, 30-minute requested raw hold. Shared-host overlap differed and is recorded by the campaign profile. The repeat reproduced the same sustained exact-zero tail and exact invalid-note browser error. There is no recorded user control between Play/Playing and final Stop in either run.

| Capture | First signal / readiness (ms) | Post-onset zero tail start (s) | Consecutive active exact-zero frames | Zero-tail duration (s) | Error |
| --- | ---: | ---: | ---: | ---: | --- |
| `pinwheels-hold` | 6,496 / 2,300 | 510.609855 | 56,873,600 | 1,289.651 | `No available buffers for note: NaN` |
| `pinwheels-hold-repeat` | 7,099 / 1,872 | 521.953060 | 56,371,840 | 1,278.273 | `No available buffers for note: NaN` |

Repeat peak/RMS are zero in every one of the 12,583 active-tail windows. The last preceding above-threshold window had 381 above-threshold frames, peak 0.0003398924 and file offset 23,560,320 frames. The zero tail starts at raw file 534.349 seconds. Window-start quiet phase counts were 22 pre-Play, 69 opening, 12,583 active-tail and 14 post-Stop. Repeat wall observation after onset was 1,800.069 seconds; all captured windows totaled 1,810.895 s. Strict continuity remains incomplete (35.248 initial contiguous seconds, 6,016 missing and 6,016 overlapping frames). No full-scale or large-change windows; overall peak 0.064105, max adjacent sample delta 0.009014. Preparation activation 1.847 s, 24 decode and zero offline render events. Guarded expected/available raw snapshot 639,994,880 bytes, final flushed file 640,568,320 bytes, zero probe errors. The raw capture SHA-256 `b14611d581e755ea716a61755f0ada48126f9eb4389a2efb6e9dbb5cea109552` matched losslessly decompressed readback. The 169,999,878-byte compressed file and all events are preserved in `pinwheels-hold-repeat/`; exact 44 original-gain listening excerpts are indexed in `generative-fm-pinwheels-01-cold-listening/index.json`. Repeat shortlist: `context-0-043-representative-unflagged.wav` (early sound), `context-0-044-representative-unflagged.wav` (last audible), `context-0-025-below-threshold-window-begin.wav` (transition), `context-0-033-below-threshold-window-middle.wav` and `context-0-042-below-threshold-window-end.wav` (extended silence). Listener disposition remains pending.

This establishes recurrence of the actual web playback failure and observed error over two independent same-build sessions. The source-level octave mutation hypothesis remains to be confirmed using controlled generator sequences in the later ranked remediation, including an observed invalid note following successor generation. The page error text is retained separately from exact frame/clock evidence because the current observer does not timestamp individual page errors.

## Installed Android connected and downloaded observations

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531832 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Didgeridoobeats and Last Transit extended browser holds active at launch; other cohort holds may follow; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC; short and native campaigns excluded by ordered locks; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `pinwheels-native-fresh-cold` | True / False | 9,040 | 13,104–13,154 | 8.728 / 0 | — | — |
| `pinwheels-native-warm-replay` | True / False | 2,331 | 8,610–8,659 | 8.688 / 3 | False | — |
| `pinwheels-native-downloaded-cold` | True / False | 1,606 | 8,077–8,125 | 8.703 / 5 | — | 3,656,505 |
| `pinwheels-native-downloaded-warm` | True / False | 1,533 | 6,217–6,260 | 8.663 / 3 | False | 3,656,505 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `pinwheels-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing`. PCM frames 1,005,643, initial coverage False, post-onset seconds 8.728, packet candidates 0, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 74,670/146,537/164,147; CPU pre/peak/post (%) 0/108/0.
    - webView PSS pre/peak/post-Stop (KiB) —/248,998/—; CPU pre/peak/post (%) —/32/—.
- `pinwheels-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 2,764 ms, first PCM candidate 7,668–7,717 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 422,461, initial coverage False, post-onset seconds 1.684, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 79,682/152,749/156,312; CPU pre/peak/post (%) 0/96/0.
    - webView PSS pre/peak/post-Stop (KiB) —/257,987/—; CPU pre/peak/post (%) —/72/—.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 811,899, initial coverage False, post-onset seconds 8.688, packet candidates 3, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 155,692/155,692/142,935; CPU pre/peak/post (%) 0/48/0.
    - webView PSS pre/peak/post-Stop (KiB) —/257,962/—; CPU pre/peak/post (%) —/52/—.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `pinwheels-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 786,588, initial coverage False, post-onset seconds 8.703, packet candidates 5, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 141,777/145,022/145,806; CPU pre/peak/post (%) 0/40/0.
    - webView PSS pre/peak/post-Stop (KiB) 90,176/264,499/253,381; CPU pre/peak/post (%) 0/96/0.
- `pinwheels-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 1,660 ms, first PCM candidate 7,286–7,332 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 413,147, initial coverage False, post-onset seconds 1.741, packet candidates 4, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 142,140/145,348/146,282; CPU pre/peak/post (%) 0/44/0.
    - webView PSS pre/peak/post-Stop (KiB) 90,692/264,702/265,144; CPU pre/peak/post (%) 0/100/0.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 701,876, initial coverage False, post-onset seconds 8.663, packet candidates 3, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 145,962/146,312/146,447; CPU pre/peak/post (%) 0/24/0.
    - webView PSS pre/peak/post-Stop (KiB) 265,148/417,220/394,249; CPU pre/peak/post (%) 0/96/0.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four paths observed more than eight seconds after the candidate signal and UI Stop completed. Initial PCM startup coverage was incomplete in each case, both warm paths recreated the service document, and the 3,656,505-byte saved pack was verified in airplane mode. No `No available buffers for note: NaN` was found in the short attempt receipts. These eight-second screens cannot assess the earlier 510–522-second onset-relative reproduced sustained failure. Chromium renderer crash logs at 09:55:43, 09:56:13 and 09:56:38 UTC fall between the respective connected cold, warm primer and replay end-of-hold and post-Stop UI resource samples. They remain teardown-interval diagnostics with cause open.

Storage maintenance timing was subsequently confirmed: heavy archive/export/removal I/O ended at 09:31:24 UTC and lightweight checks ended at 09:33:15 UTC on December 21. The earlier profile text reflected the then-unknown end time and its original immutable receipt is retained. Both the web and native short matrices started after maintenance ended. No measured maintenance impact has been established.

## Baseline disposition

Open; prioritize the repeated actual sustained zero-output failure and matching invalid-note browser error for catalog ranking and controlled causal reproduction. The direct source piano sampler avoids offline instrument rendering in this sample, while cold signal 6.496 s and readiness 2.300 s still miss the first-music goal. Modern reference, media-cached and constrained web measurements are complete. All four native paths observed output with incomplete startup PCM and recreated service documents on warm replay. Preserve the authored accelerating/decelerating pinwheel timing; any later fix requires a bounded recurrence and musical-fidelity comparison. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
