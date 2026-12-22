# #291 first priority stations — engineering and playback evidence

The frozen #285 ranking selects Animalia Chordata, Pinwheels and Above the Rain. This is a local candidate under the [priority-stations plan](../superpowers/plans/2026-12-22-music-priority-stations.md). The original baseline is web source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, build `B3hlpYW4BLc82tPPTT1b7`. Individual original evidence is in [#282](2026-12-20-music-performance-282.md), [#280 Pinwheels](music-performance-280/pinwheels.md), and [#277](2026-12-20-music-performance-277.md). Preserve all original PCM and reports.

## Original confirmed defects and supported code response

| Station | Original evidence | Corrected behavior |
| --- | --- | --- |
| Animalia Chordata | A 30-minute hold yielded exact zero in all 17,897 measured signal windows. The original readiness was 16.058s in that run; 103 offline renders allocated 727,837,604 bytes. Native runs failed before readiness, including attributed LMKs. | The pinned RNG expression always selects ordinal zero for any `[0,1)` value. Playback projects only that ordinal from the original groups, while all existing index/pack entries are retained. Short source-only substitution at or below the authored offset is aligned to that offset before the unchanged 30-second Reverb, with a 12.3-second render. Sources above 3 seconds and below 9 retain their waveform timing with a 9.3-second render; longer originals retain their actual length. Existing prepared groups remain valid where they can supply the authored offset and positive recurrence. |
| Pinwheels | Repeated holds raised `No available buffers for note: NaN`, followed by prolonged exact silence. The original 20 cold/warm attempts had p50 first signal 7.399/4.591s and p95 8.018/5.746s. | Both distributions of the pinned 5.2.0 package copy the octave pool before successor selection pops values. Source media and score probabilities are unchanged. |
| Above the Rain | A 30-minute hold raised `ToneAudioBuffers has no buffer named: F5`; diagnostic repeat had 302.222s without readiness or output. Cold/warm reference observed 11/20 and 9/20 threshold arrivals. Observed p50 first signal 8.135/6.329s and p95 8.480/6.536s. | Both 5.2.0 distributions use the existing sampled-buffer prerender for all seven chorus keys. F5 and A5 retain their authored labels and relative semitone transposition from the closest available licensed replacement recordings; trumpet, recurrence, and processing rules remain intact. |

Both ESM and CJS pinned distributions are exercised by `npm run music:performance:priority-regression` in real Chromium/Tone with controlled score scheduling and synthetic PCM. Pinwheels red reproduced a note without octave (`E`), after 229 attacks at controlled 114.741s; copy-only green produced 4,789 valid attacks over 1801.359s in both. Above the Rain red produced the exact F5 lookup error; green exercised F5 then A5 recurrences and complete seven-key render output with expected relative durations. Animalia short-source red produced no native offset-3 starts and negative recurrence delays −19.75/−28.16665s. The intermediate 9.3s candidate supplied six real starts and positive recurrence 24.0/1.00004s. Paired rendered, partial source/render, too-short rendered recovery and clear no-source failure are also verified through the actual web library, and reviewed empty-alternative and offset boundary cases are included in the final regression.

The private dependency patch install on fresh copies succeeded for all three package versions using `patch-package 8.0.1`. Original and optimized packages retain pinned versions. The final Animalia ESM/CJS patched bytes delivered by that install match the locally prepared corrected distributions (SHA-256 `8844691db45dbbce2521fe7246371179aec8196015abac0399b89c74dd3b18ec` and `6cf65b28d91da3b5909234b72599cc1d1218453fcc62d233d97e4b4e8a941300`). The package patch's blank context lines and two-line context apply without whitespace warnings, verified against the original installed package.

## Local immutable preparation

The original archived public WAV manifest defines the selected inputs and licensed substitutions. Bounded reads verified original source byte lengths, retained SHA-256 and used the canonical public origin. Rendered masters use actual pinned Tone and utility code in fresh Chromium 148.0.7778.96 documents, explicit 44100Hz audio context and individually recorded independent Mulberry32 impulse seeds. Codec sidecars use the existing repository FFmpeg output arguments; local pinned FFmpeg 7.0.2 is provided by the isolated `imageio-ffmpeg==0.6.0` wheel. All Float32 WAV decodes match their master byte-for-byte at the reference browser/context. Each candidate also records actual Chromium Opus/AAC/MP3 decoding, frame lengths, lag, correlation, peaks, clipping, nonfinite counts, RMS difference, end edge and 100ms peak envelope. These are comparative digital tests; codec preferences and human listening remain pending.

### Animalia Chordata

The full-tail reference retains 16 source recordings plus the appended reversed first recording in each wet/dry group (34 assets). The original short no-tail reference for each first recording is exactly the prefix of the full 30.555s rendered response under the same seed. Original source first duration 0.5554195s. The original score's three-second offset starts beyond those published short recordings; no audible baseline exists.

