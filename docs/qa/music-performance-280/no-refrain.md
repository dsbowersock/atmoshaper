# No Refrain baseline (#280)

Station `generative-fm-no-refrain`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `no-refrain-borderline-repeat` / cold | 5/5 | 3 | 2,508.68 / 2,937.89 | 1,435.60 / 1,889.80 | 0 / 5 / 0 | 0 |
| `no-refrain-borderline-repeat` / warm | 5/5 | 2 | 1,154.19 / 1,171.38 | 89.30 / 97.80 | 5 / 5 / 0 | 0 |
| `no-refrain-cached` / media-cached | 1/1 | 1 | 1,388.97 / 1,388.97 | 346.10 / 346.10 | 1 / 1 / 0 | 0 |
| `no-refrain-cached` / cold | 1/1 | 1 | 2,445.10 / 2,445.10 | 1,377.80 / 1,377.80 | 0 / 1 / 0 | 0 |
| `no-refrain-cached` / warm | 1/1 | 1 | 1,178.00 / 1,178.00 | 88.60 / 88.60 | 1 / 1 / 0 | 0 |
| `no-refrain-hold` / cold | 1/1 | 0 | 2,561.70 / 2,561.70 | 1,472.80 / 1,472.80 | 0 / 1 / 0 | 0 |
| `no-refrain-normal-1` / cold | 1/1 | 1 | 42,555.41 / 42,555.41 | 41,511.10 / 41,511.10 | 0 / 0 / 0 | 0 |
| `no-refrain-normal-5` / cold | 1/1 | 1 | 8,837.16 / 8,837.16 | 7,772.70 / 7,772.70 | 0 / 0 / 0 | 0 |
| `no-refrain-reference` / cold | 20/20 | 15 | 2,436.41 / 2,653.23 | 1,352.80 / 1,508.40 | 0 / 20 / 0 | 0 |
| `no-refrain-reference` / warm | 20/20 | 18 | 1,107.50 / 1,209.30 | 84.80 / 100.70 | 20 / 20 / 0 | 0 |
| `no-refrain-unprepared-1` / cold | 1/1 | 1 | 41,428.60 / 41,428.60 | 40,353.70 / 40,353.70 | 0 / 0 / 0 | 0 |
| `no-refrain-unprepared-25` / cold | 1/1 | 1 | 2,564.76 / 2,564.76 | 1,390.10 / 1,390.10 | 0 / 1 / 0 | 0 |
| `no-refrain-unprepared-5` / cold | 1/1 | 0 | 8,875.68 / 8,875.68 | 7,810.40 / 7,810.40 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `no-refrain-borderline-repeat` / cold | 0 / 1,391 | 33 / 35 | 1,020 / 982 | 187 / 9 | 16.29 / 15.16 | 13 / 70.03 / 1,748 | 0 / 0.00 / 0 |
| `no-refrain-borderline-repeat` / warm | 0 / 4 | 13 / 14 | 993 / 976 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `no-refrain-cached` / media-cached | 0 / 268 | 23 / 23 | 1,464 / 1,165 | 172 / 95 | 0.01 / 0.00 | 13 / 70.03 / 2,193 | 0 / 0.00 / 0 |
| `no-refrain-cached` / cold | 0 / 1,339 | 34 / 34 | 1,013 / 983 | 187 / 9 | 16.28 / 15.15 | 13 / 70.03 / 1,926 | 0 / 0.00 / 0 |
| `no-refrain-cached` / warm | 0 / 4 | 12 / 12 | 986 / 971 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `no-refrain-hold` / cold | 0 / 1,435 | 2,958 / 2,958 | 1,104 / 1,076 | 190 / 14 | 15.59 / 14.46 | 13 / 70.03 / 1,657 | 0 / 0.00 / 0 |
| `no-refrain-normal-1` / cold | 0 / 41,470 | 105 / 105 | 902 / 893 | 127 / 3 | 6.60 / 5.48 | 13 / 70.03 / 2,091 | 0 / 0.00 / 0 |
| `no-refrain-normal-5` / cold | 0 / 7,734 | 52 / 52 | 996 / 985 | 184 / 15 | 14.27 / 13.14 | 13 / 70.03 / 1,956 | 0 / 0.00 / 0 |
| `no-refrain-reference` / cold | 0 / 1,293 | 33 / 35 | 887 / 843 | 187 / 9 | 16.28 / 15.15 | 13 / 70.03 / 1,672 | 0 / 0.00 / 0 |
| `no-refrain-reference` / warm | 0 / 4 | 13 / 14 | 854 / 847 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 0 / 0.00 / 0 |
| `no-refrain-unprepared-1` / cold | 138 / 40,172 | 95 / 95 | 891 / 891 | 120 / 0 | 6.60 / 5.48 | 13 / 70.03 / 1,750 | 0 / 0.00 / 0 |
| `no-refrain-unprepared-25` / cold | 109 / 1,229 | 30 / 30 | 987 / 935 | 169 / 0 | 15.59 / 14.46 | 13 / 70.03 / 1,864 | 0 / 0.00 / 0 |
| `no-refrain-unprepared-5` / cold | 89 / 7,685 | 43 / 43 | 937 / 927 | 150 / 0 | 11.99 / 10.86 | 13 / 70.03 / 1,826 | 0 / 0.00 / 0 |

