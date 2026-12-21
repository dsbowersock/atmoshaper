# Agua Ravine baseline (#280)

Station `generative-fm-agua-ravine`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-cached` / media-cached | 1/1 | 1 | 27,662.49 / 27,662.49 | 26,596.00 / 26,596.00 | 0 / 0 / 0 | 0 |
| `agua-ravine-cached` / cold | 1/1 | 0 | 31,619.29 / 31,619.29 | 29,897.10 / 29,897.10 | 0 / 0 / 0 | 0 |
| `agua-ravine-cached` / warm | 1/1 | 1 | 27,358.27 / 27,358.27 | 26,323.90 / 26,323.90 | 0 / 0 / 0 | 0 |
| `agua-ravine-hold` / cold | 1/1 | 0 | 28,498.76 / 28,498.76 | 27,296.90 / 27,296.90 | 0 / 0 / 0 | 0 |
| `agua-ravine-normal-1` / cold | 1/1 | 0 | 107,330.36 / 107,330.36 | 105,767.10 / 105,767.10 | 0 / 0 / 0 | 0 |
| `agua-ravine-normal-5` / cold | 1/1 | 1 | 43,877.98 / 43,877.98 | 42,943.20 / 42,943.20 | 0 / 0 / 0 | 0 |
| `agua-ravine-reference` / cold | 20/20 | 16 | 31,368.06 / 46,488.09 | 30,220.50 / 31,003.80 | 0 / 0 / 0 | 0 |
| `agua-ravine-reference` / warm | 20/20 | 16 | 28,075.87 / 39,757.79 | 27,005.80 / 27,728.40 | 0 / 0 / 0 | 0 |
| `agua-ravine-unprepared-1` / cold | 1/1 | 1 | 109,075.51 / 109,075.51 | 101,549.70 / 101,549.70 | 0 / 0 / 0 | 0 |
| `agua-ravine-unprepared-25` / cold | 1/1 | 1 | 28,878.46 / 28,878.46 | 27,954.60 / 27,954.60 | 0 / 0 / 0 | 0 |
| `agua-ravine-unprepared-5` / cold | 1/1 | 0 | 45,477.80 / 45,477.80 | 40,552.90 / 40,552.90 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `agua-ravine-cached` / media-cached | 0 / 26,560 | 88 / 88 | 3,824 / 3,170 | 203 / 128 | 0.01 / 0.00 | 35 / 148.28 / 3,951 | 58 / 354.58 / 21,458 |
| `agua-ravine-cached` / cold | 0 / 29,862 | 101 / 101 | 3,316 / 2,857 | 219 / 21 | 18.43 / 17.30 | 35 / 148.28 / 3,399 | 58 / 354.58 / 22,376 |
| `agua-ravine-cached` / warm | 0 / 26,308 | 78 / 78 | 4,343 / 2,784 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 57 / 354.58 / 22,250 |
| `agua-ravine-hold` / cold | 0 / 27,272 | 2,998 / 2,998 | 3,663 / 1,281 | 222 / 26 | 17.91 / 16.78 | 35 / 148.28 / 2,689 | 58 / 354.58 / 19,530 |
| `agua-ravine-normal-1` / cold | 0 / 105,728 | 234 / 234 | 3,073 / 2,723 | 200 / 24 | 14.72 / 13.59 | 35 / 148.28 / 3,577 | 58 / 354.58 / 22,773 |
| `agua-ravine-normal-5` / cold | 0 / 42,910 | 128 / 128 | 3,710 / 2,537 | 219 / 27 | 17.91 / 16.78 | 35 / 148.28 / 3,723 | 58 / 354.58 / 22,978 |
| `agua-ravine-reference` / cold | 0 / 30,181 | 101 / 129 | 3,325 / 2,844 | 219 / 21 | 18.44 / 17.31 | 35 / 148.28 / 3,814 | 58 / 354.58 / 22,590 |
| `agua-ravine-reference` / warm | 0 / 26,991 | 80 / 97 | 4,310 / 2,546 | 1 / 1 | 0.00 / 0.00 | 0 / 0.00 / 0 | 57 / 354.58 / 22,826 |
| `agua-ravine-unprepared-1` / cold | 160 / 101,358 | 226 / 226 | 3,275 / 2,614 | 170 / 0 | 14.31 / 13.19 | 35 / 148.28 / 2,946 | 58 / 354.58 / 19,968 |
| `agua-ravine-unprepared-25` / cold | 84 / 27,842 | 94 / 94 | 3,304 / 2,530 | 189 / 0 | 17.91 / 16.78 | 35 / 148.28 / 3,345 | 58 / 354.58 / 21,143 |
| `agua-ravine-unprepared-5` / cold | 142 / 40,373 | 124 / 124 | 3,259 / 2,429 | 189 / 0 | 17.91 / 16.78 | 35 / 148.28 / 3,270 | 58 / 354.58 / 21,542 |

- `agua-ravine-cached` / media-cached. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-cached` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-cached` / warm. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 34. Tone start/schedule p50 (ms) 0 / 0. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-normal-1` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 4. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-normal-5` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 3. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-reference` / cold. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-reference` / warm. Actual format opus: 20; prewarm used 20/20 preparation records; index release by Play 0/20. Sample URL count/cache-hit count p50 34 / 34. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 16, capture-incomplete: 4. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-unprepared-1` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-unprepared-25` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 2. Outcomes completed: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
- `agua-ravine-unprepared-5` / cold. Actual format opus: 1; prewarm used 0/1 preparation records; index release by Play 1/1. Sample URL count/cache-hit count p50 34 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

The 20 cold and 20 warm normal-prewarm attempts observed signal and readiness in all cases, with four incomplete 5-second digital holds in each condition. Total missing/overlapping render frames were 1,408 each for cold and 1,536 each for warm; no full-scale or large-adjacent-sample-difference windows occurred. Warm preparation retained a median 34/34 sample URLs and no decode work or transferred media bytes, while rerendering 57 offline renders (354.58 MiB). This supports costly instrument activation as a measurable baseline contribution; cold and warm observed readiness remain far above the startup goal. Some raw signal values follow readiness by tens of seconds, consistent with variable authored phrase timing as a candidate explanation requiring opening-rest listening.

The separate media-cached page observed 128 cache hits out of 129 media requests with only 7,357 bytes transferred page-wide (243 media bytes), no retained decoded sample URL hits, 35 decode events and 58 offline renders. Signal 27.662 s and readiness 26.596 s still miss the target. All three held-index screens observed one held request released by Play with `usedPrewarm=false`. At 25/30 ms, 5/75 ms and 1/150 ms the candidate signal was 28.878 s, 45.478 s and 109.076 s, respectively; observed readiness was 27.955 s, 40.553 s and 101.550 s. All three crossed the digital threshold. The 5 Mbps hold had incomplete render-frame coverage. The follow-up normal-prewarm 5 Mbps and 1 Mbps screens observed 43.878 s and 107.330 s first signal with 42.943 s and 105.767 s readiness, respectively. The 5 Mbps hold completed and the 1 Mbps hold had incomplete digital frame coverage. Both used completed prewarm and zero held-index releases. All five constrained and deliberately held screens substantially missed the startup goal while measuring real output.

## Thirty-minute digital hold and audio candidates

- `agua-ravine-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.45 s; contiguous rendered coverage 29.09 s; all captured windows 1,830.81 s. Peak 0.06225, maximum adjacent sample difference 0.00539; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 683 below-threshold windows (includes controls and opening). Missing 12672 and overlapping 12672 render frames. Capture discontinuities are separate from audible playback defects.
  - Indexed 84 original-gain excerpts in `generative-fm-agua-ravine-01-cold-listening/index.json`, with candidate windows {'below-threshold-window': 680, 'capture-discontinuity': 100} and interval groups {'below-threshold-window': 4, 'capture-discontinuity': 95}. The original raw capture SHA-256 `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348` matched decompressed readback `01d6929c557abf980e3b33ff4fdeb75157c4db615362ac0fcaf15c566e097348`. Compressed file `generative-fm-agua-ravine-01-context-0.f32le.zst`. The snapshot expected and observed 647,055,360 bytes; the flushed raw file contained 647,664,640 bytes, retaining its additional trailing frames. Events without the following owner-scoped listening receipt remain pending disposition.
  - December 20, 2026: the owner listened to four original-gain indexed Agua Ravine excerpts, `context-0-003-below-threshold-window-end.wav` (opening), `context-0-052-below-threshold-window-end+capture-discontinuity.wav`, `context-0-048-capture-discontinuity.wav`, and `context-0-082-representative-unflagged.wav`, alongside Drone. Using Dell laptop speakers (owner-reported), the owner reported “I don’t hear any problems or issues with either of these”. The four excerpts have a positive listening observation; the remaining candidate events and missing render-frame coverage remain open.