The direct 9.3s renders retain the exact Float32 prefix of every corresponding full-tail reference at the same seed. Across all 34 original full-tail renders, the latest sample exceeding 1e-4 is at 5.719s; the maximum absolute peak after 9.3s is 4.06e-19, and the 9.2s envelope bin is zero for every role. This supports trimming the added inaudible response and preserving the authored rates, fades, wet/dry Reverb, filter/compressor/crossfade and recurrence formula. At constant controlled RNG 0.5, the original full-tail duration yields recurrence approximately 130.277s and the 9.3s candidate 24s. The 9.3s tail-only correction remains too quiet for confident musical usability in actual playback.

The supported short-source alignment retains the exact licensed one-shot at offset three seconds by prepending three seconds of silence before the original effect; it then renders to 12.3s, preserving the 9.3s shifted response through a zero end edge. This keeps the original playback offset and existing score formula, with a controlled 39s recurrence and minimum >10.99s after potential codec frame rounding. It moves the actual transferred recording back inside the source's audible window, without gain normalization, extra voices or replacement recordings. All 34 direct aligned renders matched the time-shifted 9.3s master with minimum correlation .9999999999997923, maximum absolute PCM difference 1.192093e-7, maximum RMS difference 6.349e-9 and exact zero pre-source peak. The alignment gate additionally requires absolute error below 1e-6; perfect-correlation gain-scaled corruption fails its independent regression.

At the original gain in the actual web controlled aligned fixture, first digital threshold 2.066s, observed readiness 0.227s (scheduled 0.182s), peak .025633 (about −31.8dBFS) and repeated peak events in successive ~39s periods. The 150.438s observed hold emitted 56,125,440 raw PCM bytes, with exact recorded byte availability. Strict capture remained incomplete because three windows registered 128 missing and overlapping frames apiece near context seconds 44.04, 130.80 and 131.81. Within those windows the peak and maximum adjacent difference are recorded; audible disposition remains open. The 9.3s tail-only fixture at the same control gave first threshold 3.099s, readiness .189s and peak .0003467 (about −69.2dBFS). The original baseline is silence, so these results do not establish equivalence to an original whale recording or human approval of musical character.

Sealed Opus pack sizes: original 100,550 bytes, full-tail reference 2,401,021 bytes, tail-only 2,236,535 bytes, source-aligned candidate 2,388,897 bytes. Each candidate pack is verified by the ordinary optional successor contract and retains separate original pack compatibility. Playback uses only the selected two ordinal-zero assets plus metadata; the complete 34-entry media arrays remain included in verification and downloads.

### Above the Rain

Actual source-derived stage contains all seven chorus and three trumpet notes. The five previously present chorus notes C5, D5, E5, G5 and C6 each reproduced the original exact-note master's identical SHA-256 at the same seed. F5 selects the existing E5 source ambience at rate 1.05946309436 (+1 semitone), duration 1.6994331s; A5 uses G5 rate 1.12246204831 (+2 semitones), duration 5.2306122s. The source ambience labels are the approved local adaptation; relative interval rendering does not establish original absolute choir tuning. Trumpet source derivation selects the exact C3/G3 and nearest D#3 for E3. All existing reverb, sampler and note role options are retained. Actual Opus decoded correlations across ten roles range .98969–.99982 at zero lag; PCM frame counts match. AAC varied by up to 26 frames; no clipping or nonfinite samples in any compared decode. The full optimized Opus pack verifies at 1,003,606 bytes (legacy 2,435,019).

Pinwheels requires no media transformation because measured failure arises from the shared octave array. Its twenty-three original piano recordings and delivery identities are preserved; actual connected and offline native playback retained its unchanged 3,656,505-byte verified legacy Opus pack, revision `7a2c8af6024985cc00ae60a23c1b3c60c0f7b90d329ab854cf37686957c991f5`.

## Build and stage evidence identity

Local generated stage paths under `output/music-performance-275-291-stage/` include `animalia-chordata-v1` (full tail), `animalia-chordata-9s3`, `animalia-chordata-aligned`, `above-the-rain-all-exact`, and corresponding `*-sealed` directories. The complete stage receipts bind input metadata/source hashes, exact tool hashes, outputs and comparisons. The actual aligned sealed fixture JSON SHA-256 is `0d7f02576417e195b771c49c09e94bf348b2aa864b57432e658e368d822a427c`, Above the Rain all-exact sealed fixture SHA-256 `d4c89eb25f23c2b5becd892a7d7096ccbb80ef8e1f14661c10dc99d5140dab76`. These use content-derived immutable sample and metadata URLs. No product runtime references or remote objects were changed. Browser stage routes verify bytes on every response, reject unexpected requests, and disable HTTP cache; local stage timing is a controlled preparation comparison and is distinct from CDN performance.

Scoped preflight source `109fcceff1cc2cd35cf2185f51ff2564b718a665`, clean browser build `tKZd22NMUjJb8dQwcbsf5`, includes the earlier 9.3s fallback correction and serves all three valid prepared Animalia variants. Test artifacts are under `test-results/music-performance-275/291/`, with `legacy-smoke`, `animalia-staged-smoke`, `above-staged-smoke` and `animalia-timeline-*` subdirectories. The baseline and other user's preview occupied ports 3014 and 3000 respectively; the audit used separate loopback 3015 after reporting the conflict. These scoped preflight results do not replace final source-bound runs.

