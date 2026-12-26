# Music performance #292 — priority ranks 4–11

Status: score regression engineering, eight current-source preparation fixtures, alternate original-brush fixture and actual score comparison measured. The first actual startup block identified and reproduced a Spring restart failure, with scoped deterministic red-to-green correction. Final application repeats, long-hold and listening verification remain in progress. No provider writes, media publication or production deployment.

## Assigned frozen baseline and preparation choices

All eight entries below are native-capable and assigned to #292 in the [frozen catalog manifest](music-performance-285-ranking.json), baseline source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The existing unoptimized baseline remains the before comparison. Signal onset times are p95 conditional on observed signals, in seconds; the original observed/attempted counts retain all failures. Readiness p95 is reported separately. Warm render times are original medians, and the reported native peak PSS is scoped to measured synthetic-guest processes.

| Rank | Stable station ID | Cold observed/attempted | Cold onset / ready | Warm observed/attempted | Warm onset / ready | Warm render sec / MiB | Native peak PSS MiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | generative-fm-spring-again | 20/20 | 12.508 / 11.946 | 18/20 | 8.747 / 8.106 | 6.884 / 60.2 | 418.1 |
| 5 | generative-fm-pulse-code-modulation | 19/20 | 42.991 / 41.581 | 20/20 | 38.238 / 36.906 | 31.076 / 490.7 | 2203.9 |
| 6 | generative-fm-stream-of-consciousness | 20/20 | 54.749 / 53.625 | 20/20 | 51.752 / 50.614 | 42.266 / 736.2 | 1808.2 |
| 7 | generative-fm-stratospheric | 20/20 | 40.374 / 39.236 | 20/20 | 48.785 / 36.765 | 30.592 / 554.1 | 2487.6 |
| 8 | generative-fm-soundtrack | 20/20 | 99.184 / 97.976 | 20/20 | 98.382 / 97.165 | 88.213 / 710.0 | 2663.8 |
| 9 | generative-fm-western-medicine | 20/20 | 100.419 / 99.955 | 20/20 | 96.478 / 95.342 | 82.085 / 775.1 | 2548.0 |
| 10 | generative-fm-substrate | 20/20 | 50.216 / 49.055 | 20/20 | 47.690 / 46.492 | 39.294 / 484.9 | 2779.9 |
| 11 | generative-fm-a-viable-system | 20/20 | 47.601 / 46.399 | 20/20 | 43.042 / 41.847 | 26.849 / 210.3 | 500.4 |

The exact pinned 5.2.0 package preparation recipe is [priority-rank-292.json](../../scripts/music-performance/priority-rank-292.json). It preserves nearest-source transposition, exact authored output keys and ordered arrays, all direct instrument choices, source-side effect settings and additional render length. The local stage requires its verified source manifest, actual Float32 master and codec comparison, exact immutable successor reference, old pack, and real application playback before adoption.

| Station | Preparation to test | Current engineering disposition |
| --- | --- | --- |
| Spring Again | 11 piano keys, Freeverb room .7/dampening6000; original violin and cello direct groups | Two original warm all-zero recordings. Corrected shared transport scope produced actual scheduled attacks on stopped, same-context replay and advancing paths in a controlled fixture. No additional score timing change supported without a real-source recurrence. |
| Pulse-code Modulation | 8 violin, 8 guitar, 12 piano keys; Reverb 15/wet .9; violin pitch -24 | Empty/singleton pitch selection previously supplied an invalid note and prevented the next chord. Scoped guards now skip only unavailable melodic attacks and keep the next chord. |
| Stream of Consciousness | Complete ordered stir array with Reverb 15/wet .6; 6 reverse and 9 low piano keys with Reverb 30/wet .75, low shift -24; direct hit/ride arrays | Corrected delayed reverse-piano cleanup. Original short stir substitution cannot satisfy authored five-second fades and recurrence bounds. Original owner concern about cymbal crashes remains open. Actual source/master and timbre evidence required before choosing any adaptation. |
| Stratospheric | Two complete ordered guitar arrays, independent Reverb 30/wet .6 | Expensive runtime effects and prior active memory kills support staging. Original quiet intervals and abrupt boundary candidates require event-level review; no score or arbitrary tail change yet. |
| Soundtrack | 9 cello and 6 glock keys, including exact Eb notation; Reverb 50, shifts -24/-36 | Very high preparation and decoded-memory cost. Preserve low pitches, sparse score and long envelopes; measure candidate decoded size and realistic native startup. |
| Western Medicine | 32 exact keys across harmonics, marimba, harp and piano, Reverb 15/wet .625, -24, +.5s | Corrected reverse-at-attack mutation of retained/shared PCM. Each reverse attack gets its own waveform; the original forward and reverse probability and processed-waveform direction remain. |
| Substrate | 12 marimba and 12 piano keys, Reverb 20/wet .5, -24/-12 | Staging supported by original preparation and memory failures. Preserve score's sequence permutation, optional piano and live attacks; controlled RNG must allow distinct shuffled indexes. |
| A Viable System | 18 piano, 9 bass, 13 violin keys, Freeverb room .6, +1s | Staging supported by original startup cost. No confirmed additional score defect; preserve neighbor phrases, instrument recurrence and delay. |

## Actual deterministic package regressions

Ran the real installed ESM and CommonJS package activation with synthetic prepared buffers and the pinned Chromium/Tone implementation under the exclusive #275 reference lock. These controls establish package-level behavior and actual native sampler validation, not public-source station or physical listening acceptance.

- **Pulse-code Modulation:** With the unmodified package both distributions failed on an empty chord (`null4`) and on a chord with one eligible pitch class after two valid D attacks. Actual sampler error `No available buffers for note: NaN`; no successor registered. Both corrected distributions emit zero first-chord melodic attacks for the empty chord, D4 and D2 for the singleton, and F#4/F#2/E4/E2 on each subsequent ordinary branch. The normal reference retained exactly eight attack notes `F#4 F#2 E4 E2 F#4 F#2 E4 E2`, three recurrence delays `9,18,9` and 140 RNG draws before and after correction.
- **Western Medicine:** Two attacks of the same harmonic note with opposite directions were observed through actual Web Audio buffer-source starts. Previously the retained prepared PCM changed and the first still-active waveform no longer matched its original reversed direction. Both corrected distributions start one reversed then one forward source. Every prepared source sample and the complete first active reversed waveform remain exact. Only reversed attacks copy the buffer; Tone already retires each ended source. Real media allocation cost must be measured separately.
- **Stream of Consciousness:** A valid short reverse-piano sample defers source activation. The original package throws `'start' must be called before 'stop'` when its stage ends with a queued voice; a late queued callback can still start that voice. Both corrected distributions stop the one already-started reverse source, dispose seven pending reverse sources, and a late callback does not start another. The relative delay, note and offset rules are unchanged. The brush-stir trace separately shows a 0.803s substitute requests -4.197s with 5s fades and -10.197s recurrence, whereas the 20s control requests 15s and 9s recurrence. No stir duration change has been made pending actual wet-response and fidelity evidence.
- **Spring Again:** Two ESM traces and the matching CommonJS trace use actual Tone transport, shared schedule scope, stopped starts, two same-context replays and an advancing transport. Each completed scheduled 2s stage had 14 sampler attacks and positive measured synthetic waveform peak (roughly .116–.149). This does not establish that the original intermittent 90s silence is resolved with the actual station sources.

Regressions are exposed through `npm run music:performance:rank-292-regression` (routine browser CI) and the bounded diagnostic `npm run music:performance:rank-292-diagnostics`. The three scoped patches reverse and apply cleanly with patch-package 8.0.1. The private dependency copy is distinct from #291's measured dependency tree.

Evidence under `test-results/music-performance-275/292/`:

| Receipt file | SHA-256 |
| --- | --- |
| score-regression-red.log | 51bebb2e4c1159aefd21d76181977bbd0f528713fb1fbd29940103c08933750f |
| score-regression-green.log | 7cc236462d9a99fcae5c1574bb0c8dfe750923e40c9968a9b4b7633f89badfc9 |
| score-diagnostics-complete.log | d52f44f28b2f5bfa65d1740107b03b106e695656c4bbc2b2446cc041c513bdc4 |
| stream-lifecycle-red.log | e3702fcf720fdb2264cfb6a6ba6d4a2edecb279a1058124fe514702e5954b167 |
| stream-lifecycle-green.log | ae294bd4868c369c6d7a91985a14625eb2a08a4cb9ac6e30548f43c244563574 |

## Archived metadata and local preparation proof

All 64 WAV/Opus/AAC/MP3 index and manifest files, 1,185,938 bytes, were copied into the dedicated local stage metadata directory only after verifying the individual archived receipt checksum and byte count. The output metadata receipt SHA-256 is `044d5031a1c68f853db5458f72a490d56d841919c8a6670a84979c7e57e482f2`. Compiling each real original index with the reviewed recipe compiler verified the live catalog's group alternatives, 215 total rendered roles (11 / 28 / 43 / 22 / 15 / 32 / 24 / 40), and exact direct-instrument sidecar source identities and ordering. The machine `recipe-coverage.json` receipt SHA-256 is `a851e9de50ab6ec1b75810b9d0e037092d8bc121245ed4cc8e53d58b8981f30a`.

The separate #294 generic preparation calibration includes a complete Spring Again representative using this exact recipe SHA-256 `c6ecc54297a2e5708a3e2cbed4fde05dc0927221a141f17636a549ffa1a2e402`. Its sealed local fixture is retained under `output/music-performance-275-294-stage/spring-again-representative-v2-sealed/`, sealed JSON SHA-256 `ff195c6d7bcd1e44833cecbc50ea10fda4b1a45b6feb039c8a78995b79fe5b8d`. Independent readback covered 197 sealed bodies, including all 24 unchanged direct Opus samples. The old pack is 7,732,785 bytes and successor 6,061,820 bytes. This exact fixture will be reused for #292 measurements; its preparation source identity remains distinct from the eventual application build identity. No duplicate render or media publication is needed.

### Current-source preparation matrix

All 215 roles and 20 repeated pinned utility controls completed. The 16 Reverb controls are exact Float32 matches. The four Freeverb controls retain the separately calibrated small numerical variation between repeated actual Tone worklet renders, including A Viable System maximum absolute peak error `7.018446922302246e-6`, maximum relative RMS error `4.752062982140625e-6` and minimum correlation `0.9999999999886287`. Every rendered master and actual four-format decode recorded zero clipped and nonfinite samples. The originals and all sealed metadata remain local. `stage-all-eight-summary.json` (SHA-256 `5097f476c3c2e9eadd7ba729ae6455e730b2ae44e230cc77956e400e7f1689cd`) retains full per-format size, PCM error, lag, finite/clipping counts and source/build provenance. Bytes below are exact pack payload bytes, independent of request overhead. Float32 totals cover all prepared roles, before direct source decode or live graph overhead.

| Station | Existing Opus | Prepared WAV | Prepared Opus | Prepared AAC | Prepared MP3 | Prepared Float32 bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Spring Again | 7,732,785 | 126,810,426 | 6,061,820 | 5,680,814 | 7,449,130 | 63,131,864 |
| Pulse-code Modulation | 7,161,893 | 217,995,856 | 8,187,215 | 7,564,723 | 9,916,858 | 217,994,624 |
| Stream of Consciousness (current substitutes) | 4,825,354 | 176,883,360 | 6,011,933 | 6,577,463 | 8,615,350 | 157,803,096 |
| Stratospheric | 4,379,862 | 115,117,400 | 4,239,608 | 3,995,341 | 5,244,658 | 115,116,432 |
| Soundtrack | 1,986,910 | 215,145,836 | 7,255,128 | 7,001,233 | 9,773,780 | 215,145,176 |
| Western Medicine | 7,230,295 | 473,789,528 | 15,009,046 | 15,343,479 | 21,522,495 | 473,788,120 |
| Substrate | 4,147,689 | 169,645,728 | 4,950,432 | 4,779,335 | 7,720,308 | 169,644,672 |
| A Viable System | 8,644,694 | 220,526,744 | 7,762,827 | 7,425,832 | 10,043,592 | 220,524,984 |

The Opus prepared-role minimum correlation is at least .99418 in seven stations. The weakest Stream substitute-asset comparison is unselected stir ordinal 10 (Opus .91088, AAC .74627, MP3 .92267); selected stir ordinal 0 is Opus .97475, AAC .95687, MP3 .98559. This is measured codec evidence, not a listening judgment. Prepared Soundtrack and Western Medicine retain their wide transposed duration ranges, up to 57.654s and 99.478s respectively, which increase encoded bytes and retained decode requirements. These are genuine tradeoffs for the real device matrix. Stratospheric's same-duration masters include terminal magnitude up to .18736 before station gain; its original quiet-boundary concern needs full held-signal and owner disposition.