## Installed Android connected and downloaded observations

Guarded API 36 emulator `sdk_gphone64_x86_64`, Android 16, WebView 133.0.6943.137, four virtual CPUs, persistent `hw.ramSize=2G` and `vm.heapSize=228M`. The original emulator launch log states `Increasing RAM size to 2560MB`; this constrained profile therefore used the emulator’s auto-adjusted 2560 MiB launch setting. Guest `/proc/meminfo` was not captured for that run. The clean-source debug preview APK SHA-256 was `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Each receipt is one engineering screen. Other cohorts' extended browser captures overlapped the synthetic fixture; the native and short-reference locks excluded other startup campaigns. The connected path used configured emulator console 25 Mbps / 40 ms. Actual UI verified Ready offline for the Opus pack of 4,788,720 bytes; the cold saved attempt force-stopped the app and entered airplane mode with Wi-Fi and mobile data both disabled. The pack was retained for saved-warm priming.

| Condition / receipt | Complete / attempts | Readiness upper bound | PCM first-signal candidate (ms) | WebView peak PSS / CPU | Observed outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| `agua-ravine-native-fresh-cold` | 0/1 | unavailable | unavailable | 2,180,262 KiB / 104% | No detected output; 33.10 s PCM; late initial coverage. |
| `agua-ravine-native-downloaded-cold` | 0/1 | unavailable | 30,536–30,565 | 2,352,933 KiB / 104% | First signal candidate, 0.577 s of later PCM, 200 packet timestamp candidates, page closed. |
| `agua-ravine-native-downloaded-warm` | 0/1 | unavailable | unavailable (prime 27,037–27,062) | Prime 1,995,985 KiB / 104% | Candidate signal in offline primer; prime failed before replay, 0.794 s PCM after the candidate. |

The connected attempt sampled app PSS 59,781 KiB before Play and 134,924 KiB peak, app peak CPU 100%. The downloaded cold attempt sampled app PSS 146,544 KiB before Play and 151,267 KiB peak, app peak CPU 40%. The warm primer sampled app PSS 147,752 KiB before Play and 151,846 KiB peak, app peak CPU 32%. Post-Stop metrics are unavailable after the page closed. Full per-attempt PCM, packet, resource and download verification receipts are preserved locally with SHA-verified compressed raw WAV and original-gain indexed clips (`attempt-1-listening/index.json`, and `attempt-1-prime-listening/index.json` for the primer).

Guest logcat (`agua-ravine-native-guest-kill-events-stream.log`) provides causal evidence for all three failures. The Android low-memory killer terminated the app-attributed WebView renderer at 22:05:59, 22:08:46 and 22:10:09 UTC, respectively, under swap pressure and thrashing of 321%, 304% and 325%. Chromium reported renderer crashes immediately after those kills. The connected renderer had 1,115,888 KiB RSS and 1,570,272 KiB swap at termination; the downloaded-cold renderer had 1,053,800 KiB RSS and 1,546,876 KiB swap; the downloaded primer had 891,844 KiB RSS and 1,575,952 KiB swap. Host available memory at the time was approximately 10 GiB. This is a confirmed preparation-resource failure on the constrained 2560 MiB launch profile. The separately authorized four-GiB follow-up is recorded below. Same-Service warm reuse, valid native startup distribution and physical-device operation remain open. Intercepted native media responses use no-store, so a retained native media-cache condition remains unavailable.

## Four-GiB guarded Android follow-up, December 21

The same disposable API 36 AVD and byte-identical APK ran with ephemeral emulator `-memory 4096`. Guest `/proc/meminfo` reported 4,013,808 KiB total memory. The pre- and post-run persistent AVD `config.ini` SHA-256 both matched `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`; the configured `hw.ramSize` remains 2G. The host had approximately 15 GiB available before admission. Separate native and reference locks excluded competing short-reference tests. Other long captures could overlap. The connected path applied the same 25 Mbps/40 ms screen as the constrained guest. Both saved paths verified the same 4,788,720-byte Opus pack and recorded airplane=1, Wi-Fi=0 and mobile data=0.

| Condition / receipt | Playback observation / complete PCM | Ready upper bound (ms) | First PCM candidate bracket (ms) | PCM after candidate / packet timestamp flags | WebView peak PSS / CPU |
| --- | --- | ---: | ---: | ---: | ---: |
| `agua-ravine-4g-native-fresh-cold` | yes / no | 28,839 | 29,875–29,918 | 8.669 s / 1 | 2,992,686 KiB / 104% |
| `agua-ravine-4g-native-downloaded-cold` | yes / no | 26,161 | 33,030–33,071 | 8.675 s / 2 | 2,988,834 KiB / 108% |
| `agua-ravine-4g-native-downloaded-warm` | yes / no | 26,151 | 27,798–27,843 | 8.714 s / 5 | 3,015,570 KiB / 104% |

The app PSS before Play/peak/post-Stop was 76,513/141,218/123,927 KiB connected; 151,149/152,295/118,483 KiB saved cold; and 116,354/123,930/119,068 KiB saved replay. App peak CPU was 64%, 28% and 28%, respectively. The downloaded WebView PSS post-Stop samples were 3,000,087 KiB cold and 1,661,219 KiB warm; connected post-Stop WebView PSS was unavailable. The native network intercept leaves actual transfer/decode/render counters unavailable. Each trial retained a positive PCM candidate and more than eight seconds of post-candidate frames without a page error. Each missed initial PCM coverage and reported timestamp candidates, so startup quantile signal count remains 0/1 in each condition. The warm replay recreated the service WebView and is excluded from a same-context readiness and signal distribution. Exact PCM receipts and original-gain extracts are retained with lossless compressed SHA verification under each `agua-ravine-4g-native-*` campaign.

The larger guest sustained these three engineering observations. Under the constrained 2560 MiB launch profile the renderer was killed during connected, saved-cold and saved-warm priming. The larger guest's high pre-audio WebView PSS and >26 s readiness preserve the preparation-resource concern and support prioritizing the rendered piano/vibraphone preparation investigation. Physical-device acceptance and fully covered native timing remain pending.

## Connected warm replay, constrained repeat on December 21

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=2560` MiB, guest MemTotal 2531836 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Awash and Meditation extended browser holds active at admission; Moment will stagger until next safe boundary; maintenance ended 09:33:15 UTC; serialized station locks exclude other short/native campaigns; API 36 synthetic dedicated fixture, default AVD config 2G; actual guest launch and memory receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `agua-ravine-connected-replay-default-native-warm-replay` | False / False | — | — | — / — | — | — |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `agua-ravine-connected-replay-default-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=2, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound — ms, first PCM candidate 32,289–32,319 ms, observation False.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,570,835, initial coverage False, post-onset seconds 1.529, packet candidates 23, failure `page.evaluate: Target page, context or browser has been closed`.
    - app PSS pre/peak/post-Stop (KiB) 69,043/132,267/—; CPU pre/peak/post (%) 0/128/—.
    - webView PSS pre/peak/post-Stop (KiB) —/2,434,620/—; CPU pre/peak/post (%) —/108/—.
  - Attempt capture reasons `none reported`. PCM frames —, initial coverage —, post-onset seconds —, packet candidates —, failure `Warm replay priming failed: page.evaluate: Target page, context or browser has been closed`.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

The connected Stop/Play journey failed during its primer. A positive PCM candidate at 32.289–32.319 s had only 1.529 s observed post-onset before service closure and no readiness receipt. Guest LMKD killed the WebView renderer PID 3527 at 11:19:35.888 UTC, RSS 1,145,024 KiB and swap 1,541,052 KiB, under thrashing (311%) and low swap (8 KiB versus 189,884 KiB). The renderer process-death and Chromium crash entries match PID 3527 at 11:19:36 UTC. This establishes constrained-profile memory-pressure failure. A separate 4 GiB connected warm journey is recorded below.

## Connected warm replay, larger comparator on December 21

Guarded disposable API 36 / Android 16 emulator, `sdk_gphone64_x86_64`, Current WebView package (name, version): (com.google.android.webview, 133.0.6943.137). Runtime `hw.ramSize=4096` MiB, guest MemTotal 4013820 kB; persistent config pre/post SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`. Matching APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Profile DAKS shared baseline host: Meditation and Moment extended browser holds active; Moment actual signal stabilized before guarded launch; maintenance ended 09:33:15 UTC; >=10GiB live available at admission guard; serialized station locks exclude other short/native campaigns; API 36 synthetic dedicated fixture, ephemeral -memory 4096 override; actual guest memory and persistent AVD config receipt retained; 25 Mbps/40 ms connected and verified airplane mode saved. Connected shaping 25 Mbps / 40 ms; same verified saved journey with offline connectivity. Reported startup candidate brackets are PCM estimates.