The controlled full-tail fixture hold completed 150.034s strict capture with zero missing/overlapping frames, onset 3.346s, readiness .432s and peak .00034688. Its two measured recurring peaks at context seconds 11.430 and 141.665 match the approximately 130.277s score interval. Tail-only 9.3s observed hold 150.462s had 640 missing/overlapping frames; recurring local peaks at context seconds 10.321, 34.296, 58.372, 82.347, 106.321, 130.397 and 154.474 match the controlled 24s score interval. Aligned source had peaks at context seconds 11.836, 50.236, 89.957 and 128.967 and approximately +37.35dB compared with the tail-only peak. This improves actual recorded level without a gain change. Owner musical judgment, uncertain quiet intervals and strict sustained coverage remain open.

The independent absolute-error gate rechecked every aligned and 9.3s reference Float32 file by its recorded SHA-256. All 34 passed. The exact comparison tool and complete per-role receipt are in `test-results/music-performance-275/291/aligned-raw-pcm-recheck.json`. The original-gain listening excerpt index is `test-results/music-performance-275/291/listening/README.md`, with exact source, coordinates, gain, and checksums in `listening/index.json`. Each Animalia alternative has a 65s original-gain stereo Float32 WAV and an explicitly separate diagnostic +30dB aid for all alternatives using the same fixed gain, no clipping or other processing. Full-tail also includes its late recurrence. The Above the Rain staged and source and Pinwheels source short scoped preflight excerpts retain original gain. These excerpts do not resolve the full-station listening or physical-device gate.

## Installed native Android acceptance on the dedicated synthetic fixture

Normal app source `624d60085ba59132b41779701ad22cf17dc4c5ea`, clean APK SHA-256 `8ca4ef18dbffde5853f1368c535a01267625477e8fc669d05cccde6f05b4a48e`, assembled/lint/verifyDebugPreview passed. Fixture-only branch source `3e3f4937e46dab7eefd05b0266c4598d6b8d90b0`, APK SHA-256 `c30a0c28683e2b3e72594b6a98c4214175ec2cceae86b2c1ecb17578d7b5c96d`, normal lint/build checks passed. The fixture APK embeds 48 exact hashed asset bodies and a 52-entry canonical URL/alias map. The ordinary APK contains no fixture assets, local connection adapter or successor references. This fixture source must stay separate from integration and publication.

The marker-bound persistent 2GiB-configured API 36 synthetic emulator 5592 used the ordinary foreground native service and its authenticated gRPC PCM feed. Ordinary connected measurements use the existing allowed public source URLs and physical native connection ownership. The staged fixture substitutes verified local `HttpURLConnection` content after the same native station URL/revision parser; original owner admission, permit accounting, cancellation and stream close/release logic executes. It does not establish upstream HTTP latency or physical network limits. Both APK identities are checked before every modifying journey. Original APK/source identities remain separate from runner-only warm retry source `0b3374149a30f62cafd600a3f24c0c5e2a878c24`. Native actual reports reside in `test-results/music-performance-275/291/native`; machine summary `native-summary.json`.

| Station and delivery | Cold readiness / first emulator PCM / peak sampled WebView PSS | Same-context warm readiness / first emulator PCM / peak sampled WebView PSS |
| --- | --- | --- |
| Animalia Chordata ordinary connected | 5.233 / 8.416–8.463s / 570.3MiB · incomplete PCM coverage | 3.864 / 6.756–6.829s / 956.1MiB · strict |
| Animalia Chordata prepared local connected fixture | 0.721 / 3.570–3.643s / 145.6MiB · incomplete PCM coverage | Fixture setup unavailable (before Play) |
| Animalia Chordata existing source pack airplane | 4.320 / 7.392–7.465s / 534.8MiB · incomplete PCM coverage | 4.053 / 7.220–7.308s / 953.2MiB · strict |
| Animalia Chordata verified optimized pack airplane | 0.580 / 3.601–3.661s / 159.6MiB · incomplete PCM coverage | 0.380 / 3.221–3.280s / 173.8MiB · strict |
| Pinwheels ordinary connected | 1.803 / 8.227–8.286s / 272.5MiB · incomplete PCM coverage | 1.134 / 7.575–7.630s / 393.1MiB · strict |
| Pinwheels existing source pack airplane | 1.022 / 4.441–4.522s / 271.4MiB · incomplete PCM coverage | 0.668 / 4.969–5.035s / 403.3MiB · strict |
| Above the Rain ordinary connected | 8.279 / 9.109–9.189s / 1250.0MiB · incomplete PCM coverage | 7.309 / 10.279–10.322s / 1311.3MiB · strict |
| Above the Rain prepared local connected fixture | 0.888 / 3.688–3.738s / 163.3MiB · incomplete PCM coverage | 0.229 / 3.196–3.265s / 194.7MiB · strict |
| Above the Rain existing source pack airplane | 7.180 / 10.207–10.271s / 1307.2MiB · incomplete PCM coverage | 7.091 / 9.969–10.023s / 1470.3MiB · strict |
| Above the Rain verified optimized pack airplane | 0.790 / 3.579–3.651s / 169.6MiB · incomplete PCM coverage | 0.239 / 3.174–3.224s / 200.4MiB · strict |

