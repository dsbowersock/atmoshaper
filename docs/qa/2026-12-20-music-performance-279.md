# Music performance baseline — piano, bells and mallets B (#279)

[Issue #279](https://github.com/dsbowersock/atmoshaper/issues/279) is an eight-station, unoptimized baseline under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). The [measurement procedure](2026-12-20-music-performance-harness.md) and [installed Android procedure](2026-12-20-music-performance-native.md) govern capture and interpretation. All observations and dispositions in this report concern the existing playback implementation. Raw media, request receipts and listening excerpts are retained locally in `test-results/music-performance-275/279/` and are excluded from tracked source.

## Inventory and authored behavior

The executable inventory identifies each entry as a Generative.fm piece, package version `5.2.0`, accessible through web `/music`, installed Android connected Music (Opus), and verified Android Downloads (Opus). On December 20 a read-only public metadata check retrieved WAV, Opus, AAC and MP3 sample indexes and manifests for each of the eight pieces (64 successful metadata documents). They all contained the same note-group coverage across formats. A first Python HTTP client was rejected with HTTP 403. A repeat using curl successfully retrieved the same public metadata. The individual raw metadata and hash receipts are retained locally. Package source inspection identifies the authored cues below, which are relevant to interpreting later threshold observations and quality flags. The public sample indexes establish delivery coverage. The pack manifest's byte count describes encoded payload, and the installed measurement establishes verified pack bytes.

| Stable station id | Requested sample groups (rendered alternatives) | Source notes | Published rendered notes | WAV / Opus / AAC / MP3 payload bytes |
| --- | --- | ---: | ---: | --- |
| `generative-fm-sevenths` | `vsco2-piano-mf` | 23 | 0 | 90,344,504 / 3,656,505 / 4,180,851 / 5,488,464 |
| `generative-fm-splash` | `vsco2-piano-mf` | 23 | 0 | 90,344,504 / 3,656,505 / 4,180,851 / 5,488,464 |
| `generative-fm-substrate` | `vsco2-marimba`, `vsco2-piano-mf` (`substrate__` variants) | 10 + 23 | 0 | 102,118,570 / 4,147,689 / 4,436,945 / 6,211,551 |
| `generative-fm-timbral-oscillations` | `vsco2-piano-mf` (`timbral-oscillations__vsco2-piano-mf`) | 23 | 0 | 90,344,504 / 3,656,505 / 4,180,851 / 5,488,464 |
| `generative-fm-transmission` | `vsco2-piano-mf` (`transmission__vsco2-piano-mf`) | 23 | 12 | 127,055,604 / 5,984,279 / 6,727,535 / 8,831,824 |
| `generative-fm-uun` | `vsco2-piano-mf` | 23 | 0 | 90,344,504 / 3,656,505 / 4,180,851 / 5,488,464 |
| `generative-fm-western-medicine` | `guitar-harmonics`, `vsco2-marimba`, `vsco2-harp`, `vsco2-piano-mf` (`western-medicine__` variants) | 4 + 10 + 23 + 23 | 0 | 148,273,922 / 7,230,295 / 7,648,334 / 10,428,057 |
| `generative-fm-yesterday` | `vcsl-tenor-sax-vib` (`yesterday__vcsl-tenor-sax-vib`) | 19 | 0 | 33,776,198 / 1,809,196 / 1,444,715 / 1,894,743 |

Installed `@generative-music/piece-*` package code indicates the following variation and effects. These are source-based candidates for musical interpretation. Individual excerpts still need listening before disposition.

- **Sevenths.** A source piano sampler plays seventh-chord arpeggios. Each sequence randomly places its notes within a 0.25–5 s arpeggio and schedules the next chord 3–15 s later. A warm digital onset over one second can arise from the authored schedule even if readiness is fast.
- **Splash.** Its source piano sampler uses a −24 semitone shift through the buffer source playback rate. Phrases begin with the first note scheduled immediately, then space successive notes farther apart according to a randomized nonlinear interval. The next phrase waits another 7–14 s beyond the nominal phrase length. Sparse output near phrase boundaries is expected by design.
- **Substrate.** The package requests rendered marimba and piano fallback candidates. It uses generated 20 s reverb (wet 0.5), pitch shifts of −24 and −12, and linear attacks of 0.3 and 0.25 s. Marimba begins after one second, piano may follow 1–3 s after scheduling. Notes regularly recur at 3–4 s intervals with an additional sequence-boundary delay.
- **Timbral Oscillations.** The source piano fallback uses Freeverb prerendering with no additional render length. Its live graph includes feedback delay, chorus, autofilter, pitch shift, tremolo, compression and LFO modulation. Initial phrase notes are scheduled at 1.5 s spacing. Dynamic timbral changes belong to the generator. Capture discontinuities still require inspection.
- **Transmission.** Two samplers select the same published 12-note piano render group, which the generator otherwise creates via a 15 s reverb (wet 0.5). The initial bass synth and chord start after a one-second scheduling delay. A programmed gain alternates between 1 and 0.5 on subdivisions, with an independently modulated filter and chorus. These amplitude changes are authored.
- **Uun.** The source piano generator layers a randomized chord splatter with a trill whose note order may reverse. Both start near one second after scheduling, then recur with varying rests and velocities.
- **Western Medicine.** Four rendered-group fallbacks call for −24-semitone pitch shift and 15 s reverb (wet 0.625), with 0.5 s additional render length. Individual buffers can reverse at playback. The piano starts C3 immediately and guitar, marimba and harp schedule after about a second. Later instrument intervals range across 5–40 s. Reverse attacks and sparse passages are authored behavior.
- **Yesterday.** The generator requests a tenor-sax render group with 20 s reverb (wet 0.9), and applies a linear two-second attack. Its first melody begins with a one-second scheduling offset. The melody also uses feedback delay and autofilter. A quiet onset can be intentional.

## Per-station measurement receipts

The web engineering reference uses Chromium at 1440 × 900 on DAKS and the local Browser QA build `B3hlpYW4BLc82tPPTT1b7` on port 3014, configured CDP network limits 25 Mbps / 30 ms, 5 Mbps / 75 ms, and 1 Mbps / 150 ms. The build-proof source is `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The runner records its own revision, observed build identity and the exact attempt profile separately. The host runs other cohort measurements, including extended browser holds, and these reference runs are therefore shared-host measurements. Short reference campaigns are serialized. All digital threshold times precede physical transducer output and listener classification. The owner clarified that the subjective PC excerpt listening focused on pops and clicks. The listening receipts retain the exact owner-reported response and selected excerpt scope. Deliberate classification of low-level noise, silence and long-interval continuity remains pending because those features were outside that focused listening check.

### Sevenths (`generative-fm-sevenths`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`sevenths-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 19 / 20 | 2.377 / 3.813 | 2.018 / 2.194 | 3 / 16 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 17 / 20 | 0.469 / 1.06 | 0.089 / 0.119 | 20 / 20 / 17 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 0.951 / 0.974 | 0.495 / 0.511 | 2 / 2 / 2 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 1 / 2 | 2.672 / 2.836 | 2.127 / 2.18 | 0 / 2 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 1 / 2 | 0.657 / 1.257 | 0.091 / 0.093 | 2 / 2 / 1 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 13.102 / 13.102 | 11.937 / 11.937 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 59.664 / 59.664 | 59.292 / 59.292 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 3.57 / 3.57 | 2.932 / 2.932 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 0 / 1 | 12.266 / 12.266 | 11.561 / 11.561 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 62.533 / 62.533 | 60.465 / 60.465 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 4.516 / 4.516 | 2.161 / 2.161 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 16.183 | 24 / 114.857 / 2740.5 | 0 / — / — | 34.98 | 1084.934 / 1046.117 | 21.087 / 17.586 | 0 / 1979.9 / 4.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.73 | 1060.613 / 1047.219 | 21.79 / 18.46 | 0 / 4.5 / 1.5 |
| 25 Mbps cached | 183 / 108 / 105 | 0 | 24 / 114.857 / 2937.9 | 0 / — / — | 29.34 | 1365.258 / 1245.465 | 21.466 / 16.256 | 0 / 458.8 / 4.2 |
| 25 Mbps cache-prime cold | 209 / 134 / 20 | 16.177 | 24 / 114.857 / 2730.7 | 0 / — / — | 34 | 1077.172 / 1045.684 | 20.437 / 18.632 | 0 / 2091 / 4.5 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.78 | 1058.262 / 1031.539 | 21.323 / 19.34 | 0 / 4.8 / 1.3 |
| 5 Mbps normal | 203 / 128 / 26 | 13.637 | 24 / 114.857 / 2767.2 | 0 / — / — | 53.43 | 1062.484 / 1061.785 | 21.475 / 16.489 | 0 / 11894.3 / 7.9 |
| 1 Mbps normal | 166 / 91 / 26 | 7.488 | 24 / 114.857 / 2553 | 0 / — / — | 133.43 | 964.66 / 964.168 | 21.089 / 13.894 | 0 / 59252.1 / 5.5 |
| 25 Mbps held index | 180 / 105 / 0 | 15.699 | 24 / 114.857 / 2441.9 | 0 / — / — | 31.32 | 1035.57 / 1023.168 | 20.88 / 17.384 | 168.1 / 2719 / 4.5 |
| 5 Mbps held index | 155 / 80 / 0 | 11.265 | 24 / 114.857 / 3028.9 | 0 / — / — | 45.27 | 1005.859 / 1005.859 | 21.235 / 20.336 | 97.1 / 11415.3 / 3.8 |
| 1 Mbps held index | 137 / 62 / 0 | 7.489 | 24 / 114.857 / 2966.5 | 0 / — / — | 131.43 | 953.66 / 950.867 | 20.371 / 12.927 | 174.2 / 60250.8 / 5 |
| 25 Mbps 30-minute hold | 212 / 134 / 20 | 16.194 | 24 / 114.857 / 3262.7 | 0 / — / — | 2911.25 | 1176.867 / 1171.469 | 45.458 / 29.756 | 0 / 2123.9 / 4.2 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 512/512, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 640/640, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.4 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 384/384, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 11776/11776, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.245 s and contiguous post-signal frames covering 25.721 s. Total captured signal windows cover 1806.629 s, with 11776 missing and 11776 overlapping frames, 283 below-threshold windows (including opening/Stop intervals), peak 0.065, maximum adjacent sample delta 0.009 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 639,851,520 raw bytes, SHA-256 `34a675662912b02652b6d19b9459ba1c0f8cdc09631eed575439e60726a74685`. The 580,429,792 zstd bytes have SHA-256 `7acb396b71ff2a6774bdb074b8acf94c98ba6728dbcdc9db2cd161e05b47f206`. Decompressed SHA-256 matched `34a675662912b02652b6d19b9459ba1c0f8cdc09631eed575439e60726a74685`. 82 listening excerpts. Indexed event counts {'below-threshold-window': 272, 'capture-discontinuity': 91}. Group counts {'below-threshold-window': 15, 'capture-discontinuity': 83}.

Sevenths misses the initial modern cold threshold distribution and the one-second warm goal. Readiness itself is often slower than two seconds when cold. Post-readiness note timing varies with the authored arpeggio. Early warm scheduling is fast. The two cached-media reopens reached threshold in under one second. Both five-Mbps observations took over 12 s and the one-Mbps observations took about a minute. All held-index runs retained one request until Play and used no completed prewarm.

The 30-minute scheduled observation spans the required wall-clock interval and contains paired sample-frame discontinuity candidates, so the uninterrupted-capture criterion remains open. The strongest within-window paired count is 384 missing and 384 overlapping frames at context frame 3,566,080. There are no detector clipping or ≥0.25 adjacent-delta candidates. The longest below-threshold post-Play opening group spans 195,553 captured frames (4.43 s). The authored random first chord arpeggio can place notes anywhere in the opening 0.25–5 s arpeggio. This provides a plausible musical explanation for the post-readiness interval, subject to actual listening. The final raw file includes additional frames emitted after the snapshot. Its full file is losslessly retained with verified hash, and individual flagged windows remain indexed relative to the recorded frame offsets. The 82 clips include unflagged passages, below-threshold groups, and capture timestamp gaps and overlaps. Physical discontinuity and the dispositions of events outside the listening sample remain open. The next action is a controlled repeat hold with a validated capture path and further profiling of cold sample transfer/decode. Native measurements follow.

On December 20, 2026 UTC the owner heard four original-gain clips through Dell laptop speakers (owner-reported) from `sevenths-hold/generative-fm-sevenths-01-cold-listening/` and reported, “I don’t hear any problems or issues with these either.” The scoped listening receipt covers `context-0-081-representative-unflagged.wav`, `context-0-082-representative-unflagged.wav`, `context-0-001-below-threshold-window.wav` and `context-0-004-below-threshold-window+capture-discontinuity.wav`, including the longest below-threshold opening group and largest paired within-window frame count. These four excerpts had no audible issue reported. The remaining clips, complete frame continuity and physical platform-specific route acceptance remain open. The paired capture timestamp flags are retained.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| warm-replay | 1 / 1 / 0 | 2.542 | 3.63–3.679 | 8.66 | 163769 / 163769 / 162469 | — / 257227 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.63 | 3.074–3.124 | 8.725 | 141954 / 144247 / 133116 | 90224 / 263843 / 259405 | 3656505 |
| downloaded-warm | 1 / 1 / 0 | 1.478 | 2.337–2.383 | 8.7 | 143553 / 144015 / 138252 | 251113 / 392665 / 249105 | 3656505 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Timed out waiting for Search stations.
- `warm-replay`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 44 / 0, — / 64 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 8 / 48 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 92 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.
- `cached-media`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The native fresh-cold attempt failed before Play while waiting for Search stations. This actual setup miss remains in the denominator. The connected prime and replay, and downloaded cold/prime/replay, captured actual emulator output. The verified 3,656,505-byte downloaded pack matches its public Opus manifest payload count exactly, and the active downloaded runs verified airplane mode with Wi-Fi/mobile data disabled. Both replay conditions recreated the service audio document. Three measured playback captures provide candidate brackets only because of missing initial coverage and timestamp discontinuities. No complete onset quantiles are available. Native module/decode/render, local read bytes, media request counts and transferred bytes were unavailable as reported in the counter receipts. All five raw emulator WAV files (including the warm primes) are retained with lossless zstd SHA-256 readback verification, packet-time sidecars, and 15 original-gain indexed excerpts in their attempt directories. Native listening, physical devices and routes, interruption and same-context warm replay remain open. No guest OOM was observed during these Sevenths attempts.

A December 21 fresh-cold retry (`sevenths-native-fresh-cold-r2`) used the same configured 2 GiB default AVD. The launch log confirmed the same 2560 MiB automatic increase as the original Sevenths launch, with guest MemTotal 2,531,840 kB measured for this retry/Splash session. The retry observed actual readiness at 5.040 s and candidate first signal 6.482–6.526 s. It captured 8.699 s after first signal but lacked initial coverage and contained four packet-time discontinuity candidates, so complete latency quantiles remain unavailable. App pre/peak/retained PSS was 80,147 / 151,995 / 170,160 KiB, and WebView sampled peak PSS 257,831 KiB. App pre/peak/post CPU percentages were 0/100/0, with WebView peak 48%. The original setup miss and this measured retry remain separate attempts. The retry WAV and three indexed clips have SHA-verified lossless raw retention.

### Splash (`generative-fm-splash`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`splash-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 19 / 20 | 2.133 / 2.345 | 1.953 / 2.161 | 3 / 20 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 18 / 20 | 0.198 / 0.209 | 0.082 / 0.09 | 20 / 20 / 20 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 0.637 / 0.681 | 0.456 / 0.501 | 2 / 2 / 2 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 2.168 / 2.272 | 1.992 / 2.106 | 0 / 2 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 1 / 2 | 0.202 / 0.206 | 0.075 / 0.084 | 2 / 2 / 2 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 12.058 / 12.058 | 11.874 / 11.874 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 59.331 / 59.331 | 59.199 / 59.199 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 2.964 / 2.964 | 2.798 / 2.798 | 0 / 1 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 11.623 / 11.623 | 11.458 / 11.458 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 60.655 / 60.655 | 60.448 / 60.448 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 2.18 / 2.18 | 2.004 / 2.004 | 0 / 1 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 16.189 | 24 / 114.857 / 2507.8 | 0 / — / — | 33.42 | 1090.949 / 1053.676 | 20.997 / 18.808 | 0 / 1915.4 / 8.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.02 | 1065.965 / 1048.316 | 21.593 / 19.091 | 0 / 3.2 / 3.5 |
| 25 Mbps cached | 183 / 108 / 105 | 0 | 24 / 114.857 / 2424.7 | 0 / — / — | 27.29 | 1401.977 / 1249.027 | 21.668 / 16.821 | 0 / 422.8 / 6.4 |
| 25 Mbps cache-prime cold | 209 / 134 / 20 | 16.205 | 24 / 114.857 / 2268.8 | 0 / — / — | 31.59 | 1085.613 / 1029.887 | 21.077 / 18.383 | 0 / 1955 / 9.1 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 10.4 | 1063.043 / 1039.328 | 21.863 / 18.318 | 0 / 3.2 / 2.7 |
| 5 Mbps normal | 196 / 121 / 26 | 13.092 | 24 / 114.857 / 2252.3 | 0 / — / — | 51.65 | 1047.5 / 1036.156 | 18.539 / 16.257 | 0 / 11839.6 / 6.6 |
| 1 Mbps normal | 164 / 90 / 26 | 7.49 | 24 / 114.857 / 2564.9 | 0 / — / — | 132 | 960.445 / 941.348 | 21.805 / 13.702 | 0 / 59127.6 / 12.4 |
| 25 Mbps held index | 180 / 105 / 0 | 15.701 | 24 / 114.857 / 2591.8 | 0 / — / — | 29.28 | 1065.668 / 1011.395 | 21.342 / 18.497 | 70 / 2685.5 / 8.1 |
| 5 Mbps held index | 146 / 71 / 0 | 9.52 | 24 / 114.857 / 2306.2 | 0 / — / — | 40.63 | 993.406 / 992.727 | 20.628 / 16.897 | 86.7 / 11333.2 / 7.9 |
| 1 Mbps held index | 137 / 62 / 0 | 7.366 | 24 / 114.857 / 2759.8 | 0 / — / — | 126.22 | 958.797 / 956.906 | 20.909 / 12.948 | 224.5 / 60187.1 / 7.4 |
| 25 Mbps 30-minute hold | 212 / 134 / 20 | 16.205 | 24 / 114.857 / 2633.5 | 0 / — / — | 3123.14 | 1157.051 / 1131.594 | 49.599 / 28.404 | 0 / 1967.2 / 8.7 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 640/768, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 1536/1536, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 4224/4224, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.208 s and contiguous post-signal frames covering 90.042 s. Total captured signal windows cover 1806.222 s, with 4224 missing and 4224 overlapping frames, 44 below-threshold windows (including opening/Stop intervals), peak 0.063, maximum adjacent sample delta 0.002 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 639,098,880 raw bytes, SHA-256 `4fd77fcbb84f5fe59db4926233b13fb7876ba8fca7ab9a6734372af9c0be561c`. The 587,173,655 zstd bytes have SHA-256 `588d6e7cf47f1c883c26fbc4afd98f16e0e193f84488d927bf10bd2c57c7b96f`. Decompressed SHA-256 matched `4fd77fcbb84f5fe59db4926233b13fb7876ba8fca7ab9a6734372af9c0be561c`. 31 listening excerpts. Indexed event counts {'below-threshold-window': 21, 'capture-discontinuity': 35}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 29}.

