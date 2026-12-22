# Music priority stations 12–19 (#294)

## Original baseline and preparation scope

The immutable [frozen catalog ranking](music-performance-285-ranking.json) assigns these eight stations to #294. This report retains the original source-bound reference results, including incomplete strict coverage and Android journey failures. First audible measurements and independent readiness are reported separately. Detailed baseline receipts are linked by stable ID in the frozen ranking; their original results remain unchanged.

| Rank | Station | Cold onset p50 / p95 (s) | Warm onset p50 / p95 (s) | Cold / warm readiness p95 (s) | Warm median render time (s) | Warm median rendered MiB | Native main PCM candidates / requested, completed UI journeys |
|---:|---|---:|---:|---:|---:|---:|---|
| 12 | Agua Ravine | 31.368 / 46.488 | 28.076 / 39.758 | 31.004 / 27.728 | 22.826 | 354.58 | 1/4, 0/4 |
| 13 | Documentary Films | 34.122 / 34.538 | 31.634 / 31.876 | 34.011 / 30.712 | 25.521 | 456.01 | 1/4, 0/4 |
| 14 | Townsend | 33.445 / 34.278 | 29.987 / 30.412 | 32.952 / 29.096 | 24.140 | 309.70 | 0/4, 0/4 |
| 15 | Return to Form | 22.067 / 23.274 | 20.055 / 20.739 | 23.105 / 20.559 | 15.104 | 102.74 | 0/4, 0/4 |
| 16 | Apoapsis | 23.704 / 24.111 | 20.644 / 20.860 | 22.759 / 19.513 | 14.180 | 125.74 | 0/4, 0/4 |
| 17 | Moment | 12.675 / 12.786 | 9.284 / 14.947 | 12.568 / 9.119 | 6.956 | 238.27 | 3/4, 0/4 |
| 18 | Timbral Oscillations | 16.318 / 17.104 | 14.255 / 14.605 | 16.958 / 14.413 | 10.385 | 69.85 | 0/4, 0/4 |
| 19 | Remembering | 15.166 / 15.853 | 13.122 / 13.631 | 15.710 / 13.476 | 9.559 | 63.89 | 0/4, 0/4 |

The eight original 30-minute schedules observed at least 1,800 seconds of actual post-threshold wall time, with strict capture incomplete. All 32 requested default synthetic native journeys finished without a completed UI journey; five main-play PCM threshold candidates exist. The original recordings and their timestamp candidate dispositions remain part of the final verification. The [implementation plan](../superpowers/plans/2026-12-22-music-priority-ranks-12-19.md) identifies each station’s exact authored preparation roles and timing investigations.

The rank-specific recipe binds 155 individual prepared instrument roles to these exact runtime groups. All 64 archived format metadata documents were verified against the original baseline SHA-256 and byte counts, then copied to the dedicated local audit directory `test-results/music-performance-275/294/metadata/`. The metadata readback receipt SHA-256 is `447573d15b6852800f647bf3025d5fbee32b59650712d1fd91313d0873a05c0b`. Test coverage validates the frozen assignments, exact role counts and original Moment source selection. The shared [actual recipe calibration](2026-12-22-music-station-recipe-calibration.md) independently establishes the pinned preparation helper behavior and strict representative repeat comparisons.

## Candidate measurements

The per-station actual render, source schedule trace, local candidate playback, native/offline and sustained-output evidence will be recorded below as each completes. All eight prepared stages and local seals are complete. Per-station actual playback, listening and physical-route acceptance remain open.


### Documentary Films score timing

The actual pinned 5.2.0 score schedules trombone echoes with an absolute time string, while its trumpet uses a relative time string. The deterministic Chromium/Tone regression exercises both distributions with RNG 0.5 and advancing and reused contexts. At this seed the authored trombone offsets are 23.5 and 33.5 seconds after each phrase. In the unpatched ESM and CJS distributions the 31-second phrase instead produced offsets of −7.5 and 2.5 seconds and the 62-second phrase produced −38.5 and −28.5 seconds. At an initial context clock of 90 seconds the first offsets were already in the past. The first focused run failed, followed by a complete four-case failing run with SHA-256 `5f6720cbf88013af1f76e37797127659d52344a0f18b7d5627697d3ae72d92c3`.