| Condition / receipt | Observed / complete PCM | Ready upper bound (ms) | PCM first-signal bracket (ms) | PCM post-signal seconds / timestamp candidates | Same service reuse | Verified pack bytes |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `agua-ravine-connected-replay-4g-native-warm-replay` | True / False | 29,602 | 36,511–36,554 | 8.700 / 5 | False | — |

Each campaign requested eight seconds of output. A warm primer is a separate preparation receipt. Completed startup quantiles require complete PCM and same-service context where relevant.

- `agua-ravine-connected-replay-4g-native-warm-replay`. Startup capture quantile signal count 0/1; readiness count 0. Connectivity observed airplane=0, Wi-Fi=1, mobile data=0; initial connectivity is retained in `run.json`.
  - Primer readiness upper bound 32,560 ms, first PCM candidate 34,121–34,179 ms, observation True.
  - Prime capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 1,678,957, initial coverage False, post-onset seconds 1.761, packet candidates 1, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 76,113/142,421/125,220; CPU pre/peak/post (%) 0/112/0.
    - webView PSS pre/peak/post-Stop (KiB) —/2,774,978/—; CPU pre/peak/post (%) —/108/—.
  - Attempt capture reasons `initial-coverage-missing, timestamp-discontinuity`. PCM frames 2,005,599, initial coverage False, post-onset seconds 8.700, packet candidates 5, failure `none`.
    - app PSS pre/peak/post-Stop (KiB) 125,200/132,191/126,414; CPU pre/peak/post (%) 0/52/0.
    - webView PSS pre/peak/post-Stop (KiB) —/2,831,411/—; CPU pre/peak/post (%) —/104/—.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Raw PCM, packet, attempt and driver receipts are preserved. Original-gain clips and lossless raw capture verification are indexed alongside each attempt. Native intercept transfer, decode, rendering and local-read counters remain unavailable under this measurement seam. Native media-cache condition remains unavailable because intercepted media uses no-store. Physical-device output, listener acceptance and native interruption behavior remain open.