Splash achieves its initial 95% within-three-seconds cold threshold and one-second warm threshold distribution in this shared-host reference. Its cold median first signal exceeds two seconds and readiness p95 exceeds two seconds. Both cache reopens are below 0.7 s. Normal 5/1 Mbps starts take about 12/59 s, while deliberately held-index starts take about 3/12/61 s for 25/5/1 Mbps. These receipts indicate transfer/decoding dominates fresh preparation. No offline rendering occurred in these attempts. Incomplete short capture observations remain separate from startup thresholds.

The hold spans the required 30-minute post-threshold wall-clock interval, includes a single below-threshold post-Play group (93,207 captured frames, 2.11 s), and retains 29 paired capture-discontinuity groups. The below-threshold interval is at startup, consistent with the measured 2.004 s readiness and immediate first authored note after scheduling. The largest within-window pair is 256 missing and 256 overlapping frames at context frame 7,610,624. No clipping or ≥0.25 adjacent-delta candidates were detected. The window snapshot accounted for exactly 638,417,920 available and expected bytes, with no probe errors. The full raw file also includes additional captured frames after the snapshot. Thirty-one unchanged-gain listening excerpts cover the initial below-threshold group, paired timestamps and unflagged passages. On December 21, 2026 UTC the owner heard through Dell laptop speakers (owner-reported) `context-0-030-representative-unflagged.wav`, `context-0-031-representative-unflagged.wav`, `context-0-001-below-threshold-window.wav` and `context-0-003-capture-discontinuity.wav` from the original-gain hold listening index, and reported “No audible problems heard.” The receipt explicitly covers two representative passages, the opening below-threshold group, and the largest paired within-window candidate. Other excerpts remain unclassified, and the paired timestamp flags require a validated repeat hold before continuous-capture acceptance. Further cold transfer/decode profiling is the supported startup action. The authored pitch-shift timing and warm scheduling should be retained. Native measurements follow.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 10.993 | 11.418–11.464 | 8.686 | 76184 / 147327 / 163747 | — / 249318 / — | — |
| warm-replay | 1 / 1 / 0 | 2.27 | 2.775–2.816 | 8.732 | 148271 / 148271 / 149572 | — / 259346 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.55 | 1.994–2.046 | 8.692 | 145160 / 148132 / 148826 | 91315 / 261239 / 253953 | 3656505 |
| downloaded-warm | 1 / 1 / 0 | 1.523 | 1.986–2.033 | 8.665 | 148442 / 148654 / 148772 | 253165 / 258567 / 257413 | 3656505 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 124 / 0, — / 28 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 44 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 92 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.
- `cached-media`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four connected/downloaded playback conditions observed actual emulator signal. The verified downloaded pack was 3,656,505 bytes, identical to the current public Opus manifest byte count, and both saved sessions verified airplane mode with Wi-Fi/mobile data disabled. The downloaded candidate brackets are near two seconds and the recreated service document prevents warm same-context acceptance. None of the four measured captures had pre-Play packet coverage, and three contain packet timestamp discontinuity candidates, so no complete latency quantile is available. Native transfer/request, local read and decode/render counters were unavailable. Six native raw WAVs (including two primes) were losslessly compressed with SHA-verified readback, with 13 original-gain indexed excerpts and packet sidecars retained. Native and physical-device listening and lifecycle acceptance remain open. The initial new AVD launch in this December 21 session was rejected before app mutation because a literal 2048 MiB guard disagreed with the SDK emulator’s automatic 2560 MiB default. The persistent configured AVD was still 2 GiB. Original Sevenths and Agua baseline launch logs independently confirm the same 2560 MiB automatic increase. The successful retry verified that runtime value and recorded guest MemTotal 2,531,840 kB. This is the established default fixture profile, distinct from the separately measured 4 GiB override.

