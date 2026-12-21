# Music baseline — treatment-room starters (#278)

[Issue #278](https://github.com/dsbowersock/atmoshaper/issues/278) records the unoptimized source and measured behavior of these nine stations. This is the station-by-station cohort receipt for the [catalog review plan](../superpowers/plans/2026-12-20-music-station-performance.md), using the [browser](2026-12-20-music-performance-harness.md) and [installed Android](2026-12-20-music-performance-native.md) harnesses. The full raw evidence resides under the ignored local path `test-results/music-performance-275/278/` in the primary checkout. The application build remains the unoptimized Browser QA build `B3hlpYW4BLc82tPPTT1b7`, with clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The harness runner revision is recorded separately per campaign. App playback starts from the ordinary Music carousel and player toolbar.

## Station inventory and authored scheduling

All supported rows use the `/music` web journey. All eight Generative.fm pieces pin their individual generators to 5.2.0 and expose wav, opus, aac and mp3 sample indexes and download manifests; the installed Android player uses connected and verified downloaded Opus. The format entries are declared catalog coverage. Runtime selection and verified pack delivery require the individual receipts below. An alternative sample group lists the piece-specific rendered instrument first and its source fallback second.

| Station | Stable id | Version | Ordered sample groups / rendered preference |
| --- | --- | --- | --- |
| Drone | `mlab-proof-drone` | Tone 14.9.17 | Synthesized locally, no sample index or download; web only |
| aisatsana (generative remix) | `generative-fm-aisatsana` | 5.2.0 | `vsco2-piano-mf` |
| At Sunrise | `generative-fm-at-sunrise` | 5.2.0 | `at-sunrise__vcsl-vibraphone-soft-mallets-mp` / `vcsl-vibraphone-soft-mallets-mp` |
| Day/Dream | `generative-fm-day-dream` | 5.2.0 | `vsco2-piano-mf` |
| Eno Machine | `generative-fm-eno-machine` | 5.2.0 | `vsco2-piano-mf` |
| Lemniscate | `generative-fm-lemniscate` | 5.2.0 | `vsco2-piano-mf` |
| Observable Streams | `observable-streams-probe` | 5.2.0 | `observable-streams__vsco2-piano-mf` / `vsco2-piano-mf`; `observable-streams__vsco2-violin-arcvib` / `vsco2-violin-arcvib`; `observable-streams__sso-cor-anglais` / `sso-cor-anglais` |
| Peace | `generative-fm-peace` | 5.2.0 | `peace__native-american-flute-susvib` / `native-american-flute-susvib` |
| Trees | `generative-fm-trees` | 5.2.0 | `trees__vsco2-piano-mf` / `vsco2-piano-mf` |

## Read-only published asset inventory

All 64 public index and manifest requests (four formats each for eight stations) returned successfully during the Drone hold. The raw response receipts and their SHA-256 values are retained locally at `<station-id>/catalog-metadata/`. Across formats every sampled instrument-group count matched. The sizes below are the declared media payload bytes in the actual format manifests. Verified installed pack bytes and transfers are measured separately.

| Station | Source/rendered notes | WAV bytes | Opus bytes | AAC bytes | MP3 bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| aisatsana | 23/0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| At Sunrise | 11/8 | 37,630,932 | 2,403,937 | 2,533,886 | 3,433,107 |
| Day/Dream | 23/0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| Eno Machine | 23/0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| Lemniscate | 23/0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| Observable Streams | 24/30 | 180,457,082 | 11,237,510 | 10,468,242 | 14,669,454 |
| Peace | 10/0 | 19,339,020 | 1,159,568 | 901,084 | 1,182,015 |
| Trees | 23/13 | 123,904,064 | 5,745,471 | 6,510,479 | 8,547,655 |

The four 23-note piano stations have matching group, note count and declared payload sizes. Byte-identity proof is still needed for deduplication. At Sunrise's eight rendered vibraphone assets and Trees' 13 rendered piano assets appear under their piece-specific group names. Observable Streams has 16 rendered piano, eight rendered violin and six rendered cor anglais assets, alongside 12 source piano, six source violin and six source cor anglais assets.

Peace's requested rendered flute group is absent in all four live indexes. Its generator's `createPrerenderableSampler` requests the source flute and applies the authored ten-second reverb and nine-semitone downward pitch shift, with a five-second fade in/out. The declared source-only path suggests browser-time preparation work worth quantifying. The measured Peace campaign below quantifies that preparation, while rendered-asset fidelity comparison remains pending.

## Authored scheduling context

The shipped catalog is the basis of the inventory. The generator-package scheduling provides the following context for onset and quiet intervals. These are inspected scheduling rules, with actual musical rendition and detector-flag dispositions to be established by listening to the measured output.

| Station | Authored scheduling context from the pinned package's `dist/esm.js` |
| --- | --- |
| Drone | Tone synthesizer journey, separate from sample preparation and generator-ready events. |
| aisatsana | Each phrase offsets scheduled notes by one second plus the eighth-note-derived timing and a ±25 ms humanization. A phrase may begin with a rest. |
| At Sunrise | The initial vibraphone notes are attacked at +1 s, then repeat independently using the 5–20 s oscillator timing and feedback delay. |
| Day/Dream | The initial random delays are normalized to the earliest delay before scheduling. The note player starts each source at +1 s and changes pitch with the local time of day. |
| Eno Machine | Independent note repetitions have randomized 20–60 s intervals and 0–40 s initial delays, followed by +1 s note attacks. |
| Lemniscate | Independent note timing uses 30–80 s intervals with initial delay equal to interval minus 30 s. Individual attacks depend on LFO-derived probability before the +1 s attack. Extended or variable opening rests are plausible. |
| Observable Streams | The cor anglais repetition intervals are normalized to the earliest interval and triggered at +1 s. The observable note pipeline includes random delays, piano attacks and conditional violin attacks. |
| Peace | The initial flute attack begins at +1 s and sustains for about 10–12 s. The next randomized note is scheduled 15–25 s later and the feedback-delay tail contributes additional signal. |
| Trees | Initial chords begin with randomized 0–100 ms attack timing. The progression spaces chords by a randomized 2–5 s and schedules the next progression after another randomized interval. |

## Measurement interpretation

The modern reference is headless desktop Chromium 148 on DAKS with 1440 × 900 viewport, Intel i5-14500 (20 logical CPUs), 32.8 GB host memory and configured CDP 25 Mbps/30 ms. Screen profiles use 5 Mbps/75 ms and 1 Mbps/150 ms. Other baseline cohorts and native fixture work share the host, as documented in the campaign profiles. Startup times refer to the first calibrated digital threshold crossing upstream of the physical transducer; every attempted start remains in the denominator. Separate readiness, resource allocation and actual capture continuity evidence is retained. The raw evidence records any missing/overlapping capture frames, which require separate interpretation from audio discontinuities in the actual player. Startup and hold measurements can support the catalog ranking while physical listening and device acceptance remain open.

A sustained known-PCM calibration on December 21 retained 5,289,327 consecutive observed active waveform frames that exactly matched the generated deterministic sequence (zero incorrect frames and maximum sample error zero), while the coordinate detector reported 256 missing and 256 overlapping frames within that same active range with no between-window mismatch. The final 2,673 source frames were unobserved in the capture tail. The original control evidence is `test-results/music-performance-275/276/sustained-control/known-pcm-control.json` with raw SHA-256 `39e796595aec1fa2fc9345bbadef3d0519e546f8c593f4a919653ad37c7111e9`. This reproduces false frame-coordinate discontinuity indications in a known control. The paired anomalies in Drone, aisatsana, At Sunrise and Day/Dream retain strict incomplete capture dispositions. Their comparable gap-window versus ordinary-window differences, together with favorable scoped owner listening for Drone and aisatsana, support a measurement-limitation hypothesis. Unmatched individual anomalies, capture boundaries and additional listening remain open; the calibration cannot establish exact generated music sequence continuity for randomized station playback.

The owner confirmed on December 21 that the desktop excerpt listening receipts below used their Dell laptop speakers (owner-reported). These include the named Drone, aisatsana, At Sunrise, Day/Dream and Eno Machine excerpts and subsequent station listening. The owner clarified that their listening focused on audible artifacts such as pops and clicks and did not specifically assess silence. The favorable excerpt dispositions cover perceived artifacts, with quiet-passage classification and installed-app or other physical playback route acceptance remaining open.

The exact local directory name under each stable station id names the condition. The archived Float32 PCM retains its original values losslessly in Zstandard format with a matching decoded SHA-256 receipt. Listening excerpts are original-gain IEEE float stereo WAV clips, indexed by file offset and captured context frame; candidate clusters and quiet time ranges are recorded for listening and waveform inspection. No raw audio or provider response bodies are tracked.

## Measured station receipts

### Drone — `mlab-proof-drone`

The prior harness demonstration under `276/drone-20x20/` measured 20/20 observed signals within one second for each condition, cold first-signal p50/p95 166.8/174.2 ms and warm p50/p95 147.3/154.1 ms. That demonstration used earlier build `XXlLwGlPoU44af_sdI2ug`, before the clean-source proof and final continuity correction. It is historical context for the fresh source-bound baseline. Drone is a web-only synthesized station and has no native pack, sample index prewarm or instrument-media cache condition. The source-bound hold at `mlab-proof-drone/hold/` ran from 21:25 to 21:56 UTC, with the `bc6fdcc1` runner. It observed first detected signal at 179.443 ms, readiness at 222.1 ms and 1,800.287 seconds of wall-clock playback after onset. The signal capture contains 1,802.463 seconds of PCM, with the first uninterrupted post-onset interval reaching 42.125 seconds. There are 48 paired within-window 128-frame overlaps and gaps (6,144 missing and 6,144 overlapping frames). This makes the 30-minute capture incomplete. The automated signal screen found peak 0.187814, maximum adjacent difference 0.002334, no clipped samples, no abrupt-change threshold candidates and six fully below-threshold windows. Four quiet windows preceded the first threshold crossing and two followed Stop. The oscillator implementation starts base, slightly detuned and low tones immediately, +30 ms and +80 ms respectively, with a 1.2 s output fade. There is no in-session fully below-threshold window during the measured post-onset interval.

The receipt records 156 page-level requests, 80 media requests, zero observed media cache hits, 13,998,028 transferred bytes (12,813,787 media bytes, including other stations' opportunistic requests), no audio decode or render allocations, sampled peak/retained JS heap of 43,440,608/29,690,620 bytes, peak/retained sampled browser RSS of 1,011,613,696/983,265,280 bytes, observed browser-process CPU 2,890.72 s and renderer task time 664.61 s. These are shared-host measurements inclusive of harness instrumentation. The selected synth has no instrument media.

The raw recorder snapshot reports exactly 636,410,880 available/expected bytes for the captured context. The finalized append stream contains 637,020,160 bytes including later frames; the compressed file's decompressed SHA-256 is `e9fde9a759c26add9bacaded6e5ba2a41310577bb29e08e16bce134a1f9d60f1`, matching the finalized raw bytes. The original-gain clip index `hold/mlab-proof-drone-01-cold-listening/index.json` retains one opening quiet group, 48 timestamp-discontinuity groups (43 clips) and three representative unflagged 12-second clips. On December 20 the owner listened to `context-0-001-below-threshold-window.wav` (4.83 s opening-quiet clip), `context-0-002-capture-discontinuity.wav` (6.10 s spanning an indexed frame discontinuity) and `context-0-045-representative-unflagged.wav` (12 s representative passage) at original gain. The owner reported, “I don't hear any problems or issues with either of these,” concerning these Drone and the separately reviewed Agua Ravine samples. This supplies a favorable listening disposition for the three specific excerpts. The owner subsequently confirmed the excerpt playback route was their Dell laptop speakers. Other flagged excerpt groups and capture-gap diagnosis remain open. Each of the 48 candidate windows contains exactly one 128-frame overlap and one 128-frame gap; there are zero frame-coordinate mismatches between reporting windows. Every candidate window contains above-threshold signal and no clipped samples. Candidate-window maximum adjacent differences have median 0.001878 and maximum 0.00233426, compared with 0.001891 and 0.00233432 respectively for other audible windows. These waveform observations do not resolve the coverage defect or establish physical output continuity.

Fresh source-bound startup campaign `reference/` used runner `a55ad551` at 25 Mbps/30 ms with 20 independent cold starts and 20 in-session Stop/Play replays, each requesting five seconds of post-onset capture. The last attempts overlapped the checksum-verified NAS transfer of the completed hold, as part of the shared-host workload. The source-bound reference results are:

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observed / attempts | Complete capture / attempts | Within 1 s / attempts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 167.693 / 174.711 | 216.8 / 247.2 | 20/20 | 16/20 | 20/20 |
| Warm | 147.739 / 152.831 | 81.8 / 87.7 | 20/20 | 12/20 | 20/20 |

No first signal was left-censored and no clipping or abrupt-change windows occurred in either group. The capture-incomplete attempts preserve the observed candidate startup timing, with 1,408/1,408 cold missing/overlapping frames and 4,864/4,864 warm. All 40 detected signals landed inside both approved timing targets. The source and application-build receipts match, and hardware audibility and continuous capture remain open.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Page requests / media requests | 153 / 80 | 1 / 1 |
| Media cache hits | 0 | 1 |
| Total transferred bytes / media bytes | 13,996,321 / 12,813,848 | 0 / 0 |
| Peak / retained sampled JS heap bytes | 21,612,084 / 17,067,732 | 21,826,304 / 15,984,772 |
| Peak / retained sampled browser RSS bytes | 944,898,048 / 901,652,480 | 917,536,768 / 906,412,032 |
| Observed browser CPU seconds | 23.46 | 11.05 |
| Decode / render calls | 0 / 0 | 0 / 0 |

The separate `cached/` fresh-page/new-context observation produced signal/readiness at 220.774/129.1 ms, complete five-second capture, 79 of 80 page media requests reported cache hits, 243 media bytes transferred and no sample work for the selected synth. This is an incidental page-cache measurement. The selected station itself has no instrument-media cache. With 5 Mbps/75 ms (`network-5/`), first signal was 160.928 ms and UI readiness 758 ms; with 1 Mbps/150 ms (`network-1/`), first signal was 172.071 ms and UI readiness 3,281.3 ms. Both attempts each recorded a paired 128-frame within-window overlap/gap, with 2.657 and 2.323 seconds respectively of contiguous post-onset coverage. Both provide physical-output-independent onset observations ahead of the UI state under throttling. Both raw clips and receipts are retained. Deliberately held metadata is inapplicable for this synthesized station.

The measured timing and lack of clipping, threshold-scale transients or in-session fully quiet windows support retaining Drone's synthesis approach at this stage. The shared-host capture timestamp irregularity remains unresolved, the three owner-reviewed original-gain excerpts have favorable listening dispositions, the remaining flagged groups are open, and physical device/browser profiles remain uncovered. Native connected and saved paths are inapplicable.

### aisatsana (generative remix) — `generative-fm-aisatsana`

The cold 25 Mbps/30 ms reference-profile 30-minute hold at `generative-fm-aisatsana/hold/` ran from 22:05 to 22:36 UTC with runner `3eafd2cd`, concurrent with the first part of Agua Ravine's API 36 native campaign and Sevenths/Splash browser work. The build proof matches the unoptimized reference. The first digital threshold crossed at 1,830.958 ms and UI readiness was observed at 626.9 ms. The selected Opus station's preparation receipt reports index and sample-payload prewarm used, 23 unique URLs, 23 prewarmed payloads, two request batches (largest 12), no in-runtime sample-memory hits, 0 ms preparation wait, 0.2 ms Tone start, 589.5 ms piece activation, 2.1 ms schedule and 591.8 ms total measured preparation.

The 1,800.690-second observed hold contains 1,804.394 seconds of captured PCM; 11.089 seconds of contiguous post-onset capture were established before the first discontinuity. Equal missing and overlapping totals of 9,856 frames render the session incomplete. The pattern includes 70 within-window 128/128 paired cases, one 256/256 paired case, four 128-frame overlap-only windows, one 128-frame gap-only window and five discontinuous boundary transitions between windows. The combined peak was 0.062132 and maximum adjacent sample difference 0.005079, with no clipped samples or threshold-scale abrupt changes. Of 21 fully below-threshold windows, 19 preceded onset and two followed Stop. No fully below-threshold window occurred within post-onset playback. The authored one-second phrase-note offset and rests give context for the opening, with the scoped listening receipt below. Candidate-window median/max adjacent sample differences were 0.000556/0.003844 versus 0.000792/0.005079 for other audible windows. The gap observations remain a capture-quality limitation.

The hold recorded 179 page-level requests including 103 media requests, 23 media cache hits, 13,978,311 total transferred bytes and 12,793,515 media bytes. The sample decode observer recorded 24 calls, 120,436,776 decoded bytes and 3,846.5 summed decode milliseconds; no OfflineAudioContext render calls. Sampled peak/retained JS heap was 55,474,356/34,678,736 bytes, sampled peak/retained browser RSS 1,254,473,728/1,249,607,680 bytes, observed browser-process CPU 3,000.72 s and renderer task time 657.81 s.

The raw receipt has zero probe errors, with 638,095,360 bytes available/expected at snapshot. The completed append stream was 638,704,640 bytes, compressed losslessly (verified decoded SHA-256 `d636f62ff636c66b79263ad4fb3ee1c954191955c8c78e570576230ddad4331b`). The original-gain `hold/generative-fm-aisatsana-01-cold-listening/index.json` indexes 75 discontinuity groups in 63 clips, an opening below-threshold group and three representative excerpts. The requested listener excerpts are the 7.75-second opening clip `context-0-001-below-threshold-window.wav`, 6.10-second maximum gap-window adjacent-difference clip `context-0-002-capture-discontinuity.wav`, and representative clips `context-0-066-representative-unflagged.wav` (8.23 seconds) and `context-0-067-representative-unflagged.wav` (12 seconds). On December 20 the owner listened to these exact four original-gain excerpts (`001`, `002`, `066` and `067`) and replied, “No issues or problems heard here.” This is a favorable listening disposition for those excerpts. The other candidate groups, full capture timestamp coverage and physical output route/device evidence remain open. #### Installed Android screens

The guarded dedicated four-core emulator, configured with 2 GiB AVD RAM and automatically increased to a 2,560 MB launch allocation, ran all four conditions on December 20–21 (23:56–00:00 UTC), using runner `400f67df`. The installed app was the source-bound Android 16 / API 36 debug artifact, WebView 133.0.6943.137, APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`, on the synthetic fixture. The original profile string states 2 GiB, matching the persistent AVD configuration. The retained native `emulator.log` records “Increasing RAM size to 2560MB”; the actual launch allocation was therefore 2,560 MB. Guest MemTotal was not separately sampled in this campaign. Connected shaping was configured and confirmed at 25 Mbps/40 ms. Both verified saved conditions recorded airplane mode on with Wi-Fi and mobile data off. The app reported the verified 3,656,505-byte Opus pack, matching the published encoded byte count, through Downloads. Each attempted condition produced actual output PCM and reached observed playback completion. All stop actions used the installed UI. The fixture was retired at campaign completion.

| Native condition | Observed readiness upper bound, ms | First output candidate bracket, ms | PCM after first signal, s | First packet after Play, ms | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 3032.125 | 4537.485–4588.417 | 5.581 | 979.127 | 0 |
| Connected Stop/Play | 2231.292 | 3788.156–3837.978 | 6.076 | 408.595 | 3 |
| Verified downloaded cold restart | 1568.893 | 3173.315–3219.304 | 5.585 | 376.029 | 5 |
| Verified downloaded Stop/Play | 1438.598 | 3026.750–3075.634 | 5.607 | 262.818 | 2 |

Each of the four requested attempts is included in the denominator; all have incomplete PCM capture because first packet follows Play, and three also record timestamp discontinuities. No incomplete packet bytes or stream errors were reported. The timing brackets are diagnostic candidate observations, with zero complete onset samples and null p50/p95 in each native receipt. Each waveform has zero clipped samples, maximum adjacent difference below 0.000092 and maximum observed amplitude below 0.000824 in the raw attenuated emulator output. Stop recreated the service WebView in both warm replays, so same-audio-context warm caching remains open. The connected player reports 25 browser media timing entries per attempt, with actual Java-intercepted request/encoded transfer, module load, decode, render and file-read counters unavailable. Both offline player attempts report zero public network resource entries. Native cached-media is unavailable under the current no-store interception policy.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 60307 / 132595 / 149609 | unavailable / 256997 / unavailable | 140 / 72 |
| Connected Stop/Play | 173691 / 173691 / 174473 | unavailable / 258910 / unavailable | 44 / 56 |
| Verified downloaded cold restart | 144986 / 148150 / 147906 | 92256 / 265244 / 255957 | 40 / 100 |
| Verified downloaded Stop/Play | 149583 / 149639 / 149685 | 254770 / 392925 / 391799 | 28 / 96 |

The per-condition `native/<condition>/` receipts retain the original packet timing, PCM and index. Original-gain signed-16-bit WAV listening excerpts and losslessly compressed original recordings include the separate connected/saved warm priming takes. Native PCM attenuation and incomplete coverage limit musical quality analysis. The initial readiness and first-signal diagnostic brackets miss the two-/one-second targets in the respective conditions, warranting investigation of service recreation and delivery startup while preserving the authored phrasing. #### Web startup reference and network screens

The complete modern 25 Mbps/30 ms reference ran 00:07–00:20 UTC December 21 with clean guarded runner `78869897`, the same proved application build and shared-host workload. Reference startup observations used 20 independent cold starts and 20 actual Stop/Play warm replays with five seconds requested after first detected output.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 1764.209 / 2418.283 | 563.5 / 1275.4 | 20/20 | 17/20 | 17/20 / 20/20 / 0/20 |
| Warm | 1216.572 / 10576.520 | 87.9 / 100.9 | 20/20 | 15/20 | 18/20 / 18/20 / 0/20 |

No onset was left-censored. The three incomplete cold and five incomplete warm captures retained 768/768 and 1,152/1,152 missing/overlapping frames respectively. There were no clipped samples or abrupt-change candidates. Cold 95th-percentile performance was inside the three-second goal, with three attempts missing two seconds. Every warm start missed one second despite substantially faster readiness. Two warm observations crossed the signal threshold at about 10.58 and 10.64 seconds, with the corresponding 23 sample-memory hits, no decode work and sub-100 ms readiness. The source assigns note attacks at +1 s with eighth-note offsets; at 102 BPM, 32 eighth notes make a 9.412-second phrase interval. The long observations are consistent with an initial quiet randomized phrase and an attack in a subsequent phrase. The exact random phrase schedule and audible disposition of those two observations remain unconfirmed.

The separate five-pair raw `repeat-variable/` campaign ran 00:20–00:23 UTC, preserving the original distribution and full raw waveform for both conditions. Cold p50/p95 was 1,805.821/2,334.958 ms, readiness p50/p95 594.1/1,210.3 ms. Warm p50/p95 was 1,224.077/1,248.355 ms, readiness p50/p95 96.5/104.5 ms. Each condition observed 5/5 signal and 4/5 complete captures, no probe errors; all five warm starts landed at the ordinary one-second-plus-authored-offset range, so the earlier two long observations did not recur. Each shared cold/warm context recording was verified losslessly against both excerpt indexes. Warm misses remain explicit.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activate, ms | 527.5 / 525.1 | 8.3 / 8.0 |
| Selected unique URLs / in-runtime memory hits | 23 / 0 | 23 / 23 |
| Page requests / media requests / cache hits | 176 / 103 / 23 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 13,975,861 / 12,793,510 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 24 / 120,436,776 / 3,201.3 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 22,209,280 / 19,091,880 | 22,615,008 / 20,424,260 |
| Peak / retained sampled browser RSS bytes | 1,119,784,960 / 1,080,336,384 | 1,095,651,328 / 1,080,258,560 |
| Observed browser CPU seconds | 31.78 | 12.57 |

Every reference cold receipt shows 46 selected station-audio request rows across 23 unique URLs (median 23 cache hits, 3,668,510 selected encoded CDP bytes transferred). Every warm receipt shows zero selected public audio requests, 23 runtime sample-memory hits and zero decode/render calls. The `cached/` media-cached fresh page, with a separate JS/audio context, measured 1,636.410 ms first threshold and 476 ms readiness, complete post-onset five-second capture. The selected station reported 23/23 selected HTTP cache hits, no selected media bytes transferred, no sample-memory hits and 24 decode calls. This demonstrates actual HTTP and same-runtime buffer reuse via different conditions.

| Screen | First signal, ms | Readiness, ms | Selected audio request rows / unique URLs / cache hits | Selected audio encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 6402.107 | 5240.4 | 46 / 23 / 0 | 7,336,884 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 14323.816 | 13148.9 | 38 / 23 / 0 | 6,663,732 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 61187.090 | 60004.9 | 32 / 23 / 0 | 5,074,864 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 9840.694 | 8615.8 | 46 / 23 / 23 | 3,668,487 | Complete |
| Normal prewarm, 1 Mbps / 150 ms | 49211.972 | 48054.2 | 46 / 23 / 23 | 3,668,470 | Complete |

All five screen conditions report zero probe errors. Each held condition intercepted one selected index request and released it on Play with `usedPrewarm=false`. The 25 Mbps held run still reports sample-payload work finishing during the Play preparation. Interception turns off HTTP cache, and the 46 request rows in that held run transfer approximately twice the ordinary selected encoded bytes. At held 5/1 Mbps one/three selected media requests remained unfinished. Both normal 5/1 screens reported actual prewarm and cache hits but exceeded startup goals while maintaining eight seconds of contiguous digital output. The observed delivery delay and duplicated requests support prioritizing shared preload/library coordination and slower-connection preparation; the stable authored timing and warm sample reuse should be preserved. The warm timing target remains a measured miss even with no sample work. Complete physical listening across all flagged groups, verified transducer continuity and the longer device/browser matrix remain open.

### At Sunrise — `generative-fm-at-sunrise`

The 25 Mbps/30 ms 30-minute cold hold at `generative-fm-at-sunrise/hold/` ran 22:43–23:13 UTC. The clean `2e2f329d` runner includes the reviewed raw recorder guard. The unoptimized application proof matches; concurrent workload included Agua Ravine reference and Splash browser hold at the start, the dedicated Sevenths emulator and subsequent reference/hold activity. First detected threshold was 2,484.950 ms; UI readiness was observed at 1,151.4 ms. The selected Opus preparation used index prewarm but no prior sample-payload prewarm, requested eight unique URLs in one batch, zero in-runtime sample-memory hits and preparation wait, 0.5 ms Tone start, 1,094.7 ms piece activation, 9.4 ms scheduling and 1,104.6 ms total preparation. The published rendered eight-note vibraphone group and source fallback remain documented above.

The actual 1,800.031-second wall hold retained 1,805.410 seconds of captured PCM, with the first contiguous post-onset interval of 52.431 seconds. Equal 9,472 missing/overlapping frames mean the signal capture is incomplete. There were 66 within-window 128/128 pairs, two 256/256 pairs, three 128-frame overlap-only and one 128-frame gap-only windows, plus four between-window coordinate discontinuities. Peak was 0.072305, maximum adjacent sample difference 0.006280, no clipped samples and no threshold-scale large-change candidates. All 37 fully below-threshold windows occurred before onset (35) or after Stop (two). Candidate-window median/max adjacent sample differences were 0.001673/0.005107, compared with 0.001822/0.006280 for other audible windows. No excess discontinuity-associated transient was detected by this screen; listening and capture diagnosis remain open.

The browser recorded 178 page requests (102 media), nine media cache hits, 15,277,471 transferred bytes (14,090,654 media bytes), nine decode calls totaling 40,219,368 decoded allocation bytes and 1,017.9 summed decode milliseconds; no OfflineAudioContext rendering. Peak/retained sampled JS heap was 48,468,352/41,675,412 bytes and peak/retained browser RSS 1,155,706,880/1,152,532,480 bytes. Observed browser CPU was 2,950.27 s and renderer task time 678.85 s.

The guarded recorder reported exactly 638,095,360 available/expected raw bytes at snapshot and zero probe errors. The finalized 638,740,480-byte append stream was compressed and verified at decoded SHA-256 `227c4426b9e3a027b0b3ab99dbdc5f31f459adf5a455d9e9bb207eba08f1cf41`. The `hold/generative-fm-at-sunrise-01-cold-listening/index.json` index retains 69 capture-discontinuity groups represented by 55 original-gain clips, one opening below-threshold group and three representative clips. Suggested listening excerpts include `context-0-001-below-threshold-window.wav` (8.40 seconds), `context-0-045-capture-discontinuity.wav` (6.10 seconds, maximum gap-window adjacent difference) and `context-0-058-representative-unflagged.wav` (12 seconds). The authored initial +1 s vibraphone attack gives context for the opening. On December 21 the owner listened to these exact three original-gain excerpts (`001`, `045` and `058`), together with three Day/Dream excerpts, and replied, “I don't hear any audible issues.” This is a favorable listening disposition for the named At Sunrise samples. Other candidate windows, complete frame coverage and physical output route/device evidence remain open. This single sample exceeds the two-second cold goal but is inside three seconds. #### Web startup reference and network screens

The modern 25 Mbps/30 ms reference ran December 21 from 01:38–01:50 UTC, using clean guarded runner `c5a3869a`, the same proved application build and shared host. There were 20 independent cold and 20 warm Stop/Play starts, with five seconds of requested active capture after first threshold.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 2305.231 / 2614.715 | 976.1 / 1289.4 | 20/20 | 18/20 | 0/20 / 20/20 / 0/20 |
| Warm | 1357.676 / 1366.376 | 90.2 / 102.6 | 20/20 | 15/20 | 20/20 / 20/20 / 0/20 |

All measurements observed first signal without left censoring. Cold p95 is inside the three-second goal, but all 20 cold observations missed two seconds and all warm missed one second. The warm median and narrow dispersion are consistent with the authored +1 s vibraphone attack followed by envelope and runtime/output timing. The incomplete attempts retain 1,920/1,920 cold and 2,816/2,816 warm missing/overlapping frames. No clipping or abrupt-change candidates were detected. The five-screen network observations below are additional independent attempts. The isolated shell driver ended with a syntax status after all named npm commands had reported success, because its scratch script was updated for the next campaign while the current shell was reading it. Each individual source receipt and completed distribution was present and verified.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 945.7 / 936.4 | 9.6 / 5.1 |
| Selected unique URLs / runtime memory hits | 8 / 0 | 8 / 8 |
| Page requests / media requests / cache hits | 175 / 102 / 5 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 15,883,538 / 14,699,292 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 9 / 40,219,368 / 995.4 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 22,105,644 / 20,545,936 | 22,745,572 / 18,674,872 |
| Peak / retained sampled browser RSS bytes | 1,033,490,432 / 994,746,368 | 1,010,163,712 / 994,979,840 |
| Observed browser CPU seconds | 32.11 | 12.99 |

Every cold receipt reported 22 selected sample request rows across eight unique Opus URLs; all audio rows addressed the published rendered vibraphone group. The median five cache hits and median 1,884,303 selected transferred bytes indicate repeated selected requests, while the runtime preparation records only eight unique URLs and no payload prewarm. Warm had zero selected public audio requests and eight memory hits. The separate media-cached fresh-page attempt captured a threshold at 1,631.037 ms, readiness 302.8 ms and complete five seconds of signal. It recorded nine HTTP cache hits in 11 selected rendered audio request rows, eight unique URLs, zero selected transfer, nine decode calls and zero runtime memory hits. This demonstrates new-context media reuse and the authored onset remains visible after faster readiness.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 2719.827 | 1422.9 | 8 / 8 / 0 | 1,275,955 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 5923.055 | 4596 | 8 / 8 / 0 | 1,275,902 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 27364.237 | 26027.3 | 8 / 8 / 0 | 1,275,831 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 6848.281 | 5512.7 | 22 / 8 / 11 | 1,275,720 | Complete |
| Normal prewarm, 1 Mbps / 150 ms | 28245.931 | 26918.2 | 22 / 8 / 11 | 1,275,750 | Complete |

All five screens completed their requested capture with zero probe errors, eight selected rendered sample URLs, nine decode calls and zero OfflineAudioContext renders. Each held run released one selected index request on Play and had `usedPrewarm=false`. Normal index-prewarm screens `usedPrewarm=true` had repeated selected requests, unlike the held-index screens. The individual constrained-screen timings suggest opportunistic prewarm overhead worth investigating; these single-attempt observations are measured screens rather than distributions. The eight distinct rendered-note preparation already prevents browser-time OfflineAudioContext rendering in the measured path. Preserve that rendered asset and authored vibraphone character, and consider shared repeated-request/preload coordination and native service recreation for optimization. The baseline explicitly leaves cold and warm onset target misses, complete 30-minute capture, further listening and physical-device acceptance open.

#### Installed Android screens

At Sunrise and Day/Dream were measured sequentially on the same guarded dedicated Android 16 / API 36 fixture, four CPU cores, WebView 133.0.6943.137, actual 2,560 MB launch allocation and guest MemTotal 2,531,832 KiB, configured AVD RAM 2G. Runner `e26c5ec7` and the proved unoptimized APK match above. The native session ran 00:58–01:05 UTC December 21 and the persistent AVD configuration SHA-256 was unchanged at `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295` before/after. The fixture-memory and lifecycle receipts are in `generative-fm-at-sunrise/native/`. The connected 25 Mbps/40 ms emulator shaping is recorded and both saved conditions report airplane mode on with Wi-Fi and mobile data off. Downloads verified the selected 2,403,937-byte Opus pack, corresponding to the published manifest payload.

| Native condition | Observed readiness upper bound, ms | First output candidate bracket, ms | PCM after first signal, s | First packet after Play, ms | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 5697.354 | 7348.369–7394.571 | 5.635 | 1236.203 | 0 |
| Connected Stop/Play | 1356.820 | 2987.849–3031.420 | 5.651 | 372.664 | 3 |
| Verified downloaded cold restart | 917.682 | 2540.600–2588.048 | 5.683 | 271.889 | 4 |
| Verified downloaded Stop/Play | 941.201 | 2528.347–2571.872 | 5.729 | 351.566 | 4 |

Each of the four requested attempts observed digital signal and has incomplete capture due to late first packet, with timestamp discontinuities in the three replay/saved captures. Each source receipt retains null complete-onset quantiles. Both warm Stop/Play attempts recreated the service WebView. No incomplete packet bytes, stream errors or clipped samples were reported; all peak levels were ≤0.001069 and largest adjacent difference ≤0.000092 in the attenuated emulated output. Connected each recorded ten browser resource entries; both saved attempts recorded zero. Native Java transfer/read/decode/render counts remain unavailable and native cached-media is unavailable under the present no-store delivery.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 75411 / 133000 / 151585 | unavailable / 160580 / unavailable | 76 / 20 |
| Connected Stop/Play | 171556 / 171556 / 159183 | unavailable / 161193 / unavailable | 40 / 4 |
| Verified downloaded cold restart | 144239 / 146379 / 147217 | 87945 / 170777 / 167197 | 36 / 92 |
| Verified downloaded Stop/Play | 146737 / 147125 / 147273 | 167110 / 227202 / 216899 | 32 / 104 |

Native timing brackets exceed corresponding two-/one-second onset goals despite verified prepared-note payloads. Native service recreation and connected startup warrant shared delivery/player work; the current rendered asset path avoids browser-time rendering in the measured web hold. All four original raw native PCM recordings, packet timestamps and original-gain clip indexes, plus the two warm priming recordings, are retained. Physical startup and complete listening remain open.

### Day/Dream — `generative-fm-day-dream`

The 25 Mbps/30 ms cold sustained hold at `generative-fm-day-dream/hold/` used clean guarded runner `4d02ecc1` and the source-bound application build. The host clock was UTC (+0000). The campaign began at 23:14:29.595 UTC on December 20 and ended around 23:44 UTC. The generator's authored local-time calculation shifts pitch down in proportion to time elapsed between noon and midnight, from about 29 to 29.7 semitones during this measured late-night window. Future before/after comparisons must establish comparable local time and timezone. The profile includes the concurrent Substrate reference campaign, Buttafingers browser hold, and At Sunrise receipt archiving activity.

Observed first digital threshold was 1,787.900 ms and readiness 613.4 ms. The selected Opus preparation used both index and sample-payload prewarm with 23 prewarmed payloads; 23 unique URLs in two batches (maximum 12), zero in-runtime sample-memory hits and zero preparation wait. Tone start took 0.5 ms, piece activation 557.1 ms, scheduling 1.5 ms and preparation total 559.1 ms. The initial randomized note delays are normalized to the earliest and each note source starts at +1 s, accounting for a possible authored opening interval after readiness.

Measured wall hold was 1,800.962 s; captured PCM windows contain 1,804.902 s, with the first contiguous post-onset interval reaching 5.126 s. There were 3,200 missing and 3,200 overlapping frames, including 23 paired within-window 128/128 cases, one 128-frame gap-only, one 128-frame overlap-only and two boundary transitions between reporting windows. The hold's signal capture remains incomplete. Peak was 0.058761 and maximum adjacent difference 0.001847 with zero clipped samples and large-change candidates. All 24 fully below-threshold windows were outside the active post-onset playback interval (22 before onset and two after Stop). Gap-window median/max adjacent differences were 0.000347/0.000847, versus 0.000436/0.001847 in other audible windows. This screen did not detect an excess transient at candidate locations.

There were 179 page requests including 103 media requests, 23 media cache hits, 13,978,151 total transferred bytes (12,791,884 media bytes), 24 decode calls totaling 120,436,776 decoded allocation bytes and 4,141.3 summed elapsed decode milliseconds, and zero OfflineAudioContext render calls. Sampled peak/retained JS heap was 47,502,308/46,948,176 bytes, peak/retained browser RSS 1,160,814,592/1,151,107,072 bytes, observed browser-process CPU 3,053.6 s and renderer task time 685.25 s.

The guarded recorder retained 638,310,400 expected/available bytes at snapshot with zero probe errors. Its final 638,991,360-byte stream was decoded losslessly from the compressed artifact, verified SHA-256 `82a78fd18cf9a43603ea472d8e4943b9b87b49a4b8eeceb05f875c01f0304b4b`. The `hold/generative-fm-day-dream-01-cold-listening/index.json` lists 25 capture-discontinuity groups, one opening quiet group and three representative passages. The combined opening and first coordinate-discontinuity excerpt `context-0-001-below-threshold-window+capture-discontinuity.wav` is 13.01 seconds, `context-0-003-capture-discontinuity.wav` (maximum gap-window adjacent difference) 6.10 seconds, and `context-0-027-representative-unflagged.wav` 12 seconds. On December 21 the owner listened to these exact three original-gain clips (`001`, `003` and `027`), together with three At Sunrise excerpts, and replied, “I don't hear any audible issues.” This supplies a favorable disposition for the named Day/Dream clips. Other candidate windows, complete frame coverage and physical output route/device evidence remain open. This single measured start met the cold two-second goal.

#### Web startup reference and network screens

The modern startup matrix at `reference/` measured 20 independent cold starts and 20 actual Stop/Play warm replays over 25 Mbps/30 ms, after the prior UTC late-night hold. The clean guarded runner `10b1273a` identifies the same unoptimized application build. The campaign began December 21 at 01:51:33.816 UTC and all normal, cache and held screens completed by 02:04 UTC. Each campaign profile records the UTC local launch clock. The generator's after-midnight pitch shift is approximately 27.7 to 27.4 semitones downward during this window; these time-dependent observations remain separately scoped from the previous 23:14–23:44 hold and the ~01:03 Android screens.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 1781.050 / 2073.135 | 567.5 / 905.0 | 20/20 | 13/20 | 18/20 / 20/20 / 0/20 |
| Warm | 1236.164 / 1246.433 | 89.1 / 98.2 | 20/20 | 13/20 | 20/20 / 20/20 / 0/20 |

All timing observations detected threshold without left censoring. There were zero clipped samples or abrupt-change candidates, with paired 1,280/1,280 cold and 1,664/1,664 warm missing/overlapping capture frames. Two cold starts miss the two-second target, while all 20 meet the three-second threshold. Every warm start misses one second. The +1-second note source scheduling provides context for the usual ~1.24-second warm threshold.

The separate `cached/` sequence's warm replay had a 9,526.698 ms first detected signal despite 92.8 ms observed readiness, 23 sample memory hits, 3.9 ms preparation, and complete five-second post-onset capture. This is an additional rare warm observation outside the 20-pair reference. The authored schedule normalizes initial note delays to zero before the earliest scheduled source attack. Without exact note/scheduler/RNG trace or original raw from this particular observation, the cause remains unexplained. The observed warm miss is retained explicitly. The independent five-pair raw reference repeat below investigates the variability.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 531.1 / 529.4 | 4.1 / 3.7 |
| Selected unique URLs / runtime memory hits | 23 / 0 | 23 / 23 |
| Page requests / media requests / cache hits | 176 / 103 / 23 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 13,973,836 / 12,791,602 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 24 / 120,436,776 / 3,235.3 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 21,796,036 / 19,755,560 | 22,462,180 / 19,991,548 |
| Peak / retained sampled browser RSS bytes | 1,118,945,280 / 1,075,896,320 | 1,086,705,664 / 1,077,530,624 |
| Observed browser CPU seconds | 32.73 | 12.42 |

Every reference cold receipt records 46 selected Opus audio rows across 23 unique URLs, median 23 HTTP cache hits and selected encoded CDP transfer median 3,668,382 bytes. Every warm receipt has zero selected public audio requests and 23 runtime memory hits. The fresh-page cache condition observed threshold at 1,621.523 ms/readiness 460.8 ms, with selected HTTP cache hits 23/23 and zero selected encoded media bytes transferred, but 24 real decode calls. It establishes first-signal and actual HTTP reuse; capture is incomplete with 2.079 contiguous seconds of a 5.074-second observed post-threshold interval.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 2948.265 | 1756.6 | 46 / 23 / 0 | 7,336,811 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 13523.770 | 12395.9 | 46 / 23 / 0 | 7,337,395 | Incomplete (6.715 contiguous seconds) |
| Intentionally held, 1 Mbps / 150 ms | 61598.719 | 60419.0 | 32 / 23 / 0 | 5,075,024 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 9481.924 | 8312.6 | 46 / 23 / 23 | 3,668,528 | Complete |
| Normal prewarm, 1 Mbps / 150 ms | 50141.792 | 48975.2 | 46 / 23 / 23 | 3,668,276 | Complete |

All five screens had no probe errors and retained raw PCM. Each held run released one selected index request on Play and reported index prewarm false; HTTP cache is disabled by routing. Held 25/5 transferred about twice the ordinary selected encoded media, and three selected audio requests remained unfinished in held 1 Mbps capture. Both normal 5/1 prewarmed starts report 23 hits and one transfer per unique selected URL, but actual startup misses remain significant under constrained connections. Shared-source preparation and duplicate request coordination merit investigation while retaining the time-dependent musical behavior. The rare warm delay remains open despite a targeted repeat.

The independent `repeat-clock/` five-pair real-media campaign ran December 21 from 05:28:54–05:30:57 UTC, clean runner `05077ade`, with process-local `TZ=America/St_Johns` in the Chromium measurement and its clock-verification children only. The same headless Chromium 148 configuration verified local time 01:58:54 at start and 02:00:57 at end (GMT−03:30, offset 210 minutes), retained in `clock-before.json` and `clock-after.json`. The original rare cached-sequence warm receipt came from a campaign started at 01:59:38 UTC on the UTC-local host. This repeat brackets that local pitch-clock neighborhood and keeps the absolute UTC recording clock and original reference unchanged. No system or fixture clocks were altered. The station's generator computes pitch continuously from local hour/minute/second; elapsed time and randomized schedule still vary independently between attempts.

Cold first-signal p50/p95 was 1,736.345/1,876.978 ms, readiness p50/p95 537.9/680.5 ms, with 5/5 starts within two seconds. Warm first-signal p50/p95 was 1,224.862/1,238.853 ms, readiness 80.2/91.6 ms, with 0/5 starts within one second. Both have 5/5 signal observations and 4/5 complete captures. The 9.527-second rare warm observation did not recur. Each of the five shared-context Float32 recordings was losslessly compressed and verified against the original SHA-256 in both cold and warm original-gain excerpt indexes. This supports the ordinary roughly 1.2-second warm onset under comparable time-of-day, while the original unexpected delay and its cause remain unresolved.

#### Installed Android screens

The four Dec 21 native screens match At Sunrise's guarded fixture session, launch RAM, guest MemTotal, runner and APK provenance above. Each condition retains a separate measurement under `generative-fm-day-dream/native/`. A guarded in-campaign clock read at host 01:03:41 UTC recorded guest `Etc/UTC` and local time 01:03:40+0000 (`guest-clock-observation.txt`), so the after-midnight generator pitch schedule differs from the web hold's late-night condition. Use a matched time-of-day condition when comparing later candidates. The connected profile uses confirmed configured emulator 25 Mbps/40 ms shaping. Verified Downloads pack bytes were 3,656,505 for the selected Opus station; both saved conditions observed airplane mode, Wi-Fi off and mobile data off.

| Native condition | Observed readiness upper bound, ms | First output candidate bracket, ms | PCM after first signal, s | First packet after Play, ms | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 9899.855 | 11451.593–11499.615 | 6.197 | 539.148 | 4 |
| Connected Stop/Play | 2477.106 | 4032.756–4075.821 | 5.794 | 424.163 | 2 |
| Verified downloaded cold restart | 1589.197 | 3136.094–3182.271 | 5.649 | 384.406 | 6 |
| Verified downloaded Stop/Play | 1515.981 | 3072.859–3119.200 | 5.641 | 260.400 | 3 |

Each requested attempt observed actual PCM, with incomplete capture due to late first packet and timestamp discontinuities, null complete-onset quantiles in the original receipts and zero incomplete packet bytes, stream errors or clipped samples. Raw emulator peak was ≤0.000763 and largest adjacent difference ≤0.000092. Both warm paths recreated the service WebView after Stop. Connected runs each observed 25 browser media resource entries, saved runs zero. Actual Java transfer, local-read and decode/render counters remain unavailable. Native cached-media remains unavailable under the no-store interception.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 79473 / 150685 / 168512 | unavailable / 253298 / unavailable | 76 / 28 |
| Connected Stop/Play | 167965 / 167965 / 168755 | unavailable / 256025 / unavailable | 44 / 44 |
| Verified downloaded cold restart | 144443 / 147442 / 148133 | 90585 / 263363 / 263875 | 36 / 104 |
| Verified downloaded Stop/Play | 146773 / 147246 / 147311 | 264150 / 390150 / 389176 | 32 / 100 |

The native connected cold readiness was nearly ten seconds and all four diagnostic onset brackets miss corresponding two-/one-second targets. Verified saved playback began sooner in these limited observations, with same-context warm caching still unestablished. The original-gain emulator clip indexes and packet receipts retain all four measured captures and both priming observations. Further connected startup, service reuse, full captured coverage and physical listening remain open.

### Eno Machine — `generative-fm-eno-machine`

The 25 Mbps/30 ms cold hold at `generative-fm-eno-machine/hold/` ran December 21 from 00:24–00:54 UTC using the clean `6330762a` guarded runner and the unoptimized application build. The profile permits 90 seconds for the first threshold after readiness to cover the authored independent note repetitions. Each note's interval is randomized from 20–60 s, its initial repetition delay from 0–40 s, and the attack is scheduled at +1 s. The shared host included other cohort holds, native recovery and reference activity as recorded in the original campaign profile.

The first threshold crossing was 4,008.482 ms and readiness 2,364.2 ms. The selected Opus preparation used index prewarm without sample-payload prewarm, 23 unique URLs in two batches (maximum 12), zero in-runtime memory hits and preparation wait, Tone start 0.4 ms, piece activation 2,307.5 ms, schedule 2.4 ms and measured preparation total 2,310.3 ms. The observed onset is compatible with the authored note delay after preparation. The measured cold single-attempt timing misses both goals; exact chosen random schedule and opening listening remain pending.

The observed wall hold was 1,800.412 s, captured window PCM 1,806.425 s, first contiguous post-onset interval 54.840 s. The equal 13,312 missing and overlapping frames include 98 within-window 128/128 cases, two 256/256 cases, one 128-frame overlap-only, one 128-frame gap-only and two boundary discontinuities. Strict capture remains incomplete. Peak was 0.067136 and maximum adjacent difference 0.004962, with no clipped samples or threshold-scale abrupt-change candidates. Forty-two fully quiet windows preceded the first detected threshold, two followed Stop, and none occurred in active post-onset playback. Candidate-window median/max adjacent differences were 0.000435/0.004454, versus 0.000552/0.004962 for other audible windows. The sustained known-PCM control supports a measurement-coordinate limitation hypothesis for paired candidates.

The page recorded 208 requests (132 media), 23 media cache hits, 17,647,013 transferred bytes (16,459,590 media bytes), 24 decode calls, 120,436,776 decoded allocation bytes, 2,961.8 summed decode milliseconds and zero OfflineAudioContext renders. Sampled peak/retained JS heap was 46,193,500/28,797,820 bytes and sampled peak/retained browser RSS 1,225,060,352/1,206,198,272 bytes. Observed browser CPU was 2,935.09 s; renderer task time was 683.44 s.

The guarded raw receipt reports exactly 638,955,520 available and expected bytes, with zero probe errors. The finalized stream contained 639,600,640 bytes, archived losslessly at verified decoded SHA-256 `44af3d8299ef24ba065ce79a3375bbfec3f9f63bdf3a493902636778d08e1d53`. Original-gain `hold/generative-fm-eno-machine-01-cold-listening/index.json` lists 94 discontinuity groups in 68 clips, one opening quiet group and three representative clips. Suggested listening covers `context-0-001-below-threshold-window.wav` (9.99 seconds), `context-0-025-capture-discontinuity.wav` (6.10 seconds, maximum gap-window adjacent difference) and `context-0-071-representative-unflagged.wav` (12 seconds). On December 21 the owner listened to the three named Eno Machine excerpts (`001`, `025` and `071`) together with Expand/Collapse selections and replied, “No audible defects heard.” This is a favorable listening disposition for the three Eno Machine clips. Other indexed candidates, complete coordinate coverage and physical route/device evidence remain open. #### Web startup reference and network screens

The 25 Mbps/30 ms reference ran December 21 from 03:54–04:10 UTC with clean guarded runner `f940db99` and the same proved application build. The onset observer allowed 90 seconds after readiness for authored random openings. It measured 20 independent cold starts and 20 warm Stop/Play replays with five seconds of requested post-threshold capture.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 5043.131 / 7333.325 | 2095.9 / 2207.2 | 20/20 | 14/20 | 0/20 / 0/20 / 0/20 |
| Warm | 3036.923 / 7712.403 | 90.2 / 99.5 | 20/20 | 14/20 | 3/20 / 9/20 / 0/20 |

Cold misses both onset targets in every attempt and warm misses the one-second target in every attempt. The source's individual 0–40 s randomized initial delays and +1 s attack scheduling are consistent with substantial variability despite measured ready-state speed and warm sample-memory reuse. The exact per-take note schedule is unrecorded, so the observed timing misses remain explicit. The cold and warm incomplete attempts retain paired 2,432/2,432 and 2,560/2,560 missing/overlapping frames respectively. All attempts observed threshold without censoring, and no clipping or abrupt-change threshold candidates were reported.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 2068.4 / 2065.8 | 4.5 / 3.7 |
| Selected unique URLs / runtime memory hits | 23 / 0 | 23 / 23 |
| Page requests / media requests / cache hits | 205 / 132 / 20 | 1 / 1 / 1 |
| Page transfer bytes / media bytes | 18,161,581 / 16,977,339 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 24 / 120,436,776 / 2784.4 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 21,856,944 / 18,732,676 | 22,477,944 / 19,545,592 |
| Peak / retained sampled browser RSS bytes | 1,128,628,224 / 1,090,555,904 | 1,104,035,840 / 1,095,274,496 |
| Observed browser CPU seconds | 37.75 | 14.85 |

Every cold reference receipt shows 52 selected sample-audio request rows from 23 unique source piano Opus URLs, median 20 HTTP cache hits and 4,186,060 selected encoded CDP bytes. Index prewarm was recorded but payload prewarm was incomplete at Play. A median 2.07 s activation was spent despite the public encoded pack being comparatively small. In every warm attempt, zero selected audio requests, 23 in-runtime memory hits, zero decode/render calls and near-zero preparation time establish real sample-buffer reuse. The distinct cached-media fresh page measured first threshold 1,890.193 ms and readiness 465.2 ms with complete five-second capture. It recorded 26 selected audio rows, 23 unique, 24 cache hits and zero selected encoded media transfer bytes, no runtime memory hits and 24 decode calls. The extra cold/warm/cache sequence provides additional observations of the authored timing variation.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 5282.215 | 2741.0 | 23 / 23 / 0 | 3,668,319 | Incomplete (3.828 contiguous s) |
| Intentionally held, 5 Mbps / 75 ms | 14646.971 | 12089.0 | 23 / 23 / 0 | 3,668,397 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 63470.249 | 60021.1 | 23 / 23 / 0 | 3,668,272 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 14168.558 | 12069.3 | 52 / 23 / 26 | 3,668,448 | Incomplete (0.954 contiguous s) |
| Normal prewarm, 1 Mbps / 150 ms | 66551.328 | 58983.8 | 52 / 23 / 26 | 3,668,442 | Complete |

All screen observations have zero probe errors, 24 actual decode calls and zero OfflineAudioContext renders. Every held index screen intercepted one real selected request released by Play, with index/payload prewarm false. All normal screens recorded index prewarm true and no payload prewarm, repeated selected URL requests at 52 rows compared with 23 in held-index screens. Both normal and deliberately held conditions miss startup goals under constrained connections, with varying authored delay after readiness. Prioritize shared repeated-request and prewarm coordination while preserving the randomized note timing. The precise distinction between intended tonal gaps and any unconfirmed startup scheduling issue rests on targeted generated-note and output comparisons. Physical listening and complete capture remain open.

#### Installed Android screens

Eno Machine and Lemniscate ran in one guarded default AVD session 02:37–02:44 UTC December 21, with clean runner `c20072ed` and the same source-bound API 36 / Android 16 / WebView 133 artifact as above. Configured AVD RAM 2G, actual launch 2,560 MB and guest MemTotal 2,531,832 KiB were captured before app mutation. The unchanged persistent configuration SHA matches the recorded At Sunrise/Day Dream fixture session. Both connected paths use configured 25 Mbps/40 ms emulator shaping. The verified 3,656,505-byte Opus Eno pack was obtained through Downloads for both saved conditions, airplane mode on with Wi-Fi and data off.

| Native condition | Observed readiness upper bound, ms | First output candidate bracket, ms | PCM after first signal, s | First packet after Play, ms | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 9473.791 | 11735.833–11790.321 | 5.892 | 922.173 | 0 |
| Connected Stop/Play | unavailable (prime failed) | unavailable | unavailable | unavailable | unavailable |
| Verified downloaded cold restart | 1604.245 | 5182.262–5228.967 | 5.670 | 358.894 | 7 |
| Verified downloaded Stop/Play | 1564.578 | 3073.350–3122.099 | 5.673 | 389.687 | 3 |

Connected warm was unavailable because the separate warm-priming attempt reported “Player did not report ready and non-silent output.” The prime has readiness 3,279.933 ms and an early threshold-level PCM candidate 677.290–705.971 ms (amplitude peak 0.000122), preceding observed station readiness, with no non-silent station WebView probe and incomplete capture. The actual connected replay did not proceed. The tiny early candidate is insufficient as station-signal evidence. Retain the failure as one requested warm attempt, with the bounded retry documented in the targeted native output diagnostics and priming-path diagnosis still open.

The other three attempted conditions observed actual PCM with no stream errors, incomplete packet bytes or clipped samples, peak ≤0.000763 and maximum adjacent difference ≤0.000092. All three had incomplete initial coverage and both saved captures also recorded timestamp discontinuities. Native complete onset distributions are null, with diagnostic brackets preserved. The downloaded warm replay recreated the service WebView. Connected cold reports 25 public browser resource entries; both saved paths report zero. Actual Java request transfer/read/decode/render counters remain unavailable. Native cached-media is unavailable under the present no-store policy.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 75336 / 149161 / 151224 | unavailable / 249021 / unavailable | 116 / 28 |
| Connected warm prime (failed) | 81377 / 155248 / 167275 | unavailable / 249705 / unavailable | 80 / 80 |
| Verified downloaded cold restart | 145938 / 151579 / 150569 | 91102 / 265766 / 255190 | 36 / 108 |
| Verified downloaded Stop/Play | 150414 / 150616 / 150622 | 253522 / 402472 / 261749 | 44 / 104 |

The four requested-condition receipts and original-gain raw/packet logs include the separate diagnostic failed connected prime and saved warm prime. Startup and replay observations miss the approved target times. Authored random note timing, native service recreation and connected startup all need follow-up while preserving the generated music. No user device state was changed; the synthetic fixture was stopped after both stations.

### Lemniscate — `generative-fm-lemniscate`

The guarded 25 Mbps/30 ms cold hold at `generative-fm-lemniscate/hold/` ran December 21 from 01:06–01:37 UTC, with the clean `c9161b0f` runner and proved unoptimized application. The 90-second threshold observation covers the authored independent note timings, with random 30–80-second repeats and initial delay equal to the interval minus 30 seconds. An attack occurs at +1 s when its LFO-derived probability admits it. The profile includes Timbral Oscillations and No Refrain browser holds followed by serial reference/native activity.

The first detected threshold was 3,731.628 ms and readiness 2,160.5 ms. The selected Opus station used index prewarm, no sample-payload prewarm, 23 unique URLs in two batches (maximum 12), zero runtime memory hits and preparation wait, Tone start 0.2 ms, piece activation 2,100.1 ms, scheduling 27 ms, total 2,127.3 ms. The single measured cold onset exceeds the two-/three-second goals, with possible authored delay after readiness. The randomized opening distribution remains to be measured.

The observed hold reached 1,800.606 seconds; the capture windows contain 1,806.222 seconds of PCM and the first contiguous post-onset interval is 26.849 seconds. The equal 7,552 missing and overlapping frames include 56 within-window paired 128/128 cases, one paired 256/256 case, one 128-frame overlap-only case and one boundary mismatch. Strict capture coverage remains incomplete. Peak was 0.061840, maximum adjacent sample difference 0.013989, no clipped samples or large-change candidates. All 40 fully below-threshold windows are outside the active after-onset interval (38 before, two after Stop). Candidate-window median/max adjacent differences were 0.000553/0.003869, versus 0.000549/0.013989 for ordinary audible windows. Paired timestamp anomalies remain consistent with the sustained known-PCM calibration limitation, with further listening and unpaired candidate diagnosis pending.

Resource evidence includes 208 page requests (132 media), 23 media cache hits, 17,646,047 total transferred bytes (16,461,208 media), 24 decode calls with 120,436,776 decoded allocation bytes and 2,559.8 summed decode ms, and no OfflineAudioContext render calls. Sampled peak/retained JS heap was 51,656,224/36,657,960 bytes, sampled peak/retained browser RSS 1,225,093,120/1,197,666,304 bytes, observed browser CPU 2,963.62 s and renderer task time 661.86 s.

The guarded receipt reports 638,955,520 exact expected/available bytes and zero probe errors. The final raw stream contained 639,779,840 bytes, compressed losslessly at verified decoded SHA-256 `33f577a75d1e9dad7e5c3fbf475209fbe5c8f900511f6b82c139e5507cdf6e34`. The original-gain `hold/generative-fm-lemniscate-01-cold-listening/index.json` lists 56 coordinate-discontinuity groups in 47 clips including one combined opening/coordinate clip, a single opening quiet group and three representative unflagged passages. Shortlisted owner listening covers `context-0-001-below-threshold-window+capture-discontinuity.wav` (9.66 seconds), `context-0-018-capture-discontinuity.wav` (6.10 seconds maximum gap-window adjacent difference), and `context-0-049-representative-unflagged.wav` (12 seconds). On December 21 the owner listened to the three named original-gain clips (`001`, `018` and `049`) through their Dell laptop speakers and replied, “No audible issues heard.” This provides a favorable disposition for those three samples. Further candidate listening and physical device acceptance remain pending.

#### Web startup reference and network screens

The 25 Mbps/30 ms reference at `reference/` ran December 21 from 04:11–04:27 UTC, using clean guarded runner `97194dc8` and the same proved application build. The startup observer allowed 90 seconds after readiness for the authored independent note timings/probabilities. The campaign measured 20 independent cold and 20 warm Stop/Play starts with five seconds intended capture after first threshold.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | --- |
| Cold | 4959.449 / 12458.085 | 2007.3 / 2238.2 | 20/20 | 17/20 | 0/20 / 0/20 / 0/20 |
| Warm | 3117.871 / 8677.740 | 89.0 / 99.0 | 20/20 | 16/20 | 4/20 / 8/20 / 0/20 |

Every attempt observed actual threshold without left censoring. All cold starts missed both onset targets and all warm starts missed one second. The generator uses independent 30–80-second note repetitions, 0–50-second first delays, LFO-derived attack filtering and +1-second attack scheduling, supplying a plausible explanation for variation despite warm median readiness under 100 ms. The exact random schedule per take remains untraced. All startup misses remain explicit. Incomplete cold and warm short captures preserve 1,920/1,920 and 3,712/3,712 missing/overlapping frames respectively; no clipped samples or abrupt-change threshold candidates.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 1977.5 / 1959.3 | 11.6 / 4.2 |
| Selected unique URLs / runtime memory hits | 23 / 0 | 23 / 23 |
| Page requests / media requests / cache hits | 205 / 132 / 20 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 18,153,735 / 16,971,732 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 24 / 120,436,776 / 2756.7 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 22,198,656 / 18,959,512 | 22,891,788 / 19,370,564 |
| Peak / retained sampled browser RSS bytes | 1,128,144,896 / 1,095,458,816 | 1,106,481,152 / 1,094,385,664 |
| Observed browser CPU seconds | 38.55 | 17.85 |

Every cold reference receipt records 52 selected source-piano audio rows from 23 unique Opus URLs, median 20 cache hits and 4,178,758 selected encoded CDP bytes. Index prewarm true with payload prewarm false matches the observed ~1.96 s activation. Every warm request had zero selected public audio network requests, 23 in-runtime memory hits and no decode/render calls.

The fresh-page cached-media attempt observed threshold at 9,803.860 ms and readiness 490.3 ms, with complete five-second capture, 24 decode calls and no runtime memory hits. CDP selected audio events show 21 request rows for 18 unique URLs, 16 cache hits and zero selected encoded transfer bytes, while runtime preparation requests all 23 unique URLs. This is partial HTTP cache request evidence with no selected transfer and real decoding. The substantial startup interval even after early readiness is consistent with authored probability-dependent openings, and remains a timing miss. The separate cached sequence's ordinary warm signal was 2,449.966 ms after readiness 106.2 ms and was incomplete capture.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 6929.343 | 1878.5 | 23 / 23 / 0 | 3,668,538 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 13702.865 | 12350.5 | 23 / 23 / 0 | 3,668,386 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 63240.349 | 60380.2 | 23 / 23 / 0 | 3,668,441 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 18816.878 | 11931.5 | 52 / 23 / 26 | 3,668,311 | Complete |
| Normal prewarm, 1 Mbps / 150 ms | 63564.815 | 59123.8 | 52 / 23 / 26 | 3,668,600 | Complete |

All five screens had complete requested eight-second capture, no probe errors, 24 decode calls and zero OfflineAudioContext renders. Each held case released one selected index request through actual Play, index/payload prewarm false. Normal 5/1 screens show repeated selected URL rows but actual encoded transfer close to a single payload. Startup misses remain substantial under constrained connection conditions. Further sample delivery/preload coordination, native service retention and authored sequence-preserving onset comparisons merit consideration. Full silence/quiet classification, strict sustained capture and physical-device listening remain open.

#### Installed Android screens

Lemniscate used the same guarded fixture, runner/build and 2,560 MB launch / 2,531,832 KiB guest preflight as Eno Machine above, with independent condition receipts and a fresh app-data clear on the synthetic fixture for its connected cold. Connected shaping was configured 25 Mbps/40 ms. Downloads verified the distinct Lemniscate pack of 3,656,505 bytes, and both saved conditions confirmed airplane mode on, Wi-Fi and mobile data off.

| Native condition | Observed readiness upper bound, ms | First output candidate bracket, ms | PCM after first signal, s | First packet after Play, ms | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 8699.331 | 12028.407–12073.516 | 5.610 | 686.470 | 4 |
| Connected Stop/Play | 2434.533 | 4309.574–4352.402 | 5.602 | 354.790 | 2 |
| Verified downloaded cold restart | 1642.660 | 7831.445–7876.197 | 5.627 | 395.488 | 5 |
| Verified downloaded Stop/Play | 1483.442 | 8782.477–8826.788 | 5.764 | 270.198 | 2 |

Actual output was observed in all four attempts, each incomplete due to late first packet and packet timestamp discontinuities. No incomplete packet bytes, stream errors or clipped samples were observed. Source raw emulator peak was ≤0.000855 and largest adjacent sample difference ≤0.000153. Both warm replays report service WebView recreation, and startup quantiles remain null for these incomplete trials. Each connected condition yielded 25 observed browser resource entries and both saved conditions zero. Native Java transfer/read/decode/render counters remain unavailable, as does native cached-media under the current no-store interception.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 81041 / 155669 / 175013 | unavailable / 250253 / unavailable | 104 / 24 |
| Connected Stop/Play | 174228 / 174228 / 171662 | unavailable / 260748 / unavailable | 44 / 52 |
| Verified downloaded cold restart | 145430 / 149760 / 150440 | 90981 / 259944 / 260716 | 44 / 104 |
| Verified downloaded Stop/Play | 149462 / 150022 / 149894 | 255141 / 399452 / 398647 | 36 / 96 |

All four onset brackets exceed the respective startup target. The saved observations with readiness ~1.5–1.6 s but later signal ~7.8–8.8 s are compatible with the authored probability-driven note timing, without an exact generator trace and listener disposition. The connected preparation delay and service WebView recreation remain measurable player-delivery issues. The raw native PCM and sidecar timestamps retain all four conditions and both priming observations. The exact synthetic fixture was stopped and its persistent configuration hash was unchanged. The native startup distribution, further device screens and human physical playback acceptance remain open.

### Observable Streams — `observable-streams-probe`

The cold 25 Mbps/30 ms 30-minute guarded hold at `observable-streams-probe/hold/` ran December 21 from 02:05–02:36 UTC, with clean runner `c7234eee`, the proved unoptimized application and overlapping Buttafingers native/Transmission browser and later serial QA activity. The first threshold was 3,837.171 ms and UI readiness 2,137.6 ms. Selected Opus preparation used index and sample-payload prewarm (24 payloads), 30 unique URLs in three request batches (maximum 12), no in-runtime memory hits and zero preparation wait. Tone start was 0.3 ms, piece activation 2,077.3 ms, scheduling 6.8 ms and total preparation 2,084.4 ms. This single cold observation misses both two- and three-second startup goals, with possible authored opening time after preparation.

The observed wall hold was 1,800.152 s, capture windows contained 1,805.917 s of PCM and first contiguous post-onset interval reached 16.949 s. Equal 11,264 missing/overlapping frames made strict capture incomplete. There were 85 within-window paired 128/128 cases, three 128-frame overlap-only windows and three between-window boundary mismatches. Peak was 0.055829 and maximum adjacent sample difference 0.003737 with no clipped samples or threshold-scale abrupt transitions. The 64 fully below-threshold windows included 39 before onset, seven following Stop and 18 during the initial 0.085–3.133 seconds following the first threshold. Those 18 windows had peak values around 0.000072–0.0000998, close to the 0.0001 threshold. No fully below-threshold window occurred later in the sustained hold. The authored cor anglais and observable piano/violin pathway permit variable opening note timing; listening is required for these near-threshold opening windows. Candidate-window median/max adjacent differences were 0.000444/0.001874 compared with 0.000451/0.003737 for other audible windows. The measured paired timestamp anomalies are consistent with the known-PCM coordinate limitation; full capture coverage remains open.

The measured browser session shows 186 page requests including 110 media requests, 24 media cache hits, 15,016,622 total bytes and 13,832,377 media bytes transferred. Specifically, 54 selected audio request rows correspond to 30 unique published rendered URLs, comprising 16 piano, eight violin and six cor anglais notes, all accessing the rendered groups, 24 cache hits and 6,370,717 selected encoded CDP bytes transferred. The browser recorded 31 decode calls, 192,029,752 decoded allocation bytes and 4,387.2 summed decode milliseconds, and no OfflineAudioContext render calls. This establishes the existing rendered path's actual use in the measured playback. Sampled peak/retained JS heap was 52,194,164/27,586,968 bytes; peak/retained browser RSS 1,271,349,248/1,263,390,720 bytes; observed browser CPU 2,935.86 s and renderer task time 645.76 s.

The guarded recorder had zero probe errors and exactly 638,668,800 bytes available and expected at snapshot. The finalized 639,313,920-byte append stream was compressed losslessly, verified decoded SHA-256 `1eacff4edf60825b3ce5376ea7719f0126a9e2f9cd0edde8adbeaa4af75df691`. Original-gain `hold/observable-streams-probe-01-cold-listening/index.json` lists 80 coordinate-discontinuity groups in 62 clips, eight below-threshold groups within a single opening excerpt, and three representative clips. Suggested listening is `context-0-001-below-threshold-window.wav` (13.07 seconds, opening and all 18 post-onset near-threshold candidates), `context-0-025-capture-discontinuity.wav` (7.22 seconds, maximum gap-window adjacent change) and `context-0-065-representative-unflagged.wav` (12 seconds). On December 21 the owner listened to these exact three original-gain excerpts (`001`, `025` and `065`) through their Dell laptop speakers, together with four Peace clips, and replied, “No audible problems heard.” The favorable listening disposition covers the named opening near-threshold and representative/gap samples. Other candidate scopes and strict complete frame coverage remain open. Both installed paths are recorded below; physical-device acceptance remains open.

#### Web startup reference and network screens

The 25 Mbps/30 ms source-bound reference ran December 21 from 04:28–04:43 UTC, clean guarded runner `fb233563` and the proved unoptimized application. Each of the 20 fresh cold and 20 actual in-session Stop/Play warm attempts requested five seconds of post-onset capture.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 3699.256 / 5046.186 | 2076.5 / 3401.9 | 20/20 | 17/20 | 0/20 / 0/20 / 0/20 |
| Warm | 1765.076 / 2305.530 | 90 / 122 | 20/20 | 16/20 | 16/20 / 19/20 / 0/20 |

Every attempted start reached digital threshold without left censoring. Each cold onset misses both two-/three-second timing targets, and every warm onset misses one second, with a single warm observation exceeding three seconds. Paired missing/overlap totals are 1,664/1,664 cold and 3,712/3,712 warm; no clipping or abrupt-change candidates. The authored +1-second cor anglais and observable note attacks and randomized pipeline give context to variation between readiness and signal. Exact per-take scheduling remains untraced.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 2045.2 / 2037.6 | 8.4 / 4.5 |
| Selected unique URLs / runtime memory hits | 30 / 0 | 30 / 30 |
| Page requests / media requests / cache hits | 183 / 110 / 24 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 15,014,685 / 13,832,464 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 31 / 192,029,752 / 6070.9 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 22,261,336 / 19,794,032 | 22,869,072 / 20,459,492 |
| Peak / retained sampled browser RSS bytes | 1,187,364,864 / 1,154,121,728 | 1,165,635,584 / 1,149,456,384 |
| Observed browser CPU seconds | 38.35 | 14.14 |

Every cold reference receipt records 54 selected audio rows across 30 unique rendered sample URLs (all rows use the piece's rendered instrument groups), median 24 cache hits, median 6,370,508 selected encoded CDP bytes. The runtime receipt reports 24 prewarmed payloads and no memory hits in each median cold request. The warm measurements report 30 runtime memory URL hits and no selected media requests, transfer or further decode/render calls. A separate fresh-page cached-media attempt observed threshold 2,515.572 ms and readiness 1,125.1 ms with full five-second capture, 31 decode calls, no runtime memory hits and zero selected encoded CDP transfer. CDP records 24 selected rendered rows/unique URLs, all cache hits, while runtime requests 30 unique. This demonstrates cache reuse at both condition boundaries, with the fresh-page CDP record covering part of the requested set.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 5784.360 | 4480.3 | 54 / 30 / 0 | 11,700,297 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 25765.452 | 21838.6 | 54 / 30 / 0 | 11,700,423 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 105419.462 | 103763.5 | 42 / 30 / 0 | 8,525,436 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 18422.198 | 17100.9 | 54 / 30 / 24 | 6,370,714 | Complete |
| Normal prewarm, 1 Mbps / 150 ms | 88520.376 | 87213.7 | 54 / 30 / 24 | 6,370,580 | Complete |

Each held path released its one selected real index request on Play, with index/payload prewarm false. All screens requested 30 unique rendered samples, decoded 31 calls and completed eight seconds of actual digital capture with no probe errors and zero OfflineAudioContext work. Held 25/5 encoded transfer was about 11.7 MB compared with 6.37 MB ordinary prewarm, where HTTP cache shared the repeated sample requests. Held 1 Mbps selected requests included one unfinished row. Both 1 Mbps screens illustrate lengthy startup despite the stable observed post-onset capture. The measured high decoded allocation plus repeated requests support shared sample transfer/preparation and memory work as priorities, while actual rendered asset use and musical composition should be preserved. Further Android output, full waveform coverage and physical acceptance remain outstanding. Retention of the already-published rendered group is supported by the observed zero browser-time render calls; higher encoded payload and decode allocation warrant shared delivery/caching investigation without changing the musical character.

#### Installed Android screens

Observable Streams, Peace and Trees used one guarded API 36 / Android 16 synthetic fixture session from approximately 05:17–05:28 UTC December 21, clean runner `05077ade`, the proved unoptimized APK and WebView 133.0.6943.137. Configured AVD RAM was 2G, actual launch 2,560 MB, and measured guest MemTotal 2,531,832 KiB with four cores. The connected screens configured 25 Mbps/40 ms. Verified saved screens had airplane mode on with Wi-Fi and mobile data off. The lifecycle, proof and memory receipts are in `observable-streams-probe/native/`, and all conditions retain separate run and attempt JSON. The saved Opus pack verified 11,237,510 payload bytes, matching the published manifest.

| Native condition | Readiness upper bound, ms | WebView probe first threshold, ms | Emulator PCM first threshold candidate, ms | PCM after threshold, s | First packet after Play, ms / timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 13625.267 | 15680.429 | Unobserved | Unavailable | 930.446 / 0 |
| Connected Stop/Play | 3046.107 | 5507.532 | Unobserved | Unavailable | 467.834 / 2 |
| Verified downloaded cold restart | 2267.812 | 7824.135 | 12818.889–12871.461 | 0.548 | 385.883 / 5 |
| Verified downloaded Stop/Play | 2134.475 | 4081.179 | 4338.351–4386.533 | 5.608 | 284.850 / 2 |

Both connected observations reached ready and observed WebView probe threshold, but their entire emulator captures peaked at only 0.00006104, below the fixed 0.0001 threshold, so no emulator PCM onset was established. The connected warm prime had the same behavior. Both saved paths captured threshold candidates (peak 0.00054932) with insufficient initial packet coverage, and the saved cold hold remained short after the later PCM crossing. The warm saved prime also remained short after crossing. All four standard screens and both priming receipts reported zero clipped samples, incomplete packet bytes and stream errors. The largest adjacent difference was 0.00009155. Both replays recreated the service WebView, so same-context retention remains unestablished. The native complete onset distributions are null. Connected screens each observed 32 public resource entries, while saved screens observed zero. Native Java transfer/read/decode/render counters remain unavailable, and native cached-media is unavailable under the current no-store interception.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 75276 / 141831 / 152050 | unavailable / 334657 / unavailable | 112 / 36 |
| Connected Stop/Play | 153423 / 157237 / 158297 | unavailable / 356931 / unavailable | 44 / 84 |
| Verified downloaded cold restart | 146610 / 150231 / 144067 | 105932 / 339757 / 334194 | 40 / 108 |
| Verified downloaded Stop/Play | 150328 / 150680 / 123329 | 345122 / 538101 / 329580 | 32 / 92 |

The standard connected readiness misses and saved diagnostic brackets indicate materially delayed preparation or note onset. The separate longer diagnostics below investigate the WebView/attenuated emulator signal mismatch and short saved cold observation. Original PCM and packet receipts and original-gain excerpt indexes preserve the no-threshold and candidate outputs. The prepared three-instrument web path is in actual use and does not perform browser-time offline renders.

### Peace — `generative-fm-peace`

The 25 Mbps/30 ms cold 30-minute guarded hold at `generative-fm-peace/hold/` ran December 21 from 02:46–03:17 UTC with source-bound application, clean corrected runner `02b31cde` and overlapping Uun, Pinwheels and Expand/Collapse/native activities. The first-signal observation allowed 90 seconds after readiness, with a 240-second startup timeout for real source-only preparation. The measured first threshold was 6,986.700 ms, readiness 5,733.8 ms. Selected Opus preparation used index but no sample-payload prewarm, ten unique URLs in one batch, zero runtime memory hits or preparation wait, Tone start 0.2 ms, piece activation 5,689.9 ms, schedule 5.5 ms and preparation total 5,695.6 ms.

The actual network evidence confirms the current source-only flute delivery observed in the metadata inventory. The browser recorded 26 selected audio rows across ten unique source URLs, zero rendered sample rows, eleven HTTP cache hits and 1,164,256 selected encoded CDP transfer bytes. Peace's pinned generator requests a rendered flute instrument and falls back to source samples with a generated ten-second reverb and downward pitch shift. The actual decode observer counted 11 calls, 25,776,648 decoded bytes and 803.9 summed decode ms. The OfflineAudioContext observer recorded **19 actual renders, 73,191,892 rendered allocation bytes and 4,128.4 summed render ms**. Phase durations can overlap. This verifies substantial browser-time instrument rendering in the current baseline, warranting investigation of compatible prepared assets while preserving the authored sound and live composition. It is an observed finding for catalog prioritization; final ranking and fidelity acceptance remain pending.

The hold observed 1,800.337 seconds of wall playback after initial threshold, 1,809.168 seconds of captured PCM windows and only 14.713 seconds of first contiguous post-onset capture. The strict capture is incomplete due to equal 7,808 missing and overlapping frames, including 60 within-window paired 128/128 cases, one overlap-only case and one between-window boundary transition. Peak was 0.019408 and maximum adjacent sample difference 0.002061, no clipped samples or threshold-scale large-change candidates. Candidate-window median/max adjacent differences were 0.000348/0.001597 versus 0.000573/0.002061 for ordinary audible windows. This supports the already-established paired-coordinate measurement limitation hypothesis with exact station capture still incomplete.

Of 392 fully below-threshold windows, 70 preceded onset, 320 occurred in the active hold in 59 contiguous groups (about 32.5 seconds in total) and two followed Stop. Active groups ranged from approximately 0.102 to 3.352 seconds. The longest began at 795.310 seconds after first detected output, had 33 windows from file frames 35,602,560–35,750,400 and peak 0.00009293. The authored flute sounds for 10–12 seconds, has five-second note fades and a 15–25-second randomized note-to-note schedule with reverb and feedback-delay tails. This supports a possible sparse-musical-passage interpretation of these low-level groups, with human listening and disposition required for the actual measured waveform.

The hold includes 182 page requests (106 media), eleven media cache hits, 15,104,086 total transferred bytes (13,919,286 media bytes), sampled peak/retained JS heap of 43,770,600/37,361,240 bytes, sampled peak/retained browser RSS of 1,546,407,936/1,116,635,136 bytes, observed browser CPU of 2,903.93 s and renderer task time of 657.05 s. The cold startup misses the two- and three-second targets with measured browser render work.

The guarded recorder reports exactly 639,994,880 available/expected bytes with zero probe errors. The finalized stream contains 640,604,160 bytes and was verified losslessly compressed at decoded SHA-256 `a137228e4d473346de859f65aa162d4191da5c262fc001f097c38731276cdc05`. The original-gain `hold/generative-fm-peace-01-cold-listening/index.json` indexes 60 quiet groups including the opening, 60 coordinate-discontinuity groups and three representative passages. Suggested original-gain listening covers `context-0-001-below-threshold-window.wav` (12.97 seconds, opening), `context-0-021-capture-discontinuity.wav` (6.10 seconds, maximum gap-window adjacent difference), `context-0-027-below-threshold-window+capture-discontinuity.wav` (14.33 seconds, full longest active quiet group) and `context-0-068-representative-unflagged.wav` (12 seconds). On December 21 the owner listened through Dell laptop speakers to these exact four original-gain clips (`001`, `021`, `027` and `068`), together with three Observable Streams excerpts, and reported, “No audible problems heard.” The favorable disposition includes the named full longest active below-threshold group. The other indexed low-level groups and complete capture coverage remain open. Installed Android screens follow below.

#### Web startup reference and network screens

The modern 25 Mbps/30 ms startup matrix ran December 21 from 04:45–05:00 UTC, using clean guarded runner `361a8676`, the same source-bound application and shared-host profile. The 20 independent cold starts and 20 warm Stop/Play starts each requested five seconds of post-onset capture.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 6778.878 / 7196.482 | 5567.0 / 5989.9 | 20/20 | 15/20 | 0/20 / 0/20 / 0/20 |
| Warm | 6095.514 / 6604.053 | 4900.3 / 5384.0 | 20/20 | 16/20 | 0/20 / 0/20 / 0/20 |

All 40 attempts detected digital threshold without left censoring; every cold and every warm onset misses corresponding timing targets. The incomplete cold attempted captures preserve 1,536 missing and 1,664 overlapping frames, leaving an unmatched 128-frame net overlap open. Warm records 2,432/2,432 missing/overlapping captured frames. No clipping or abrupt-change threshold candidates were observed.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 5536.6 / 5533.4 | 4887.6 / 4886.0 |
| Selected unique URLs / runtime memory hits | 10 / 0 | 10 / 10 |
| Page requests / media requests / cache hits | 179 / 106 / 7 | 1 / 1 / 1 |
| Page transferred bytes / media bytes | 15,453,544 / 14,272,187 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 11 / 25,776,648 / 754.1 | 0 / 0 / 0 |
| Offline render calls / rendered allocation bytes / summed elapsed ms | 19 / 73,191,892 / 3967.7 | 18 / 73,191,888 / 4047.3 |
| Peak / retained sampled JS heap bytes | 22,687,292 / 17,951,644 | 27,919,788 / 19,050,312 |
| Peak / retained sampled browser RSS bytes | 1,504,739,328 / 1,453,563,904 | 1,548,054,528 / 1,420,668,928 |
| Observed browser CPU seconds | 42.33 | 24.65 |

Every cold run had exactly 19 actual OfflineAudioContext renders (73,191,892 allocation bytes, summed render duration range 3,495.9–4,573.3 ms); every warm run repeated exactly 18 renders (73,191,888 allocation bytes, duration range 3,580.1–4,672.2 ms). The four-byte discrepancy reflects the cold-only render event beyond the repeated 18 renders. Even with ten warm source-buffer hits, zero selected audio transfers and zero decode calls, the observed piece activation takes nearly five seconds. This supports the earlier source-only fallback hypothesis and establishes repeated instrument rendering as substantial measured warm startup work across the full distribution. The compatible prepared flute asset and rendered-in-runtime buffer retention are strong evidence-driven optimization candidates. Reproducing the authored sample processing, fades and tone requires fidelity comparison before any eventual prepared asset delivery.

Each reference cold run shows 26 selected source-audio rows across ten unique URLs, median seven HTTP cache hits and 1,517,242 selected encoded CDP bytes. No cold selected audio row requests the preferred rendered group. Every warm run has zero selected public requests. The distinct media-cached fresh-page attempt observed threshold at 6,270.092 ms and readiness 5,072.5 ms, complete five-second post-onset capture, 13 selected source audio rows/ten unique and 12 cache hits, zero selected encoded media transfer. It still made 11 actual decode calls and 19 renders (73,191,892 bytes, 4,139.8 summed render ms). The cache condition confirms delivery savings without eliminating the measured browser instrument-render cost.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 7513.368 | 6256.7 | 10 / 10 / 0 | 1,164,397 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 10229.388 | 9016.9 | 10 / 10 / 0 | 1,164,255 | Complete |
| Intentionally held, 1 Mbps / 150 ms | 28113.894 | 26908.9 | 10 / 10 / 0 | 1,164,192 | Complete |
| Normal prewarm, 5 Mbps / 75 ms | 10547.792 | 9353.7 | 26 / 10 / 13 | 1,164,093 | Incomplete (7.425 contiguous s) |
| Normal prewarm, 1 Mbps / 150 ms | 26804.727 | 25567.0 | 26 / 10 / 12 | 1,164,117 | Complete |

All screens held or fetched actual source Opus, with no rendered sample URL, no capture probe errors, 11 decode calls and exactly 19 OfflineAudioContext renders (same 73,191,892 allocation bytes, 3,843.1–4,263.0 summed ms). Each held-index case released the chosen index request on actual Play, recording `usedPrewarm=false`. Both normal 5/1 screens used prewarm and repeated selected requests despite roughly one source payload transfer, so the measured network and preparation costs remain distinct. All five cold screens miss startup targets. The 30-minute sparse-flute passage artifact-focused owner listening is favorable for the exact reviewed excerpts; intended musical quiet versus audible silence and full frame/physical-device acceptance remain open.

#### Installed Android screens

Peace used the same guarded default fixture session as Observable Streams, with exact build, runner and configured/actual memory provenance above. The connected paths configured 25 Mbps/40 ms. Both saved screens verified the separate 1,159,568-byte Opus pack via Downloads and confirmed airplane mode on, Wi-Fi and mobile data off.

| Native condition | Readiness upper bound, ms | WebView probe first threshold, ms | Emulator PCM first threshold candidate, ms | PCM after threshold, s | First packet after Play, ms / timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 9475.586 | 10707.179 | 11819.584–11865.321 | 5.901 | 597.265 / 2 |
| Connected Stop/Play | Unavailable (prime failed) | Unavailable | Unavailable | Unavailable | Unavailable |
| Verified downloaded cold restart | 5163.938 | 6392.290 | 7047.561–7093.525 | 5.886 | 266.500 / 4 |
| Verified downloaded Stop/Play | 5192.235 | 6420.930 | 7828.328–7872.678 | 5.660 | 250.544 / 2 |

The connected warm prime failed with “Player did not report ready and non-silent output”; reported readiness was 6,683.016 ms and the small early emulator candidate at 568.520–601.137 ms (peak 0.00012207) preceded readiness. No non-silent station WebView probe was observed. The replay did not proceed. The early candidate remains diagnostic rather than evidence of station onset. The separate saved warm prime observed both probe and PCM candidates but only 0.100 seconds of PCM after threshold. The other three requested paths observed actual probe and PCM candidates, with late capture attachment and packet timestamp anomalies, zero clipping, incomplete packet bytes and stream errors, and attenuated emulator peak no greater than 0.00021363. The saved replay recreated the service WebView. Complete native onset distributions are null. The connected cold observed 12 public browser resource entries while both saved paths observed zero. Actual intercepted Java transfer/read/decode/render counters remain unavailable, as does native media caching under no-store.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 80999 / 149495 / 162725 | unavailable / 586966 / unavailable | 88 / 96 |
| Connected warm prime (failed) | 80801 / 151792 / 147833 | unavailable / 627297 / unavailable | 76 / 104 |
| Verified downloaded cold restart | 146760 / 149212 / 146502 | 85031 / 644007 / 642254 | 24 / 96 |
| Verified downloaded Stop/Play | 131072 / 137525 / 137052 | 629839 / 686276 / 680617 | 24 / 104 |

The three candidate brackets miss their startup goals, despite saved playback removing selected public resources. Saved readiness remained about five seconds and sampled WebView PSS was substantial, consistent with substantial preparation costs. The native trace does not instrument offline render calls, so the repeated render work is directly quantified by the web baseline only. The native raw PCM, packet timing, failed prime and exact original-gain indexes are retained. The connected warm priming failure is retained alongside the successful bounded repeat in the targeted native output diagnostics.

### Trees — `generative-fm-trees`

The cold 25 Mbps/30 ms guarded hold at `generative-fm-trees/hold/` ran December 21 from 03:19–03:49 UTC, clean runner `c4d338a7`, proved application and overlapping native Timbral/Transmission, Pinwheels repeat, Uun reference and subsequent native activity. The first detected signal was 1,803.408 ms and observed readiness was 1,604.6 ms. Opus preparation used index prewarm without prior payload prewarm, 13 unique URLs in two batches (maximum 12), no runtime memory hits and zero preparation wait, Tone start 0.3 ms, activation 1,570.8 ms, schedule 5 ms and preparation total 1,576.1 ms. The one observed cold start met the two-second goal. The generator schedules immediate randomized chord attacks and 2–5-second chord spacing, with a randomized progression gap.

The session observed 1,800.519 seconds of wall playback and 1,804.495 seconds of captured PCM windows, with 93.032 seconds of initial contiguous post-onset capture. Strict coverage is incomplete due to equal 9,984 missing/overlapping frames, including 72 paired128/128 within-window cases, one paired256/256, three overlap-only, one gap-only and four between-window mismatches. Peak was 0.052539, maximum adjacent change 0.004949 and zero clipped samples or abrupt change threshold candidates. Candidate-window median/max adjacent differences were 0.000103/0.002183, versus 0.000128/0.004949 for ordinary audible windows. Paired timestamp anomalies are consistent with the known-PCM coordinate limitation hypothesis, with full coverage still open.

Of 104 below-threshold windows, 23 occurred before first signal, 79 occurred in the active period within 24 contiguous quiet groups and two followed Stop. Active groups range from 0.102 to 2.032 seconds. The longest began at 723.076 seconds after first threshold, contained 20 windows and reached peak 0.00009514. The chord timing/decay and inter-progression interval are plausible musical context for the measured quiet groups; actual silence/quiet disposition remains pending separately from audible artifact review.

The browser recorded 188 page requests (112 media), 14 media cache hits, 16,074,407 total transferred bytes and 14,890,161 media bytes. Selected station audio network rows comprised 32 requests for 13 unique published rendered piano URLs, all rendered group, 14 cache hits and 2,095,830 selected encoded CDP bytes. Fourteen decode calls allocated 67,117,984 bytes with 1,311.7 summed elapsed decode milliseconds. Zero OfflineAudioContext renders were observed. This confirms the current prepared rendered asset path in actual use, with future delivery coordination relevant to repeated selected requests. Sampled peak/retained JS heap was 47,280,184/36,240,484 bytes and peak/retained sampled browser RSS 1,232,592,896/1,212,223,488 bytes. Observed browser CPU was 2,890.82 s, renderer tasks 646.67 s.

The guarded receipt has 638,059,520 available/expected snapshot bytes and zero probe errors. The finalized stream contained 638,632,960 bytes, compressed losslessly and verified at decoded SHA-256 `faaff1e7c18a10a7b67d96e7849f369318538489f67518d22791cc7b519a7926`. The original-gain `hold/generative-fm-trees-01-cold-listening/index.json` indexes 75 coordinate-discontinuity groups, 25 quiet groups and three representative excerpts, in 73 clips overall. Suggested clicks/pops/distortion review covers `context-0-001-below-threshold-window.wav` (7.78 seconds, opening), `context-0-025-below-threshold-window.wav` (8.95 seconds, full longest active quiet group), `context-0-065-capture-discontinuity.wav` (14.03 seconds, maximum gap-window adjacent change) and `context-0-072-representative-unflagged.wav` (12 seconds). On December 21 the owner listened through Dell laptop speakers to the exact four listed excerpts (`001`, `025`, `065`, `072`), with explicit focus on clicks, pops, distortion and unusual abrupt changes, and reported no issues heard. This establishes a favorable audible-artifact disposition for those four samples; quiet/silence interpretation remains open. Native connected/saved observations follow below; physical-device acceptance remains open.

#### Web startup reference and network screens

The modern 25 Mbps/30 ms reference ran December 21 from 05:02–05:13 UTC with guarded clean runner `d841545e`, same source-bound application build and shared-host profile. It measured 20 independent cold starts and 20 warm Stop/Play starts, with five seconds requested after threshold.

| Condition | First-signal p50/p95, ms | Readiness p50/p95, ms | Signal observations / attempts | Complete capture / attempts | Within 2 s / 3 s / 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 1548.565 / 1941.325 | 1334.8 / 1736 | 20/20 | 15/20 | 19/20 / 20/20 / 0/20 |
| Warm | 231.707 / 250.988 | 86.7 / 96.9 | 20/20 | 11/20 | 20/20 / 20/20 / 20/20 |

No first signal was left-censored. All 20 cold starts landed inside three seconds, one exceeded two, and all 20 warm starts were inside one second. The p95 cold value is close to two seconds and warrants a bounded repeat. The 5 cold and 9 warm incomplete captures retain paired 896/896 and 2,304/2,304 missing/overlapping coordinate frames respectively, with no clipped samples or abrupt-change candidates.

The independent five-pair raw `repeat-borderline/` campaign (05:14–05:16 UTC) observed cold p50/p95 1,499.834/1,640.483 ms, readiness p50/p95 1,314.7/1,412.2 ms; warm p50/p95 218.656/232.631 ms, readiness p50/p95 87.1/104.2 ms. All five cold attempts were within two seconds and five warm attempts within one second. Each condition has 4/5 complete captures and 5/5 signal observations, and the original 20-pair reference distribution is preserved separately. Each shared context recording was losslessly compressed with both original-gain condition indexes bound to the same verified raw file. These repeat timings support the original rendered-note playback profile as a retention candidate while retaining the isolated evidence of a cold two-second miss.

| Resource metric (nearest-rank p50) | Cold | Warm |
| --- | ---: | ---: |
| Selected preparation total / piece activation, ms | 1301.5 / 1295.0 | 5.6 / 3.8 |
| Selected unique URLs / runtime memory hits | 13 / 0 | 13 / 13 |
| Page requests / media requests / cache hits | 185 / 112 / 10 | 1 / 1 / 1 |
| Page transfer bytes / media bytes | 16,730,788 / 15,548,567 | 0 / 0 |
| Decode calls / decoded bytes / summed elapsed ms | 14 / 67,117,984 / 1619.2 | 0 / 0 / 0 |
| Offline render calls | 0 | 0 |
| Peak / retained sampled JS heap bytes | 21,858,296 / 18,353,760 | 22,591,324 / 19,342,204 |
| Peak / retained sampled browser RSS bytes | 1,064,456,192 / 1,032,638,464 | 1,042,755,584 / 1,031,716,864 |
| Observed browser CPU seconds | 30.88 | 10.65 |

All cold reference attempts report 32 selected rendered-piano rows from 13 unique Opus URLs, median ten HTTP cache hits and 2,754,519 selected encoded CDP bytes transferred. Every warm run shows zero selected audio requests, 13 runtime memory hits, zero decode/render calls. The distinct cache campaign's fresh page measured first threshold 618.977 ms and readiness 333.6 ms with full five-second capture, 16 selected rendered request rows from 13 unique URLs, 14 cache hits, zero selected encoded transfer, no runtime buffer hits and 14 decode calls. Its separate ordinary cold prime measured 2,084.994 ms, and warm measured 272.727 ms, keeping that additional borderline observation separate.

| Screen | First signal, ms | Readiness, ms | Selected audio rows / unique URLs / cache hits | Selected encoded CDP bytes | Eight-second capture |
| --- | ---: | ---: | ---: | ---: | --- |
| Intentionally held, 25 Mbps / 30 ms | 1955.805 | 1762 | 13 / 13 / 0 | 2,095,699 | Complete |
| Intentionally held, 5 Mbps / 75 ms | 8783.764 | 8574.9 | 13 / 13 / 0 | 2,095,863 | Incomplete (1.396 contiguous s) |
| Intentionally held, 1 Mbps / 150 ms | 40415.832 | 40208.7 | 13 / 13 / 0 | 2,095,755 | Incomplete (5.896 contiguous s) |
| Normal prewarm, 5 Mbps / 75 ms | 8007.253 | 7814.8 | 32 / 13 / 16 | 2,095,744 | Incomplete (0 contiguous s) |
| Normal prewarm, 1 Mbps / 150 ms | 40652.233 | 40469.6 | 32 / 13 / 16 | 2,095,784 | Complete |

All screens had zero probe errors, 14 decode calls, no OfflineAudioContext render calls and all selected audio rows reached the rendered group. Each held-index case released its one selected index request on actual Play, with index/payload prewarm false. Normal screens recorded index prewarm true, repeated selected request rows and zero prior payload prewarm. The 5 Mbps normal capture indicates zero established contiguous signal coverage under the strict timestamp rule despite a detected onset and 8.170 seconds observed after onset. All constrained 5/1 screens miss startup targets. The measured rendered instrument path and immediate authored progression support retaining the modern web onset behavior, with shared repeated-request/slow-network challenges and full candidate/frame-coordinate/disposition still open.

#### Installed Android screens

Trees used the same guarded default fixture session as Observable Streams and Peace. Exact clean runner, build, API and configured/actual memory are recorded above. Both connected conditions configured 25 Mbps/40 ms, and both saved conditions verified the 5,745,471-byte Opus pack through Downloads and confirmed airplane mode on, Wi-Fi and mobile data off.

| Native condition | Readiness upper bound, ms | WebView probe first threshold, ms | Emulator PCM first threshold candidate, ms | PCM after threshold, s | First packet after Play, ms / timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected fresh cold | 5350.786 | 5656.741 | 9785.072–9836.554 | 5.618 | 563.142 / 4 |
| Connected Stop/Play | 1472.029 | 1677.292 | 1983.778–2030.014 | 5.635 | 351.788 / 2 |
| Verified downloaded cold restart | 1264.949 | 1367.661 | 1764.929–1817.154 | 5.645 | 431.865 / 5 |
| Verified downloaded Stop/Play | 1065.703 | 1270.216 | 1559.156–1605.072 | 5.662 | 261.704 / 4 |

All four requested standard conditions observed actual WebView and emulator PCM thresholds. All remain incomplete due to late first packet and timestamp discontinuities. The separate saved warm prime observed a probe crossing, but its PCM maximum 0.00009155 did not meet the fixed emulator threshold. No clipped samples, incomplete packet bytes or stream errors were reported in the requested captures. Largest observed peak was 0.00042725 and maximum adjacent change 0.00009155. Both replays recreated the service WebView and complete native startup distributions remain null. Both connected paths observed 15 public browser resource entries and both saved paths zero. Native Java transfer/read/decode/render counters and no-store media caching remain unavailable.

| Native condition | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Connected fresh cold | 82299 / 153345 / 171559 | unavailable / 188888 / unavailable | 76 / 24 |
| Connected Stop/Play | 172316 / 172316 / 173169 | unavailable / 188626 / unavailable | 44 / 4 |
| Verified downloaded cold restart | 148062 / 150843 / 151698 | 92571 / 211557 / 211679 | 36 / 100 |
| Verified downloaded Stop/Play | 151186 / 152186 / 151575 | 194786 / 278049 / 276931 | 28 / 100 |

The saved cold candidate is within two seconds but cannot certify exact onset. The connected cold and both replay brackets miss corresponding startup goals. Trees' measured modern web rendered asset path supports retention, with native service reuse, network preparation, and physical-device acceptance still open. All requested-condition and priming PCM and packet logs were preserved losslessly with original-gain excerpt indexes. The shared Observable Streams, Peace and Trees fixture fully stopped December 21 at approximately 05:28 UTC. Persistent AVD configuration SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295` matched before and after, with lifecycle evidence in `observable-streams-probe/native/fixture-config.sha256`.

## Targeted native output diagnostics

The standard native matrix contains 32 requested conditions across the eight supported stations. Of those, 30 reached the station's WebView threshold and 28 produced an emulator PCM threshold candidate. The four missing conditions are Observable Streams connected cold and connected warm (probe observed but no PCM threshold), Eno Machine connected warm and Peace connected warm (priming failures). A separate guarded session ran from approximately 05:31–05:37 UTC December 21 using the clean `595489ac` runner, same proved APK, API 36 / Android 16 / WebView 133, configured 2G AVD RAM and actual 2,560 MB launch with 2,531,832 KiB guest MemTotal. Initial host available memory was approximately 15 GiB. The selected Observable Streams connected cold, connected warm and saved cold plus Eno Machine and Peace connected warm attempts requested 20 seconds after threshold. The bounded repeat preserved the original receipts and added the following measurements in each station's `native-diagnostic/` directory.

| Station and condition | Readiness upper bound, ms | WebView threshold, ms | Emulator PCM first threshold candidate, ms | PCM after threshold, s | First packet after Play, ms / timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Observable Streams connected cold | 3992.134 | 5830.928 | 15453.734–15499.630 | 20.674 | 818.400 / 0 |
| Observable Streams connected Stop/Play | 2961.167 | 7889.617 | 12979.231–13025.306 | 20.678 | 383.104 / 4 |
| Observable Streams saved cold restart | 2119.247 | 5330.047 | 5605.080–5652.325 | 20.695 | 349.511 / 4 |
| Eno Machine connected Stop/Play | 2105.560 | 6432.711 | 6734.792–6782.753 | 20.638 | 329.635 / 2 |
| Peace connected Stop/Play | 5930.604 | 7157.830 | 8344.704–8386.035 | 20.604 | 391.542 / 2 |

All five bounded attempts observed both probe and actual emulator PCM threshold and exceeded the respective latency targets. Initial packet attachment remains late in all five. The three replays recreated the service WebView. No requested repeat has complete native PCM onset coverage, and the standard onset quantiles remain null. Observable Streams retained the verified 11,237,510-byte pack with airplane mode active and Wi-Fi/mobile data off. Observable connected cases each observed 32 public resource entries, saved cold zero, Eno warm 25 and Peace warm 12. None reported clipped samples, incomplete packet bytes or stream errors. The first bounded Observable connected cold had no packet gaps once attached. Its selected early middle six-second below-threshold excerpt contains exactly zero S16 samples, and the corresponding standard connected cold's middle six-second and final three-second excerpts are exactly zero. The bounded connected cold later produced actual emulator signal (peak 0.00067139), and the bounded connected warm reached peak 0.00057983. This establishes late output after short initial measurements that had only weak pre-threshold probe/emulator activity. It does not establish the exact unheard physical onset or station silence outside the indexed sample intervals. The separate 20-second saved cold diagnostic extends the evidence with sufficient post-threshold duration, preserving the original short incomplete measurement.

The Eno and Peace connected warm primes succeeded in this bounded session, with station WebView threshold 5,480.881 and 8,119.192 ms respectively. The Peace prime reported only 0.072 seconds of PCM after threshold, while its subsequent replay produced 20.604 seconds. Original failed primes remain retained as distinct requested warm failures. A late-threshold and priming-path diagnosis remains relevant because very small early emulator candidates preceded readiness in both original failed primes. The bounded native evidence now establishes a PCM candidate for each of the 32 distinct supported station/condition combinations across original and repeat attempts, with all native exact onset/continuity dispositions still incomplete.

| Bounded attempt | App PSS pre / peak / retained, KiB | WebView PSS pre / peak / retained, KiB | App / WebView peak CPU, % |
| --- | ---: | ---: | ---: |
| Observable Streams connected cold | 74541 / 133477 / 149430 | unavailable / 355729 / unavailable | 140 / 72 |
| Observable Streams connected Stop/Play | 146991 / 150184 / 150968 | unavailable / 357178 / unavailable | 44 / 76 |
| Observable Streams saved cold | 148366 / 150444 / 150718 | 108793 / 368462 / 368010 | 36 / 108 |
| Eno Machine connected Stop/Play | 171371 / 171371 / 172460 | unavailable / 256326 / unavailable | 40 / 64 |
| Peace connected Stop/Play | 147543 / 152371 / 156218 | unavailable / 661342 / unavailable | 48 / 84 |

The synthetic fixture shut down by approximately 05:37:42 UTC. Persistent AVD configuration SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295` matched before/after in `observable-streams-probe/native-diagnostic/fixture-config.sha256`. All raw PCM, packet timestamps and original-gain listening indexes from the targeted attempts and three additional priming attempts were retained losslessly.

### Native listening shortlist

The following exact original-gain excerpts are derived from the synthetic emulator's captured S16 48 kHz stereo stream. Original peaks are very low, so audibility through the owner's desktop speakers remains an open measurement question. None of these routes constitutes listening on an installed physical Android device.

| Station and native condition | Original-gain relative clip path under cohort evidence | Duration / peak |
| --- | --- | --- |
| At Sunrise connected cold representative | `generative-fm-at-sunrise/native/fresh-cold/attempt-1-listening/context-0-002-representative-unflagged.wav` | 5.749 s / 0.00106812 |
| Observable Streams bounded connected cold late output | `observable-streams-probe/native-diagnostic/fresh-cold/attempt-1-listening/context-0-003-below-threshold-window+below-threshold-window-end.wav` | 9.009 s / 0.00067139 |
| Observable Streams bounded connected cold representative | `observable-streams-probe/native-diagnostic/fresh-cold/attempt-1-listening/context-0-004-representative-unflagged.wav` | 12 s / 0.00067139 |
| Eno Machine failed connected warm prime | `generative-fm-eno-machine/native/warm-replay/attempt-1-prime-listening/context-0-001-below-threshold-window+packet-timestamp-discontinuity.wav` | 3.583 s / 0.00012207 |
| Peace failed connected warm prime | `generative-fm-peace/native/warm-replay/attempt-1-prime-listening/context-0-001-below-threshold-window+packet-timestamp-discontinuity.wav` | 7.057 s / 0.00012207 |

For the requested diagnostic audition, the first three actual-output excerpts have separate listening copies under `native-listening-auditions/`. Each original sample is normalized from signed 16-bit integer to Float32 and given the same exact 512× (+54.1854 dB) static gain, with original sample rate, channels and frame count and no further processing. The transformed peak is 0.546875 for `at-sunrise-connected-representative-diagnostic-512x.wav` and 0.34375 for `observable-streams-connected-late-output-diagnostic-512x.wav` and `observable-streams-connected-representative-diagnostic-512x.wav`. The `native-listening-auditions/index.json` binds the original clip SHA-256, source raw frame range, adjusted SHA-256, gain and both peak values. Originals match their indexed clip SHA-256 and remain unchanged. One captured S16 quantization unit becomes 0.015625 in the adjusted samples. Audible roughness in adjusted excerpts can therefore arise from amplified capture quantization. Use these copies for scoped artifact diagnostics only. On December 21 the owner listened to all three exact gain-adjusted excerpts through the Dell laptop speakers and reported, “I'm not really hearing any artifacts or audio issues other than maybe a little bit of distortion at the amplification. But that could be intentional in those. I'm not sure. I don't remember offhand”. The response is combined across the three named clips; the possible slight distortion remains open because the capture quantization is amplified and its source is unresolved. All three original and adjusted hashes were read back and verified again. Physical playback loudness, source fidelity and complete Android acceptance remain separate verification requirements. Remaining original native excerpts and physical output acceptance are open.

## Cohort disposition and ranking handoff

The source-bound unoptimized web baseline contains 180 independent cold and 180 warm Stop/Play reference attempts across these nine stations. All 360 attempts observed threshold crossings, including startup misses retained in the counts. Strict short capture completion was 142/180 cold and 128/180 warm. Each station also had a distinct fresh-page/cache sequence, one guarded 30-minute wall hold and the applicable 25/5/1 Mbps cold screens. The eight sample-backed stations additionally have deliberately held-index 25/5/1 Mbps screens, a verified installed Opus pack, and native connected cold/warm and saved cold/warm attempt receipts. Both saved paths verified airplane mode and disabled Wi-Fi and mobile data. Drone is synthesized web-only, so sample-media prewarm, HTTP audio cache, installed native and downloaded media comparisons are inapplicable.

| Station | Modern cold p95, s | Cold ≤2 s / ≤3 s | Modern warm p95, s | Warm ≤1 s | Baseline disposition and evidence for catalog ranking |
| --- | ---: | ---: | ---: | ---: | --- |
| Drone | 0.175 | 20/20 / 20/20 | 0.153 | 20/20 | Retain fast, locally generated oscillator journey. Investigate shared capture-coordinate anomaly and physical route continuity. |
| aisatsana | 2.418 | 17/20 / 20/20 | 10.577 | 0/20 | Two rare warm delays around 10.6 s; five-pair raw repeat did not reproduce them. Investigate phrase timing against actual first-note scheduling, retaining the unconfirmed 9.412-second phrase-interval hypothesis. Shared source-buffer and repeated-request coordination merit investigation. |
| At Sunrise | 2.615 | 0/20 / 20/20 | 1.366 | 0/20 | Preserve the eight used prepared vibraphone assets and authored +1 s opening. Address shared cold delivery and native creation overhead. All warm target misses remain. |
| Day/Dream | 2.073 | 18/20 / 20/20 | 1.246 | 0/20 | Preserve time-of-day pitch rule. Rare 9.527 s cached-sequence warm delay remains unresolved after matched clock five-pair raw repeat; address repeated selected requests and investigate timing. |
| Eno Machine | 7.333 | 0/20 / 0/20 | 7.712 | 0/20 | Cold and warm onset misses persist across actual startup conditions. Randomized 0–40 s opening and +1 s attack provide authored context; exact scheduling evidence is needed for sequence-preserving improvements. Shared piano delivery and native replay remain candidates. |
| Lemniscate | 12.458 | 0/20 / 0/20 | 8.678 | 0/20 | Largest observed modern cold p95 within this cohort. Explore probability-dependent opening and actual generated-note timing while preserving the authored musical distribution. Sample delivery and service recreation remain candidates. |
| Observable Streams | 5.046 | 0/20 / 0/20 | 2.306 | 0/20 | The 30 selected prepared rendered notes allocate about 192 MB decoded audio with repeated selected requests and significant decode work. Retain the prepared instrument assets; quantify payload/decode retention and native signal evidence. Demanding 90-minute concurrent-feature candidate. |
| Peace | 7.196 | 0/20 / 0/20 | 6.604 | 0/20 | Highest-confidence repeated work candidate within this cohort. The absent published rendered flute group leads to 19 cold and 18 warm real renders, about 73.2 MB cumulative allocation and approximately four seconds summed render time per warm start. Evaluate equivalent prepared/retained output with authored reverb, pitch shift and fades. Demanding 90-minute concurrent-feature candidate. |
| Trees | 1.941 | 19/20 / 20/20 | 0.251 | 20/20 | Retain prepared piano path and immediate chord pattern. Five-pair raw repeat cold p95 1.640 s, warm 0.233 s. Preserve the single modern cold two-second miss and separate cache-prime miss. Investigate shared delivery under slow profiles and native service recreation. |

The ranking should account for the whole catalog. Peace's repeated rendering is directly demonstrated even when warm runs have zero source decode or selected audio network work. Observable Streams is a contrasting high-decoded-allocation and repeated-delivery profile with no measured runtime OfflineAudioContext render. The same source piano group/payload declaration across four stations presents a deduplication investigation, subject to actual byte-identity and playback equivalence. The slower network profiles show repeated selected requests and material startup misses across sampled stations. Native Stop/Play recreated the service WebView in observed replays across both connected and saved journeys. Keep player/session retention and actual transport performance distinct from intentional generator openings.

All nine 30-minute wall holds contain retained captured PCM and original-gain indexed excerpts, with exactly matched raw snapshot bytes and no probe errors. The automated full-scale clipping and ≥0.25 adjacent-change detectors found zero candidates in the nine long holds. Every hold still fails strict frame-coordinate continuity, including paired anomalies supported by deterministic control evidence and unmatched/boundary candidates needing disposition. The owner reported favorable audible-artifact listening through Dell laptop speakers for the exact indexed subsets in each station receipt. A direct review of the captured signal window summaries from first crossing to Stop found zero active fully below-threshold windows for Drone, aisatsana, At Sunrise, Day/Dream, Eno Machine and Lemniscate. Peace had 320 active fully below-threshold windows, each with a nonzero peak (range 0.00002052–0.00009991); Trees had 79 (0.00006346–0.00009946), and Observable Streams 18 (0.00007198–0.00009980). None of these 417 below-threshold active windows was entirely digitally zero. These measured low-level windows are consistent with authored sparse passages or the Observable opening, while perceived quiet/silence and intended versus unintended timing remain to be assessed. Silence, distorted output and underruns outside the scoped listening or monitor evidence retain open dispositions. These measurements do not substitute for uninterrupted physical-route verification.

The cohort engineering baseline is supplied for every listed station, with startup failures, unavailable native complete-onset quantiles, and capture limitations retained. The following acceptance evidence remains incomplete and must carry forward to the appropriate correction, device and long-duration acceptance work, including #299.

- Continuous unambiguous captured-frame coverage and full candidate review for all nine 30-minute holds. Exact raw and original-gain listening indexes are retained so timestamp anomalies, actual quiet and audible artifacts remain distinguishable.
- Native same-context warm replay and complete PCM onset distributions. The baseline native counter seam lacks Java transfer/local-read/decode/render details. The standard and bounded diagnostic attempts document these measured limitations rather than treating them as favorable complete trials.
- Native connected 5/1 Mbps device screens, older/lower-capability devices and browser paths, physical installed Android playback, physical iOS/browser paths if applicable, and real output-route interruption and underrun checks. These cohort measurements used the current DAKS Chromium reference and one exact guarded synthetic Android fixture; uncovered physical/device profiles need separate receipts under the approved scope.
- Human listening for the remaining indexed candidate regions and intentional silence classification, particularly long quiet passages and native attenuated output. The recorded exact owner samples assessed audible artifacts only.
- Extended demanding 90-minute concurrent-feature and post-optimization fidelity/performance comparisons for the catalog-selected stations. Peace and Observable Streams are the recommended cohort candidates, while Eno Machine/Lemniscate and the two rare piano warm anomalies require targeted onset diagnostics preserving authored timing.

No application, generator, sample, provider or deployment changes were made by this cohort baseline. Completed evidence directories have been individually copied to the owner-authorized NAS archive `/data/atmoshaper-music-audit-275-2026-12-20/278`, verified file-by-file against source SHA-256, and linked from the stable ignored campaign paths above. The adjacent browser campaign stdout logs are also preserved in each station's archived `campaign-logs/` directory with exact SHA-256 and size receipts. The final December 21 audit verified 101 completed archive directory links, 3,345 NAS files totaling 7,335,779,599 bytes, all campaign stdout and audition source/copy hashes, 9 full wall holds, 360 reference threshold observations, 32 distinct supported native condition PCM candidates including repeat, and no uncompressed raw originals outside listening excerpts. Original-gain waveform samples, excerpt indexes and the separate gain-adjusted audition copies remain available for subsequent investigation and acceptance.