Pulse-code Modulation rendered all 28 roles and three bit-exact pinned controls on `96edce0e` before final metadata assembly rejected raw sharps in URL paths. No audio render or proof was lost. The original failure and render progress remain immutable. The encoding-only repair `9ce19c68` retains literal note index keys and percent-encodes only the URL role segment, tested across four formats, the actual local fixture routing/bytes and canonical path validation. Native encoded-sharp parser regression awaits installed CI. The recovery script `recover-pulse-sharp-stage.mjs` re-read 155 unique original source/master/encoded files by size and checksum, validated each selected descriptor and three exact reference masters, corrected 56 paths and verified the complete candidate manifest and ordinary pack contract. Recovery receipt SHA-256 `55fc8ab5adde39a1c95e88fef5664f57252d273bf1c4c4faaec8cd269b2f5ac0`; resulting sealed JSON `c070312528b15ac8b62ec7a9b46b5035cc11c0fe24be5b4317f14dd262ce6a62`. The failed final fixture write did not retain its live browser-version field; recovery explicitly records the pinned local Playwright browser manifest instead. No audio re-render or inferred successful failed run is claimed. Six subsequent stages completed on `d8c7a09d28c8d302cf3abbc3d739ba0ac750cc8b` through 15:45:43 UTC. Their sealed hashes are in `stage-all-eight-summary.json`.

### Stream source fidelity and playback projection

The actual staged substitute stir ordinal zero source and rendered duration are .802676s. Its Float32 master SHA-256 is `447e68ca9fde74882a10aca55c7b3c5d361a124e7f4697639c724abe3a328aa7`, peak .16693. The authored five-second fades and recurrence cannot fit that duration. The pinned package uses only `stirBuffers.get(0)`. The scoped playback projection retains every original/verified pack entry and direct hit/ride/piano choice, while selecting the first source or rendered stir for playback. Actual ESM and CJS synthetic controls using both source and prepared alternatives reduced 24 provider roles to 22 in the three-stir test, preserving every other request, complete attack/recurrence and exact first PCM hashes for both branches. The prepared and source-controlled hashes are `818ff00de8e1b04dbcf7a1a5d141664c5f2caef7663fe3ebf9e7618fc2b13961` and `70e1bcf59405465f2cdd45427d0c4bc1769b480b6fdb259d3b72437255a237fd`. Receipt `stream-projection-package.log` SHA-256 `874522362030d1ea9de54c4cff61cae65a1458b5b9b97f36e5a213f8ecf99c09` passed all prior real score regressions as well. The full 28-entry substitute stage remains verified and available; runtime projection removes 27 unnecessary choices, not score voices. No short-duration adaptation has been introduced.