### Substrate (`generative-fm-substrate`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`substrate-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 18 / 20 | 48.585 / 50.216 | 47.442 / 49.055 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 17 / 20 | 46.32 / 47.69 | 45.172 / 46.492 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 41.708 / 47.026 | 40.535 / 45.876 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 43.88 / 47.782 | 42.731 / 46.636 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 2 / 2 | 41.805 / 46.001 | 40.651 / 44.853 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 57.196 / 57.196 | 56.051 / 56.051 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 117.506 / 117.506 | 116.351 / 116.351 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 43.55 / 43.55 | 42.387 / 42.387 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 55.175 / 55.175 | 54.031 / 54.031 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 0 / 1 | 117.902 / 117.902 | 116.754 / 116.754 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 44.907 / 44.907 | 43.757 / 43.757 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 220 / 145 / 27 | 16.092 | 34 / 129.828 / 3444.2 | 73 / 484.945 / 39089.4 | 147.46 | 3479.891 / 2169.348 | 26.551 / 15.857 | 0 / 47401.4 / 2.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 72 / 484.945 / 39294.5 | 122.95 | 3603.789 / 2632.438 | 26.544 / 19.882 | 0 / 45155.3 / 1.2 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 34 / 129.828 / 3105.9 | 73 / 484.945 / 34261.2 | 129.08 | 3799.309 / 2819.633 | 26.521 / 14.814 | 0 / 40506.5 / 2.4 |
| 25 Mbps cache-prime cold | 220 / 145 / 27 | 16.072 | 34 / 129.828 / 3153.6 | 73 / 484.945 / 34769.2 | 132.53 | 3654.871 / 2443.516 | 25.683 / 16.169 | 0 / 42696.3 / 1.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 72 / 484.945 / 35012.1 | 112.19 | 3634.141 / 2316.371 | 24.876 / 14.774 | 0 / 40638.7 / 0.8 |
| 5 Mbps normal | 220 / 145 / 27 | 16.173 | 34 / 129.828 / 2913.5 | 73 / 484.945 / 34757.3 | 156.56 | 3927.742 / 2633.66 | 20.448 / 17.2 | 0 / 56019.7 / 2.1 |
| 1 Mbps normal | 217 / 142 / 27 | 14.856 | 34 / 129.828 / 2609 | 73 / 484.945 / 34813.6 | 260.17 | 3581.375 / 2321.75 | 21.135 / 15.292 | 0 / 116322.7 / 1.9 |
| 25 Mbps held index | 190 / 115 / 0 | 16.173 | 34 / 129.828 / 3604.3 | 73 / 484.945 / 34354.4 | 124.92 | 3900.789 / 2297.445 | 29.413 / 14.859 | 139.1 / 42215.5 / 1.8 |
| 5 Mbps held index | 190 / 115 / 0 | 16.173 | 34 / 129.828 / 2710.7 | 73 / 484.945 / 34762.5 | 148.11 | 3712.379 / 2582.922 | 20.926 / 19.365 | 89.4 / 53911.9 / 2 |
| 1 Mbps held index | 187 / 112 / 0 | 14.856 | 34 / 129.828 / 3234.3 | 73 / 484.945 / 34517.3 | 251.5 | 3589.586 / 2591.438 | 20.456 / 19.605 | 245.2 / 116480.8 / 2.3 |
| 25 Mbps 30-minute hold | 232 / 154 / 36 | 16.062 | 34 / 129.828 / 3141.3 | 73 / 484.945 / 36026.6 | 3013.63 | 3609.859 / 1325.34 | 45.519 / 40.937 | 0 / 43728.5 / 2.3 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 1408/1536, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 33 / 33. Missing/overlapping frames 768/768, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 33 / 33. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.4 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 33 / 0. Missing/overlapping frames 15488/15488, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.953 s and contiguous post-signal frames covering 37.04 s. Total captured signal windows cover 1847.771 s, with 15488 missing and 15488 overlapping frames, 448 below-threshold windows (including opening/Stop intervals), peak 0.052, maximum adjacent sample delta 0.002 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 654,402,560 raw bytes, SHA-256 `fe3d23ec41638983e576d68068ed684442855348e35bc9f58615684e8ca961dd`. The 586,954,418 zstd bytes have SHA-256 `74152bfe8bd51b0213b9523b68302cad66e7f54b18915ff496c9ff267c13581c`. Decompressed SHA-256 matched `fe3d23ec41638983e576d68068ed684442855348e35bc9f58615684e8ca961dd`. 92 listening excerpts. Indexed event counts {'below-threshold-window': 442, 'capture-discontinuity': 123}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 113}.

All 20 cold and 20 warm starts reached digital threshold, with 18 and 17 complete short post-threshold captures. None met the relevant three-second cold or one-second warm target. Both distributions are dominated by piece activation (median cold 47.401 s, warm 45.155 s), with 73 and 72 offline render observations on every cold and warm attempt respectively. Cold rendered allocation is exactly 508,502,020 bytes per attempt and warm 508,502,016. Summed median render interval times are 39.089 and 39.294 s. All cold attempts decoded 136,134,944 bytes across 34 observed calls. All warm attempts reused 33 selected sample URLs and recorded zero native decodes, yet repeat offline rendering persisted. Median sampled peak browser RSS was 3,648,929,792 cold, with observed maximum 3,995,348,992 bytes. No host OOM was observed. Both media-cached reopens (41.708 and 47.026 s) still decoded 34 times and rendered 73 times despite 106/107 page-level media cache hits. The normal 5/1 Mbps starts took 57.196/117.506 s. Held-index 25/5/1 Mbps starts took 43.550/55.175/117.902 s. Transfer costs add to repeat offline rendering under constrained bandwidth. These measured repeat activation costs support investigating the two unpublished rendered-group fallbacks while preserving the authored pitch shifts, reverbs, note timing and envelopes. Final priority assignment is part of the full-catalog ranking.

The held station spans 1,800.953 s of post-threshold wall time and has 1,847.771 s total sampled output. Its guarded raw recorder reports no probe errors and matched the exact expected/available snapshot size of 653,757,440 bytes. The final raw file includes extra post-snapshot frames, and the full byte-for-byte SHA-verified archive retains those frames. Paired render coordinate candidates total 15,488 missing and 15,488 overlapping frames. The longest strict initial contiguous post-threshold interval is 37.040 s. There are no clipping or ≥0.25 adjacent-delta candidates. One post-Play below-threshold group contains 1,979,442 captured frames (44.885 s), largely attributable to the measured 43.757 s readiness delay followed by the authored 1 s note scheduling and linear attack. The preparation latency supports a startup optimization candidate. The authored note scheduling and attack account for the subsequent musical onset interval. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-091-representative-unflagged.wav`, `context-0-092-representative-unflagged.wav`, `context-0-004-below-threshold-window-end.wav` and `context-0-089-capture-discontinuity.wav` and reported “I don’t hear any audible issues.” This covers two representative passages, the end of the preparation/onset interval, and a paired frame-coordinate candidate. The other indexed original-gain clips and physical-route acceptance remain open.

A separate two-minute known-PCM control from the #276 campaign on December 21 compared 5,289,327 consecutive captured active frames against its generated source with zero mismatches and zero maximum sample error, while the coordinate detector retained paired 256 missing and 256 overlapping active-region frame flags. The final 2,673 expected control frames were unobserved. The diagnostic establishes a coordinate false positive on the known control. The real Substrate/Sevenths/Splash discontinuity evidence and full continuous capture remain unresolved. Default native evidence follows.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 75518 / 140569 / — | — / 2831796 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 147792 / 152476 / — | 92936 / 2846649 / — | 4147689 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 4147689 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / —, 0 / 104 / —. PCM attachment covered true, service session reused —, packet timestamp discontinuities 102, coverage reasons ['timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/— with attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four ordinary connected/saved playback conditions failed under the verified default AVD profile. Guest `MemTotal` was 2,531,836 kB. Both downloaded conditions established the correct verified 4,147,689-byte pack (matches the public Opus manifest) and airplane mode with Wi-Fi and data disabled. Connected cold and saved cold died during preparation, while both requested warm attempts failed during their required prime. The downloaded-warm prime alone recorded a candidate onset 38.705–38.732 s before the renderer closed, with 1,070 packet timing discontinuity candidates and incomplete hold. It belongs to the failed prime. The requested warm replay never began. The other actual failed prep/prime captures contain no threshold crossing. Both primes are retained as separate receipts: connected-prime app/WebView peak sampled PSS 146,180/2,832,744 KiB, saved-prime 151,740/2,817,817 KiB. Their WebView peak sampled CPU was 104% each. The current native Java media interception retains no HTTP media cache. Transfer, request, module/decode/render and local-read counters were unavailable. Four raw incomplete PCM files (including both primes) were losslessly compressed with SHA-256 readback verification and 13 original-gain indexed excerpts, with packet timing sidecars retained.

The guarded synthetic guest log explicitly identifies three active WebView renderer low-memory kills on December 21 UTC. Connected cold at 01:31:05.358, with guest swap 80 kB below 189,884 kB and 365% thrashing. Connected warm prime at 01:33:42.346, with 148 kB swap and 312% thrashing. Downloaded cold at 01:36:32.898, with 12 kB swap and 314% thrashing. Each was followed by a chromium renderer crash. Downloaded warm prime renderer died at 01:38:14.521, with chromium crash and ActivityManager memory-pressure records. Its precise killer message was not separately retained. The sampled WebView PSS peaks, explicit guest low-memory kills, and repeated target closure establish a reproducible default synthetic-profile resource limitation. Owner physical device behavior remains unmeasured. The separately authorized 4 GiB comparison follows.

#### Separately measured 4 GiB synthetic profile

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, guest MemTotal 4,013,804 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 49.113 | 50.564–50.606 | 8.707 | 75809 / 142789 / 122263 | — / 3321574 / — | — |
| warm-replay | 1 / 1 / 0 | 48.391 | 49.741–49.784 | 8.688 | 132276 / 138182 / 132415 | — / 3390110 / — | — |
| downloaded-cold | 1 / 1 / 0 | 48.399 | 49.696–49.742 | 8.737 | 160506 / 160917 / 113629 | 96598 / 3492122 / 3501171 | 4147689 |
| downloaded-warm | 1 / 1 / 0 | 48.633 | 49.946–49.992 | 8.747 | 115413 / 121014 / 110968 | 2602014 / 3626387 / 3639981 | 4147689 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, — / 104 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / 0, 0 / 192 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 7, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, 0 / 112 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 7, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified on these attempts.

All four measured 4 GiB conditions observed actual output and completed the short requested playback observation followed by UI Stop. This establishes a playback capability difference between the default guest and the separately measured larger guest, while all candidate onsets remain more than 49 s. Every measured PCM capture retains initial-coverage-missing and timestamp-discontinuity reasons, so no complete latency quantile is available. Both warm replays recreated the service document, retaining the warm-cache limitation. Verified saved pack bytes and offline connectivity matched the ordinary default attempt. The 4 GiB downloaded-warm sampled WebView PSS reached 3,626,387 KiB during playback and retained 3,639,981 KiB after Stop, consistent with substantial attributed memory pressure worthy of further investigation. Native transfer, request, local-read and module/decode/render counters remain unavailable. All six PCM captures (including warm primes) have lossless SHA-256 readback verification, original packet sidecars and 26 indexed listening clips.

The scoped larger-guest logs through the final saved warm attempt show chromium renderer crash messages at 02:17:22.301, 02:18:36.199 and 02:19:42.075 UTC. The corresponding approximate final captured active signal times, using each Play bracket upper estimate plus post-signal captured seconds, are 02:17:20.410 (connected cold), 02:18:34.313 (connected prime) and 02:19:40.404 (connected replay). Those messages occur about 1.9, 1.9 and 1.7 seconds after the respective final captured signal estimates. The attempts reported observation complete and UI Stop. The scoped guest log identified one background WebView service low-watermark kill at 02:21:08.487 and contains no explicit active isolated-renderer LMK for the measured 4 GiB attempts through the scoped capture. The renderer crash cause and full lifecycle stability remain open despite actual playback observed on every short condition.

A first launch admission stopped before emulator mutation because the previous task’s emulator serial remained in a stale ADB list while the console connection was refused. The previous fixture owner and exact local ADB/process checks established natural transport removal at 02:15 UTC before retrying. The successful 4 GiB wrapper verified host available memory above 10 GiB at admission, exact task fixture marker, installed APK hash and transient override, then stopped the task emulator. Persistent AVD config SHA-256 before and after is identical and `hw.ramSize = 2G` remains in that config. Full device stability, physical-device compatibility and musical fidelity remain open for the larger guest profile. The measured default LMK limitation, repeat rendering activation cost and high larger-guest memory footprint support further preparation work and individual device profiling. Final optimization priority and all changes remain separate catalog decisions.

### Timbral Oscillations (`generative-fm-timbral-oscillations`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`timbral-oscillations-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 20 / 20 | 16.318 / 17.104 | 16.13 / 16.957 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 20 / 20 | 14.255 / 14.605 | 14.073 / 14.413 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 14.576 / 14.982 | 14.392 / 14.829 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 16.096 / 17.534 | 15.92 / 17.38 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 2 / 2 | 14.137 / 14.513 | 13.951 / 14.333 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 24.651 / 24.651 | 24.487 / 24.487 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 71.543 / 71.543 | 71.365 / 71.365 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 17.3 / 17.3 | 17.114 / 17.114 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 26.711 / 26.711 | 26.558 / 26.558 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 72.789 / 72.789 | 72.615 / 72.615 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 14.183 / 14.183 | 14.004 / 14.004 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 223 / 134 / 20 | 16.181 | 24 / 114.857 / 2776.2 | 16 / 69.852 / 10349.3 | 68.33 | 1234.941 / 1225.848 | 29.997 / 25.228 | 0 / 16029.1 / 72.7 |
| 25 Mbps warm | 15 / 1 / 1 | 0 | 0 / — / — | 14 / 69.852 / 10384.8 | 47.81 | 1366.906 / 1306.59 | 30.336 / 22.287 | 0 / 14002.9 / 49.9 |
| 25 Mbps cached | 197 / 108 / 105 | 0 | 24 / 114.857 / 2705 | 16 / 69.852 / 10221.7 | 64.61 | 1456.707 / 1455.145 | 29.733 / 20.512 | 0 / 14281.5 / 66.9 |
| 25 Mbps cache-prime cold | 223 / 134 / 20 | 16.172 | 24 / 114.857 / 2945.5 | 16 / 69.852 / 10444.9 | 68.31 | 1188.043 / 1184.344 | 29.775 / 25.049 | 0 / 15807.9 / 69.7 |
| 25 Mbps cache-prime warm | 15 / 1 / 1 | 0 | 0 / — / — | 14 / 69.852 / 10210.8 | 48.8 | 1355.062 / 1285.73 | 30.961 / 22.024 | 0 / 13892.7 / 46 |
| 5 Mbps normal | 223 / 134 / 26 | 15.698 | 24 / 114.857 / 2245.5 | 16 / 69.852 / 9163 | 81.45 | 1224.023 / 1220.133 | 23.266 / 16.921 | 0 / 24391.9 / 66 |
| 1 Mbps normal | 189 / 100 / 26 | 9.377 | 24 / 114.857 / 2575.8 | 16 / 69.852 / 8978.7 | 159.41 | 1127.168 / 1113.133 | 23.378 / 16.969 | 0 / 71279.3 / 56.9 |
| 25 Mbps held index | 194 / 105 / 0 | 15.699 | 24 / 114.857 / 2794.8 | 16 / 69.852 / 10497.7 | 65.15 | 1212.348 / 1192.844 | 32.345 / 20.615 | 48.9 / 16963.3 / 70.3 |
| 5 Mbps held index | 194 / 105 / 0 | 15.699 | 24 / 114.857 / 2667.3 | 16 / 69.852 / 10534.2 | 85.32 | 1219.312 / 1208.867 | 26.253 / 17.814 | 135.7 / 26280.1 / 69.5 |
| 1 Mbps held index | 154 / 65 / 0 | 8.339 | 24 / 114.857 / 2363.1 | 16 / 69.852 / 9347.7 | 157.28 | 1129.676 / 1120.742 | 25.075 / 23.191 | 159 / 72356.7 / 69 |
| 25 Mbps 30-minute hold | 226 / 134 / 20 | 16.192 | 24 / 114.857 / 2389.3 | 16 / 69.852 / 9119 | 3132.88 | 1308.625 / 1290.211 | 47.364 / 30.019 | 0 / 13919.5 / 57.4 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 1664/1664, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 4736/4608, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 384/512, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 512/512, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.623 s and contiguous post-signal frames covering 924.716 s. Total captured signal windows cover 1816.686 s, with 512 missing and 512 overlapping frames, 231 below-threshold windows (including opening/Stop intervals), peak 0.059, maximum adjacent sample delta 0.011 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 643,435,520 raw bytes, SHA-256 `a704d5884d54d0b0b61b01894af43587531a3271e0da7da7d4f29aa4e4c79712`. The 589,637,174 zstd bytes have SHA-256 `a2e0eec26913d0ce1af7da73a52e71a5c2f8eaad134f095ae2632ef4727ac1be`. Decompressed SHA-256 matched `a704d5884d54d0b0b61b01894af43587531a3271e0da7da7d4f29aa4e4c79712`. 18 listening excerpts. Indexed event counts {'below-threshold-window': 226, 'capture-discontinuity': 4}. Group counts {'below-threshold-window': 25, 'capture-discontinuity': 4}.