All 28 attempts and 11 completed fixture seed/update/rollback/owned-row cleanup receipts remain recorded. There were 23 actual observed station playbacks, nine strict PCM-complete holds and five before-Play fixture anchor failures (four original setup failures and one bounded retry). Cold actual PCM captures often lack initial coverage because the native service was starting, and some have timestamp discontinuities. Do not treat an observed signal interval as exact onset or full audio-quality acceptance when initial capture is incomplete. The three recovered same-service warm conditions had strict PCM coverage. The single remaining unverified prepared Animalia connected warm condition failed the silent white-noise anchor twice before Play, including the exact minimum UI tap retry at (29,1191); no station was selected or scheduled in those failures. Prepared Animalia connected cold and exact optimized saved warm playback independently succeeded.

The source-only old packs of all three stations verified and played after switching to airplane and disabling Wi-Fi/mobile data, with zero network requests/delivered bytes. The existing pack sizes were 100,550B Animalia, 3,656,505B Pinwheels, and 2,435,019B Above the Rain. Old Animalia and Above previously failed before readiness in the original native source audit; targeted correction now demonstrates actual audible digital onset on this synthetic profile. Native old-source warm preparation is still expensive: Animalia ordinary connected/saved retained WebView PSS about 956/938MiB, and Above ordinary warm retained approximately 1307/1467MiB (sampled). Pinwheels retains authored opening latency despite fast readiness. Local prepared versions reduce measured device preparation/resource burden; they still miss the primary audible onset target on several native paths.

Both changed-media optional updates were exercised in the installed fixture. Deliberately corrupted sample transfer was rejected, preserving each exact old pack after airplane restart. Actual old-pack PCM then played before a retry successfully committed and verified every exact optimized byte offline. The Animalia successor is 2,388,897B, Above the Rain 1,003,606B. Both were played in airplane, including strict same-context warm for each. Reinstalling the ordinary APK without fixture catalog references or transport verified each updated legacy-compatible container and played actual offline PCM. Rollback Animalia readiness .676s / PCM 3.642–3.714s and Above .683s / PCM 3.497–3.562s, zero network, strict initial capture incomplete. Candidate local staged URLs remain unpublished. The bounded warm retries used exact test-owned pack cleanup/reseed where needed to distinguish source-only from optimized data; the prior exact receipts and local artifacts remain. No personal device or live media was changed.

The guarded emulator stopped after initial campaign 13:06:48 UTC and bounded retry 13:13:04 UTC; both measurement locks and the ordinary APK restoration were verified. Owner physical-device qualification and audible artifact/quiet-region disposition remain open.

## Final source-bound web candidate — controlled live source

Normal `624d60085ba59132b41779701ad22cf17dc4c5ea` browser build `YaQIthv7_0OyX7-gaOhAS` passed 157-page build and TypeScript. The original DAKS preview remained preserved; separate audit port 3015 served this exact build. On the ordinary published Animalia source at controlled score RNG 0.5, the aligned runtime fallback produced observed readiness 3.047s, first threshold 4.927s, peak .024816 and periodic peaks at context 13.990/52.999s (39.009s interval). Compare the controlled staged aligned peak .025633, acknowledging differently randomized pinned Reverb and Opus source/sidecar delivery instead of claiming bitwise live output equivalence. The 80.119s observed raw hold had one 128-frame missing/overlap pair, contiguous strict coverage 25.024s, and no browser/probe errors. Seven offline render operations replaced the original 103; sampled total browser RSS peaked 1.408GB versus the original approximately 8.1GB. The provider requested the source ordinal across both groups, coalesced the duplicate into one unique dispatched sample, and retained 195,952 decoded source bytes. This restored real output and substantially reduced preparation/resource cost, but the ordinary source onset target remains unmet in this run. Exact source, PCM and resource receipt: `test-results/music-performance-275/291/final-animalia-controlled-source`.

## Final browser reference distributions

All final distributions use exact normal source `624d60085ba59132b41779701ad22cf17dc4c5ea`, build `YaQIthv7_0OyX7-gaOhAS`, actual `/music` and Chromium with a 25 Mbps/30 ms profile and exclusive browser admission. The original results include separately documented concurrent workloads, so observed resource/timing changes include possible workload effects. Local prepared variants use SHA-256 checked station-only route fulfilment on the same app, with actual encoded bytes, decode and score. The fixture bypasses live CDN and HTTP caching; its observed delivery time/bytes do not establish real shaped media transport. Table values are nearest-rank p50/p95 seconds across finite observations. Strict continuous capture counts remain separate from available onset; readiness failure remains unavailable.