The original upstream [Generative.fm samples repository](https://github.com/generative-music/samples-alex-bainter/tree/068a862cda0e1b3a22b30686373956db4a8bab2a/samples) contains the exact authored unprefixed brush instrument groups. Its contemporaneous [README](https://github.com/generative-music/samples-alex-bainter/blob/068a862cda0e1b3a22b30686373956db4a8bab2a/README.md) describes recorded or public-domain sources and the repository includes its [MIT license](https://github.com/generative-music/samples-alex-bainter/blob/068a862cda0e1b3a22b30686373956db4a8bab2a/LICENSE). Individual recording attribution remains limited by that documentation. Root authorized an immutable local trial only. The separate provenance and download receipts under `test-results/music-performance-275/292/original-brush-*` establish 17 exact Git blobs, 35,853,476 bytes and SHA/length verification; immutable manifest `fdd0bfa8ea9994bad7bd1613918525070f884264e9d77f6d33f8e68f831c49d7`, download receipt `9faa217fb74f4dea923de26190f3fc44668108bc14599f7dfb9c41273aeb6690`. Actual WAV headers are stereo 24-bit/44.1kHz. Six ride files run 5.5–8.799s, ten hit files 1.166–1.341s, and the one original stir is 80.000s (SHA-256 `3cc2e1cd075dfb2530996170c304e9ec1e2dcd81e4fe4a04ffcf756f6b2b129d`), naturally satisfying authored recurrence 65–70s with existing fades. A separate optional original-brush local fixture now contains exact upstream group cardinality and order, pinned stir Reverb rendering and independent direct original WAV/codec comparison, reusing the 15 existing prepared piano roles exactly. The alternative keeps the current substitutes and verified old packs intact. Owner hearing and explicit fidelity approval remain necessary. No upstream recording or replacement production reference has been published.

The original local fixture completed on clean `e1561e5201aeaf14cab685ad6695012cdb450467` using Chromium `148.0.7778.96`. All 17 brush roles preserve the verified original byte ordering, and the candidate reuses all 60 corresponding four-format piano bodies from the previous preparation. The 80-second, stereo 44.1kHz stir Float32 master has peak .108851, RMS .014129 and exact repeated render SHA-256 `bd6844dafce85d4610697fa9642672493cc416eb73a6e0d4df67edface7ef453`. All 68 measured brush format decodes are finite and unclipped. WAV is exact. Stir correlations are Opus .94654, AAC .89381 and MP3 .97000. Minimum brush group correlations are Opus .85267 (ride ordinal 5, RMS error .005147), AAC .81018 (ride ordinal 0), and MP3 .93091 (ride ordinal 2). These are measurable differences in transient high-frequency brush recordings. Further owner fidelity review is needed before adopting the sidecars. The complete staged manifest with measurements is SHA-256 `e995316fb52bf47679a1822fd0a30fc6960038d3ff70102ba87bf0336e9fa4bb`; sealed fixture `stream-of-consciousness-original-brush-v1-sealed/fixture.json` SHA-256 `e927bc85fcf0b1e403bb8be09f1b576a4771cbe4f8137246e42601bc891692b2`. The verified original old pack is exactly the same 104 files / 4,825,354 bytes as the current-source seal. The new optional candidate contains 32 files, 6,306,359 bytes Opus (WAV 195,016,476; AAC 6,756,252; MP3 9,101,419). No source was modified to elongate a sample.

A separate actual pinned ESM/CJS score trace independently decoded the exact sealed Opus variants after checksum readback. The seeded original and current substitutes yielded identical RNG draws, piano notes, percussion attack times and playback rates, and non-stir recurrence. Original stir decoded duration 79.999977s, with the authored 5s fades, 74.999977s start duration and first recurrence 66.288550s. The current substitute has duration .802676s, authored request −4.197324s and recurrence −12.908751s for the identical RNG. Both actual package distributions produced these exact observations. The current-source projection selects 69 roles for playback while maintaining the full 96-role candidate media index; the original selects all 32 prepared/direct roles. `stream-real-score.json` SHA-256 `b1aa87c89d21c19bdf2d0db76a8a8bb008b2a103888cd544dfc35d279d341109`; full raw audio comparisons and owner judgment remain open.

### Brush codec fidelity comparison and selected local candidate

The high-frequency content of the authored brush instruments motivated a bounded real-browser codec comparison. Every one of the 17 original brush roles was encoded from the identical verified source or stir Float32 master at 96, 160, and 192 kbps with the existing format's other arguments preserved. The browser measured decoded waveform alignment, peak and RMS error, correlation, duration, clipping and finite values. All 102 comparisons had zero lag, clipped or nonfinite samples. Exact receipt `stream-of-consciousness-original-brush-codec-compare-v1/receipt.json` SHA-256 `e604002e226bea3e44454c83d5172c4a97f139bb85945fbd32565053105a774f`.

| Codec bitrate | Brush bytes | Minimum correlation | Mean per-role RMS error | Worst peak error | Stir correlation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Opus 96 | 1,434,724 | .852669 | .002992 | .286683 | .946543 |
| Opus 160 | 2,344,688 | .956112 | .001548 | .117205 | .979386 |
| Opus 192 | 2,839,317 | .978044 | .001187 | .099195 | .987280 |
| AAC 96 | 1,484,740 | .810183 | .004542 | .328171 | .893808 |
| AAC 160 | 2,439,857 | .930576 | .002356 | .422378 | .972350 |
| AAC 192 | 2,917,720 | .945323 | .002103 | .343409 | .984130 |

The selected original-brush local candidate uses 192 kbps Opus and AAC only for these original brush roles. Both improved minimum correlation, mean error and stir fidelity, while worst AAC peak error remains higher than its original 96 kbps comparison. All 94 other format roles retain exact bytes, including WAV/MP3 for the brushes and all four piano formats. The station-specific successor pack now contains 32 Opus files totaling 7,710,952 bytes, an increase of 1,404,593 bytes over the 96 kbps original-brush alternative. No global encoder policy changed. The full old pack remains byte-for-byte identical after sealing. Primary high-codec stage SHA-256 `ff9780d8747cd7dd5b34e177837e17dace53383efb8ccce8d9ae27c8fa604371`, sealed `stream-of-consciousness-original-brush-high-codec-v1-sealed/fixture.json` SHA-256 `2fea6b95e7adeeb2c33be5b507fccbf718010dc324b9fabfbe23b06b0b0c9ca5`. Actual ESM/CJS score traces decoded the selected Opus bytes and reproduced the previous original 79.999977s sample duration, 74.999977s Start request, first recurrence 66.288550s and equal authored note/RNG/percussion scheduling relative to the current substitute. `stream-real-score-high-codec.json` SHA-256 `04a9e2f8310e50a284c2be22ea593e5bd57c9e2847e12fe030d501ea6065c3bb`. The current substitute and original 96 kbps fixtures remain independently available for actual application and listening comparisons. Owner approval, before any production publication, is pending.

## First actual application reference and Spring restart diagnosis

The exact ordinary source `820c5165304a3c05566bece90c9ccf46c6dd8ddd` built clean Browser-QA locale `vClFqSaLM-38GDyHLZurL`. Detached local build `output/music-performance-275-292-preview` served the exact source and isolated loopback proof. The first build failed because Turbopack rejected dependency symlinks outside the compilation root. The already private dependency tree was moved atomically into that detached checkout and the same revision rebuilt successfully. The ordinary Android APK SHA-256 `40af99f6aa9e233f0616efd7bb600aac52a8d6032b7eb56aa43de3cf623a70f2` passed assembly and lint. A distinct local-only eight-station fixture branch `6b20ed061fd697109196a047ec583a6edd73ea5e` similarly built APK SHA-256 `685a4a531cf722bfebc6276d84ba3831007f42631ac4c3e2e407d3f3066cb268` with 244 verified local assets, 260 URL entries and 61,290,340 bytes (asset index SHA-256 `0f401721945bf536bdad76507df041b4f276ac35913453033c19d3d7da6963c6`). Neither Android build has yet been installed for the cohort's actual acceptance runs. All application media references remain ordinary; the distinct fixture branch contains local-only sample aliases and optimized references.

The first isolated actual web block uses the sealed Spring and Pulse preparations, 25 Mbps/30 ms controlled browser network, with local intercepted candidate bodies. Ordinary provider media is independently measured on the same served source. The nearest-rank onset p95 is conditional on signal being observed, and all attempts are retained in the denominators. Exact `first-block-actual-summary.json` SHA-256 `cb9f9deb05e38462fe1a7f39f97d11da5ff343e1ea5166a0b080e9f4a5119280` includes each receipt SHA and resource/request/decode/render metrics.

| Station / source | Cold attempts / signal / strict complete | Cold onset / readiness p95 (s) | Warm attempts / signal / strict complete | Warm onset / readiness p95 (s) |
| --- | ---: | ---: | ---: | ---: |
| Spring local prepared | 20 / 20 / 20 | 1.198 / .625 | 20 / 15 / 9 | .689 / .125 |
| Spring ordinary 25 Mbps | 5 / 5 / 2 | 10.453 / 10.131 | 5 / 4 / 2 | 8.586 / 8.220 |
| Pulse local prepared | 20 / 20 / 16 | 2.074 / .711 | 20 / 20 / 16 | 1.528 / .128 |
| Pulse ordinary 25 Mbps | 5 / 5 / 4 | 41.638 / 40.308 | 5 / 5 / 5 | 38.858 / 37.537 |

The warm Spring candidate has five exact-zero aggregate digital onset observations through the full 90s waits (attempts 05, 07, 08, 12 and 17). They have zero observed peak and no raw PCM file in this short reference campaign. One fresh ordinary provider pair likewise reproduced zero warm output after 8.143s preparation, independently of the local phase and sidecars. Both prepared cache campaigns had actual digital signal for all three conditions; Pulse media-cached first threshold was 1.779s and Spring .762s. Both separate ordinary media-cache reload branches failed before Play during category button actionability; these are retained setup failures without network/audio measurements. The first ordinary Spring journey stalled beyond its known bounds with only catalog/profile output; the isolated owned process group was stopped, with no fabricated attempt. A public Opus index read and loopback preview health check independently succeeded (public index SHA-256 `043fc4fdf51fe2839204a8801660036fb4bf86d7d9d9ef0da650d8821f7380e9`); one bounded retry completed actual cold threshold10.585s, readiness9.924s. Subsequent separate ordinary pairs and screens used API milestone and inactivity/wall deadlines. Spring unprepared/5/1 Mbps threshold11.437/21.382/72.354s; Pulse40.685/50.100/97.002s. All six observed digital onset. Candidate Pulse cold met the three-second goal in 20/20 and warm missed the one-second goal in all 20, consistent with the pinned score's authored one-second first drone start and gradual gain ramps. No musical delay was shortened.

### Actual Spring causal finding and focused correction

The initial isolated full diagnostic build `076e5fc3` recorded six actual cold and six warm raw playback pairs. All had digital onset, the shared context's actual first bound Clock tick was zero, and all three original initial event IDs at tick zero invoked live. This was a positive control; the larger observer could have changed timing. A minimal diagnostic build `cea85ae99b7eceb94494c908d0ea0c098813859f` retained only bounded event IDs, actual bound ticks, scoped callback and native source-start counts. A first minimal runner-only setup declaration omission failed before any Play. Restoring that single declaration in separate runner commit `818aa388b4c049f25bef215c26b1e8fa1c98a711` preserved the exact served application build. The recovered discriminator completed ten actual cold and ten warm attempts. All 20 had actual first Clock tick 0, all 19 positive cases inserted their three initial events at tick 0 and first warm attempt produced 90 seconds of exact-zero aggregate digital observation despite readiness 120.4ms. It inserted all three initial undefined-time events (IDs 12, 13, 14) at float tick `-6.821210263296962e-13`, which the pinned Tone `TransportEvent` floors to integer tick **-1**. The first actual bound ticks were 0 through 63 as expected. None of those three initial events invoked or registered a successor. Native source-start count stayed 49 from schedule activation to retirement. All three unreachable event IDs were still present and cleared during Stop. Exact failure receipt `spring-causal-minimal-pairs-02/generative-fm-spring-again-01-warm.json` SHA-256 `176c08bc9d8ee5a3993fed7b64c75cea80b844927ebd11717ce533048d6418c9`, trace SHA-256 `0893aff8377e0f0daa1aba4e13b83fdf31fc29850d839b7e26353fc35c34f22b`. A matched positive warm replay invoked its tick-zero IDs 17/18/19 live and increased native source-start count 57 to 95, with aggregate peak .052788. This establishes the stopped Transport's negative-zero fractional position causing an unreachable initial tick, with the score's untriggered recurring schedules accounting for sustained silence.

The scoped web correction reads actual Transport state once and explicitly maps only Spring's initial implicit one-shot time to timeline zero when stopped. Paused states, advancing lead, authored explicit times, repeat registrations, recursive callback times, and other station schedules retain current behavior. Two pinned package RED controls injected the exact measured stopped position residue `-8 * Number.EPSILON` seconds only during initial scheduling. Actual ESM and CJS Tone both generated the same -1 integer / negative fractional ticks, delivered normal tick0 onward, invoked none of the three events, emitted no sampler notes and measured analyser peak0. Both corrected controls generated exact float/integer0, invoked all three events at actual tick0, delivered the same thirteen authored note attacks and positive measured peak .148689 (ESM) / .133820 (CJS). The stopped/paused/advancing/other-station/recursive focused scope and native transport tests passed 12/12. All existing pinned rank regressions, diagnostics and targeted lint also passed. The native scope is unchanged; its separate current/advancing lifecycle requires installed verification before any native correction. The actual post-fix repeat and owner listening are recorded below.

| Receipt | SHA-256 |
| --- | --- |
| spring-residue-scope-red.log | 571e0838a4335df6d775999d3e6d3f0218cf2c90823e3f92d98f7e48204da7ee |
| spring-residue-package-red.log | 174fff49c87b6a85233c78558b99620619827e4158288b1b6ea7cd801aad352d |
| spring-residue-scope-green.log | ad8a91f27b8a6085738e7c57fadff21431945551c20d71a49fce53d4ac1fb820 |
| spring-residue-package-green.log | f28031174def3294930143b109a1d5c5c4e3f5a21ed5bd13bab525be3d6f61f3 |
| spring-residue-diagnostics-green.log | aeb44e0de2d170b4e1d6dc8d5a5416883abedf79aed54d20c9cf73ea346f540f |

## Corrected Spring actual playback and owner listening

The clean corrected browser build at `2a7c953df5dd84ba5e113f4a5288938f8909e326` (Next build ID `nCrkU9Sy0qhKpuTHLKkvo`) completed all twenty cold and twenty warm prepared attempts with sustained digital threshold. No exact-zero warm replay recurred across that fixed denominator.

| Corrected condition | Signal | Readiness p95 (s) | Signal p95 (s) | Legacy strict contiguous evidence |
| --- | ---: | ---: | ---: | ---: |
| Prepared cold | 20/20 | .578 | .888 | 18/20 |
| Prepared warm | 20/20 | .145 | .684 | 4/20 |
| Ordinary 25 Mbps cold | 5/5 | 10.137 | 10.459 | 4/5 |
| Ordinary 25 Mbps warm | 5/5 | 8.369 | 8.647 | 4/5 |

Three prepared media-cache attempts produced signal at .823/.234/.802s. The fixed ordinary pairs used separate fresh runs to preserve the planned denominator despite the earlier cache-navigation instability. All ten ordinary attempts had raw playback evidence and signal. The prepared 90-second raw representative pair observed onset .727/.410s and post-threshold output 90.944/90.770s. The final shared capture SHA-256 is `2f0163830936807f1982f82191f13a7bcab736963f60004637349d743ea5d67d`. Legacy strict continuity observed 41.534/26.989 seconds with paired coordinate missing/overlap 896/896 and 1280/1280 frames. The calibrated witnessed 30-minute hold remains necessary for long continuity.

The owner listened to opening, later representative and largest-coordinate-candidate original-gain clips from the corrected warm capture over the Dell laptop speakers and reported “No issues heard.” Exact owner receipt `owner-2026-12-22-spring-warm.json` SHA-256 `749ddf0d37b95f846f9bad4232875a9626d7cc032d90b361f8669b88504681a7`; excerpt index SHA-256 `f213e57bc4d19a1a8726415c5edcce6ed403d4c57bcf6f8510a6b48f040abe03`. This is scoped listening evidence for those excerpts. Long continuity and installed verification remain open.

## Stream original brush comparative playback and owner preference

Three separate cold actual browser sessions on the corrected application used local fixture 192 kbps original brush, 96 kbps original brush and the current substitute, respectively. The diagnostic runner `51130329e814798468917acfc6e387544c51c1a8` reset the same LCG at trusted Play. It retained all 332 RNG draws and 194 native source starts for each run. The high and standard original encodings had all 184 numeric start playback-rate and buffer-duration values identical, with measured normalized native start deviations no larger than approximately 20 ms. The substitute has different brush source duration and role cardinality, as documented above.

| Local variant | Readiness (s) | Signal (s) | Peak | Legacy strict contiguous evidence |
| --- | ---: | ---: | ---: | --- |
| Original 192 kbps brush | .6949 | 1.791890 | .05454 | flagged |
| Original 96 kbps brush | .6232 | 1.754342 | .05623 | completed |
| Current substitutes | .5945 | 1.723219 | .06957 | completed |

The three 12-second listening excerpts begin at +.5 seconds in the respective source capture and preserve original gain. Listening coordinate index SHA-256 `8e607e3a65c270d223abecbace3069bd2ef230c07a7508a1c94312dc2642d8d0`. The owner reported “Of all of these, the original brush sound higher quality encoding sounded the best to me.” Receipt `owner-2026-12-22-stream-comparison.json` SHA-256 `17592f0bb9a0ba4b805d6cecfaf46b327fe8b7d1a28119686c87a2634430ed46`. The preference supports selecting the authentic high-quality brush fixture for primary playback measurements. An extended hold, artifact disposition, full unseeded startup denominator and installed acceptance remain pending. Publication and individual recording attribution clearance remain separate.

## Installed Spring cold recovery and native warm silence control

A separate private clone of the marked synthetic AVD used the exact clean ordinary APK `26d318fdb945db7a39f32198d0009e048006c9f5` (SHA-256 `2502e34cf402b895dad6064a0d0393b830b41abf39404415edd002902e0a23ba`) and the local fixture APK `a66c229bcd4717ed281d544a7ac957b08d2f44ed` (SHA-256 `179c3a3d0b6b7a18c317d831b0c62c20ab39ecb3930e2a31b6078adec42fe25b`). The original config and six backing images were initially checksum-identical to the clone, with distinct inodes and relative private backing chains. The clone's effective userdata/cache/encryption paths are private. The first Spring row readback found no saved pack, and the later fixture-connected row also confirmed absence. All modifying commands require the selected synthetic serial, exact AVD identity and disposable marker. The first two preflight attempts encountered restricted local socket access and an absent local ADB daemon. An additional UI-only observation then timed out reopening an existing Downloads view, before station Play. Exact failed receipts remain available.

| Condition | Ready (s) | Actual PCM signal upper bound (s) | Result |
| --- | ---: | ---: | --- |
| Ordinary connected 25 Mbps, 40 ms configured latency, cold | 12.286 | 13.328 | Signal, 10.683s after first output |
| Local prepared connected cold | 1.723 | 2.780 | Signal, 11.260s after first output |
| Ordinary verified legacy saved airplane cold | 9.963 | 10.989 | Signal, 10.722s after first output |
| Ordinary legacy saved same-document prime | 9.402 | 10.410 | Signal and strict PCM complete |
| Ordinary legacy saved same-document second Play | 9.654 | — | 85 internal all-zero probes; gRPC all-zero |
| Legacy saved after failed optimized update, airplane cold | 10.009 | 10.593 | Signal; prior pack preserved |
| Exact optimized saved airplane cold | 1.305 | 2.308 | Signal; successor preserved |
| Optimized saved after ordinary APK rollback | 1.283 | 2.299 | Signal; successor read correctly |

Ordinary and prepared connected warm and optimized saved warm journeys stopped before station Play because the white-noise anchor could not meet the required exact-zero master probe after the normal slider drag/retry. The optimized saved row still verified 6,061,820 bytes before its mixer attempt. Those are harness prerequisites, without station preparation/scheduling evidence. The ordinary verified saved same-context journey independently established silence before both Plays. Before and after the mixer anchor, the saved UI verified 7,732,785 bytes with the same legacy revision. First actual prime produced signal. The second Play reused documentStart `1797963722601.4` and fresh preparation revision 3 after prime revision 2, reported ready at 9.654 seconds, and remained exactly zero through 85 internal probes over approximately 90 seconds. The last probe still reported the actual station active, scheduled, with gain .0630957. All 1,350,260 captured gRPC frames were zero and no first output signal was observed. UI Stop succeeded. Capture covered only part of the elapsed observation and is not a full-hold receipt. This is actual native warm silence independently of the web stopped-transport fix. Exact native diagnostic stage/tick/callback/source evidence and a corrected repeat remain open.

The ordinary connected cold signal came from 47 verified source responses (7,732,785 bytes) and 240,228,152 decoded allocation bytes. Local prepared connected cold consumed 35 sample responses (6,061,820 bytes), 177,855,400 decoded allocation bytes. Its local source was unshaped. The strict PCM qualifiers retain missing initial coverage on both and timestamp discontinuity on fixture-connected and ordinary-saved cold; timing values above are actual observed bounds, not strict acceptance quantiles. Read-only guest media level was speaker 5/15, unmuted. Ordinary connected internal master peak .03041664 and branch .05069439 were substantially higher than gRPC peak .000793457 (approximately −62 dBFS), requiring separate physical audibility verification. No level was changed.

| Installed receipt in `native-spring-current-diagnostic-04/native` | SHA-256 |
| --- | --- |
| clone-initial-row.json | f6df9531f7da43faff92417112c9b7be97ce913a225734417f81b02f4c2d684f |
| fixture-connected-no-saved-row.json | a9a6b37930d797975f9f5197ef1bd94abcbad1b31bda0aefbd100dab6740ec81 |
| spring-again-ordinary-legacy-saved-warm/attempt-1-prime.json | e34aeac7e207d5519338dc366bb31b8312310cf210a94e2e4ba6f570cd60cd1f |
| spring-again-ordinary-legacy-saved-warm/attempt-1.json | 226bc5a70aea180831db6cb894b8209b564b5ac9386ab27e5bb17648feaf12b1 |
| spring-again-ordinary-legacy-saved-warm/attempt-1.wav | 1fbd6c21885f691b58b8a6d2d019bf17043ad1d17b2f588eaa671d7b55c1a7ab |
| guest-read-only-media-level.txt | 1206d00dcfa61ed8eb9a361b495c52b3f9a94810e4d701412c4973a42980a2a6 |
| spring-again-staged-update-failed.json | a604c1e40202fefb129d84e33902b2313141bd5b4201ee0560baf72a9fd0ebfa |
| spring-again-staged-update-committed.json | a5084504d8378ac48f35522f8e4077197abad6597faafaaf664ccc85a02193a0 |

The staged update failure and successful retry each verified the selected pack on an airplane restart. The ordinary rollback read the exact legacy-compatible optimized pack without the local fixture build (receipt SHA-256 `883556ad4bb206fd75bea5354b817498e6600dfa08cd2063728914a98b51ec06`). After actual rollback playback, the final direct read matched the optimized revision and every one of its 35 bodies (6,061,820 bytes, receipt SHA-256 `9faa4ec8af5190dfd3c0b393730013215de1458336354f523122dd0c572b9723`). The clone shut down and its dedicated serial disappeared. All seven original config/backing-file SHA-256 values still matched exactly; post-shutdown receipt `3077719616fb0eecf0989e8134d78263503e9dc7290e358a9359b43bedeb87a8`. No original guest was launched or written. The native diagnostics above used exact historical source; final installed verification will incorporate independently reviewed shared native corrections.

## Installed Spring advancing-clock causal correction

The isolated trace APK at `c783c9ea0f1d2b1a58cbac72a04fa099b5d13c3f` (APK SHA-256 `5a96288d545b60962ecda1e671005ce72036d0d5cb80c369d863ba3e241faf8f`) added bounded primitive evidence to the actual pinned Transport bound clock callback, event insertion, scope callback, and native source-start counter. The diagnostic build passed offline bundle, lint and assembly. Exactly three same-context verified legacy saved warm pairs were attempted.

- Pair 1 failed the exact-zero white-noise UI prerequisite before Play. There was no station preparation or scheduling observation.
- Pair 2 produced positive PCM in both prime and warm stages with strict complete capture in the warm stage. The same document and preparation revision 3 were explicitly bound to the trace. At the advancing warm registration the latest processed tick was 7813, and all three implicit initial one-shots were assigned float 7847.936, integer 7847. The next actual tick was 7814, followed by tick 7847 invoking each authored event and its scoped callback. Warm readiness was 9.509 seconds and PCM onset at most 10.524 seconds.
- Pair 3 produced a strict complete positive prime on documentStart 1797965234376.2. The same-document warm second Play prepared revision 3 and reported ready at 9.639 seconds. All 85 internal probes and 1,356,041 available gRPC PCM frames measured exact zero. The last internal probe observed the station active and scheduled with gain .0630957. At the actual advancing registration, clock last update was 48.150666666666666 and latest processed tick 7813 at 48.150354166666666. All three initial implicit one-shots (IDs 11, 12, 13) were assigned float 7813.119999999999, integer 7813. Actual next tick 7814 and subsequent ticks through 7909 advanced normally. None of the three IDs invoked or entered its scope. The cumulative native source-start count remained 120 from Transport start through the final trace. Identity of the traced and actual Transport was confirmed and there were no dropped trace records. The gRPC capture did not span the full elapsed observation, while the repeated internal probe stayed exact zero. UI Stop succeeded.

The instrumented prime/positive warm/zero warm controls bind the actual cause to lost initial events assigned an already dispatched tick on the advancing native Transport. Unlike the web stopped-residue control, the native service leaves its shared Transport running between station schedules so other owners are preserved. The native correction `b1a33cd10cae5742398a4fb0aa53196b47f56dcd` applies the existing website's 50 ms relative lead only to Spring's stage-initial implicit `scheduleOnce` when the actual same Transport is already started. Explicit starts, recursive scheduling, stopped and paused Spring, and other pieces keep the existing arguments and ownership.

The focused unit RED failed solely because the implicit initial time remained undefined; all four scope tests passed after the change. The real pinned ESM and CJS controlled clock regression injects only the measured +0.12 fractional part relative to the previously dispatched live integer tick during the three initial registrations. Both pre-fix candidates inserted their event at that prior tick; the subsequent actual tick was previous +1, neither initial callback nor sampler attack occurred, and analyser peak was zero. Positive controls inserted initial events 19 ticks ahead, invoked all three events, and emitted the same 13 authored notes. Both post-fix candidates reproduced the control's 19-tick offset, three invocations and exact 13-note attack sequence; measured peak .147995 (ESM) and .148689 (CJS). Both uncorrected missed-tick controls remained zero. The complete pinned regression and targeted lint passed. Actual post-fix installed same-service repetition and native listening/long continuity remain required.

| Evidence | SHA-256 |
| --- | --- |
| native-spring-causal-summary.json | 8df90f5837b873404e720ca577803d075aef95576a36b0b374bf4feab1c24f0d |
| native-spring-causal-trace/native/spring-legacy-saved-trace-pair-02/attempt-1.json | dd6003608afc275e7382da400ba8cc8c6c28b9297939c8c516f30497f3abcb7c |
| native-spring-causal-trace/native/spring-legacy-saved-trace-pair-03/attempt-1-prime.json | 6807a63c83d51c8385ebf37c6fcdcc944456c972d17ed9d1ae992ae6f79bcd0b |
| native-spring-causal-trace/native/spring-legacy-saved-trace-pair-03/attempt-1.json | 48756f2a70a88ee43776a617ac6c0917cf1e41c37240049ba98a8279d3a3448d |
| native-spring-causal-trace/native/spring-legacy-saved-trace-pair-03/attempt-1.wav | f071059de3a94e94677b5cc4eb4a00b7cd6721b38c23600650ba128862c5205a |
| native-spring-advancing-scope-red-direct.log | 2b93d916b18fcf4fab1f9a6de5c11025d4643f8a97a9cb145c06b4ab87466758 |
| native-spring-advancing-scope-green.log | b8e1463ab3974953cd8aa8b138c7797d9d400b03320715aafbeb7b270ab2838e |
| native-spring-advancing-pinned-red.log | 9095f18024c11779eafb510ffdd89944291f0b1451dce97b2faaa897c25bcce2 |
| native-spring-advancing-pinned-green.log | 39394da029a6afc9fa11fc8caf5002171c4648396b1bb21f1ebd8704da60df85 |

The diagnostic clone restored the exact 35-body optimized test pack through the local staged update and verified it again under the ordinary APK. Final readback `8532767f37fc0cca7ee335694e2f9bf7d04ba35a3f34e3239c28b3eefcd34d1d`. The emulator shut down with all seven original config/backing image SHA-256 values unchanged. The original AVD and physical devices were untouched.

## Corrected native Spring same-service replay and pack verification

The reviewed native correction, merged with the later reviewed native service and Downloads changes, was built as clean ordinary source `f881874ebf826bc6aebd9d9ba3106c234ca2433e` (APK SHA-256 `bea57cbb6ca64e235dc6393c3027ffabe28cbe9386218905c4533bbf229a2246`) and local-only fixture source `af4b7e50246fab5d1f0637f533652490b19207d6` (APK SHA-256 `162cba5ed92cae273e5a69a1af74f0e8ea871d08416800eab394600392c37070`). Both clean source-bound builds passed lint, assembly and offline bundling. The exact historical fixture APK and proof were preserved and verified before rebuilding.

| Corrected verified saved warm condition | Planned attempts | Actual same-service positive | Strict PCM complete | Ready upper-bound maximum (s) | Actual signal upper-bound maximum (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary legacy | 5 | 5 | 5 | 9.648 | 10.698 |
| Local optimized successor | 3 | 2 | 2 | .998 | 2.040 |

Every actual warm attempt above reused its primed service document, verified the same saved pack before and after the silent-service mixer precondition, and emitted signal. The legacy source warm denominator is five of five, including the actual 18-second representative warm capture. The conservative full-denominator strict p95 is 10.698 seconds. One optimized warm attempt failed before Play because the mixer anchor remained nonzero (.011347 master peak); the exact successor row was still verified. Its exclusion leaves the strict full-denominator p95 unavailable. The two observed prepared warm output upper bounds were 1.577 and 2.040 seconds, both missing the one-second signal goal. No actual post-Play exact-zero recurrence was observed across these seven successful warmed starts. The prepared and ordinary connected warm condition remains separately unverified after the correction.

The corrected staged APK replayed the previously verified legacy pack after a deliberately failed successor update (actual cold ready 9.915 seconds, PCM onset at most 10.898 seconds, initial capture coverage incomplete). On successful update the exact 6,061,820-byte successor was verified again after airplane restart and before and after its actual warm observations. The final ordinary rollback APK read that optimized legacy-compatible container and its exact 35 body hashes. The private emulator clone shut down with its dedicated serial removed, and all seven original config/backing hashes remained identical. Final pack readback SHA-256 `4388aaf3fc97d346cb3b714ae8b984db5f91a8bbfb1f620f7f4c81b61e752fc1`; rollback receipt `f322b0dbf91d29836d05a277afd04d1f44d32ce10014e6c5664e260da960c1ff`; original post-shutdown readback `3077719616fb0eecf0989e8134d78263503e9dc7290e358a9359b43bedeb87a8`. Exact actual campaign summary `native-spring-corrected-final-summary.json` SHA-256 `2e02a0687565c8097f0786e77a19bc1a9f0e40b79c6fc7166bf97e7273cc7f2c`.

Two original-gain 12-second excerpts begin one second after the first signal in each strict 18-second legacy and optimized saved warm capture. Original gRPC peak/RMS were −62.70/−74.12 dBFS and −61.37/−72.76 dBFS respectively. Separately labeled +36 dB and +48 dB fixed-gain diagnostic aids had no clipped samples. Amplification exposes low-level s16le capture quantization; physical output audibility remains open. Neither media volume nor source gain was altered. The exact excerpt indexes, including raw and attempt receipt hashes, are `native-spring-corrected-installed-listening/legacy-warm-listening-index.json` SHA-256 `0abb875f60417322003d3df8c05eacd49b18dcb7af3dbd6695323378cb948aec` and `optimized-warm-listening-index.json` SHA-256 `fede49491940332fd7c18c510e2768143b658df98c8a07e46669cacf65064a44`.

## Stream, Stratospheric and Soundtrack prepared reference

All three fixed unseeded twenty-cold/twenty-warm prepared matrices completed on exact corrected web source `2a7c953df5dd84ba5e113f4a5288938f8909e326`, build ID `nCrkU9Sy0qhKpuTHLKkvo`, and their immutable local staged fixture bytes. All 120 actual attempts observed the defined digital threshold. The local fixture delivery differs from the frozen ordinary source/provider latency; the original constrained before matrix remains in the baseline evidence.

| Station | Observed cold p95 signal / ready (s) | Observed warm p95 signal / ready (s) | Strict cold / warm capture |
| --- | ---: | ---: | ---: |
| Stream original high192 | 1.819 / .727 | 1.173 / .126 | 16/20 / 16/20 |
| Stratospheric | 1.696 / .515 | 11.903 / .138 | 17/20 / 12/20 |
| Soundtrack | 2.008 / .812 | 1.226 / .147 | 16/20 / 10/20 |

The table reports observed timing including attempts whose legacy coordinate strictness flagged. The strict full-denominator startup quantiles remain qualified. Separate prepared media-cache journeys also produced actual signal in all three conditions per station. Stream cold/warm/cache onset 1.737/1.167/1.670 seconds, warm legacy capture flagged. Stratospheric 1.619/1.216/1.546 seconds, cold legacy capture flagged. Soundtrack 1.894/1.219/1.740 seconds, cached legacy capture flagged.

Separate original-gain unseeded raw cold/warm thirty-second observations retained complete guarded raw bytes for all three stations.

| Station | Signal c/w (s) | Observed hold c/w (s) | Legacy contiguous hold c/w (s) | Guarded available c/w bytes |
| --- | ---: | ---: | ---: | ---: |
| Stream original high192 | 1.771 / 1.164 | 30.525 / 30.566 | 30.042 / 30.097 | 13,834,240 / 25,697,280 |
| Stratospheric | 1.570 / 1.216 | 30.196 / 30.511 | 27.804 / 17.011 | 13,726,720 / 25,553,920 |
| Soundtrack | 1.844 / 1.219 | 30.361 / 30.517 | 4.214 / 30.060 | 13,655,040 / 25,518,080 |

Stream both strict raw observations and Soundtrack warm passed legacy contiguous capture. Other raw runs retained paired coordinate flags; no raw byte deficiency or probe error was reported. The calibrated witnessed long hold remains open. Stream's separate twenty-second current substitute cold and warm controls both produced strict complete captures at 1.758/1.167 seconds. Their .06980/.06796 measured peaks correspond to a different unseeded score realization than the original high192 control. The same-seed fidelity comparison and prior owner high192 preference remain independently bound. The unseeded original-gain warm listening excerpts use opening, representative and later coordinates and are retained separately.

Exact summary `ranks6-8-prepared-reference-summary.json` SHA-256 `9ddb5f0a9aa4623bae9e1307b765ac931102db763868c6ad30f2ed036827da6e`. The excerpt index hashes under each `final-<station>-prepared-raw/warm-listening/index.json` are Stream `8f64436a9895d26dd7f81db636d5cec42e87a17c3f3124f9f3bb0dca0d9c0c70`, Stratospheric `b29838b92dd9b5bd78049a64afa4fba4eaf2b979c41b1c0d59742e9c368bfdbd` and Soundtrack `adb692e7d4a32ef1ea732d128c4dda7bc507114f67cf50e2e1f6966b5175818c`. The December 26 listening receipts below cover Stream and Soundtrack from these indexes. The later Stratospheric comparison used a separate index.

## Stratospheric stopped relative-zero causal proof

Four of the original fixed twenty Stratospheric prepared warm attempts were later than four seconds, with the maximum actual onset 15.489 seconds despite cached source preparation and approximately 2 ms scheduling. The authored first-delay normalization, probability branches and one-second source lead support legitimate sparse openings. The actual initial relative-zero events also required causal investigation because a stopped fractional residue can prevent a scheduled event from reaching the clock.

The isolated exact diagnostic build `0da380869615e940a980b097b8b1fa3539c67910` (clean build ID `brVGsNqcj532pswHLZWq2`) ran fixed four early-seed and two delayed-seed cold/warm pairs with the same LCG reset at trusted Play in each context. This was a separate causal population from the unseeded reference. The first attempted build encountered Turbopack's isolated symlink resolution restriction; a private copy of the already pinned dependency tree produced the exact clean build without changing the reference source.

The actual early seed 292031 positive warm pair 01 assigned both normalized initial `+0` events float +6.821210263296962e−13, integer 0, and invoked both at tick 0. The coil probability draw .1236000564 accepted, the dusty draw .7863249653 skipped, and the actual threshold was 1.190 seconds. Warm pair 02 had the same seed and draw ordering from the same actual score, but the stopped position assigned both initial `+0` events float −6.821210263296962e−13, integer −1, on the actual traced transport. The first bound processed tick was 0. Neither initial event invoked. The next authored coil start at relative +8.540547369048 seconds (integer tick 3279) invoked with the same first probability draw, scheduled its one-second source lead, and the actual threshold was 9.738 seconds despite readiness .112 seconds. The other two seeded warm pairs invoked tick 0 and produced onset 1.219/1.212 seconds. This proves one cause of later warm output in actual playback.

The separate delayed seed 295922 produced actual 13.495–13.982 second onset in all two cold and two warm controls while both normalized initial events were scheduled and invoked at tick 0. In each, the coil draw .9990047642 exceeded the current actual time-dependent probability and the dusty draw .5808579924 exceeded its complementary probability, so no initial voice started. Later authored events produced actual sound. This demonstrates a legitimate sparse musical opening independently of the missing-tick failure. Retain its probability, offsets and envelope.

The narrow web correction `428c564082bea4644762470fa994b70eb79888a5` translates only Stratospheric's stage-initial `scheduleOnce` exact string `+0` to numeric timeline zero when the actual Transport is stopped and nonadvancing. Explicit positive starts, recursive registrations, paused state, existing advancing lead and other pieces remain unchanged. The focused unit RED expected numeric 0 and received `+0`; afterward 11/11 unit tests passed. Actual pinned ESM/CJS controlled negative-residue candidates each initially inserted both events at integer −1 with zero callbacks, 22 seeded draws, no sample start and peak 0. The matched positive control invoked both and produced one sample, 26 matching seeded draws and peak .038103. After correction, both pinned distributions inserted both initial events at exact float/integer 0, invoked both, reproduced the exact positive-control initial event integer positions, RNG draws and source duration/rate, and measured peak .038103. Negative control remained zero. Full pinned regression and targeted lint passed. The corrected actual seeded controls are recorded below. The combined unseeded replay is recorded below.

| Evidence | SHA-256 |
| --- | --- |
| stratospheric-causal-seeded-summary.json | 7213825a1b90054bea7b98c9ced7f4ccc697096657ad935c1ba54fc771b7714f |
| stratospheric-causal-seeded-early/generative-fm-stratospheric-02-warm.json | c9f6ed1903d8f33ae6f4648696db9ab0713787ceed8e6071cc2188b720ab056a |
| stratospheric-causal-seeded-early/generative-fm-stratospheric-02-warm-stratospheric-trace.json | 4ca06a36c5d5316760926f655bc6785a32df5a3be04d21e4145cb679e6320e4d |
| stratospheric-stopped-scope-red.log | 3ab8d63c80cd89f6912f368e399a222ddde72c7ce2dfa513c8e591bc4488e2d3 |
| stratospheric-stopped-scope-green.log | 3547a147d483c734b84ba865097369f8e17ef37a492db4780720aa72e8b88515 |
| stratospheric-stopped-pinned-red.log | 6ea6e6cbdbe85fabf01c458bfc863267782027b7772f468cc7e6af9f2c9e2210 |
| stratospheric-stopped-pinned-green.log | 56942a6df4555adcb01da8594860a62f81d13d3f0c90b9253dc62ba2ad8c2a50 |

## December 26 corrected Stratospheric playback

The isolated diagnostic `8887cc943368d1ebab01657d82f1fa726dcdbec6` ran
the corrected scheduler in actual Chromium playback. All twelve receipts
and traces matched the hashes in `292/stratospheric-causal-seeded-fixed-summary.json`
(SHA-256 `c1424888a4ab5389ee31cf12aaa669756cf6c1b2fb45bdcd8ed3ea6315df4fb1`).
Document, Transport identity and seeded draws matched throughout. Both
initial events ran once at tick 0 in every stage, with zero dropped trace
records. The early seed accepted the coil voice and skipped dusty. The
delayed seed skipped both initial voices and later events produced signal.

| Seed | Cold/warm pairs | Cold first signal (s) | Warm first signal (s) | Complete captures |
| --- | ---: | ---: | ---: | ---: |
| 292031 | 4 | 1.564–1.662 | 1.207–1.222 | 2/4 cold, 3/4 warm |
| 295922 | 2 | 13.942 (both) | 13.506–13.548 | 2/2 cold, 2/2 warm |

Early cold02 and both stages of pair04 recorded signal with incomplete
capture. These controls confirm the initial callbacks and preserve the
sparse opening. All warm thresholds exceeded one second.
Sustained continuity remains open.

### Combined unseeded Stratospheric playback

The prepared web fixture on `b2969ca4f693bec785831b0ffbaf1b36a46987dc`
used build `wnUcA-RTpMdNbVQKO8yoK` at 25 Mbps and 30 ms configured latency.
All 45 individual outcome hashes match `292/combined-stratospheric-prepared-summary.json`
(SHA-256 `18aa24fce1713303c937ae2049b77b571f835d12e0722c285e41baf8eee72daf`).
The five-second reference recorded all 40 signals within two seconds.
Every warm start exceeded the one-second goal.

| Condition | Signals | Strict captures | First signal p95 (s) | Readiness p95 (s) |
| --- | ---: | ---: | ---: | ---: |
| Cold | 20/20 | 13/20 | 1.642280 | 0.458300 |
| Warm | 20/20 | 15/20 | 1.228344 | 0.133400 |

The separate cache sequence completed all three strict captures. First signal
was 1.561 s cold, 1.217 s warm and 1.510 s media-cached. The 30-second raw
pair reached signal at 1.508 s cold and 1.222 s warm. Cold captured 30.041 s
continuously. Warm observed 30.520 s but the onset window flagged 128 missing
frames, leaving zero strict hold seconds. Both files matched their expected
lengths of 13,583,360 and 25,446,400 bytes respectively.

## December 26 owner listening

The owner heard no issues in the following excerpts on the Dell laptop 25
built-in speakers. The owner said the original high-bitrate Stream brushes
sounded better. Each web excerpt lasted eight seconds at original gain.
Spring used two 12-second fixed +36 dB diagnostic aids from installed saved
warm replays. Original-gain native audibility and physical playback remain open.

| Station | Excerpts | Receipt under `test-results/music-performance-275/292/` | SHA-256 |
| --- | --- | --- | --- |
| Spring Again | Legacy and optimized saved warm | `owner-2026-12-26-spring-native-warm.json` | `b4027039709ae74a78858197b2d04f22b599be7a164c81be3074ed40d5251ddb` |
| Stream of Consciousness | Original 192 kbps brushes, warm opening, +8 s and +20 s | `owner-2026-12-26-stream-warm.json` | `2cf50966dabb4939a3ea9e7ee95a4d963e7d10942ecb37a67569137f6b18fbfa` |
| Soundtrack | Warm opening, +8 s and +20 s | `owner-2026-12-26-soundtrack-warm.json` | `4134766d4884d26c4d127418b995ad6a34840d2f03273d80817c8188d77a9b9c` |
| Stratospheric | Original and corrected cold openings, corrected warm +1 s | `owner-2026-12-26-stratospheric-opening.json` | `6b5a06c3cb29449411e8f017a31987bb44904b9da4b476a4bf82145477bfa675` |

The Stratospheric clips represent separate unseeded performances. The cold
openings start 0.35 s before signal. The warm excerpt starts one second
after signal in a continuous slice beyond the flagged onset. The original
cold hold also had incomplete capture. The six-slice index
`combined-stratospheric-listening/index.json` has SHA-256
`0777a44235f66ddbe15117a4320268853b9c1c5d7b084c4b350e5427d112aec7`.
The owner heard no issues in the three later original-gain excerpts on
the same speakers and described the change through the quiet passage as
smooth. The corrected warm clip began 15 s after first signal. The corrected
and earlier cold clips each began 22 s after first signal. All three
eight-second WAV hashes matched `owner-2026-12-26-stratospheric-later.json`
(SHA-256 `a725a4d3bbdb52de6c207a6515da187ec3e25323233100474568520e4c06a595`).
The earlier cold and corrected warm holds retain their incomplete capture
outcomes.

## December 26 Pulse-code Modulation saved pack

The installed Android trial on `b2969ca4` used
`test-results/music-performance-275/292/integrated-b2969ca4f693/pulse-code-modulation/native/saved-v1/`.
The earlier APK saved a version 1 pack of 43 files totaling 7,161,893 bytes.
The campaign verified `seed.json` (SHA-256
`1ed6ff32201d4b1e0b415b09846c358bb993d18e825c7b8888db59ad72640adf`).

During the legacy cold preflight, the Downloads screen reported
`Station pack is Not downloaded` before Play. The single attempt recorded
no playback observation or PCM. The failure blocked the six remaining
stages. The receipt `legacy-cold/run.json` has SHA-256
`fad999aa28f1c97f1fb1557304932be7f2e1056363fe4a35d9d28ae659f7e953`.

On a separate derivative, the same APK showed `Not downloaded` in all
five checks from 00:59:15.203 to 00:59:23.423 UTC. The selected station
had no saved Play control. The Downloads WebView returned null pack,
metadata and version fields and an empty file list. This establishes
absence in that view after restart. The point of loss remains unknown.

The sibling `readback-v1/observation.json` has SHA-256
`0d3c278019c7f52e34228e6a3a9b2220b036eccdf22e7f382ffcfaae1646a0fc`.
The `readback-v1/campaign.jsonl` SHA-256 is
`17419f151cda7d37472371f2f625045a8d15a8080740700972f7218a235a7eec`.

### Strict persistence trial

The sibling `persistence-v1/` trial recorded 45 requests and a completed
strict IndexedDB transaction across the metadata and pack stores. Full
readback verified 43 files totaling 7,161,893 bytes. The WebView profile
showed one blob entry totaling 14,056 KiB before disconnect. After force
stop and cold reopen, the fresh Downloads document used the same storage
key and reported `Not downloaded`, null pack and metadata and zero files.
The assertion failed before Play. The storage totals leave the cause open.

The independent `/tmp/music-292-pulse-persistence-reconciliation.json`
(SHA-256 `4735f6bf3ef5006e45860f1b1a68b6d2714732ae170091b5386ef14d527f489f`)
verified all 14 timeline prefix hashes. Record 14 alone repeats
`cold-reopened` because the failure details overwrite the timeline phase.
The payload matches `status.json` exactly. Both the final prefix and status
record `failure`. The original timeline SHA-256 is
`e0136cb577b928e9bb970ee4171f36654e318afbf80d13183492ca87953d5b3f`.
Native saved playback remains blocked.

### Matched restart trials

The independent guest clones under `matched-v1/` used the same APK, seal
and storage key. Each verified 43 files totaling 7,161,893 bytes before
force stop. The immediate arm requested zero idle time. The second waited
30.007 seconds. Both reopened as `Not downloaded` with null pack and
metadata and zero files. Both reported 7,185,370 IndexedDB bytes after
the read and zero recovery errors. The extra idle time did not preserve
the rows. The cause remains open and both trials ended before Play.

The SHA-256 of `comparison.json` is
`abb51bf19d9d30e992aa341ddc87fc395fc9eb0e050d94b022bedfd5f03034b4`.
The timeline hashes for `immediate` and `idle30` respectively are
`6533150752d28c7b515517b637b8cfa73cda1ff0279f24b978987f79fff63f3a`
and `e39625af804b3d1d2ab3e9246e51c81a516371d5c9d1244a55dcb801329509fb`.

## December 26 Stratospheric hold start

The 1,800-second single-station run `run01` started at 01:09:17 UTC on
`b2969ca4` with runner `c02d0f1c`. Capture started at 01:09:19 UTC.
The launcher `/tmp/music-292-single-witness-hold.sh` has SHA-256
`054acf21d8c538cf8f9bb75ac71496a5ddf2c63a2745fa4dd38c855d94ee899f`.

The `candidate-stratospheric-prepared-hold-b2969ca4f693-c02d0f1c39f5-run01/`
readback verified all 17,813 aggregate packets and 638,417,920 raw bytes.
The witness covered 1,800 contiguous seconds from onset at 44,100 Hz
without excluded frames. Legacy capture remained incomplete at
30.7575283446712 seconds over 1,800.815 seconds of observed wall time.
The raw SHA-256 is
`dda4b95d23e4679ba6a0700bfcaab2725193e3c2f03cd453bab511e64ab19704`.
The `capture/readback.json` SHA-256 is
`6f12c3de2d0e5f85d5880c54d1c924b759aa5af415fcb8747f0bbf1be50703e7`.

The sibling `-listening/index.json` groups the legacy coordinate flags
into 60 groups and indexes ten verified excerpts. Its SHA-256 is
`0cf1f8899d059c585be5dda87f8c46da4c2a075e882848877f1d110297671c8b`.
Listening and artifact classification for this run remain open.

## December 26 Stratospheric hold boundaries

A separate readback verified 14 boundary packet hashes, seven exact-zero
spans and three partial tail returns. It checked the raw stereo fragments
at both ends of each span and the sealed zero metrics for the intervening
packets. A local libopus comparison used the 22 delivered bodies, 44.1 kHz
interpolation and .75 playback. The best matches below use zero-based
role ordinals and raw file frames. The first return is the first nonzero
frame after silence.

| Gap | First zero | First return | Ending role | Fresh onset | Starting role |
| --- | ---: | ---: | --- | ---: | --- |
| 1 | 24,118,676 | 24,417,030 | coil 3 | 24,417,030 | coil 4 |
| 2 | 30,933,888 | 31,595,776 | dusty 9 | 31,596,166 | coil 3 |
| 3 | 37,774,740 | 38,351,366 | coil 2 | 38,351,366 | coil 2 |
| 4 | 44,410,328 | 44,692,870 | coil 6 | 44,692,870 | coil 0 |
| 5 | 54,832,717 | 54,858,886 | coil 1 | 54,858,886 | dusty 7 |
| 6 | 64,139,008 | 64,625,280 | dusty 9 | 64,625,670 | coil 10 |
| 7 | 76,138,112 | 77,138,688 | coil 2 | 77,139,078 | coil 8 |

Gap 4 starts 999.902 seconds after onset. Its sharp edge fits the
nominal end of coil 6. The rendered master already ends above zero.
The last observed left sample was .025911 before silence. The fitted
reference predicted .016700, leaving the exact endpoint unresolved.

Gaps 2, 6 and 7 each return with 20 delayed tail frames, then 370
zeros before the fresh onset. Joining the 2,048 frames before gap 7
to its returned tail reproduces the final 2,068 stereo frames before
gap 3 byte for byte. The equivalent joins for gaps 2 and 6 differ by
at most 1.75 × 10⁻¹⁰ per sample. The aggregate witness establishes
frame continuity. Event traces and matched pre- and post-compressor
controls are still needed to explain the rests and locate the delay.

The owner heard sharp endings in original-gain excerpts 04 and 05
and an expected restart in 06 on Dell laptop speakers at volume 25.
Excerpt 04 covers gap 4. Excerpts 05 and 06 cover the entry and
return of gap 7, the longest silence at 22.689 seconds. The remaining
seven excerpts and artifact classification stay open.

The V4 isolation control at `4ec71dfb` passed preflight and compilation.
The first trial stopped on the decode count assertion at line 193.
The snapshot contained 23 decode records against 22 expected. The
output directory was empty, so this trial provides no persisted PCM
for comparison. The extra record needs attribution. The local log
`/tmp/atmo-292-stratospheric-control-v4.log` has SHA-256
`d8185a2ef606df52c29deb20736b1b50947dfcd52176af72847429ec8ae99423`.

The local comparison `/tmp/music-292-strato-opus.json` has SHA-256
`7834be7adf4fdd299588e4d263ad2364123f5e8e36049709a2775c8aeda96476`.
The checked `owner-2026-12-26-strato-hold-{04,05,06}.json` receipts
under `test-results/music-performance-275/292/` matched the index
and WAV hashes. Their SHA-256 values in excerpt order are

- `31087339acd0651a456ef8807b4c132961c752840645129fb70a57226763fb14`
- `a208c6e4c3b923453b56d9c66218e959999fe0242e6497a36ad008b930725088`
- `909d585ae56ab24e4f28c5bbfb5fef15e8aedaa3eaf9c3ee268794e0e2adb619`

## December 26 Stratospheric V5 controls

The gap 2 controls at `25201397` replayed dusty 9 into coil 3 with
662,258 frames between the nominal end and next start. Both traces
bound 22 source decodes and a separate 48-byte silent WAV from
`testPromiseSupport`. The probe decoded to one zero stereo frame.

The aggregate-only trial passed witness validation. In the tapped trial
the aggregate and post-compressor streams had zero witness faults. The
pre-compressor witness failed at `assess` line 103. Its first window
reported 11 signal-fault quanta and 4,224 fault frames. The trial
stopped before the tapped summary. The upstream trace cannot establish
where the delay arose.

Both aggregate files contained 2,068 contiguous final frames before
662,258 zero frames. Their endings matched the original hold's joined
2,048 frames before gap 2 and 20 frames after it byte for byte. All
three slices had SHA-256
`780ee0a26c8f83c9f64daf1612ac6561f16f8b6e72e4f555b466e73f9227ac05`.
The controls did not reproduce the split. Raw files and capture traces
are under `/tmp/atmo-292-stratospheric-control-v5/`. The adjacent
`.log` has SHA-256
`1adac47d01e971a25c066f7de7f6d8eb09f671f7332f4f4cae35e9eb74fbaece`.

## December 26 Stratospheric V7 partial readback

Four gap 2 trials produced 18 files. The aggregate-only and tapped
trials matched the joined hold ending with a +264-frame shift. The
tapped trial measured zero lag before the compressor and +264 frames
after it. Direct bypass measured zero lag throughout.

With the first piece alone, the post-compressor tap ended at +264
frames. The aggregate lag was also +264 frames, but its last signal
ended at +108 frames, 156 frames short of the post-compressor ending.

The silent-input trial stopped before capture. The source passed the
Tone gain input to `connect` at the wrong endpoint. The adapter failed
its node lookup. The effect of silent input remains unresolved.

The 18 files matched the manifest in
`test-results/music-performance-275/292/stratospheric-isolation-v7-partial-readback.json`
with SHA-256
`cccece6f2ede29b62aa9f5341076b24d73612e655f419e01f202f679c10869de`.
The adjacent `stratospheric-isolation-v7.log` has SHA-256
`c10a691d9511c69c20032a66d04417dba193bc84a5906de65bec5f053688ae60`.

## December 26 Stratospheric V8 controls

Fourteen trials covered gaps 2, 7 and 4 at 44.1 kHz. With both
voices scheduled, the aggregate kept each ending contiguous. The
pre-compressor tap showed zero shift. The post-compressor tap and
aggregate shifted both the ending and the return by 264 frames.
Direct bypass showed zero shift throughout.

| Gap | First voice | Silent frames | Aggregate ending compared with hold |
| --- | --- | ---: | --- |
| 2 | dusty 9 | 662,258 | Exact match to the joined 2,068 frames |
| 7 | coil 2 | 1,000,946 | Close fit to the joined 2,068 frames |
| 4 | coil 6 | 282,542 | Close fit to the last 2,048 frames |

Adding taps changed two samples each in gaps 2 and 7. Gap 4 stayed
byte-identical. With the first voice alone, the aggregate ended 236
frames after the nominal end for gaps 2 and 7, 28 frames before
the post-compressor tap. Both ended at +264 for gap 4. The
silent-input controls used shorter 44,146-frame intervals and
retained the full +264 shift.
The original 20-frame delayed returns remain unexplained.

The four phase V2 controls kept the full gap 2 interval. Early
registration gave contiguous endings at both source phases. Late
registration moved the final 156 frames at phase 6 and 148 frames
at phase 126 to the end of the gap. After those frames came 114
and 242 silent frames respectively. The hold had 20 returned
frames and 370 silent frames. None of the four trials reproduced
that geometry.

Joining the late tails reproduced the corresponding early 2,068
frames byte for byte. The fresh onset remained at +264 frames.
At that offset, the first 2,048 fresh frames matched the hold at
phase 126 only. The late summaries use the first nonzero return
for `freshLag`, so the fresh comparison used the PCM at +264.

The pinned coil 6 source ended at (.047472, −.047005) and its
same-length master at (.118703, .016758). The recorded browser Opus
decode ended at .111847 maximum absolute amplitude. The render used
a 30-second reverb decay with zero added tail. This establishes a
nonzero endpoint before encoding. The contribution of each playback
stage to the audible edge remains open.

Readback verified all 65 files (334,622,585 bytes), all 36 PCM
endings and the silent spans. Legacy timestamp flags remain separate
from the PCM comparisons. Under `test-results/music-performance-275/292/`,
`stratospheric-isolation-v8/SHA256SUMS` has SHA-256
`6c25965823fc46c3d5345d5788cebc20ca58af765d82850c052fbe2538e7257a`.
The adjacent `stratospheric-isolation-v8-readback.json` has SHA-256
`bb43c9e9fed82df8b0b043bff37dc92032617405ad47d21967434642695549b0`.
The endpoint comparison uses the sealed `render-progress.json` under
`output/music-performance-275-292-stage/stratospheric-exact-v1/` with
SHA-256 `686fc31d11255db4f3e86758c466b2d0fdfe07d0c55575e4e362be36ee758627`.

All 13 files under `test-results/music-performance-275/292/stratospheric-phase-v2/`
matched `SHA256SUMS` with SHA-256
`56486c13f351c1d6e5ab6dd6892b397447f85bbd5be5c6fe571923fffacc7363`.
The `summary.json` SHA-256 is
`a204de42874aea292cfe22031b355740d7ec981022f9d89302ed61acf913bba0`.

## December 26 Western Medicine reference

The local prepared fixture used source `b2969ca4`, runner `c02d0f1c`,
Chromium 148 and 25 Mbps. Run01 stopped with exit 130 after a renderer
failure before station selection. The first cold attempt timed out
waiting for the stations region. The next lost its page. Neither
established a warm session.

Run02 used private ext4 temporary storage for a single five-second pair.
First signal arrived at 2.330 s cold and 1.008 s warm. Strict coverage
ended at 0.589 s cold and completed warm.

Run03 used the original launcher with private ext4 temporary storage.
All 40 five-second reference starts reached signal within three seconds.

| Condition | Observed signal p95 | Observed readiness p95 | Within 1 s | Strict complete |
| --- | ---: | ---: | ---: | ---: |
| Cold | 2.315 s | 1.255 s | 0/20 | 17/20 |
| Warm | 2.048 s | 0.958 s | 2/20 | 12/20 |

Both full-denominator strict p95 values remain unavailable. The separate
cache screen reached signal at 1.374 s cold, 1.084 s warm and 1.183 s
media-cached. Strict capture completed cold and media-cached.

The 30-second raw pair reached signal at 1.392 s cold and 1.997 s warm.
Strict coverage stopped at 19.023 s cold and reached 30.087 s warm.
Readback matched both receipts, the shared raw file and all five
original-gain WAVs to the listening index and PCM slices. The opening
and late excerpts cover both starts. The six-second cold timing excerpt
contains one window with 128 missing and 128 overlapping render-frame
coordinates. Its exact fault position and audibility remain open.
The owner heard no issues in the three cold excerpts and described
the opening and later music as natural. The flagged window was about
3.02 seconds into the timing excerpt. Both warm clips await listening.
The `owner-2026-12-26-western-cold.json` SHA-256 is
`e718ad5926cac93808deb53c2f8ecd120f339c03bf277de7a724ff6386a1c717`.

Under `test-results/music-performance-275/292/`, the run directories
use `{combined,probe}-western-medicine-prepared-b2969ca4f693-c02d0f1c39f5-runNN`.
The verified manifests and listening index have these SHA-256 values.

| Evidence | Files checked | SHA-256 |
| --- | ---: | --- |
| Combined run01 `SHA256SUMS` | 17 | `cbad672571f72840656534bd36ea313116ff748075057f2a152c9c1cfee58d20` |
| Probe run02 `SHA256SUMS` | 24 | `70e82440a3f286f5d0ef8d8f78ba4f044dfe8dab178055e003213ddb7f46191a` |
| Combined run03 `SHA256SUMS` | 166 | `80cbff620f1ccd9dfa507597a02b376c6c4351f6dce9f98b09c56e501e62ab55` |
| Combined run03 `-listening/index.json` | 5 WAVs | `0214f8914b4a2ffe6a145f30d061d00643b2bf75b7974b4bdf3cb04d6e3427a9` |

## December 26 Substrate reference

Prepared Substrate on source `b2969ca4f693` with runner `c02d0f1c39f5`
reached digital signal within three seconds in all 40 reference starts.
Observed p95 was 1.764 seconds cold and 1.186 seconds warm. Strict
coverage completed in 15/20 cold and 17/20 warm starts.

The separate raw pair reached signal at 1.670 seconds cold and 1.183
seconds warm. Strict coverage stopped at 25.866 of 30.095 observed
seconds cold and 25.963 of 30.511 warm. One cold timing window, one
warm opening window and three warm timing windows each reported 128
missing and 128 overlapping render-frame coordinates. Their exact
positions and audibility remain open.

Readback verified all 42 receipt hashes, the shared raw file hash and
all six WAV hashes. Each original-gain WAV payload matched its PCM
slice byte for byte. The owner heard no issues in the four cold and
warm opening and timing excerpts. Both late clips and sustained
playback acceptance remain open. The
`owner-2026-12-26-substrate-openings-timing.json` SHA-256 is
`aff0a988a153aaad1818557e310e1f2cb19cca062363c41fee9ca2ec9a175cf7`.
Under
`test-results/music-performance-275/292/combined-substrate-prepared-b2969ca4f693-c02d0f1c39f5-run01-listening/`,
the SHA-256 values are

- `receipt.json` `de780e071406e194fac9484972cc1ea361fa00598069fce067afa884f9b08d30`
- `index.json` `264952e3d4015492c0205bae32e2127ea27b1c44c5cf8a079692ccf739958451`

## December 26 A Viable System reference

Prepared Opus run01 used source `b2969ca4f693`, runner `c02d0f1c39f5`
and headless Chromium 148. All 45 starts crossed the 0.0001 digital
threshold. The five-second reference gives these Play-relative results.

| Condition | Observed signal p95 | Observed readiness p95 | Within 1 s | Within 3 s | Strict complete |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 2.038 s | 0.838 s | 0/20 | 20/20 | 18/20 |
| Warm | 12.386 s | 0.126 s | 0/20 | 16/20 | 18/20 |

Strict capture was incomplete on cold 11 and 14 and warm 03 and 12.
Both full-denominator strict p95 values remain unavailable. The
separate cache screen completed all three captures. Signal arrived at 1.925 s cold,
1.240 s warm and 1.689 s on the media-cached navigation.

CDP configured 25 Mbps in both directions and 30 ms latency. Each of
22 cold pages requested eight nonselected Opus indexes outside the
selected fixture route. All 176 responses returned HTTP 200 with no
cache or service worker indication. Header completion took 50.533–210.509
ms. These requests reflect page prewarm. Their timing includes upstream
work and cannot isolate the effect of throttling.

Each cold page received 53 local fixture responses, including the
selected index and 52 sample payloads. Selected index headers completed
in 2.839–11.184 ms across the 23 navigations. The local Music document
took 31.710–32.503 ms. Routing disabled HTTP caching and the runner
blocked service workers. The media-cached case opened a new page in
the same context. It dispatched 40 sample URLs with zero decoded
memory hits. Only the selected index reached the fixture route. CDP
reported zero media cache hits and no nonselected index requests on
that page. The routed reload leaves the payload cache source unverified.
The configured profile supplies no measured CDN throughput for the
intercepted bytes.

All warm starts reported 40 memory hits and zero sample dispatches.
Four reference replays showed a long delay after scheduling. Each
completed its strict post-onset hold. Times are milliseconds from Play.
The last column counts missing and overlapping coordinates separately
before the threshold window.

| Warm | Scheduled | Playing observed | First signal | Prior peak | Missing / overlapping |
| --- | ---: | ---: | ---: | ---: | ---: |
| 06 | 17.3 | 121.2 | 11668.4 | 0 | 128 / 128 |
| 10 | 14.6 | 119.8 | 12220.0 | 1.72 × 10⁻³⁵ | 128 / 128 |
| 15 | 18.0 | 119.5 | 12713.9 | 1.98 × 10⁻³⁵ | 256 / 256 |
| 17 | 14.8 | 120.7 | 12385.9 | 0 | 256 / 256 |

The separate 30-second raw pair reached signal at 1.894 s cold and
1.248 s warm. Strict coverage reached 30.042 of 30.334 observed seconds
cold and 7.347 of 30.517 warm. Both cold excerpts had clear coordinates.
Warm opening window 87 reported 256 missing and 256 overlapping frames.
Warm middle window 145 and timing windows 203 and 210 each reported
128 of each. Exact fault positions and audibility remain open. The five
clips cover this raw pair only. Owner listening remains pending.

Under `test-results/music-performance-275/292/` the run directory is
`combined-a-viable-system-prepared-b2969ca4f693-c02d0f1c39f5-run01`.
Readback verified all 166 manifest entries, all 45 playback receipts
and their network and signal files, and seven files in the adjacent
`-listening` directory. All five original-gain WAV payloads matched
their shared stereo Float32 PCM slices byte for byte.

| Evidence | SHA-256 |
| --- | --- |
| Run `SHA256SUMS` | `fcb6e05cf8b9d6883b551b1bd97c0b5a8df7e73b81a0cc288734fe0b6e3bbdf3` |
| Run `summary.json` | `1e1ebc97627f4c3192e3548b35141fc2a97c8ff3324ec07e825faff80980141f` |
| Shared raw PCM | `47cd50120dd1184a6d59b1f4135c4dd148d8a4118f3538be61f08d7c8f60264d` |
| Listening `receipt.json` | `73d2f75f61ee0119d1a9eb245194fd3b13a2045bd23c958c27ea017ac5ea1074` |
| Listening `index.json` | `abe452ef1bbad7a26dfd584491535856b55a5c46d8f5fb0908011c35a2a6e921` |

### Isolated repeat registration

The seeded synthetic diagnostic at `7826ebe1` saved eight raw traces
across ESM and CJS. Both negative trials injected −8 × machine epsilon
seconds during registration. All three omitted repeat starts landed at
tick −1. Restart at tick zero scheduled the first children at ticks
4576, 6121 and 7146. All three initial callbacks were absent. The
first invocation was the violin successor. The pre-effect tap first
reported signal 12.938 s after restart and the final tap at 12.944 s.
The pre-effect channel was absent during the initial wait.

All six zero, positive and explicit-zero controls invoked all three
initial callbacks at tick zero. Final threshold crossings took
1.018–1.067 s after restart. The runner exited 1. Seven cases failed
the pre-effect continuity assertion. The ESM zero case failed the
first attack timing assertion and also recorded tap gaps. The measured
onsets remain diagnostic observations.

All 12 files in `output/music-performance-275-292-viable-diagnostic-v2-run02/`
matched `SHA256SUMS` with SHA-256
`8c6e03a16d6c83b712739edec32cebd37ad6db057e6e1a6ff7b6b733cae3a6d7`.
The four application replays lack the registration, invocation and
source-start traces needed to establish their cause. A natural replay
comparison needs continuous capture through the first attacks and
successors on the prepared Music route.

## December 26 Stratospheric quantum V2

Direct A and B used phase 126, late registration and the full gap 2
interval. Their silent inputs lasted 128 and 256 frames respectively.
Both aggregates reproduced the hold's 20 returned frames followed by
370 zero frames. Joining the 2,048 frames before the long gap to the
20 returned frames matched the hold byte for byte. The next 2,048
fresh frames also matched at +264 from the scheduled second start.

Native start frames aligned to the phase V2 first-voice origin differed
in both trials. The silent input connection and start also differed
by 384 frames within each trial.

| Trial | Dusty 9 native start | Coil 3 native start |
| --- | ---: | ---: |
| Phase V2 late | 58752 | 1512192 |
| Direct A | 59264 | 1513216 |
| Direct B | 58880 | 1512832 |

The runner exited 0 with disposition `direct-unpaired-registration`.
The full common window and restored comparison failed. Both captures
also recorded legacy coordinate flags. The observed split leaves the
effect of pulse duration, the mechanism and audibility unresolved.

All seven files under `test-results/music-performance-275/292/stratospheric-quantum-v2/`
matched `SHA256SUMS` with SHA-256
`9aeb1976b8d4c6a3b944ff7a0ec455213c57c20d807b1d8f6682ff84a1fae1eb`.
The `summary.json` SHA-256 is
`9fef3788ce609ad21af7c5e4353db6a8b25e91c321d40be9d6ee4eae86b0ad67`.

## December 26 Stratospheric split controls

Three plain trials repeated gap 2 at phase 126 with late registration,
compression and no silent pulse. Plain B reproduced the hold's split
with 661,888 zero frames, 20 returned frames and 370 more zero frames.
The 2,048 frames preceding the gap joined to the 20 returned frames
matched the hold byte for byte. The first 2,048 fresh frames also
matched at +264 frames from the scheduled second start.

Plain A and C each showed 662,259 contiguous zero frames with the
return at +265. The first voice's end and disconnect events occurred
244 frames after its nominal end in B and 372 frames after it in A
and C. The difference was one 128-frame render quantum.

All three trials missed the registration guard. A and B shared native
start frames for both voices, while C registered the second voice
896 frames later. The observed lifecycle difference leaves causality
and audibility open.

All ten entries in `test-results/music-performance-275/292/stratospheric-split-v1/`
matched `SHA256SUMS` with SHA-256
`2c9a0c761fc9e986a9a2dd84ab8635ea23cc99b0a2c4c8bd2eaab47c2e78730d`.
The `summary.json` SHA-256 is
`a87fe16ccef968354a2f051c5e2a3850862625cad8007f1d087e5d300ea729d2`.

## December 26 Spring Again reference

Prepared Opus run01 used source `b2969ca4f693`, runner `3a07ced79a64`
and headless Chromium 148. All 45 starts crossed the 0.0001 digital
threshold. Strict capture completed on 26 and was incomplete on 19.
The five-second reference gives these Play-relative observations.

| Condition | Signal p95 | Readiness p95 | Within 1 s | Within 2 s | Within 3 s | Strict complete |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold | 1.109 s | 0.603 s | 17/20 | 20/20 | 20/20 | 17/20 |
| Warm | 0.422 s | 0.126 s | 20/20 | 20/20 | 20/20 | 6/20 |

Strict capture was incomplete on cold 12, 14 and 19. Warm 04, 10, 13,
14, 19 and 20 completed. Both full-denominator strict percentiles
remain unavailable for signal and readiness. Coordinate flags appeared
in four cold and 16 warm attempts. The runner used legacy capture
without a calibrated marker witness. Digital onset precedes physical
output and the flags leave continuity and audibility open.

The separate five-second routed reload used a fresh page in the same
browser context. Each arm ran once. Selected deliveries include the
station index. Prewarm counts cover other catalog indexes.

| Arm | Signal | Ready | Strict coverage | Memory hits | Dispatched URLs | Selected deliveries | Prewarm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold | 0.939 s | 0.616 s | 5.068 s complete | 0 | 35 | 48 | 9 |
| Warm | 0.427 s | 0.119 s | 3.631 s incomplete | 35 | 0 | 0 | 0 |
| Routed reload | 0.815 s | 0.456 s | 5.048 s complete | 0 | 35 | 13 | 9 |

The warm arm reported 512 missing and 512 overlapping coordinates.
The reload delivered the selected index and 12 prewarmed payloads.
Routing disabled HTTP cache and the runner blocked service workers.
The remaining payload source is unverified. CDP configured 25 Mbps
both ways and 30 ms latency. Local interception leaves live CDN
throughput and cache performance open.

The 30-second raw pair reached signal at 0.877 s cold and 0.373 s warm.
Strict coverage reached 10.481 of 31.031 observed seconds cold and
30.027 of 30.065 warm. Five cold flags counted 896 missing and 896
overlapping frames. One warm flag counted 384 of each. Both raw spans
were complete. The shared stereo Float32 file retained 35,840 trailing
bytes outside the assigned spans. All six original-gain WAV payloads
matched their PCM slices. Owner listening remains open.

Under `test-results/music-performance-275/292/` the run directory is
`combined-spring-again-prepared-b2969ca4f693-3a07ced79a64-v3-run01`.
Readback verified all 45 playback, network and signal sets and both
manifests, including the adjacent `-listening` directory.

| Evidence | SHA-256 |
| --- | --- |
| Run `SHA256SUMS` (291 files) | `5ab5bc84d95fe1e4e627fa34392ccd5b1206ea3f642beca452365ed64b93f9d2` |
| Listening `SHA256SUMS` (8 files) | `8b1f9f7566298287844745fbfaf82532c4f3a51e516b2bc3bcc0cfc8eae57963` |
| Listening `receipt.json` | `24479a1e5b0a04e72afc1b438f735f6997f3fbecac720cd5013c37605d0cce4e` |
| Listening `index.json` | `875afd424d38b690a721207b62758424840d87f2fcb9f92c50ab23ecf2e76adf` |

## December 26 A Viable System clock V3

The seeded synthetic diagnostic at `ec7113c1` kept three observation
inputs active. Four focused tests passed. The browser diagnostic exited
1 across eight ESM and CommonJS traces. Both negative trials injected
−8 × machine epsilon seconds during registration. All three omitted
starts landed at tick −1. Restart at zero skipped the initial callbacks
and first invoked the violin successor. Final signal arrived 12.944 s
after restart in ESM and 12.956 s in CommonJS. The six zero, positive
and explicit-zero controls delivered all three initial callbacks and
reached final signal in 1.026–1.067 s.

Both negative trials recorded a 2.604 ms difference between invocation
and callback times. Both positive trials differed at floating-point
precision. Exact time comparisons failed in those four cases. Zero and
explicit-zero failed the gap assertion with four gaps per tap in ESM
and two in CommonJS. Only CommonJS negative recorded zero gaps.
The later V2 replay below records natural application timing.

All 12 files in `output/music-performance-275-292-viable-diagnostic-v3-run01/`
matched `SHA256SUMS` with SHA-256
`107fad6c8c568dee28e99fcf1f58824046f6daa39443a17a47f742188f8e2282`.

## December 26 Stratospheric representative listening

The owner heard the opening and late excerpts as fine on the Dell
laptop's built-in speakers. The middle sounded like one instrument
abruptly cut off and another started. The owner allowed for an
intentional transition and gave no timestamp. All three eight-second
original-gain WAV hashes matched the hold listening index.

The middle starts 896 seconds after onset. At 1.523719 s into the clip
(raw frame 39,895,429), the right channel jumped from −0.023475 to
−0.000816. A separate attack occurs at 2.54363 s. The only coordinate
flag, 8954, spans 6.478–6.580 s. The cause and correspondence
to the owner's observation remain open.

Under `test-results/music-performance-275/292/` the owner receipts are
`owner-2026-12-26-strato-30m-representative.json` with SHA-256
`1d990d9c82408bfebf4ec0e21b5564888d05815819a877bef6c676ded011684c`
and `owner-2026-12-26-strato-30m-middle-detail.json` with SHA-256
`73b6f836a8b62906858e3298d9e4fda672a7ea9f7ff6e9fe2cde59e7fd105ce1`.

### Middle cutoff comparison

Waveform matching against decoded Opus at 0.75 playback speed placed
the end of sample 10 (coil 6) at 1.524 s and the estimated onset of
sample 5 at 2.531 s in the middle excerpt. Both matched the
`guitar-coil-spank` group. Stereo correlations were 0.977 and 0.995.
The later attack at 2.544 s falls within the new phrase. The source,
prepared master and decoded sample 10 all end at nonzero levels.
The comparison leaves fade behavior unconfirmed.

The two original-gain comparison clips matched their recorded hashes.
In `test-results/music-performance-275/292/stratospheric-middle-cutoff-comparison/`
both cuts occur at 1.500 s. A includes the next phrase. B ends in
recorded silence. Owner listening remains open. The `index.json`
SHA-256 is
`0fa7759f12491d045fe252bc61f42763d173fe13d4adec5abf6f9a7de9301d9f`.

## December 26 A Viable System replay V2 and clock V4

The prepared Music route on `b2969ca4f693` reused the document,
Transport and audio context across Stop and replay. V2 reached signal
at 2.014 s cold and 12.411 s warm. Each arm had five contiguous
witnessed seconds after signal. Cold legacy capture remained incomplete
with 384 missing and 384 overlapping coordinates. Warm legacy capture
completed.

Cold registered all three implicit repeats at tick zero and invoked all
three initial callbacks. Warm registered each at −1.776 × 10⁻¹⁵ seconds,
which floored to tick −1. Restart at zero skipped all three initial
callbacks. The first successor fired at tick 4311. Signal followed the first
native start by 1,557 frames. The next successor
fired at tick 7110. Tick 7410 lay beyond the trace. This sequence
explains the delay in this replay. The four earlier slow reference
starts lack equivalent traces.

Both original replay runners exited 1. V1 rejected an event check and
V2 compared invocation time directly to the integer tick. Offline V2
readback at `8cac3926` accounted for the fractional child and parent
ticks separately under Tone 14.9.17. Both timing residuals stayed below
10⁻¹² seconds. The original rejection and capture outcomes stand.

The V4 synthetic ESM and CJS controls both skipped three initial
callbacks with a negative residue and reached signal at 12.944 s.
Zero, positive and explicit-zero controls delivered all three and
reached signal in 1.026–1.055 s. The original runner exited 1 with two
summaries. Six strict clock comparisons differed by about 10⁻¹⁶ s.
Offline readback at `22fe1a14` checked all eight traces within 10⁻¹² s.
The markers covered all frames without faults. Legacy coordinates
flagged 256 missing and 256 overlapping frames in ESM explicit zero
and 128 of each in CJS negative.

The [stopped-origin candidate](#december-26-a-viable-system-stopped-origin-candidate)
applies the explicit-zero control to A Viable System's initial implicit
web repeats on a stopped, nonadvancing Transport.

The original directories retain the logs, exit receipts and manifests.
Replay paths are under `test-results/music-performance-275/292/` with
prefix `viable-replay-b2969ca4f693-`. The V4 run and both readbacks
are under `output/music-performance-275-292-`.

| Evidence | SHA-256 |
| --- | --- |
| `74c5f435caab-v1-run01/SHA256SUMS` | `7427158b4a590d14f9b23ebecc69c749e4a8393d83328379fe27846862488146` |
| `0b156f0e199c-v2-run01/SHA256SUMS` | `7ac6b9f18d76b86be4f40b2da2a1a97539504ad2cc79fc12ede55a725016723d` |
| `viable-diagnostic-v4-run01/SHA256SUMS` | `2af6b0a5067b19c24bb1e717bc202136e36d11a10bcddf16cd8f816481d58e51` |
| `viable-replay-v2-readback01/results.json` | `4cecc0b9cd8449490e38f503863dab519a60e856f537bf78534bb5b0798ed07c` |
| `viable-diagnostic-v4-readback01/results.json` | `b901fa703d48d667002f19ecda67e480172654e9fa9c4b48dcd0b1a6ea7aa546` |

## December 26 A Viable System stopped-origin candidate

The V2 trace above linked the 12.411-second warm delay to three missed
initial callbacks. Both V4 module formats reproduced the misses with
negative residue and delivered all three callbacks with explicit zero.
The correction in `5c79d55f6d76d8d5d698609a423f561f75504952` uses
numeric zero for these repeats. All 13 transport owner tests passed,
including the recorded intervals, recursive and explicit starts, paused
and advancing clocks, and scoped cleanup.

Local merge `6ffc94f434a5c516e3f8c8fd70651d608d1748f8` combined
`03da69b0` and `5c79d55f`. Only documentation diverged on the
integration side since `2396791c`. The merge added exactly
`lib/atmosphere/generative-fm-transport-owner.js` and
`tests/generative-fm-transport-owner.test.mjs` changes. The integrated
source and tests match the measured candidate.

Runner `52532744348dd9c15a658d42a624d960a949fdc9` completed ten
prepared cold and same-document warm pairs on Chromium 148 at 25 Mbps.
Each start delivered all three initial callbacks once. All 60 callbacks
fired. Digital signal followed a native start in each arm.

| Starts | First signal from Play | Within target | Over 3 s | Legacy continuous |
| --- | --- | --- | --- | --- |
| Cold | 1.794–1.953 s | 10/10 within 2 s | 0/10 | 7/10 |
| Warm | 1.234–1.250 s | 0/10 within 1 s | 0/10 | 4/10 |

The independent witness covered five contiguous seconds after signal
on all 20 starts with zero excluded frames. The runner exited 0.
Both shared locks were released. CI, hosted Codex and CodeRabbit reviews,
physical listening, the full 20-pair campaign and sustained holds remain
open.

Both manifests passed strict checksum verification under
`test-results/music-performance-275/292/` with directory prefix
`viable-candidate-5c79d55f6d76-`.

| Directory suffix and file | SHA-256 |
| --- | --- |
| `v1-build-retry2/SHA256SUMS` | `c00ed7844dfef07d9dcac93f342aeb6bdb41366671b3f5d6c44fbb6cb89a4516` |
| `52532744348d-v1-retry2-run01/SHA256SUMS` | `ab6cb8da3d5100640a673c2724a12b4f5721427a0d4dc595b0b06d805ecd07f5` |
| `52532744348d-v1-retry2-run01/replay/verified-pairs.json` | `8907cda17dd0e840c1561595c787ea3252b93a47b79ad8b1fe798b1454edc5a8` |

## December 26 Stratospheric taper diagnostic

The taper V2 runner exited 1 before sealing. Its first aggregate onset
check measured 265 frames against 264 expected. The excluded readback
verified 16 streams, four original V8 endpoints and 22 decoded roles.
The diagnostic applied a cosine taper to the last 165 source frames
of a private copy. Aggregate endpoint steps fell by more than 99.99%
in the two listening pairs. Both aggregate prefixes differed. Coil 10
onset matched exactly. Coil 6 used the tapped trial and its aggregate
onset differed. Both next-attack windows matched in those selected
pairs. The direct coil 6 pair missed initial onset by a frame and the
tapped coil 10 pair differed at the next attack.

The owner heard a natural short fade and said the next note sounded
right on the two original-gain cutoff pairs. Each 2.5-second clip
places the ending at 1.5 seconds and excludes the following voice.
The clips therefore cover the first voice only. Coil 10 uses estimated
phrase spacing and coil 6 uses witnessed silence. Registration lead
and end callbacks varied across contexts. Full graph parity, the
original transition and acceptance remain open.

Under `test-results/music-performance-275/292/`, the SHA-256 values are

- `stratospheric-taper-v2-excluded-diagnostic/index.json` `eace6303f33332e9bc56a11c6fcf3ddda5cd5977d8197adb3415b187ed89f014`
- `owner-2026-12-26-strato-taper-diagnostic.json` `cbdb02bc3e10bd69c6d21835303dfa1e6c2eef70517dcb3b11b1d15f5daa0598`

## Remaining source-bound campaign

1. The eight current-source preparation fixtures are sealed against the pinned utility and archived source/index/manifest. The separate original-brush fixture and exact source, rendered/decoded comparison and updated sample index are complete. Verify installed old/updated pack compatibility and compare actual application playback.
2. The web Spring warm replay causal correction and short owner excerpts passed. The distinct installed Spring same-document advancing-clock silence is causally reproduced, narrowly corrected and verified on five actual ordinary legacy saved and two actual optimized saved warmed starts. Complete the remaining installed connected, long-held, performance-goal and physical listening dispositions. The owner preferred the Stream original high-bitrate brush candidate in a short paired comparison. The actual Stratospheric stopped-relative-zero miss is separately reproduced and narrowly corrected. Both seeded controls ran on the corrected source. The unseeded matrix and amplified installed Spring listening are recorded above. Compare the candidate boundary audio against the original fade and event timing, and retain long-form owner listening and native audibility gates.
3. Use the authorized private fixture and source-bound web runner for 20 cold and 20 warm starts per station, media cache, unprepared and controlled 25/5/1 Mbps observations, original-source and local prepared delivery separately. Complete actual 30-minute output per station with raw evidence, calibrated witnessed capture and historical strict-coordinate disposition separate, resource samples and indexed original-gain clips.
4. Use the isolated synthetic Android fixture for real connected and verified downloaded/airplane playback, old pack retention, optional changed revision failure and commit/rollback, same-context warm and comparable constrained guest where prior native failure indicates. Physical-device and human listening remain separate gates.
5. Independent source and evidence review, hosted Codex and CodeRabbit and all relevant CI before acceptance. Preserve separate authorization for media publication or production deployment.
