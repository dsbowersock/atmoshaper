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

### December 26 Townsend score comparison

The first run at `c45e15d3` stopped on a master repeat mismatch. The
second run at `64d31f7e90a70b8e98f4ab83217c8105132af9b6` completed
00:48:05–00:49:28 UTC. Both evidence sets remain under
`test-results/music-performance-275/294/townsend-score-{c45e15d38123,64d31f7e90a7}/`.

Each of the 16 actual 45-second stereo Float32 renders at 44.1 kHz used
the pinned guitar Limiter, fade gain, wrapper gain 2.5 and compressor.
The two independent starts each held RNG and the guitar/flute schedule
fixed across the master, repeat, guitar-only and all-role variants.
All 116 decoded inputs had stable fingerprints. Each of the 29 master
PCM hashes matched its staged WAV payload. Independent readback checked
length, finite samples, hashes, peak, full-scale counts, RMS, error
coordinates against both masters and all 41 paired 12-second slices.

Each row uses the same first master for the comparison. Full-scale counts
include individual channel samples with absolute value ≥1. These are digital
score peaks ahead of the application's user and transition gains.

| First chord | Input | Peak | ≥1 | Correlation | RMS error | Maximum error |
|---|---|---:|---:|---:|---:|---:|
| 5 | Master | 1.272616 | 3136 | 1 | 0 | 0 |
| 5 | Repeat | 1.272616 | 3136 | .999999986 | .000051288 | .010519 |
| 5 | Opus guitar | 1.275528 | 3085 | .995534 | .028583 | .225187 |
| 5 | AAC guitar | 1.301557 | 3036 | .995656 | .028185 | .410017 |
| 5 | MP3 guitar | 1.282606 | 2669 | .998332 | .017688 | .206068 |
| 5 | Opus all | 1.276120 | 3095 | .995531 | .028594 | .224805 |
| 5 | AAC all | 1.300986 | 3035 | .995643 | .028224 | .410935 |
| 5 | MP3 all | 1.283017 | 2666 | .998326 | .017726 | .203348 |
| 12 | Master | 1.137852 | 91 | 1 | 0 | 0 |
| 12 | Repeat | 1.137852 | 91 | .999999999999947 | 6.006e-9 | 5.364e-7 |
| 12 | Opus guitar | 1.133442 | 79 | .993170 | .022009 | .301510 |
| 12 | AAC guitar | 1.178052 | 70 | .992380 | .023234 | .516021 |
| 12 | MP3 guitar | 1.119086 | 71 | .996558 | .015807 | .260295 |
| 12 | Opus all | 1.133371 | 80 | .993134 | .022067 | .301501 |
| 12 | AAC all | 1.178137 | 70 | .992261 | .023412 | .516212 |
| 12 | MP3 all | 1.119297 | 71 | .996455 | .016169 | .260196 |

The ordinal 5 repeat excursion recurred at frame 1,977,507. Its magnitude
was .0105193 with RMS error .000051288 across the full render. The two
controls had exact input PCM and schedules. The specific source of this
render variance is still undetermined. Every codec produced a substantially
larger error. Comparing against the second master changed the absolute RMS
error by less than 1.4e-7 across all 12 variants. Guitar-only variants already
account for nearly all the full-variant error magnitude.

The ordinal 5 prepared guitar had a peak of 1.269554 and 156 full-scale
values. Opus had 1.259823 and 157, AAC .964951 and zero, MP3 exactly 1
and 76. The ordinal 12 input values were 1.007087 and two for the master,
.993009 and zero for Opus, 1.025739 and two for AAC, and .983704 and zero
for MP3. MP3 produced the lowest aggregate RMS error in both score controls.
The exactly full-scale ordinal 5 MP3 input requires listening consideration
alongside its lower score error. Retain the original staged alternatives.

The second run's `output/receipt.json` SHA-256 is
`8974ce913c63e031260e4e73f9492b08bf9b8058f1c87fe7eff378bf6517ec61`.
The `readback.json` SHA-256 is
`9f161c4fe429bfe452c3910af60ccfafc096e7fc2ea1483f47690af7bcb1a82e`.
The `campaign.log` SHA-256 is
`c25d58115e5e2d894eb05e4d9c5de89282cd8a7849bd0950b2b00deec7dfe38d`.

#### Listening controls

The raw `output/{5,12}-opus-all-{first-chord,peak-error,rms-error}-{master,candidate}.float.wav`
pairs may exceed unity. The ten `headroom-minus12db/{5,12}-{master,repeat,opus-all,aac-all,mp3-all}.wav`
aids use a fixed −12 dB projection of the app's maximum user gain.
Independent Float32 multiplication verified all 10,584,000 channel
samples. The largest projected peak was .326793.

- Ordinal 5 frames 1,455,300–1,984,499 (33–45 s) cover the 38.73 s
  master peak, strongest AAC 100 ms error and late repeat excursion.
  Master peak 1.272616 with 1,589 over-range samples projects to .319667.
  Projected Opus, AAC and MP3 RMS errors are .008346, .009340 and .005229.
- Ordinal 12 frames 330,750–859,949 (7.5–19.5 s) cover the initial
  chord, 9.73 s master peak and 9.62 s largest Opus error. Master peak
  1.137852 with 42 over-range samples projects to .285815. Projected
  Opus, AAC and MP3 RMS errors are .006207, .006328 and .004311.

The `headroom-minus12db/index.json` SHA-256 is
`669b78bb55263afb369000b6476062d947031ddf8fce9cb88324cf9ccf94c4b5`.

The owner compared the original, Opus, AAC and MP3 at projected −12 dB
on the Dell laptop speakers. For ordinal 5 the owner reported “No issues
heard” and gave no preference. For ordinal 12 the owner said “They all
sound alike”. These two passages leave actual app playback and
representation selection open.

- `owner-2026-12-26-townsend-5.json` SHA-256
  `3645d0533ac0d27449cdb9f0977c4519ceb3bbb74e9930d51e73341714058d93`
- `owner-2026-12-26-townsend-12.json` SHA-256
  `9a1a85ab8130939c5987426dc83d389e640694836fe1d1ae8fde0e8d6aac6795`

### Outstanding actual acceptance

No final clean source-bound candidate web or Android build, primary after matrix, current ordinary-source screen, 30-minute witnessed hold, actual installed connected/saved journey or owner listening acceptance has been recorded in this cohort yet. The original baseline receipts remain valid for historical comparison. Final candidate measurements must incorporate the shared secure worklet change and preserve old pack contents and playback ability. Physical route availability and media publication remain governed by the project-wide acceptance and authorization requirements.
