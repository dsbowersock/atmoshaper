# #293 ranks 28–35 — priority station investigation

The frozen #285 ranking assigns these eight stations. The baseline web source was `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, build `B3hlpYW4BLc82tPPTT1b7`. Preparation and projection candidates are source-scoped to the [priority stations plan](../superpowers/plans/2026-12-22-music-priority-stations.md). The original baseline and recordings remain retained. All candidates require measured current-build results and owner listening before acceptance.

## Frozen baseline

| Rank / station | Baseline cohort | Cold / warm onset p95 (s) | Cold / warm ready p95 (s) | Warm median render (ms / bytes) | Native journeys with signal / attempts |
| --- | --- | ---: | ---: | ---: | ---: |
| 28 Oxalis 1 | #280 | 18.084 / 15.485 | 11.943 / 9.347 | 7459 / 132045624 | 4/4 |
| 29 Expand/Collapse | #280 | 13.950 / 12.069 | 12.857 / 10.927 | 8281 / 185514208 | 4/4 |
| 30 Bhairav | #277 | 13.882 / 10.469 | 10.709 / 7.587 | 6131 / 146771368 | 4/4 |
| 31 Awash | #283 | 11.664 / 8.707 | 8.456 / 6.225 | 5167 / 100845400 | 3/4 |
| 32 Peace | #278 | 7.196 / 6.604 | 5.990 / 5.384 | 4047 / 73191888 | 3/4 |
| 33 420hz Gamma Waves for Big Brain | #282 | 14.971 / 8.786 | 6.482 / .093 | 0 / 0 | 4/4 |
| 34 Eno Machine | #278 | 7.333 / 7.712 | 2.207 / .100 | 0 / 0 | 3/4 |
| 35 Lemniscate | #278 | 12.458 / 8.678 | 2.238 / .099 | 0 / 0 | 4/4 |

All 20 cold and 20 warm onset attempts for each station yielded an observation. Baseline native captures and the eight 30-minute snapshots were classified capture-incomplete under the earlier harness. The current witnessed/raw capture and listening gates remain outstanding.

## Candidate source decisions

| Station | Candidate and preservation conditions |
| --- | --- |
| Oxalis 1 | The pinned `make-piece-oxalis` uses five piano notes C3/C4/B4/E5/G5 and four glockenspiel notes C5/B5/E6/G6. Stage these nine exact roles under the existing prepared keys with decay 15 and wet .5. Recursive arrangement, 5-second live feedback and authored note onset stay in the live graph. |
| Expand/Collapse | The pinned keyed piano render retains all 23 frozen source keys, exact Reverb decay 4 and wet .5. Reverse rendering remains a live copy of the corresponding prepared buffer. Score voice selection, recurrence and first attacks are unchanged. |
| Bhairav | Stage the six piano roles C#4/F4/G#4/C#5/F5/G#5 and four cello roles C#1/G#1/C#2/G#2 under their existing names. Reverb decay 15, wet .6, no extra render tail. Authored raga intervals and drone envelope remain live. |
| Awash | Eight dry-guitar notes and all three ocean drum ordinals are retained, with respective 2s and 1s additional rendering lengths, default wet of 1 and constructor-only Reverb decay 7. The pinned package returns `new Reverb(7).toDestination()` directly. The staging recipe exposes the precise absence of an additional explicit generation call. The pinned Tone constructor generates asynchronously, so actual package output, finite signal, repeat equivalence and listening are required before selecting prepared assets. |
| Peace | Stage six flute roles A3/C4/D4/E4/G4/A4, retaining pitch shift −9 semitones, Reverb decay 10, default wet and one second of additional rendering. Authored duration, fades and recurrence remain live. |
| 420hz Gamma Waves for Big Brain | Both 5.2.0 distributions read `samples.waves[0]` once and schedule the same decoded buffer repeatedly at half speed with five-second fades. Candidate runtime sample-index projection retains that first wave and both unchanged note collections. Old pack/manifests and seven original wave identities stay intact. A full ESM/CJS web-library regression with distinct wave PCM, two attacks and positive recurrence is required before accepting the projection. Cold decode was 338920456 bytes and warm rendering zero in the frozen baseline; time-of-day pitch/chord probabilities and slow opening stay authored. |
| Eno Machine | Source piano already has zero warm offline render. The authored 20–60s repetition intervals and relative opening scheduling may account for warm onset even with readiness near .1s. Recheck actual score timing, capture quality and current ordinary/native delivery before deciding whether any source change is justified. |
| Lemniscate | Source piano already has zero warm offline render. Numeric scheduleRepeat offsets under an advancing Transport are handled by the shared transport-owner scope at the current integration base. Recheck current actual stopped/advancing clock and output before deciding whether any further changes are warranted. |

The local prepared recipes use the existing source manifest and pinned utilities, preserving versioned media, original stable instrument/notes, transfer formats and the old verified offline inventory. For Gamma alone, removing six unreachable waves from a playback-only index would avoid 192410582 WAV bytes, 5064960 Opus bytes, 6259165 AAC bytes or 8023935 MP3 bytes, using the frozen metadata's exact byte counts. These are predicted transfer reductions, not measured current runtime results.

## Verification status

- Frozen format metadata for the eight stations, all four formats, copied from their original baseline receipt directories with exact byte and SHA-256 records under project-local `test-results/music-performance-275/293/source-metadata-readback.json` (64 JSON files).
- Targeted descriptor, historical index immutability and recipe validation tests pass. Existing sample-index helper tests pass. The actual package regression, real source rendering, distinct seeded repeats and four-format encoding have yet to run.
- Each candidate needs current ordinary web and native connected/verified-saved comparisons under the shared harness, 20 cold plus 20 warm reference journeys, targeted 25/5/1 Mbps and cached scenarios, at least 30 minutes raw witnessed playback and owner listening including flagged regions. Prior pack usability and staged update/rollback remain verification requirements wherever media is staged.

No acceptance, publication, provider mutation, deployment, or source-media update has been performed through these candidates.