The narrow patch adds the existing trumpet-style relative marker to the trombone attack. The corrected actual run passes all four cases and preserves trumpet offsets of 1 and 11 seconds; all four phrases retain their authored pitch and relative timing. The patch applied successfully with patch-package, and the green receipt SHA-256 is `13fc334f411019cca57bb11b92225272e6ce316829a432981367bc8a788f6b79`. This controlled schedule check does not establish audible acceptance, which still requires the measured playback and listening comparison.

### Actual local prepared assets, immutable stage and seal

All eight local candidate stages and successor seals completed between 15:58:26 and 16:07:47 UTC on 2026-12-22 using source `c4977d788afa60f2f5402717230eca5ebf03364b`, private pinned dependencies, the frozen source metadata and FFmpeg 7.0.2. All 155 prepared roles and 15 additional same-seed single-role references completed. Every reference Reverb master repeated exactly. Every Freeverb master satisfied the calibrated absolute/RMS/correlation bounds. All 155 WAV variants decoded to the original Float32 masters, and every candidate format decoded without nonfinite samples.

| Station | Prepared roles | Legacy pack bytes | Prepared Opus pack bytes | Lowest Opus correlation | Largest Opus RMS error | Opus samples with absolute value ≥1 |
|---|---:|---:|---:|---:|---:|---:|
| Agua Ravine | 19 | 4,788,720 | 3,403,551 | 0.998794 | 0.0006357 | 0 |
| Documentary Films | 13 | 5,708,409 | 2,451,441 | 0.997837 | 0.0008503 | 0 |
| Townsend | 29 | 7,304,173 | 6,929,793 | 0.989955 | 0.0200180 | 261 |
| Return to Form | 16 | 3,656,505 | 3,405,731 | 0.997832 | 0.0010693 | 0 |
| Apoapsis | 24 | 5,626,766 | 5,051,054 | 0.996459 | 0.0020078 | 0 |
| Moment | 27 | 5,074,597 | 2,157,356 | 0.982905 | 0.0134310 | 0 |
| Timbral Oscillations | 14 | 3,656,505 | 2,267,068 | 0.997028 | 0.0008875 | 0 |
| Remembering | 13 | 3,656,505 | 2,049,007 | 0.996667 | 0.0003934 | 0 |

Each sealed fixture preserves the original compatible pack and separately describes the local prepared successor. The total legacy Opus payload is 39,472,180 bytes and the prepared payload is 27,715,001 bytes. These are actual local pack bytes, not a published catalog change. The full independent SHA-256 and byte-count readback verified the original source records, all masters and all stage and seal media records. The audit summary at `test-results/music-performance-275/294/stage-summary-agua-ravine-documentary-films-townsend-return-to-form-apoapsis-moment-timbral-oscillations-remembering.json` has SHA-256 `aff2e3a18bd3bacf950c132e0d2ba8300e2c18f3f2203401542f6e695fe11295`. This summary contains each immutable stage/seal identity, original metadata hashes, source and media counts, per-codec peak and RMS error, correlation, clipping candidates, and frame and lag differences. The heavy reference workload was quiet and both locks free at 16:08:05 UTC.

Townsend needs additional codec fidelity verification. Its pinned guitar Freeverb master reached 1.2695545 on ordinal 5 and produced 269 samples at absolute amplitude ≥1 across the guitar buffers. The WAV decoder retained those exact Float32 values; Opus, AAC and MP3 yielded 261, 11 and 116 samples respectively. The original score routes the guitar through its Limiter and the wrapper gain/compressor before output. Compare controlled actual score output from lossless masters and encoded variants at matching source order, timing and original gain. Preserve the raw masters and all encoded alternatives. Candidate stage/seal success does not establish freedom from clipping, codec transparency or owner listening acceptance.

Moment also warrants a targeted listening comparison. The lowest Opus correlation is 0.982905 on the first hum group's E4 role, with RMS error 0.013431 against master RMS 0.072653. The second hum group has similar measured differences. Both pinned hum groups retain their original source selection and separate rendering. Evaluate the worst matching lossless and encoded musical excerpts at the original gain before qualifying the representation.

### Outstanding actual acceptance

No final clean source-bound candidate web or Android build, primary after matrix, current ordinary-source screen, 30-minute witnessed hold, actual installed connected/saved journey or owner listening acceptance has been recorded in this cohort yet. The original baseline receipts remain valid for historical comparison. Final candidate measurements must incorporate the shared secure worklet change and preserve old pack contents and playback ability. Physical route availability and media publication remain governed by the project-wide acceptance and authorization requirements.
