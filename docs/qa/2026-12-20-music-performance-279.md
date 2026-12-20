# Music performance baseline — piano, bells and mallets B (#279)

[Issue #279](https://github.com/dsbowersock/atmoshaper/issues/279) is an eight-station, unoptimized baseline under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). The [measurement procedure](2026-12-20-music-performance-harness.md) and [installed Android procedure](2026-12-20-music-performance-native.md) govern capture and interpretation. All observations and dispositions in this report concern the existing playback implementation. Raw media, request receipts and listening excerpts are retained locally in `test-results/music-performance-275/279/` and are excluded from tracked source.

## Inventory and authored behavior

The executable inventory identifies each entry as a Generative.fm piece, package version `5.2.0`, accessible through web `/music`, installed Android connected Music (Opus), and verified Android Downloads (Opus). On December 20 a read-only public metadata check retrieved WAV, Opus, AAC and MP3 sample indexes and manifests for each of the eight pieces (64 successful metadata documents). They all contained the same note-group coverage across formats. A first Python HTTP client was rejected with HTTP 403; a repeat using curl successfully retrieved the same public metadata. The individual raw metadata and hash receipts are retained locally. Package source inspection identifies the authored cues below, which are relevant to interpreting later threshold observations and quality flags. The public sample indexes establish delivery coverage; the pack manifest's byte count describes encoded payload, and the installed measurement establishes verified pack bytes.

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
- **Splash.** Its source piano sampler uses a −24 semitone shift. Phrases begin with the first note scheduled immediately, then accelerate or decelerate according to a randomized nonlinear interval. The next phrase waits another 7–14 s beyond the nominal phrase length. Sparse output near phrase boundaries is expected by design.
- **Substrate.** The package requests rendered marimba and piano fallback candidates. It uses generated 20 s reverb (wet 0.5), pitch shifts of −24 and −12, and linear attacks of 0.3 and 0.25 s. Marimba begins after one second, piano may follow 1–3 s after scheduling. Notes regularly recur at 3–4 s intervals with an additional sequence-boundary delay.
- **Timbral Oscillations.** The source piano fallback uses Freeverb prerendering with no additional render length. Its live graph includes feedback delay, chorus, autofilter, pitch shift, tremolo, compression and LFO modulation. Initial phrase notes are scheduled at 1.5 s spacing. Dynamic timbral changes belong to the generator; capture discontinuities still require inspection.
- **Transmission.** Two samplers select the same published 12-note piano render group, which the generator otherwise creates via a 15 s reverb (wet 0.5). The initial bass synth and chord start after a one-second scheduling delay. A programmed gain alternates between 1 and 0.5 on subdivisions, with an independently modulated filter and chorus. These amplitude changes are authored.
- **Uun.** The source piano generator layers a randomized chord splatter with a trill whose note order may reverse. Both start near one second after scheduling, then recur with varying rests and velocities.
- **Western Medicine.** Four rendered-group fallbacks call for −24-semitone pitch shift and 15 s reverb (wet 0.625), with 0.5 s additional render length. Individual buffers can reverse at playback. The piano starts C3 immediately and guitar, marimba and harp schedule after about a second. Later instrument intervals range across 5–40 s. Reverse attacks and sparse passages are authored behavior.
- **Yesterday.** The generator requests a tenor-sax render group with 20 s reverb (wet 0.9), and applies a linear two-second attack. Its first melody begins with a one-second scheduling offset; the melody also uses feedback delay and autofilter. A quiet onset can be intentional.

## Per-station measurement receipts

The web engineering reference uses Chromium at 1440 × 900 on DAKS and the local Browser QA build `B3hlpYW4BLc82tPPTT1b7` on port 3014, configured CDP network limits 25 Mbps / 30 ms, 5 Mbps / 75 ms, and 1 Mbps / 150 ms. The build-proof source is `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The runner records its own revision, observed build identity and the exact attempt profile separately. The host runs other cohort measurements, including extended browser holds, and these reference runs are therefore shared-host measurements. Short reference campaigns are serialized. All digital threshold times precede physical transducer output and listener classification.

### Sevenths (`generative-fm-sevenths`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations; the attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset and do not certify continuous playback. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`sevenths-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 19 / 20 | 2.377 / 3.813 | 2.018 / 2.194 | 3 / 16 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 17 / 20 | 0.469 / 1.06 | 0.089 / 0.119 | 20 / 20 / 17 | 0 |

Median browser measurements (MiB = bytes / 1,048,576; times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm; phase times can overlap. A dash means the receipt did not measure the field.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 16.183 | 24 / 114.857 / 2740.5 | 0 / — / — | 34.98 | 1084.934 / 1046.117 | 21.087 / 17.586 | 0 / 1979.9 / 4.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.73 | 1060.613 / 1047.219 | 21.79 / 18.46 | 0 / 4.5 / 1.5 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20); prepared-before-Play 20/20, held-index release 0/20; median Tone start 0.3 ms; selected sample URL requests/decoded-memory hits 23 / 0; missing/overlapping frames 512/512, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20); prepared-before-Play 20/20, held-index release 0/20; median Tone start 0.1 ms; selected sample URL requests/decoded-memory hits 23 / 23; missing/overlapping frames 640/640, clipping/large-change windows 0/0.

Sevenths misses the initial modern cold threshold distribution and the one-second warm goal. Readiness itself is often slower than two seconds when cold. Note timing after readiness varies with the authored arpeggio; early warm scheduling is fast. The capture gap/overlap events and slower opening sound require separate listening and quality disposition. Cached-media, constrained connection, extended hold and native measurements are in progress.