| Station / path | Condition | Signal observations | Strict complete | Onset p50 / p95 (s) | Ready p50 / p95 (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| Animalia original | cold | 0/20 | 0 | — | 12.577 / 12.832 |
| Animalia ordinary | cold | 20/20 | 19 | 4.878 / 4.934 | 3.004 / 3.055 |
| Animalia local prepared | cold | 20/20 | 18 | 2.062 / 2.082 | 0.190 / 0.228 |
| Animalia original | warm | 0/20 | 0 | — | 12.264 / 12.830 |
| Animalia ordinary | warm | 20/20 | 19 | 4.768 / 4.813 | 2.893 / 2.939 |
| Animalia local prepared | warm | 20/20 | 19 | 1.900 / 1.909 | 0.120 / 0.126 |
| Pinwheels original | cold | 20/20 | 16 | 7.399 / 8.018 | 1.995 / 2.188 |
| Pinwheels ordinary | cold | 20/20 | 17 | 5.415 / 6.434 | 0.636 / 0.761 |
| Pinwheels original | warm | 20/20 | 16 | 4.591 / 5.746 | .090 / .114 |
| Pinwheels ordinary | warm | 20/20 | 18 | 4.342 / 6.076 | 0.075 / 0.078 |
| Above the Rain original | cold | 11/20 | 11 | 8.135 / 8.480 | 7.029 / 7.250 |
| Above the Rain ordinary | cold | 20/20 | 20 | 7.053 / 7.192 | 5.854 / 6.020 |
| Above the Rain local prepared | cold | 20/20 | 19 | 1.452 / 1.483 | 0.191 / 0.208 |
| Above the Rain original | warm | 9/20 | 8 | 6.329 / 6.536 | 5.040 / 5.254 |
| Above the Rain ordinary | warm | 20/20 | 19 | 6.572 / 6.660 | 5.300 / 5.392 |
| Above the Rain local prepared | warm | 20/20 | 13 | 1.306 / 1.317 | 0.121 / 0.147 |

| Station / path | Condition | Peak / retained RSS (MiB) | Decode count / MiB / ms | Offline render count / MiB / ms | CPU (s) | Page audio transfer (MiB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Animalia original | cold | 7766.656 / 931.270 | 17 / 3.573 / 71.6 | 103 / 694.12 / 6054.8 | 92.32 | 12.260 |
| Animalia ordinary | cold | 1342.76 / 1293.35 | 2 / 0.19 / 2.8 | 7 / 48.67 / 2348.0 | 35.00 | 0.10 |
| Animalia local prepared | cold | 886.79 / 858.84 | 3 / 8.28 / 170.2 | 0 / 0.00 / 0.0 | 29.23 | 0.37 |
| Animalia original | warm | 7725.902 / 1725.980 | 0 / — / — | 102 / 694.12 / 6095.1 | 78.96 | 0 |
| Animalia ordinary | warm | 1748.29 / 1731.54 | 0 / 0.00 / 0.0 | 6 / 48.67 / 2308.2 | 21.07 | 0.00 |
| Animalia local prepared | warm | 878.76 / 863.49 | 0 / 0.00 / 0.0 | 0 / 0.00 / 0.0 | 14.29 | 0.09 |
| Pinwheels original | cold | 1078 / 1048 | 24 / 114.86 / 2804 | 0 / 0 / 0 | 42 | 16.19 |
| Pinwheels ordinary | cold | 1056.14 / 1018.04 | 24 / 114.86 / 2089.0 | 0 / 0.00 / 0.0 | 36.63 | 3.62 |
| Pinwheels original | warm | 1061 / 1051 | 0 / 0 / 0 | 0 / 0 / 0 | 17 | 0 |
| Pinwheels ordinary | warm | 1033.69 / 1024.13 | 0 / 0.00 / 0.0 | 0 / 0.00 / 0.0 | 17.99 | 0.00 |
| Above the Rain original | cold | 1862.113 / 1788.723 | 16 / 57.265 / 1083.7 | 25 / 103.213 / 4108.9 | 44.58 | 14.547 |
| Above the Rain ordinary | cold | 2128.29 / 2039.99 | 16 / 57.26 / 1016.2 | 31 / 125.75 / 4142.5 | 40.31 | 2.43 |
| Above the Rain local prepared | cold | 915.19 / 879.75 | 11 / 24.74 / 363.8 | 0 / 0.00 / 0.0 | 26.98 | 2.01 |
| Above the Rain original | warm | 2757.520 / 1839.879 | 0 / — / — | 24 / 103.213 / 4021.1 | 26.82 | 0 |
| Above the Rain ordinary | warm | 3203.39 / 2074.70 | 0 / 0.00 / 0.0 | 30 / 125.75 / 4081.8 | 25.77 | 0.00 |
| Above the Rain local prepared | warm | 894.45 / 881.67 | 0 / 0.00 / 0.0 | 0 / 0.00 / 0.0 | 11.86 | 0.09 |

Resource values are nearest-rank p50 (original reports use their archived median convention); RSS across browser processes may count shared pages. Page audio includes opportunistic media outside the selected station, whereas local fulfilled body bytes and selected media network rows are separately recorded below. Decode/render allocation totals include the tiny actual probe control.

| Station / path | Condition | Selected URL rows / unique path count | Selected transferred bytes | Local fulfilled rows / bytes | Runtime dispatched unique / retained source PCM bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Animalia ordinary | cold | 3 / 2 | 5992 | 0 / 0 | 1 / 195952 |
| Animalia local prepared | cold | 5 / 3 | 282785 | 5 / 282074 | 2 / 8678880 |
| Animalia ordinary | warm | 0 / 0 | 0 | 0 / 0 | 0 / 195952 |
| Animalia local prepared | warm | 0 / 0 | 0 | 0 / 0 | 0 / 8678880 |
| Pinwheels ordinary | cold | 36 / 24 | 3669003 | 0 / 0 | 23 / 120436768 |
| Pinwheels ordinary | warm | 0 / 0 | 0 | 0 / 0 | 0 / 120436768 |
| Above the Rain ordinary | cold | 28 / 16 | 2443446 | 0 / 0 | 15 / 60046680 |
| Above the Rain local prepared | cold | 21 / 11 | 2012145 | 21 / 2009172 | 10 / 25943336 |
| Above the Rain ordinary | warm | 0 / 0 | 0 | 0 / 0 | 0 / 60046680 |
| Above the Rain local prepared | warm | 0 / 0 | 0 | 0 / 0 | 0 / 25943336 |

The following ordinary public media screens retain the first-signal and readiness outcomes across constrained transport, no prewarm and media-cache replay. Values represent single actual attempts. All named raw reports and the reference summary retain page-level bytes/phase timings and peak/retained JS heap and process memory.

| Station | Source condition | First threshold / ready (s) | Outcome |
| --- | --- | ---: | --- |
| Animalia | 25 Mbps media cached | 4.813 / 2.942 | completed |
| Animalia | 25 Mbps held index | 5.007 / 3.134 | completed |
| Animalia | 5 Mbps normal | 5.018 / 3.131 | completed |
| Animalia | 1 Mbps normal | 5.175 / 3.301 | completed |
| Pinwheels | 25 Mbps media cached | 5.775 / 0.300 | completed |
| Pinwheels | 25 Mbps held index | 7.308 / 1.385 | completed |
| Pinwheels | 5 Mbps normal | 11.314 / 6.350 | completed |
| Pinwheels | 1 Mbps normal | 34.630 / 30.775 | completed |
| Above the Rain | 25 Mbps media cached | 6.943 / 5.659 | capture-incomplete |
| Above the Rain | 25 Mbps held index | 7.715 / 6.453 | completed |
| Above the Rain | 5 Mbps normal | 9.738 / 9.567 | completed |
| Above the Rain | 1 Mbps normal | 27.261 / 26.001 | completed |

Exact per-run measured values, fixture hash, candidate source and configuration are retained in `test-results/music-performance-275/291/web-reference-summary.json` and each named `final-*` campaign. The original network screens and full distributions are in the linked station baseline reports above.

Across all 200 final reference startups, every attempt provided readiness and actual detected audio, with 181 strict captures. The ordinary published-source paths miss the 2-second cold and 1-second warm targets, with zero starts within 3 seconds in the 60 cold ordinary attempts. The local aligned Animalia stage reaches the threshold within 3 seconds in all 20 cold starts but its 2.062-second median and all warm first thresholds miss the tighter targets. Locally prepared Above the Rain meets the 2-second threshold in all 20 cold starts and the 3-second cold percentile requirement. Seven warm starts reach 1 second and the warm p95 remains 1.317 seconds, so warm latency still misses. Pinwheels' continued ~4–6-second onset after subsecond readiness corresponds to the separate opening-interval assessment. Opening-rest interpretation and audible quality remain owner-listening tasks. Above the Rain's ordinary corrective fallback renders two additional authored notes and uses more allocation/RSS than the original partly failing path, and both still take several seconds to prepare; the local prepared alternative removes this render work but requires a separate media publication decision before it can be consumed from the provider. The actual verified local media route does not make publication or a live network claim.

## Final full-length actual web playback

These 30-minute real station output holds use independent Chromium processes on the normal app source and build recorded above with 25 Mbps/30ms configuration. The Animalia and Above variants use their exact immutable local staged bytes; Pinwheels uses unchanged published source media. The holds are staggered by 15 seconds on the same DAKS host with no native or short-reference workload. The first sandbox launches failed at Git subprocess provenance before browser or Play; all three preserved setup logs in `hold-sandbox-setup-failure`. The corrected invocation used the same runner/source/profile outside sandbox.

| Station | Wall observation after threshold (s) | Strict contiguous hold (s) / outcome | First threshold / ready (s) | Missing / overlap frames | Guarded snapshot / final raw bytes | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Animalia local prepared | 1800.770 | 49.226 / capture-incomplete | 2.073 / 0.196 | 1536 / 1536 | 638,346,240 / 638,955,520 | 0.03839334 |
| Pinwheels ordinary | 1800.602 | 41.334 / capture-incomplete | 5.220 / 0.743 | 15360 / 15360 | 639,385,600 / 639,923,200 | 0.07269666 |
| Above the Rain local prepared | 1800.945 | 8.873 / capture-incomplete | 0.491 / 0.240 | 5120 / 5120 | 637,772,800 / 638,274,560 | 0.03889795 |

| Station | Active signal windows / active total | Longest below-threshold group / exact-zero group (s) | Last active signal window after onset (s) | Clipping / abrupt / coordinate candidate windows | Browser / probe errors |
| --- | ---: | ---: | ---: | ---: | --- |
| Animalia local prepared | 9185/17729 | 64.711 / 0.000 | 1800.997 | 0 / 0 / 12 | 0 / 0 |
| Pinwheels ordinary | 17726/17726 | 0.000 / 0.000 | 1800.724 | 0 / 0 / 120 | 0 / 0 |
| Above the Rain local prepared | 17730/17730 | 0.000 / 0.000 | 1801.076 | 0 / 0 / 40 | 0 / 0 |

| Station | Peak / retained sampled process RSS (MiB) | CPU seconds | Decode count / MiB | Offline render count / MiB | Selected network rows / URLs / transferred bytes | Local fixture body bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Animalia local prepared | 991.87 / 991.87 | 2945.69 | 3 / 8.28 | 0 / 0.00 | 5 / 3 / 282,785 | 282,074 |
| Pinwheels ordinary | 1153.04 / 1127.41 | 2926.50 | 24 / 114.86 | 0 / 0.00 | 36 / 24 / 3,669,102 | 0 |
| Above the Rain local prepared | 1007.41 / 1002.44 | 2921.04 | 11 / 24.74 | 0 / 0.00 | 21 / 11 / 2,012,145 | 2,009,172 |

Guarded host telemetry from 2026-12-22T14:10:45Z to 2026-12-22T14:41:16Z (62 snapshots) recorded MemAvailable minimum 7.675 GiB; start 10.193 GiB. Swap was already occupied before admission. Sampled swap-in/out deltas 5270/15068 pages, OOM counter delta 0. Actual start/end receipts and memory PSI/load history are preserved in `web-holds-status.tsv` and `web-holds-host.tsv`.

The guarded snapshot byte counts match expected=available for every context. The final file retains the additional post-Stop frames and SHA-256 covers that entire file; excerpts use guarded snapshot bounds. Full signal/window records retain every gap/overlap, clipping and abrupt-change candidate, and every below-threshold and exact-zero group with original raw offsets. Frame-coordinate strictness is preserved independently from available PCM and elapsed recording. Candidate quiet intervals and coordinate flags require audible classification; automated peak and threshold observations cannot establish musical silence, absence of clicks, or full fidelity. The Animalia score uses source duration/rate−15–30 seconds, with expected approximately 11–108-second recurrence range for the aligned 12.3-second prepared source, additionally supporting intentional sparse textures as a possible explanation to verify by listening. The initial original recording was completely silent. The restored source is the retained licensed one-shot adaptation; original whale fidelity cannot be measured from it. The unchanged Pinwheels source and corrected score recurrence and the Above chorus exact and interpolated note derivations are evaluated in the separate causal tests above.

Exact raw SHA-256, per-candidate coordinates, complete per-station and excerpt manifests: `test-results/music-performance-275/291/web-holds-summary.json`, `final-*-hold/hold-analysis.json`, and `listening/FINAL.md`. Original-gain WAV clips include opening/early/middle/late passages, longest quiet group and grouped coordinate candidates; each records the exact source PCM slice SHA-256 and byte offset. Native strict-warm exemplar full recordings are separately indexed in `listening/NATIVE.md`. The owner deferred listening and no new human classification is claimed. Physical devices, the selected concurrent Clock/visualizer/mixer stress of at least 90 minutes under integrated #299, any production media publication and actual production delivery validation remain pending.

Animalia's restored normal unseeded aligned-staged output reached the threshold in 9,185 active windows, including late output, with no exact-zero group; the longest below-digital-threshold span (64.711s) had measured nonzero peak 8.2974e-5 and RMS 4.7527e-6. The sparse recurrence and owner disposition remain distinct. Pinwheels produced threshold-exceeding output in every active measured window (17,726), including the ending passage, with no exact-zero tail or recurrence error; both original sustained runs had the invalid-note exception and prolonged exact silence. Above the Rain also had threshold-exceeding signal in every active measured window (17,730), with no missing-note exception. These observations restore the previously documented failure paths in the measured runs. All three coordinate streams carry paired missing/overlap flags, so their full wall observations and guarded raw byte receipts remain capture-incomplete under the frozen strict coordinate criterion. Zero clipping/abrupt detector candidates and zero observed errors do not establish human artifact acceptance. Grouped unaltered excerpts cover all 172 coordinate candidate windows; nine strict warm native original-gain recordings also remain individually available for the owner's assessment.

## Owner listening on December 22

The owner used the Dell laptop 25 built-in speakers for the original-gain
recorded comparisons. The same-RNG Animalia Chordata aligned 65-second
candidate sounded musically natural, with no clicks or distortion heard.
At maximum laptop volume the two controlled tail alternatives (9.3-second
and full-length prepared tails) were inaudible. The aligned candidate was
the only clearly audible alternative. The exact three WAV/source receipt
hashes and the owner's own comments are retained in
`test-results/music-performance-275/291/listening/owner-2026-12-22-animalia-comparison.json`
(SHA-256 `d84bf4fa09d5c2611c6ea313a737e57691e172a6cbf98cecb60590795487c76b`).

Both the ordinary and prepared six-second Above the Rain preflight excerpts
sounded natural and had similar musical character. The owner reported no
clicks, distortion or other issues. Evidence is in
`test-results/music-performance-275/291/listening/owner-2026-12-22-above-comparison.json`
(SHA-256 `483ff584c6c03367414a1d243c29f501bdc72199b39c7496d35387243a088cde`).

The four repaired Pinwheels half-hour excerpts (opening, middle, late and
largest frame-coordinate candidate) had no audible issues reported. Evidence
is in `test-results/music-performance-275/291/listening/owner-2026-12-22-pinwheels-hold.json`
(SHA-256 `bffd066ad76b1ae5e525132f8523d0ad3cd82cd237ad4c5f0eea52a8a15d612c`).
The four repaired Animalia half-hour excerpts (middle, late, quiet and
largest frame-coordinate candidate) had no audible defects reported. The
owner specifically confirmed hearing no sound in the 20-second quiet clip,
which contained very faint measured signal. Evidence is in
`test-results/music-performance-275/291/listening/owner-2026-12-22-animalia-hold.json`
(SHA-256 `dfb24476997a17e45660423887992faebf349da3dd727f31befc9bbf6eb426d7`).
Four prepared Above the Rain half-hour excerpts (opening, middle, late and
largest frame-coordinate candidate) also had no audible issues reported.
Evidence is in
`test-results/music-performance-275/291/listening/owner-2026-12-22-above-hold.json`
(SHA-256 `a88a437c48410146e3b71c60cc3db10a6845ab61ed58d5f61d8a5d1331fbc243`).
The quiet passage and the adaptation's original musical fidelity still
require disposition alongside the full score evidence. These judgments
are limited to the exact reviewed excerpts through the stated laptop
speakers. Remaining flagged groups, native recording listening, physical
playback, capture continuity and longer concurrent workload acceptance
remain open.

### Native recorded listening and output level qualification

The owner reviewed the three Animalia connected, legacy saved and optimized
saved strict warm native WAVs at their recorded gain and could not hear any
sound. Their measured capture peaks were −65.7, −70.3 and −72.2 dBFS,
respectively. The exact owner receipt
`test-results/music-performance-275/291/listening/owner-2026-12-22-native-animalia-original-gain.json`
(SHA-256 `9f30ca735ada1ec6a053e5f8aae4c3d9eae511a8b3f7e05e29e868e9fd5f2dc5`)
preserves the audibility result separately from artifact assessment. Native
strict warm recording peaks across all nine excerpts range from approximately
−72.2 to −63.5 dBFS. A subsequent #292 synthetic guest without a gain change
reported media volume 5/15, unmuted speaker; internal master signal peaked
at −30.34 dBFS and its captured emulator PCM peaked at −62.01 dBFS. These
measurements support a capture/playback level contribution and require
physical-device verification before audibility acceptance.

Fixed-gain eight-second diagnostic excerpts were generated from exact
original PCM frame slices without any clipping or normalization. In the
three Animalia +48 dB excerpts, all were audible and the owner reported no
issues. Receipt
`test-results/music-performance-275/291/listening/owner-2026-12-22-native-animalia-plus48dB.json`
SHA-256 `40d8bfed869f375149abe17f92c4893188d583b2b2250fa563e9cdc86d3ab662`.
Two Pinwheels +48 dB comparisons prompted possible distortion, which the
owner associated with gain. The same exact slices at +36 dB were audible and
the owner no longer heard distortion. Receipts
`test-results/music-performance-275/291/listening/owner-2026-12-22-native-pinwheels-plus48dB.json`
SHA-256 `a252b1080e85fb4a0a5abb74ed997bc5267fd3b852784af6377870f1d6b82433`
and `test-results/music-performance-275/291/listening/owner-2026-12-22-native-pinwheels-plus36dB.json`
SHA-256 `2c33cfd22f74d9ca2b493f564a92d3915c66b4d9d2f9b2c6f5394e21873ccb33`.
All four Above the Rain connected/legacy saved/prepared connected/optimized
saved excerpts at +36 dB were audible, with no reported issues. Receipt
`test-results/music-performance-275/291/listening/owner-2026-12-22-native-above-plus36dB.json`
SHA-256 `535925e14c0551d2c10a0e13b7a55aaae9a32fb65d01c86ae51c507a715ef5c4`.
The amplification is strictly a listening aid, and the original low-level
PCM quantization is present. No app playback gain setting was changed.
Original-gain audibility, physical route and extended playback acceptance
remain open.