All 20 cold and 20 warm post-threshold five-second captures completed. None met the relevant cold three-second or warm one-second startup threshold. Cold median activation was 16.029 s and warm 14.003 s. Every cold attempt performed 16 offline renders (73,245,204 allocation bytes) and every warm attempt 14 renders (73,244,688 bytes), with median summed render intervals 10.349 and 10.385 s. All warm attempts reused 23 selected sample URLs in decoded memory and performed zero new decodes. Repeat offline rendering dominates the warm delay. Sampled median peak browser RSS was 1,294,929,920 bytes cold and 1,433,305,088 bytes warm. Both media-cached reopens (14.576 and 14.982 s) still decoded 24 times and rendered 16 times despite 105/106 page-level cache hits. Normal 5/1 Mbps starts reached threshold in 24.651/71.543 s and held-index 25/5/1 Mbps in 17.300/26.711/72.789 s. Although all requested active five-second reference intervals met the strict capture criteria, the full per-attempt observation windows include 1,664 missing/1,664 overlapping coordinate frames across cold receipts and 4,736 missing/4,608 overlaps across warm receipts. The known-PCM control diagnostic and full station listening remain relevant. The measured startup costs support considering the unpublished Freeverb rendered group, preserving the live modulated graph.

The guarded sustained hold spans 1,800.623 s post-threshold wall time and 1,816.686 s of total sampled frames, with 924.716 s of strict initial contiguous post-threshold coverage. It retained four paired coordinate candidates totaling 512 missing and 512 overlapping frames, and no probe errors, clipping or detector abrupt-change candidates. Snapshot raw expected and available bytes matched exactly at 642,826,240. The complete later file contains 643,435,520 bytes, including additional frames after the snapshot. Its archive is verified losslessly. The longest post-Play below-threshold group is 624,039 captured frames (14.150 s), primarily activation delay as readiness occurs at 14.004 s and initial threshold at 14.183 s. The longest subsequent quiet passage contains 147,840 frames (3.352 s), pending musical classification given the authored phrase schedule, feedback and modulation. The strongest paired coordinate count within a window is 128 missing and 128 overlapping frames at context frame 76,472,320. Eighteen unchanged-gain clips include the onset transition, later quiet passages, each paired coordinate candidate group and unflagged representative passages. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-017-representative-unflagged.wav`, `context-0-005-below-threshold-window.wav` and `context-0-015-capture-discontinuity.wav` from the exact original-gain index and reported “No audible issues heard.” This covers the representative midpoint, longest post-onset below-threshold passage and a paired frame candidate. The remaining excerpts and physical-route quality and complete coverage remain open. Native evidence follows.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 75803 / 134946 / — | — / 325174 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 146540 / 149678 / — | 91740 / 317156 / — | 3656505 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 3656505 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / —, — / 92 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / —, 0 / 96 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four connected/downloaded default conditions failed before first measured readiness or output signal. Both warm measured attempts were blocked by failed priming. Connected cold and saved cold actual captures and both primes retain pre-threshold PCM, packet receipts and resource sampling. The verified 3,656,505-byte saved pack matches the Opus manifest, and both saved attempts confirmed airplane mode with Wi-Fi/mobile data disabled. App sampled peaks for the four actual prep/prime attempts ranged from 134,946 to 154,181 KiB, while attributed WebView sampled peaks ranged from 317,156 to 335,141 KiB. Both warm primes failed before the measured replay. Their App/WebView sampled peaks were 154,181/322,801 KiB connected and 150,389/335,141 KiB saved. All four captured PCM files have SHA-verified lossless retention and 12 indexed clips of the incomplete output intervals. Native media counters remained unavailable.

The actual service logs identify the following BUFFERING-to-ERROR times on December 21 UTC. Cold connected 03:11:50.165 to 03:12:50.168 (60.003 s). Connected warm prime 03:14:39.275 to 03:15:39.279 (60.004 s). Saved cold 03:17:48.480 to 03:18:48.482 (60.002 s). Saved warm prime 03:19:41.233 to 03:20:41.234 (60.001 s). The installed runtime source `NativeAudioService.kt` defines `STARTUP_TIMEOUT_MILLIS = 60_000L` and posts `failStation(request)` when `stationActive` is false. These observed precise failure times are consistent with that watchdog and its subsequent target/renderer closure. The underlying cause of preparation failing to reach active status remains unresolved. Scoped logs contained unrelated boot low-memory events, with no explicit active isolated-WebView renderer low-memory kill captured during these four failed attempts. The evidence supports a repeatable default-native startup timeout investigation with the current watchdog duration and no runtime change in this baseline. Physical-device behavior and musical listening remain pending for native playback. The warmed online and verified downloaded paths remain incomplete under the measured default profile.

### Transmission (`generative-fm-transmission`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`transmission-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 18 / 20 | 2.518 / 2.586 | 1.389 / 1.454 | 0 / 20 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 18 / 20 | 1.181 / 1.187 | 0.089 / 0.102 | 20 / 20 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 1.516 / 1.521 | 0.38 / 0.386 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 2.502 / 2.571 | 1.367 / 1.462 | 0 / 2 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 1 / 2 | 1.173 / 1.183 | 0.091 / 0.095 | 2 / 2 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 9.399 / 9.399 | 8.274 / 8.274 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 43.895 / 43.895 | 42.755 / 42.755 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 3.095 / 3.095 | 1.962 / 1.962 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 9.395 / 9.395 | 8.265 / 8.265 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 43.767 / 43.767 | 42.645 / 42.645 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 2.499 / 2.499 | 1.366 / 1.366 | 0 / 1 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 187 / 112 / 9 | 15.129 | 13 / 70.02 / 1609.9 | 0 / — / — | 33.89 | 1034.383 / 1002.746 | 21.532 / 19.056 | 0 / 1341.4 / 18.6 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.81 | 1012.781 / 1005.695 | 22.552 / 19.772 | 0 / 17.1 / 13.5 |
| 25 Mbps cached | 172 / 97 / 94 | 0 | 13 / 70.02 / 2000.7 | 0 / — / — | 30.8 | 1391.633 / 1225.547 | 21.474 / 16.431 | 0 / 332.3 / 15.9 |
| 25 Mbps cache-prime cold | 187 / 112 / 9 | 15.137 | 13 / 70.02 / 1571.3 | 0 / — / — | 34.19 | 1031.82 / 1009.156 | 21.349 / 16.824 | 0 / 1317.2 / 16.9 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.75 | 1012.43 / 1009.84 | 21.769 / 19.531 | 0 / 15.5 / 12.7 |
| 5 Mbps normal | 174 / 99 / 15 | 11.511 | 13 / 70.02 / 2124.9 | 0 / — / — | 47.3 | 1002.449 / 1001.48 | 22.689 / 21.775 | 0 / 8211.5 / 32.5 |
| 1 Mbps normal | 144 / 69 / 15 | 6.091 | 13 / 70.02 / 1484.4 | 0 / — / — | 105.08 | 923.59 / 893.891 | 17.994 / 14.217 | 0 / 42707.7 / 18.3 |
| 25 Mbps held index | 169 / 94 / 0 | 14.427 | 13 / 70.02 / 1501.8 | 0 / — / — | 27.83 | 1010.512 / 983.781 | 22.056 / 22.056 | 47.3 / 1854.1 / 18.9 |
| 5 Mbps held index | 135 / 60 / 0 | 8.246 | 13 / 70.02 / 1684.1 | 0 / — / — | 39.17 | 953.215 / 953.215 | 22.284 / 22.284 | 62.7 / 8143.8 / 28.6 |
| 1 Mbps held index | 120 / 45 / 0 | 5.449 | 13 / 70.02 / 1579.2 | 0 / — / — | 98.66 | 930.414 / 898.023 | 19.581 / 13.384 | 136.2 / 42457.2 / 19.1 |
| 25 Mbps 30-minute hold | 190 / 112 / 12 | 14.427 | 13 / 70.02 / 2041.2 | 0 / — / — | 3068.12 | 1126.805 / 1126.805 | 56.472 / 44.101 | 0 / 1316.3 / 17.8 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 1408/1408, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 12 / 12. Missing/overlapping frames 4736/4736, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 12 / 12. Missing/overlapping frames 1024/1024, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 12 / 0. Missing/overlapping frames 6016/6016, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.008 s and contiguous post-signal frames covering 54.056 s. Total captured signal windows cover 1805.816 s, with 6016 missing and 6016 overlapping frames, 42 below-threshold windows (including opening/Stop intervals), peak 0.073, maximum adjacent sample delta 0.004 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 639,027,200 raw bytes, SHA-256 `c403947b3dd649dfba2217c9ac9e5a2dc2cb77e27b79e73dde6467c46a4d1cc1`. The 587,605,117 zstd bytes have SHA-256 `d4d318419402a2a94d6eb1f3c32f62c2929971a8b61aae1756a230f8832a5e65`. Decompressed SHA-256 matched `c403947b3dd649dfba2217c9ac9e5a2dc2cb77e27b79e73dde6467c46a4d1cc1`. 44 listening excerpts. Indexed event counts {'below-threshold-window': 24, 'capture-discontinuity': 47}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 45}.