- `no-refrain-borderline-repeat` / cold. Actual format opus: 5; prewarm used 5/5 preparation records; index release by Play 0/5. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 3, capture-incomplete: 2. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-borderline-repeat` / warm. Actual format opus: 5; prewarm used 5/5 preparation records; index release by Play 0/5. Sample URL count/cache-hit count p50 12 / 12. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 2, capture-incomplete: 3. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 10. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 12. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 6. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 15, capture-incomplete: 5. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 12 / 12. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 18, capture-incomplete: 2. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 8. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `no-refrain-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 12 / 0. Tone start/schedule p50 (ms) 0 / 7. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

All 20 cold and 20 warm starts observed readiness and signal. Cold p50/p95 signal 2.436/2.653 s and readiness 1.353/1.508 s, all 20 within 3 seconds, with 15 complete five-second capture intervals. Cold values exceeded the two-second goal. Warm p50/p95 signal 1.107/1.209 s and readiness 0.085/0.101 s, zero within one second and 18 complete intervals. The hosted rendered piano path performed zero offline renders in cold/warm samples, and warm had 12/12 requested sample URL memory hits. All-window paired missing/overlap counts total 768 each cold and 1,408 each warm; capture completeness refers to the required interval. This supports preserving the rendered delivery and assessing the generator’s one-second attack offset and live schedule timing during ranked investigation.

The five-pair bounded borderline repeat (`no-refrain-borderline-repeat`) remained a separate receipt. All five cold signals were within three seconds (range 2.339–2.938 s, p50/p95 2.509/2.938 s), and none of five warm starts reached one second (range 1.088–1.171 s, p50/p95 1.154/1.171 s). Signal/readiness were observed in all repeats, with three cold and two warm complete capture intervals. The original 20-attempt denominators remain intact.

The cached-media fresh page observed 95/97 media-cache hits, only 5,336 page bytes transferred (243 media bytes), 13 decode and zero offline render events. Signal/readiness 1.389/0.346 s with complete capture. Held-index screens released one actual selected index at Play with `usedPrewarm=false`; 25/5/1 Mbps signal/readiness pairs 2.565/1.390, 8.876/7.810, and 41.429/40.354 s, respectively. The 5 Mbps held capture was incomplete; the other two completed. Normal-prewarm 5/1 Mbps screens observed 8.837/7.773 and 42.555/41.511 s, both completed. Strict sustained frame-coordinate coverage remains separate.

## Thirty-minute digital hold and audio candidates