The larger profile observed the connected primer and a positive PCM candidate on Stop/Play replay at 36.511–36.554 s with 8.700 s observed after candidate and successful UI Stop. The warm service document was recreated. Every PCM path remains incomplete initially and has packet timestamp candidates. Chromium crash detections at 11:24:33 and 11:25:26 UTC fall between the respective prime/replay end-of-hold and post-Stop resource samples; no isolated renderer LMKD was observed in this larger connected replay. The previous constrained warm failure and both prior profile receipts remain valid. Across all four larger-profile journeys output was observed, although the measured preparation remains expensive and fully covered startup and physical acceptance are open.

## Baseline disposition

Open. Prioritize Agua Ravine for investigation of 27.272 s activation, 58 offline renders and high observed peak RSS (3.58 GiB sampled process RSS sum). The source instrument groups have no hosted rendered equivalents in the current manifest, and the generator supports prerendered piano and vibraphone keys. The 15/30-second reverb tails and phrase scheduling should be preserved in a prepared-sample comparison. The single 30-minute wall-clock run has incomplete digital frame coverage and warrants a repeated hold. Plan a 90-minute concurrent-feature run once the baseline capture and listeners are reconciled. Modern cold/warm distributions confirm 0/20 starts within the approved thresholds; cached and held-index constrained-network observations confirm additional misses. Normal-prewarm constrained profiles also show measured startup misses; all three configured connection profiles have baseline screens. The constrained 2560 MiB guest renderer-kill failures and approximately 3 GiB WebView PSS on the four-GiB guest increase the priority for preparation-resource investigation. Verified saved pack integrity and successful engineering playback on the larger guest were observed; complete native PCM/startup coverage remains open. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