In the later serialized modern reference all 20 cold and 20 warm starts reached digital threshold. The five-second contiguous hold completed in 18/20 cold and 18/20 warm observations. Cold first-signal p95 2.586 s and all 20 within three seconds reach the initial 95% threshold condition. The raw cold median 2.518 s exceeds the two-second goal. Warm readiness p95 is 0.102 s and the first-signal p95 1.187 s misses the one-second goal. The authored one-second opening chord/synth offset plausibly explains the consistent roughly 1.09 s delay after warm readiness. A musical fidelity decision should preserve the authored delay. All cold attempts selected 12 sample URLs with 13 decode observations and zero offline render observations. All warm attempts reused the 12 selected decoded memory URLs, with zero decode or offline render observations. Median activation time 1.341 s cold and 17.1 ms warm supports retaining the already-published compatible rendered piano sample group. Both media-cached reopens reached threshold at 1.516 and 1.521 s with 94/96 page-level cache hits, 13 decodes each and zero offline rendering. Normal 5/1 Mbps starts took 9.399/43.895 s. Held-index 25/5/1 Mbps starts took 3.095/9.395/43.767 s with one held index request released per Play and no prewarm use. These slower network results identify transfer/decode limits even with the compatible prepared asset group.

This separately scheduled wall-clock hold began during the #278 At Sunrise short reference lock, explicitly allowing shared host startup workload. Its short startup observation is distinct from the subsequent serialized 20 cold/20 warm modern reference. The published piano render group was selected via 12 sample URLs, with 13 decode observations and zero offline render observations. The measured activation was 1.316 s, readiness 1.366 s and first digital threshold 2.499 s. The 1.133 s readiness-to-signal interval is consistent with the generator’s authored one-second starting chord/synth schedule. The longest and only post-Play below-threshold group spans 106,199 captured frames (2.408 s), including preparation and scheduled onset.

The sustained observation spans 1,800.008 s post-threshold wall time, with 1,805.816 s total sampled output. The guarded recorder retained exact snapshot expected/available byte length 638,453,760 and zero probe errors. The complete raw file includes subsequent frames, and its entire byte sequence is SHA-verified through lossless archive readback. Strict continuous coverage ended at 54.056 s due to paired coordinate discontinuity candidates, totaling 6,016 missing and 6,016 overlapping frames. The strongest within-window pair is 256 missing and 256 overlapping frames at context frame 71,378,560. There are no clipping or detector abrupt-change candidates. Forty-four original-gain excerpts retain the opening below-threshold group, paired coordinates and unflagged passages. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-001-below-threshold-window+capture-discontinuity.wav`, `context-0-038-capture-discontinuity.wav`, `context-0-043-representative-unflagged.wav` and `context-0-044-representative-unflagged.wav` from the exact indexed hold, and reported “No audible problems heard.” This receipt covers the opening and boundary candidates and middle/late representative passages. Remaining clips and full physical/capture coverage remain open. Installed engineering measurements follow.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 5.655 | 7.117–7.164 | 8.677 | 81355 / 154790 / 173206 | — / 207268 / — | — |
| warm-replay | 1 / 1 / 0 | 1.535 | 3.019–3.065 | 8.658 | 172590 / 172590 / 170743 | — / 209557 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.28 | 2.751–2.795 | 8.691 | 145758 / 148574 / 149380 | 95649 / 222544 / 226528 | 5984279 |
| downloaded-warm | 1 / 1 / 0 | 1.082 | 2.556–2.598 | 8.669 | 149078 / 149310 / 149348 | 214969 / 313713 / 141163 | 5984279 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 112 / 0, — / 20 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 8 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 44 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four measured connected/downloaded conditions observed actual emulator signal. The verified 5,984,279-byte public Opus manifest payload was also the exact bytes of both downloaded packs. Both saved runs verified airplane mode with Wi-Fi and mobile data disabled. Connected and downloaded Stop/Play replay each recreated the service document, and all four measured PCM captures had incomplete initial coverage and/or timestamp discontinuity candidates as individually recorded. Startup candidate brackets remain outside complete quantiles. The saved measurements reduce readiness compared with the connected cold attempt. Authored one-second delayed chord/synth scheduling remains relevant to post-readiness signal timing. Six native raw WAV files including the warm primes are losslessly SHA-verified with packet timing and 12 original-gain indexed excerpts. Native module/decode/render/local-read and media counter values remain unavailable where recorded. Both stations used the same verified default launch with persistent 2G AVD and auto-increased runtime2560 MiB, actual guest MemTotal2,531,836 kB. Physical-device listening, complete capture, and native same-context warm acceptance remain open.

### Uun (`generative-fm-uun`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`uun-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 18 / 20 | 3.034 / 3.28 | 1.913 / 2.16 | 0 / 7 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 14 / 20 | 1.157 / 1.164 | 0.09 / 0.103 | 20 / 20 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 1.614 / 1.664 | 0.49 / 0.531 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 3.052 / 3.909 | 1.926 / 2.779 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 1 / 2 | 1.153 / 1.158 | 0.089 / 0.093 | 2 / 2 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 13.246 / 13.246 | 12.11 / 12.11 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 59.827 / 59.827 | 58.704 / 58.704 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 3.073 / 3.073 | 1.941 / 1.941 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 12.697 / 12.697 | 11.554 / 11.554 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 61.184 / 61.184 | 60.104 / 60.104 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 3.615 / 3.615 | 2.5 / 2.5 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 16.177 | 24 / 114.857 / 2731.1 | 0 / — / — | 35.34 | 1085.883 / 1045.773 | 21.189 / 19.21 | 0 / 1863.3 / 9.7 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.48 | 1058.645 / 1048.781 | 21.716 / 19.82 | 0 / 4 / 4.5 |
| 25 Mbps cached | 160 / 85 / 84 | 0 | 24 / 114.857 / 2924.1 | 0 / — / — | 23.54 | 1349.543 / 1216.707 | 19.536 / 17.387 | 0 / 450.4 / 9.6 |
| 25 Mbps cache-prime cold | 209 / 134 / 20 | 16.204 | 24 / 114.857 / 2556.7 | 0 / — / — | 33.52 | 1041.172 / 1023.371 | 20.902 / 19.077 | 0 / 1877.7 / 8.5 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.65 | 1017.664 / 1010.824 | 21.427 / 17.524 | 0 / 3.9 / 3.9 |
| 5 Mbps normal | 203 / 128 / 26 | 13.639 | 24 / 114.857 / 3088.8 | 0 / — / — | 54.34 | 1053.227 / 1053.227 | 19.914 / 15.58 | 0 / 12068.6 / 9 |
| 1 Mbps normal | 166 / 91 / 26 | 7.49 | 24 / 114.857 / 2429 | 0 / — / — | 132.48 | 959.418 / 959.418 | 17.817 / 14.36 | 0 / 58661.4 / 10.9 |
| 25 Mbps held index | 180 / 105 / 0 | 15.7 | 24 / 114.857 / 3273.7 | 0 / — / — | 26.4 | 1029.039 / 1001.656 | 21.505 / 21.425 | 90 / 1806.2 / 10.3 |
| 5 Mbps held index | 155 / 80 / 0 | 11.267 | 24 / 114.857 / 2575.8 | 0 / — / — | 45.08 | 1007.121 / 1007.121 | 21.74 / 18.49 | 113.1 / 11398.6 / 9.1 |
| 1 Mbps held index | 137 / 62 / 0 | 7.49 | 24 / 114.857 / 3079.3 | 0 / — / — | 124.94 | 952.887 / 940.949 | 20.18 / 13.377 | 139.1 / 59880.8 / 12.8 |
| 25 Mbps 30-minute hold | 212 / 134 / 24 | 15.701 | 24 / 114.857 / 3812.8 | 0 / — / — | 3060.47 | 1224.309 / 1218.012 | 64.926 / 50.545 | 0 / 2452.9 / 12.2 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 768/768, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 2432/2432, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 23 / 23. Missing/overlapping frames 384/384, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 23 / 0. Missing/overlapping frames 9216/9216, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.894 s and contiguous post-signal frames covering 29.92 s. Total captured signal windows cover 1808.051 s, with 9216 missing and 9216 overlapping frames, 55 below-threshold windows (including opening/Stop intervals), peak 0.07, maximum adjacent sample delta 0.005 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 639,600,640 raw bytes, SHA-256 `aa863eddfcb9452d75f4a0132d547888457406c2e8a2c5798c6c915d3bec14ad`. The 588,812,520 zstd bytes have SHA-256 `368a103aa03c4b04c7195b1fd68a1f69d050eeeb1912202401546c2911558de9`. Decompressed SHA-256 matched `aa863eddfcb9452d75f4a0132d547888457406c2e8a2c5798c6c915d3bec14ad`. 60 listening excerpts. Indexed event counts {'below-threshold-window': 36, 'capture-discontinuity': 72}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 68}.

In the later serialized modern reference all 20 cold and warm attempts detected digital threshold. The five-second active capture completed in 18/20 cold and 14/20 warm attempts. Cold p50 3.034 s and p95 3.280 s miss the startup target, with 7/20 thresholds within three seconds and zero within two seconds. The warm p50/p95 1.157/1.164 s also misses the raw one-second threshold while warm readiness p95 is 0.103 s and activation median 4 ms. The authored initial chord/trill timing near one second plausibly contributes to the 1.067 s difference from warm median readiness. Every cold attempt decoded 24 times and rendered zero times. Every warm attempt reused 23 source sample URLs in decoded memory and recorded no new decode or offline render, supporting preparation/cache profiling while preserving the piano composition and note timing. Cache reopens reached threshold in 1.614/1.664 s with 84/105 page-level media cache hits and 24 decodes each. Normal 5/1 Mbps starts took 13.246/59.827 s. Held-index 25/5/1 Mbps took 3.073/12.697/61.184 s with one real held index request released by each Play. These data retain cold transfer and activation costs independently of note scheduling.

The Uun extended hold began independently under an explicitly shared host workload, including another cohort’s synthetic native measurements. Its startup observation is separate from the subsequent serialized 20 cold/20 warm modern reference. This run selected 23 source piano sample URLs, recorded 24 decodes and zero offline renders, and activated the piece in 2.453 s. Readiness arrived at 2.500 s and first detected threshold at 3.615 s. The 1.115 s readiness-to-signal interval is consistent with the authored randomized chord/trill entrance near one second. The only post-Play below-threshold group spans 157,269 observed frames (3.566 s), covering preparation and scheduled note onset.