- `no-refrain-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.48 s; contiguous rendered coverage 123.82 s; all captured windows 1,806.43 s. Peak 0.07299, maximum adjacent sample difference 0.00580; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 44 below-threshold windows (includes controls and opening). Missing 8448 and overlapping 8448 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 638,561,280, and final flushed raw bytes 639,206,400. By window-start clock, 17 quiet windows began before Play, 25 from Play to first detected signal, and two after Stop; none began during the post-onset Play-to-Stop interval.
  - Indexed 56 original-gain excerpts in `generative-fm-no-refrain-01-cold-listening/index.json`, with 26 below-threshold windows and 67 capture-boundary candidates in the index, grouped into one quiet region and 63 frame-discontinuity groups. The original raw capture SHA-256 `a8beccf69e50c839f014190075443eb0b2746ca0f699a6ac10ca0e843c607a96` matched decompressed readback `a8beccf69e50c839f014190075443eb0b2746ca0f699a6ac10ca0e843c607a96`. Compressed file `generative-fm-no-refrain-01-context-0.f32le.zst`. Events remain pending listener disposition except for the scoped owner receipt below. Owner shortlist: `context-0-001-below-threshold-window.wav` (opening), `context-0-002-capture-discontinuity.wav` (first 128-frame pair), `context-0-054-representative-unflagged.wav`, `context-0-055-representative-unflagged.wav` and `context-0-056-representative-unflagged.wav`.

December 21 owner listening covered `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav` and `context-0-055-representative-unflagged.wav`, alongside Substrate. Using Dell laptop speakers (owner-reported), the owner reported “I don’t hear any audible issues”. This is a positive listening observation for the three named original-gain No Refrain excerpts. Other candidates and strict frame-coordinate coverage remain open.

## Installed Android connected and downloaded observations

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Animalia Chordata and Impact long browser holds active at launch; background Docker archive exports and verified off-host Clock evidence copies active since notification 08:58 UTC (disk/network I/O); ordinary resident processes; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `no-refrain-native-fresh-cold` | True / False | 5,291 | 6,676–6,730 | 8.608 / 0 | — | — |
| `no-refrain-native-warm-replay` | True / False | 1,993 | 3,535–3,581 | 8.715 / 2 | False | — |
| `no-refrain-native-downloaded-cold` | True / False | 1,356 | 2,827–2,885 | 8.596 / 6 | — | 6,018,061 |
| `no-refrain-native-downloaded-warm` | True / False | 1,206 | 2,690–2,743 | 8.604 / 2 | False | 6,018,061 |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `no-refrain-native-fresh-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing`. PCM frames 685,584, initial coverage False, post-onset seconds 8.608, packet candidates 0, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 58,949/133,798/149,088; CPU pre/peak/post (%) 0/140/0.
    - webView PSS pre/peak/post-Stop (KiB) —/201,934/—; CPU pre/peak/post (%) —/32/—.
- `no-refrain-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 2,477 ms, first PCM candidate 3,811–3,862 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 223,673, initial coverage False, post-onset seconds 1.696, packet candidates 5, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 80,567/153,821/167,693; CPU pre/peak/post (%) 0/88/8.
    - webView PSS pre/peak/post-Stop (KiB) —/201,037/—; CPU pre/peak/post (%) —/68/—.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 567,777, initial coverage False, post-onset seconds 8.715, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 167,367/167,367/165,221; CPU pre/peak/post (%) 0/52/0.
    - webView PSS pre/peak/post-Stop (KiB) —/200,447/—; CPU pre/peak/post (%) —/20/—.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `no-refrain-native-downloaded-cold`. Startup capture quantile signal count 0/1; readiness count 1. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 526,064, initial coverage False, post-onset seconds 8.596, packet candidates 6, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 143,335/147,693/147,421; CPU pre/peak/post (%) 0/60/0.
    - webView PSS pre/peak/post-Stop (KiB) 95,537/221,734/205,918; CPU pre/peak/post (%) 0/88/0.
- `no-refrain-native-downloaded-warm`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=1, Wi-Fi=0, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 1,385 ms, first PCM candidate 2,932–2,987 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 199,291, initial coverage False, post-onset seconds 1.671, packet candidates 4, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 143,391/147,625/148,731; CPU pre/peak/post (%) 0/44/0.
    - webView PSS pre/peak/post-Stop (KiB) 95,487/217,928/205,526; CPU pre/peak/post (%) 0/92/0.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 527,272, initial coverage False, post-onset seconds 8.604, packet candidates 2, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 148,467/148,778/148,982; CPU pre/peak/post (%) 0/36/0.
    - webView PSS pre/peak/post-Stop (KiB) 205,518/295,754/294,660; CPU pre/peak/post (%) 0/88/0.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

All four native paths observed candidate PCM and more than eight seconds after the observed signal, with no active playback observation failure. Both connected and saved Stop/Play recreated the service document. Saved pack 6,018,061 bytes verified in airplane mode. Connected cold had no packet timestamp candidates but initial PCM coverage was missing, as in every condition. Scoped Chromium crash detections at 09:00:07, 09:00:34 and 09:00:54 UTC fall between respective connected cold, warm primer and replay end-of-hold/post-UI-Stop samples, so retain them as teardown-interval diagnostics. Exact causal device behavior remains open. The host maintenance I/O started before this native launch and was explicitly recorded; the preceding web matrix and borderline repeat completed before the 08:58 notification.

## Baseline disposition

Open. Cold signal 2.562 s misses the 2-second target but falls within the 3-second reference ceiling. Readiness 1.473 s and no observed offline rendering support preserving the current hosted rendered-piano delivery for comparison, with modern cold/warm and cached measurements now confirm near-target signal on warm and operation under 25/5/1 Mbps. All four native connected/downloaded paths observed output; warm recreated the service document and strict PCM startup/physical coverage remains open. The single observed hold has strict frame-coordinate coverage gaps and no detected full-scale, large adjacent difference or post-onset quiet window starts. Current listening and sustained capture acceptance remain open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