The sustained wall interval covers 1,800.894 s post-threshold with 1,808.051 s total sampled frames. The strict initial contiguous segment was 29.920 s, ending at a render-coordinate discontinuity candidate. There are paired 9,216 missing and 9,216 overlapping frame counts across 68 groups, and no clipping, abrupt-change or recorder-error candidates. The guarded raw recorder matched snapshot expected/available bytes exactly at 638,991,360. The final raw file contains subsequent frames and is retained losslessly with SHA-verified readback. Sixty original-gain clips include every coordinate candidate group, the opening threshold group and three unflagged representative passages. The strongest paired within-window count is 128 missing plus 128 overlapping frames at context frame 78,228,480. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-001-below-threshold-window.wav`, `context-0-057-capture-discontinuity.wav`, `context-0-059-representative-unflagged.wav` and `context-0-060-representative-unflagged.wav` and reported “I don’t hear any audible issues.” This scoped receipt covers the opening, paired coordinate boundary and mid/late representative passages. Remaining clips and physical/continuous-capture verification remain open. Installed measurements follow.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 10.331 | 11.762–11.813 | 8.743 | 72187 / 139182 / 150092 | — / 253521 / — | — |
| warm-replay | 1 / 1 / 0 | 2.392 | 3.734–3.785 | 8.688 | 154228 / 157045 / 159790 | — / 258581 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.624 | 2.981–3.031 | 8.617 | 144195 / 148854 / 149912 | 89386 / 260121 / 253201 | 3656505 |
| downloaded-warm | 1 / 1 / 0 | 1.644 | 3.047–3.096 | 8.724 | 149390 / 150171 / 150209 | 253540 / 260220 / 258502 | 3656505 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 112 / 0, — / 36 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 4, — / 56 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, 0 / 108 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 44 / 0, 0 / 108 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays. Same-audio-context cache reuse remains unverified.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four connected/downloaded measured attempts observed actual emulator PCM and completed short playback observation with UI Stop, while the captured PCM coverage remains incomplete. The verified saved 3,656,505-byte pack matches the public Opus payload count and both offline sessions verified airplane mode with Wi-Fi and mobile data disabled. The warm replay conditions recreated the audio service document. Cold connected startup candidate exceeded 11 s, both downloaded conditions were around three seconds, and authored piano onset timing remains relevant after readiness. Startup distributions exclude incomplete captures and remain unavailable on this engineering profile. Six raw emulator PCM files (including the two warm primes) retain lossless SHA-256 readback verification, packet timing sidecars and 16 original-gain indexed excerpts. Native transfer/request, module/decode/render and local-read counters remain unavailable as individually recorded. The actual default synthetic fixture launched at runtime2560 MiB and guest MemTotal2,531,828 kB. Native listening, physical-device route, full continuity and interruption acceptance remain open.

### Western Medicine (`generative-fm-western-medicine`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`western-medicine-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 17 / 20 | 96.918 / 100.419 | 96.42 / 99.955 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 18 / 20 | 93.281 / 96.478 | 92.751 / 95.342 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 1 / 2 | 93.235 / 94.287 | 93.043 / 93.088 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 94.311 / 96.58 | 93.175 / 96.389 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 2 / 2 | 91.301 / 93.898 | 91.09 / 92.712 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 120.115 / 120.115 | 119.936 / 119.936 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 225.33 / 225.33 | 224.212 / 224.212 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 0 / 1 | 97.677 / 97.677 | 97.486 / 97.486 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 116.035 / 116.035 | 115.858 / 115.858 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 226.529 / 226.529 | 225.405 / 225.405 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 89.894 / 89.894 | 89.697 / 89.697 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 247 / 172 / 21 | 19.678 | 61 / 217.85 / 5543.4 | 97 / 775.053 / 81978.2 | 268.29 | 3195.18 / 1970.289 | 22.215 / 17.795 | 0 / 96370.4 / 11.8 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 96 / 775.053 / 82085.2 | 239.75 | 3395.398 / 2117.914 | 21.809 / 17.411 | 0 / 92722.3 / 8.2 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 61 / 217.85 / 6165.5 | 97 / 775.053 / 81206.8 | 259.21 | 3367.156 / 2304.062 | 22.265 / 14.973 | 0 / 93004.2 / 6.7 |
| 25 Mbps cache-prime cold | 247 / 172 / 21 | 19.668 | 61 / 217.85 / 5396.4 | 97 / 775.053 / 78696.5 | 261.64 | 3122.734 / 2124.34 | 22.061 / 15.309 | 0 / 93140.6 / 4.5 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 96 / 775.053 / 80699.9 | 232.4 | 3364.484 / 2199.172 | 26.818 / 16.319 | 0 / 91063.4 / 8.5 |
| 5 Mbps normal | 247 / 172 / 27 | 19.121 | 61 / 217.85 / 5440.3 | 97 / 775.053 / 83784.8 | 312.3 | 3152.34 / 2098.375 | 20.77 / 20.77 | 0 / 119886.3 / 13.3 |
| 1 Mbps normal | 247 / 172 / 26 | 19.121 | 61 / 217.85 / 5212.2 | 97 / 775.053 / 83337.3 | 477.3 | 3104.074 / 2116.969 | 21.373 / 21.373 | 0 / 224168 / 12.7 |
| 25 Mbps held index | 217 / 142 / 0 | 19.122 | 61 / 217.85 / 5554.7 | 97 / 775.053 / 81462.6 | 260.56 | 3110.672 / 2098.02 | 23.38 / 16.466 | 101.1 / 97345.1 / 4.8 |
| 5 Mbps held index | 217 / 142 / 0 | 19.121 | 61 / 217.85 / 5167.3 | 97 / 775.053 / 79318.6 | 282.87 | 3462.586 / 2196.168 | 21.729 / 20.919 | 116.1 / 115682.1 / 11.2 |
| 1 Mbps held index | 217 / 142 / 0 | 19.122 | 61 / 217.85 / 5086 | 97 / 775.053 / 84072.9 | 471.98 | 3244.211 / 2095.875 | 20.793 / 17.82 | 246.4 / 225122.2 / 6.5 |
| 25 Mbps 30-minute hold | 250 / 172 / 24 | 19.122 | 61 / 217.85 / 3654.1 | 97 / 775.053 / 75524.3 | 3152.48 | 3286.68 / 1778.621 | 46.333 / 24.035 | 0 / 89649.9 / 15.4 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 3200/3200, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 60 / 60. Missing/overlapping frames 1920/1920, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 60 / 60. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.4 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 640/640, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 60 / 0. Missing/overlapping frames 6016/6016, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.46 s and contiguous post-signal frames covering 11.322 s. Total captured signal windows cover 1894.4 s, with 6016 missing and 6016 overlapping frames, 909 below-threshold windows (including opening/Stop intervals), peak 0.066, maximum adjacent sample delta 0.01 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 670,243,840 raw bytes, SHA-256 `8b04306c41919862e846103412295deb72dd290636f7c59da9c19d4b59e7407b`. The 587,825,586 zstd bytes have SHA-256 `7f7ac47342945f88b642305a131c7e48d32b0643ec30cd3a66e588f21149e7ce`. Decompressed SHA-256 matched `8b04306c41919862e846103412295deb72dd290636f7c59da9c19d4b59e7407b`. 43 listening excerpts. Indexed event counts {'below-threshold-window': 885, 'capture-discontinuity': 46}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 44}.

The independently scheduled extended hold overlapped the separate #280 4 GiB native comparison during initial preparation. Its cold signal at 89.894 s and readiness 89.697 s are a shared-workload startup observation, distinct from the subsequent serialized modern reference. Piece activation lasted 89.650 s. The runtime selected 60 source URLs and recorded 61 decode observations totaling 228,432,232 decoded allocation bytes plus 97 offline render observations totaling 812,701,916 rendered allocation bytes and 75.524 summed render seconds. Sampled peak browser RSS was 3,446,333,440 bytes and retained sampled RSS 1,865,019,392 bytes, with observed browser CPU time 3,152.480 s over the full recording. These measurements support investigating the generator’s four unpublished rendered instrument groups, including the exact authored pitch shift, reverb and subsequent playback reversal behavior. The longest and only post-Play below-threshold group contains 3,962,204 captured frames (89.846 s), closely matching the actual activation and readiness delay. This opening interval is predominantly preparation time. Final station priorities remain part of the later catalog ranking.

The serialized modern reference completed 20 cold and 20 same-page warm attempts at 25 Mbps/30 ms under a shared host workload between 05:43 and 06:54 UTC on December 21. Its startup timeout was 300 s with the configured 90 s first-signal wait. All 40 reached threshold and 17 cold and 18 warm observations achieved strict five-second contiguous coverage. Cold p50/p95 measured 96.918/100.419 s (range 93.483–105.279 s), warm 93.281/96.478 s (83.351–97.009 s), and readiness p50/p95 measured 96.420/99.955 s and 92.751/95.342 s respectively. All 40 miss the startup targets.

Every cold attempt decoded 61 times, allocating 228,432,232 bytes, and performed 97 OfflineAudioContext render observations allocating 812,701,916 bytes. Every warm attempt reused all 60 selected source URLs in decoded memory, performed zero new decodes and still ran 96 offline renders totaling 812,701,912 allocation bytes. Median summed offline render durations were 81.978 s cold and 82.085 s warm. Median activations were 96.370 s cold and 92.722 s warm. Peak sampled browser RSS maxima were 3,682,865,152 and 3,902,320,640 bytes. Warm transfers were zero. The repeated evidence locates the dominant opportunity in repeated rendered preparation even when source decoding is fully reused, and preserves the authored arrangement until later ranking and candidate work. Cold/warm signal windows recorded 3,200/3,200 and 1,920/1,920 paired missing/overlap frames, with zero clipping and abrupt-change candidates.

The reference lock excluded competing short and native measurements. Concurrent sustained holds included #277 Above the Rain, Apoapsis and Bhairav, and #281 Homage, Nakaii and Soundtrack. Sampled host MemAvailable ranged from 9,623,648 KiB during active Bhairav/Soundtrack overlap at 06:37:24 to 15,742,324 KiB between trials at 06:29:35. Host memory recovered to 14,973,640 KiB at 06:54:24 after the reference. A single Linux CPU package temperature sample at 06:38:42 was 52°C. No host OOM was observed and thermal throttling was unmeasured. These measurements are shared-host engineering evidence.

The separate cache campaign used its default 120 s startup timeout and completed all six cold, warm and cached attempts. The two media-cached reopens reached threshold in 93.235 and 94.287 s with 106/108 page-level media cache hits and 243 transferred media bytes each. They repeated 61 decodes and 97 offline renders. One cached short capture completed. Both cache-prime cold and both warm short captures completed. Held-index 25/5/1 Mbps each released one actual held index request and detected first signal at 97.677/116.035/226.529 s. Normal 5/1 Mbps reached threshold at 120.115/225.330 s. These five screens used the explicit 300 s startup timeout and 360 s setup timeout. Each lower-network cold run recorded 61 decodes, 97 renders and approximately 19.12 MiB of page-level media transfers. The 25 Mbps held-index capture was incomplete, with the other four screens achieving strict short coverage. The cache and screens completed at 07:19:25 UTC under the reference lock, overlapping #277 Documentary Films after 07:02 and #281 Spring Again after 07:08. At 07:02:57 host MemAvailable was 9,008,508 KiB, recovering to 15,339,568 KiB at 07:19:29. All 123 exact reference files, 21 cache files and five screen originals are preserved locally through verified archive pointers.

The 30-minute post-threshold observation spans 1,800.460 wall seconds and 1,894.400 s total sampled frames. The strict initial contiguous interval ended at 11.322 s with paired coordinate discontinuity candidates. Total missing/overlapping frame counts are 6,016/6,016 across 44 groups, with strongest within-window pair 256/256 at context frame 58,936,192. There were zero clip, abrupt-change or probe-error candidates. The guarded snapshot expected/available byte counts matched exactly (669,598,720). The final raw file contains subsequent frames and its entire byte sequence is retained with SHA-verified lossless readback. Forty-three original-gain clips include the beginning/middle/end of the extended preparation silence, every paired coordinate group and unflagged musical passages. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-004-below-threshold-window-end+capture-discontinuity.wav`, `context-0-030-capture-discontinuity.wav`, `context-0-042-representative-unflagged.wav` and `context-0-043-representative-unflagged.wav`. In response to a listening request explicitly focused on clicks, pops, distortion and abrupt changes, the owner reported “I don’t hear any issues.” This covers the preparation-to-onset passage, largest paired coordinate group and two representative passages. The remaining clips, quieter passage classification and physical/continuous-capture acceptance remain open, with installed acceptance open.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 76509 / 139492 / — | — / 2218888 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 151670 / 155892 / — | 100382 / 2480514 / — | 7230295 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 7230295 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 88 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 40 / —, 0 / 144 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four attempted default native playback paths demonstrated no readiness or PCM threshold under genuine preparation. Warm replay prime failures count in their respective attempted-start denominators and no same-document replay occurred. Both downloaded paths verified the 7,230,295-byte station pack and airplane mode with Wi-Fi/mobile data disabled before playback. The native runner waits up to 90 seconds for probe readiness/output after attaching the service document. The existing service preparation watchdog is 60 seconds, and all four recordings ended with page closure after an observed BUFFERING-to-ERROR transition close to that service timeout. The exact launch used the configured 2 GiB AVD with the emulator raising runtime RAM to 2560 MiB, measured guest MemTotal 2,531,832 kB.

| Actual playing-path attempt | Initial BUFFERING → ERROR (UTC) | Elapsed (s) | Peak sampled WebView PSS (KiB) | Peak sampled app PSS (KiB) | Renderer-event disposition |
| --- | --- | ---: | ---: | ---: | --- |
| Connected fresh-cold | 07:20:35.026 → 07:21:35.136 | 60.110 | 2,218,888 | 139,492 | Renderer crash 73 ms after ERROR |
| Connected warm prime | 07:23:25.284 → 07:24:25.342 | 60.058 | 2,479,158 | 164,291 | Renderer crash 41 ms after ERROR |
| Downloaded cold | 07:26:40.500 → 07:27:40.571 | 60.071 | 2,480,514 | 155,892 | Page closed, separate renderer crash event unavailable |
| Downloaded warm prime | 07:28:36.556 → 07:29:37.009 | 60.453 | 2,609,193 | 157,861 | Explicit active renderer LMK 2.096 s after ERROR and renderer crash 870 ms after kill |

The connected fresh-cold run documented background LMK kills due to low swap and low watermark, including a WebView helper service. The first two renderer crashes followed ERROR and the downloaded cold page closed after ERROR. Those three attempts have no explicit isolated renderer LMK receipt. During the downloaded warm prime the exact active sandboxed renderer was killed at 07:29:39.105 with 220 kB free swap and 302% thrashing, reclaiming 1,094,032 KiB RSS and 1,574,592 KiB swap. The subsequent renderer crash was logged at 07:29:39.975. The explicit renderer memory-pressure kill thus follows the preparation error, and all four error timings are consistent with the unchanged watchdog. The measurements retain unresolved preparation duration and memory pressure as distinct concerns. They do not establish that a bigger guest would meet the watchdog. The separately authorized bounded 4 GiB comparison follows.

All four actual raw emulator recordings, including two failed warm primes, show no threshold output. The losslessly compressed original WAV files and exact timing sidecars are SHA-256 readback-verified and retain 12 original-gain indexed excerpts. No-signal recordings provide evidence of the failed preparation paths and do not certify physical silence. The synthetic fixture was stopped before 07:30 UTC on December 21 after the guarded local APK/marker checks and the cached-media-unavailable receipt. Concurrent #277 Documentary Films and #281 Spring Again station web holds were active. Host MemAvailable sampled 15.36m KiB before launch and 10.89–11.74m KiB while active, recovering to 15.15m KiB near release. Default guest memory pressure and service watchdog failures remain explicit engineering baseline findings. Native quality and physical-device acceptance remain open.

#### Western Medicine transient 4 GiB guest comparison

The bounded comparison exercised connected fresh-cold, downloaded cold, and downloaded warm prime under the same APK/build and service watchdog. Connected warm was already attempted on the default profile and was outside this additional three-path comparison scope. The downloaded prime failed before replay, and each respective measurement retains its actual attempted-start denominator. The guarded prelaunch check recorded 15,107,868 KiB host MemAvailable at 07:51:36 UTC under the native and reference locks. The exact synthetic fixture used a transient `-memory 4096` override with the persistent 2 GiB configuration verified before launch and after shutdown. Guest MemTotal measured 4,013,820 kB.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, guest MemTotal 4,013,820 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 76435 / 142563 / — | — / 3171043 / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 156132 / 157558 / — | 101720 / 2544735 / — | 7230295 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 7230295 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 96 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 56 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

| Actual path | Initial BUFFERING → ERROR (UTC) | Elapsed (s) | Peak sampled WebView PSS (KiB) | Peak sampled app PSS (KiB) | Renderer-event disposition |
| --- | --- | ---: | ---: | ---: | --- |
| Fresh-cold | 07:52:16.979 → 07:53:17.022 | 60.043 | 3,171,043 | 142,563 | Renderer crash 57 ms after ERROR |
| Downloaded cold | 07:55:30.296 → 07:56:30.318 | 60.022 | 2,544,735 | 157,558 | Page closed, separate renderer crash event unavailable |
| Downloaded warm prime | 07:57:25.747 → 07:58:25.799 | 60.052 | 3,254,821 | 156,775 | Page closed, separate renderer crash event unavailable |

All three larger-guest paths failed to reach readiness and digital PCM threshold. Both saved conditions verified the 7,230,295-byte pack and airplane mode with Wi-Fi/mobile data disabled. Scoped logs retain background low-watermark/low-swap LMK during fresh preparation, with no explicit isolated active sandboxed renderer LMK in these three comparison attempts. All three BUFFERING-to-ERROR transitions are consistent with the unchanged 60-second service watchdog. Increasing guest memory allowed higher sampled WebView PSS but did not achieve a successful startup in these attempts. The default profile had additionally demonstrated explicit active renderer LMK after the preparation error. The generator’s repeated offline render work is measured on the web and the native seam provides no equivalent render/decode counters. Root cause and candidate implementation work remain open.

The fixture was stopped and both locks released before 07:59:03 UTC. Persistent fixture configuration SHA-256 matched before and after (`822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295`), and `hw.ramSize = 2G` was verified. Concurrent #277 Drones and #281 Pulse-code Modulation holds were active with established output. Host MemAvailable sampled 9,171,612–9,693,988 KiB while active and recovered to 15,134,916 KiB after fixture teardown. All three no-signal original WAVs retain lossless exact SHA-256 readback, timing sidecars and nine indexed original-gain excerpts. The comparative archive includes the exact config hashes and verified preflight/guest/profile diagnostics. No service watchdog or runtime changes were made.

### Yesterday (`generative-fm-yesterday`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`yesterday-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 19 / 20 | 5.929 / 6.222 | 4.251 / 4.55 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 19 / 20 | 4.851 / 5.013 | 3.179 / 3.338 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cache`) | 2 / 2 / 2 | 5.104 / 5.202 | 3.422 / 3.522 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cache`) | 2 / 2 / 2 | 5.881 / 6.462 | 4.162 / 4.738 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cache`) | 2 / 2 / 2 | 4.774 / 4.902 | 3.095 / 3.226 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 11.486 / 11.486 | 9.812 / 9.812 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 36.428 / 36.428 | 34.76 / 34.76 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 6.637 / 6.637 | 4.962 / 4.962 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 10.919 / 10.919 | 9.24 / 9.24 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 35.315 / 35.315 | 33.611 / 33.611 | 0 / 0 / 0 | 0 |
| 25 Mbps 30-minute hold (`hold`) | 1 / 0 / 1 | 6.853 / 6.853 | 5.177 / 5.177 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 201 / 126 / 18 | 14.083 | 20 / 39.458 / 1452.6 | 13 / 62.637 / 2462.7 | 41.83 | 1610.309 / 1542.969 | 22.815 / 20.887 | 0 / 4205.7 / 13.4 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 12 / 62.637 / 2454.2 | 21.49 | 2143.094 / 1804.762 | 28.63 / 22.16 | 0 / 3155.4 / 8.7 |
| 25 Mbps cached | 179 / 104 / 101 | 0 | 20 / 39.458 / 1197.3 | 13 / 62.637 / 2405.7 | 39.87 | 1847.727 / 1747.641 | 22.978 / 20.444 | 0 / 3379.6 / 12.6 |
| 25 Mbps cache-prime cold | 201 / 126 / 16 | 14.051 | 20 / 39.458 / 1189.8 | 13 / 62.637 / 2442.3 | 39.42 | 1559.184 / 1504.617 | 23.07 / 22.146 | 0 / 4117.6 / 15.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 12 / 62.637 / 2307.6 | 20.72 | 2118.637 / 1528.156 | 27.628 / 17.019 | 0 / 3073.5 / 8.9 |
| 5 Mbps normal | 195 / 120 / 22 | 11.872 | 20 / 39.458 / 1295 | 13 / 62.637 / 2559.8 | 49.77 | 1497.137 / 1497.137 | 22.257 / 20.029 | 0 / 9770.4 / 12.5 |
| 1 Mbps normal | 152 / 77 / 22 | 4.956 | 20 / 39.458 / 969.2 | 13 / 62.637 / 2444.6 | 97.32 | 1494.684 / 1462.789 | 20.83 / 13.426 | 0 / 34710.9 / 13.4 |
| 25 Mbps held index | 176 / 101 / 0 | 13.934 | 20 / 39.458 / 1054.1 | 13 / 62.637 / 2716 | 38.14 | 1575.039 / 1510.887 | 23.857 / 17.564 | 61.4 / 4843.8 / 17.8 |
| 5 Mbps held index | 157 / 82 / 0 | 10.222 | 20 / 39.458 / 853.3 | 13 / 62.637 / 2716.5 | 41.66 | 1495.867 / 1478.355 | 22.058 / 18.968 | 97.6 / 9096.2 / 14.2 |
| 1 Mbps held index | 124 / 49 / 0 | 3.785 | 20 / 39.458 / 1561.4 | 13 / 62.637 / 2420.5 | 86.27 | 1470.398 / 1418.551 | 20.53 / 16.294 | 157.9 / 33407.3 / 14.8 |
| 25 Mbps 30-minute hold | 204 / 126 / 22 | 13.934 | 20 / 39.458 / 1772.6 | 13 / 62.637 / 2564.8 | 2948.35 | 1576.516 / 1055.805 | 44.985 / 42.641 | 0 / 5122.4 / 23.8 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 2176/2176, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 19. Missing/overlapping frames 4992/4992, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (2), used prewarm 2/2, held-index release 0/2 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 19. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.5 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps 30-minute hold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 6144/6144, clipping/large-change windows 0/0.

The 30-minute station-only run reported `capture-incomplete`, observed post-signal wall time 1800.2 s and contiguous post-signal frames covering 25.543 s. Total captured signal windows cover 1808.863 s, with 6144 missing and 6144 overlapping frames, 70 below-threshold windows (including opening/Stop intervals), peak 0.056, maximum adjacent sample delta 0.011 and 0 clipped samples.

Original-gain clip index and raw preservation receipt are retained with the hold attempt. The unreviewed clip dispositions remain open. Each indexed candidate is retained with its raw frame location, including capture discontinuity candidates.
- Context 0 stores 640,030,720 raw bytes, SHA-256 `4a4369c1e0627e90fb44491369610f384bbacfa6e7f8b6f7f31bea719e314380`. The 588,055,283 zstd bytes have SHA-256 `f3c67bc6df71c0e45b30d21b5ed1d88c34e0ab108cd040db0146d33ed1a9d8ec`. Decompressed SHA-256 matched `4a4369c1e0627e90fb44491369610f384bbacfa6e7f8b6f7f31bea719e314380`. 45 listening excerpts. Indexed event counts {'below-threshold-window': 67, 'capture-discontinuity': 46}. Group counts {'below-threshold-window': 1, 'capture-discontinuity': 45}.

The independently scheduled Yesterday extended run used the shared-host profile during other cohort campaigns. This is one startup observation before the subsequent serialized 20 cold/20 warm reference. Candidate first threshold arrived at 6.853 s, readiness at 5.177 s and piece activation took 5.122 s. The runtime selected 19 source sax sample URLs and recorded 20 decodes totaling 41,374,768 allocation bytes. Thirteen offline renders totaled 65,679,348 allocation bytes and 2.565 summed render seconds. Sampled browser RSS peak and post-Stop retained values were 1,653,096,448 and 1,107,091,456 bytes, with 2,948.350 observed process CPU seconds across the sustained attempt. The measured 1.675 s readiness-to-threshold interval is consistent with the authored one-second note scheduling delay and gradual linear two-second attack. The startup findings support examining the unpublished rendered sax group while preserving the natural attack and phrase intervals.

The serialized modern 20 cold and 20 same-page warm reference ran 07:30:33–07:41:53 UTC on December 21 with the configured 25 Mbps/30 ms profile. Each attempt detected first signal, with 19/20 cold and 19/20 warm achieving strict five-second contiguous coverage. Cold p50/p95 were 5.929/6.222 s (range 5.521–6.388 s), warm 4.851/5.013 s (4.470–5.229 s). Readiness p50/p95 were 4.251/4.550 s and 3.179/3.338 s. Median activations were 4.206 s and 3.155 s. The readiness-to-signal median difference of about 1.67 s is consistent with its authored attack, and all 40 first digital threshold observations exceed their corresponding startup target.

All 20 cold runs decoded 20 times with 41,374,768 allocation bytes and performed 13 offline renders with 65,679,348 allocation bytes. Every warm run had zero new decodes, reused all 19 selected sample URLs from decoded memory, transferred zero media bytes and ran 12 offline renders allocating 65,679,344 bytes. Median summed offline render duration measured 2.463/2.454 s for cold/warm. Peak sampled browser RSS maxima were 1,708,752,896/2,283,249,664 bytes. Total paired missing/overlapping frame counts were 2,176/2,176 and 4,992/4,992, with zero clipping and abrupt-change candidates.

Both media-cached reopens reached threshold in 5.104 and 5.202 s while reusing 101/103 page-level media cache hits and transferring 243 media bytes each. They repeated 20 decodes and 13 offline renders. All six cache trials, including two cold and two warm primes, completed strict short output coverage. Held-index 25/5/1 Mbps released one actual request per Play with first signal at 6.637/10.919/35.315 s. Normal 5/1 Mbps measured 11.486/36.428 s. All five network screens also achieved strict short coverage. Lower-network screens used 360 s setup and 300 s startup timeouts. The complete station lock released at 07:46:21.

Confirmed overlapping holds were #277 Documentary Films and, from approximately 07:34, Drones, and #281 Spring Again followed by Pulse-code Modulation (admitted 07:40:40 and established output by 07:41:59). Host MemAvailable sampled 15,330,960 KiB at 07:39:42, 14,687,284 KiB at 07:40:46 and 14,143,964 KiB at 07:41:53. The Pulse agent reported a brief 11,496,408 KiB dip during preparation with subsequent established signal and recovered headroom. No other short or native campaign overlapped the station lock. No host OOM observed.

The post-signal wall interval spanned 1,800.200 s with 1,808.863 s total sampled frames. Strict initial contiguous output coverage ended at 25.543 s due to coordinate flags. The complete run retained 6,144 missing and 6,144 overlapping frames across 45 paired candidate groups. The largest within-window pair is 384/384 at context frame 386,176, during the initial opening group. No clipping, abrupt-change or recorder-error candidates were identified. Raw snapshot expected/available bytes matched exactly at 639,349,760 and the entire 640,030,720-byte later raw file is SHA-verified through its lossless archive readback. The only post-Play below-threshold group spans 299,677 captured frames (6.795 s), including preparation and authored opening attack. Forty-five original-gain clips retain every grouped coordinate candidate, the opening/onset passage and representative unflagged musical material. On December 21, 2026 UTC the owner listened through Dell laptop speakers (owner-reported) to `context-0-001-below-threshold-window+capture-discontinuity.wav`, `context-0-044-representative-unflagged.wav` and `context-0-045-representative-unflagged.wav`. Focused on clicks, pops, distortion and abrupt changes, the owner reported “No issues heard.” This receipt covers the opening and largest paired coordinate group together with middle and late representative passages. Remaining clips and quieter passage/physical/continuous-capture acceptance remain open, with installed acceptance open.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 10.04 | 12.516–12.567 | 8.706 | 68188 / 134056 / 142082 | — / 766805 / — | — |
| warm-replay | 1 / 1 / 0 | 4.912 | 7.341–7.384 | 8.669 | 152668 / 158120 / 142203 | — / 785774 / — | — |
| downloaded-cold | 1 / 1 / 0 | 4.342 | 6.766–6.81 | 8.658 | 156179 / 160390 / 137236 | 88218 / 746474 / 758244 | 1809196 |
| downloaded-warm | 1 / 1 / 0 | 4.374 | 6.949–6.996 | 8.72 | 138538 / 144728 / 139325 | 760660 / 836820 / 835819 | 1809196 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 128 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 44 / 0, — / 100 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 56 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / 0, 0 / 88 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default native connected/downloaded playback observations reached actual emulator PCM candidate onset and completed their short playback observation with UI Stop. Strict PCM coverage was incomplete in each case due to initial attachment and, in three measurements, packet-coordinate discontinuity candidates. Both warm replays recreated the audio service document. Both downloaded runs verified the 1,809,196-byte pack and airplane mode with Wi-Fi/mobile data disabled. Connected fresh-cold candidate onset exceeded 12 s and the downloaded conditions were near seven seconds. The audible-threshold candidate trails the readiness upper bound by roughly 2.4–2.6 s, consistent with the observed preparation and authored onset behavior. Native startup p50/p95 remains unavailable due to incomplete capture. Native transfer, decode/render and local-read counters remain unavailable at this seam as recorded in the original receipts.

The fresh-cold short run, connected warm prime and connected warm replay each emitted a renderer-crash log after the Android STOPPED state (37, 20 and 6 ms after STOPPED respectively), while their observations had completed with UI Stop. No explicit active sandboxed renderer LMK was observed in the scoped logs for Yesterday. The downloaded attempts did not emit the corresponding renderer crash line in the retained scoped log. This is a Stop/recreation lifecycle observation with no demonstrated in-play interruption in these short attempts.

The fixture ran at 2560 MiB runtime with guest MemTotal 2,531,828 kB. The guarded prelaunch check recorded 15,133,816 KiB host MemAvailable at 07:46:33 UTC under both locks. Concurrent #277 Drones and #281 Pulse-code Modulation station-only web holds were active, with Pulse startup already settled and both agents reporting stable holds. Host MemAvailable sampled 10,827,920–11,196,312 KiB while native ran and 15,181,320 KiB after fixture cleanup before 07:51:10. Six original emulator WAV recordings, including the two warm primes, retain lossless SHA-256 readback verification and exact packet timing sidecars. Thirteen original-gain excerpts preserve opening and representative passages with candidate locations. The native measurement is synthetic and its listening, physical-device coverage, full capture continuity and lifecycle acceptance remain open.

## Engineering baseline disposition and remaining acceptance

All eight stations have completed their scheduled engineering measurement campaigns. The catalog inventory and per-station authored behavior, exact browser and native condition results, captured-output candidates, listening scope and failure dispositions are available for the later full-catalog ranking. The 30-minute web measurements each covered at least 1,800 wall seconds after digital threshold (14,403.591 seconds in total). Strict uninterrupted capture acceptance remains open for all eight.

| Stable station id | Modern cold / warm onset p95 (s) | Strict short captures out of 20 cold / 20 warm | Initial strict contiguous hold (s) | Installed synthetic default playback disposition |
| --- | ---: | ---: | ---: | --- |
| `generative-fm-sevenths` | 3.813 / 1.060 | 19 / 17 | 25.721 | 4/5 candidate observations, including successful fresh-cold setup retry |
| `generative-fm-splash` | 2.345 / 0.209 | 19 / 18 | 90.042 | 4/4 candidate observations |
| `generative-fm-substrate` | 50.216 / 47.690 | 18 / 17 | 37.040 | 0/4, explicit renderer memory failure; larger guest 4/4 candidate observations with post-output renderer events |
| `generative-fm-timbral-oscillations` | 17.104 / 14.605 | 20 / 20 | 924.716 | 0/4, repeated watchdog-consistent preparation error |
| `generative-fm-transmission` | 2.586 / 1.187 | 18 / 18 | 54.056 | 4/4 candidate observations |
| `generative-fm-uun` | 3.280 / 1.164 | 18 / 14 | 29.920 | 4/4 candidate observations |
| `generative-fm-western-medicine` | 100.419 / 96.478 | 17 / 18 | 11.322 | 0/4, repeated watchdog-consistent errors and post-error renderer LMK; larger guest 0/3 with repeated watchdog-consistent errors |
| `generative-fm-yesterday` | 6.222 / 5.013 | 19 / 19 | 25.543 | 4/4 candidate observations |

The modern reference contains 320 attempted starts and 320 observed digital onset candidates, with 289 strict five-second contiguous captures. The cache and network screens add 88 attempted starts and 88 candidate onsets, with 79 strict short captures. Installed default paths retain 33 attempted starts including the Sevenths setup retry, from which 20 observed candidate output and zero supplied complete PCM startup coverage. The eight cache-unavailable native condition receipts are separate. The Substrate and Western Medicine transient 4 GiB comparisons remain separately attributed and include both successful candidate output and failed preparation receipts. All saved pack verification and connectivity outcomes are retained per original condition.

- **Uninterrupted capture and quality classification.** The validated known-PCM diagnostic demonstrated coordinate false flags in its controlled observed sequence. The station waveform flags and observed candidate listening remain distinct from actual physical discontinuity. The eight exact owner PC shortlist receipts span 30 original-gain excerpts through owner-reported Dell laptop speakers, with favorable scoped responses for each station. The owner's listening focused on pops and clicks, and the Western Medicine and Yesterday request also explicitly covered distortion and abrupt changes. Specific noise, silence, long-interval continuity, unreviewed clips, native original-gain excerpt listening and physical-route dispositions remain open. A repeat capture path with verified uninterrupted coverage and appropriate listener/device attribution is still required for acceptance.
- **Physical devices, lifecycle and concurrent workload.** The web reference is desktop DAKS Chromium with shared-host overlap recorded in each profile. No owner phone operation was performed. Exact older and modern physical browsers (including the supported Moto X/Note 8/S22 or S24 paths and iPhone Safari when available), installed Android devices, physical headphone/speaker routes, interruption/recovery, network/device compatibility, same-document native replay and physical downloaded restart acceptance remain open. Western Medicine, Substrate and Timbral Oscillations are demanding candidates for the 90-minute concurrent Clock/visualizer/mixer and switching journeys due to repeated fallback preparation and observed native startup failures. The selected tests are later targeted measurements after the catalog priority decisions.
- **Evidence and ranking.** The owner-authorized private archive root is `/data/atmoshaper-music-audit-275-2026-12-20/279`. The shared checkout `test-results/music-performance-275/279/` retains 125 verified archive pointers, including the final derivative archive. The local `final-coverage-audit.json` checked all eight station data and hold indices, verified each indexed source-receipt SHA, recorded archive pointer expectations and compared preserved compressed file sizes and raw/decompressed SHA receipts. The 415 indexed web hold excerpts and 51 native original PCM files with 144 indexed excerpts retain their exact source frame/packet locations. Each closed directory was copied and verified byte-for-byte against SHA-256 before the original path was replaced by its archive symlink. The final derivative archive contains 204 individually verified files. Exact full-catalog priority selection belongs to #285 after all cohorts supply evidence. No runtime or hosted-media changes were made in this branch.

The engineering baseline is ready for integration, retaining real measured failures and remaining acceptance gates. The final playback acceptance, physical-device evidence, production change and priority-based optimization remain open.
