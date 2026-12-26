# Music catalog assessment and frozen optimization assignments (#285)

The initial engineering measurement campaign is complete for the catalog shipped
by application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.
This assessment freezes the individual optimization assignments in
[music-performance-285-ranking.json](music-performance-285-ranking.json).
Use its stable station IDs and `optimizationIssue` fields for tickets
#291–#298, including subsequent improvements from the shared work. Preserve
the original baseline even if later measurements change the urgency. The
original source, user authorization and quality gates are recorded in
[#275](https://github.com/dsbowersock/atmoshaper/issues/275), the
[performance plan](../superpowers/plans/2026-12-20-music-station-performance.md)
and [ADR 0007](../decisions/0007-music-station-preparation-and-handoff.md).

## Reconciliation and evidence coverage

The current `stationInventory()` uses the shipped playable station catalog,
pinned generator versions and native player eligibility. Its exact ID set
matches all 58 unique station records in the independently verified
`catalog-initial-hold-receipt.json` under the retained ignored
`test-results/music-performance-275/` evidence root. The manifest binds each
station to its cohort, immutable original hold receipt and SHA-256, and original
reference distribution receipt and SHA-256. The aggregate hold receipt SHA-256
and measured application revision are also recorded. This evidence is available
through the existing local links to the SHA-verified dedicated NAS archive.
The readback for #285 compared all 58 individual hold receipt hashes, and
reconciled all 2,320 original cold/warm attempt receipts (station identity,
application revision where measurement was established, counts and outcomes)
against their distributions. Failed warm placeholders when the cold journey
could not establish a session retain their denominator and lack of independent
source observation. The per-cohort readbacks previously verified lossless
audio and exact listening excerpts. Those original audio archives remain the
source for future musical review.

- The catalog comprises 58 web stations, including the locally synthesized
  web-only `mlab-proof-drone`, and 57 supported native Android stations.
  Observable Streams retains its actual stable ID `observable-streams-probe`.
- There were 1,160 requested reference cold starts and 1,160 requested reference
  warm starts. The outcome counts are 1,130 cold and 1,127 warm candidate
  thresholds (2,257 combined), and 965 cold and 939 warm strictly completed
  short captures (1,904 combined). All 63 reference attempts without observed
  thresholds and all incomplete captures remain in the record.
- Cold digital threshold within two seconds was observed for 101/1,160 attempts;
  245/1,160 were within three seconds. Warm digital threshold within one second
  was observed in 116/1,160. These rates are engineering observations using
  the configured profile, with the capture and authored timing caveats below.
  They do not certify the approved first-audible-music targets.
- All 58 have an initial scheduled browser observation of at least 1,800 wall
  seconds: 57 stations reached threshold, and Animalia Chordata's full hold
  after readiness yielded exact-zero PCM. The verified aggregate receipt records
  104,430.223 observed wall seconds and 37,351,767,040 guarded raw snapshot bytes.
  Zero initial holds met strict uninterrupted capture. Pinwheels' separate
  recurrence, Animalia's earlier 120-second failed onset observation and the
  bounded repeats elsewhere retain distinct receipts.
- The normalized primary native matrix has four requested journeys per
  supported station (228 total). The original installed run records report
  144 observed journeys, 147 main-play threshold candidates, and 138 with
  both. None has complete initial-attachment PCM coverage. A partial candidate
  can occur even when the journey fails; an observed UI journey can also lack
  a PCM threshold. Candidate readings of only a few PCM16 integer units in
  Animalia or Stratospheric do not establish station music. Failed replay
  priming still occupies its requested condition; the main replay was then
  unexercised. Sevenths' setup retry and the targeted #278 native retries,
  other bounded default repetitions and 4 GiB comparators are separately
  retained in their cohort reports rather than substituted into the primary
  matrix. The independent cache availability screen established that the
  intercepted native media response is `no-store`. The installed retained
  media-cache condition was therefore unavailable.
- On Dell laptop speakers the owner reviewed specifically indexed original-gain
  excerpts from all 57 threshold-positive stations. Fifty-six have favorable
  scoped audible-artifact feedback; Stream of Consciousness retains the owner's
  later percussion concern. Animalia's captured sound was absent and musical
  listening remains unavailable. Favorable feedback covers those particular
  excerpts and audible artifact questions. All other flags, intentional quiet
  classification, continuity, native listening and physical acceptance stay open.

The cohort reports retain actual cache/network observations, per-station
prepared/source coverage, format payload sizes, package behavior, attempt
failure logs, resource measurements, raw provenance, and owner clip scope.
The original reference populations and bounded comparison runs remain
separate throughout this assessment.

| Cohort | Station count | Original engineering evidence |
| --- | ---: | --- |
| #277 | 7 | [Drones, strings and cinematic beds A](2026-12-20-music-performance-277.md) |
| #278 | 9 | [Treatment-room starters](2026-12-20-music-baseline-278-treatment-room-starters.md) |
| #279 | 8 | [Piano, bells and mallets B](2026-12-20-music-performance-279.md) |
| #280 | 9 | [Piano, bells and mallets A](music-performance-280/index.md) |
| #281 | 6 | [Drones, strings and cinematic beds B](2026-12-20-music-performance-281.md) |
| #282 | 7 | [Nature and field textures](2026-12-20-music-performance-282.md) |
| #283 | 6 | [Rhythm and experimental A](2026-12-20-music-performance-283.md) |
| #284 | 6 | [Rhythm and experimental B](2026-12-20-music-performance-284.md) |

## Ranking method

This is an engineering work priority, with direct playback/quality findings
taking precedence over efficiency gains. Rank classes in the manifest
are ordered as follows.

1. Direct current web playback failure and fidelity evidence. Animalia is
   silent throughout the hold, Pinwheels interrupts sustained output, and
   Above the Rain has widespread failed starts with a reproduced missing-buffer
   exception. Spring Again has reproduced silent warm playback; Pulse-code
   Modulation has a measured invalid-note error on a failed start. The owner
   reported a distinct timbre concern with Stream of Consciousness, which
   also had sustained high preparation costs and all default and larger-guest
   native journeys failed. Those six are placed in this explicit order.
2. Attributed active native renderer low-memory deaths persisted in both
   Stratospheric larger-guest cold comparisons, including after saved readiness
   and before music. This specific repeated failure puts it ahead of the
   remaining default-native failures.
3. Stations with zero successfully observed default native journeys (even
   when partial digital candidates existed), ordered by the quantitative
   score below. This preserves the severity of connected and verified-saved
   journey failures and the blocked warm primers.
4. Remaining measured opportunities, ordered by the same score.

The quantitative score combines observed startup delay, target misses, native
candidate coverage and measured preparation pressure. It is a priority
heuristic, not a prediction or an acceptance threshold. For classes 3 and 4:

```
score = max(coldSignalP95Ms / 3000, warmSignalP95Ms / 1000)
      + 2 × ((20 − coldWithin2s) / 20
           + (20 − coldWithin3s) / 20
           + (20 − warmWithin1s) / 20)
      + 6 × (1 − nativeObservedJourneyWithCandidate / 4)
      + warmMedianSummedRenderMs / 3000
      + nativePeakWebViewPssKiB / 1048576
```

The latency component expresses worst observed target-relative tail delay.
The missed-target component counts both cold goals and the warm goal against
all 20 requested starts apiece, including missing signal or blocked priming.
Native candidate coverage adds up to six points for missing paths, while the
remaining terms add one point per three seconds of repeated render work and
one per GiB of sampled native WebView PSS. The native terms are omitted for
web-only Drone. This deliberately emphasizes latency and repeated work over
small differences in noisier sampled memory. Low-level thresholds still carry
their uncertainty from the cohort report. No score is computed when first
signal percentiles are unavailable. Scores are retained for diagnosis in the
first two classes, whose order is set by their explicit failure evidence.
Within score-ordered classes, sort descending on unrounded computed scores
using the recorded millisecond-rounded timing inputs, then by stable ID.
The specific weights reflect triage judgment and are frozen with the ranking.
Conditions with different host loads can shift individual score positions;
the score is not a statistically exact estimate of rank.

The table below gives original 25 Mbps cold/warm conditional observed p95
times (including readiness), target counts out of 20 each, observation counts
out of 20 each, strict short counts out of 20 each, and repeated warm render
time/allocated bytes. The native three-part column is observed journey, main
candidate, and their intersection, each out of four requests. Peak WebView
PSS includes sampled main attempts and any measured warm priming.
The manifest carries p50 signal measurements, millisecond-rounded p95s,
left-censor counts, nearest-rank median decode/render allocation bytes, media
transfer bytes, sampled browser RSS and CPU seconds as additional comparison
inputs. Conditional p95 is unavailable for Animalia and understates failure
severity for Above the Rain, Spring Again and Pulse-code Modulation, whose
missing attempts remain in denominators and severity groups. Render/CPU/RSS
statistics cover instrumented records only. Summed decode/render time and
allocation measure work, peak native PSS measures sampled proportional
memory, and browser RSS may count shared pages more than once. None measures
retained decoded audio directly.

| Rank | Station | Cohort → issue | Cold signal / ready p95 (s) | Cold ≤2 / ≤3 s | Warm signal / ready p95 (s) | Warm ≤1 s | Cold / warm candidates | Cold / warm strict | Warm render s / MiB | Native journey / threshold / both | Guest peak PSS MiB |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---: |
| 1 | Animalia Chordata | #282 → #291 | — / 12.832 | 0 / 0 | — / 12.830 | 0 | 0 / 0 | 0 / 0 | 6.095 / 694.1 | 0 / 2 / 0 | 2484.1 |
| 2 | Pinwheels | #280 → #291 | 8.018 / 2.188 | 0 / 0 | 5.746 / 0.114 | 0 | 20 / 20 | 16 / 16 | 0.000 / 0.0 | 4 / 4 / 4 | 407.4 |
| 3 | Above the Rain | #277 → #291 | 8.480 / 7.250 | 0 / 0 | 6.536 / 5.254 | 0 | 11 / 9 | 11 / 8 | 4.021 / 103.2 | 1 / 1 / 1 | 1051.4 |
| 4 | Spring Again | #281 → #292 | 12.508 / 11.946 | 0 / 0 | 8.747 / 8.106 | 0 | 20 / 18 | 16 / 17 | 6.884 / 60.2 | 0 / 0 / 0 | 418.1 |
| 5 | Pulse-code Modulation | #281 → #292 | 42.991 / 41.581 | 0 / 0 | 38.238 / 36.906 | 0 | 19 / 20 | 18 / 19 | 31.076 / 490.7 | 0 / 0 / 0 | 2203.9 |
| 6 | Stream of Consciousness | #284 → #292 | 54.749 / 53.625 | 0 / 0 | 51.752 / 50.614 | 0 | 20 / 20 | 10 / 13 | 42.266 / 736.2 | 0 / 0 / 0 | 1808.2 |
| 7 | Stratospheric | #284 → #292 | 40.374 / 39.236 | 0 / 0 | 48.785 / 36.765 | 0 | 20 / 20 | 19 / 18 | 30.592 / 554.1 | 0 / 2 / 0 | 2487.6 |
| 8 | Soundtrack | #281 → #292 | 99.184 / 97.976 | 0 / 0 | 98.382 / 97.165 | 0 | 20 / 20 | 17 / 19 | 88.213 / 710.0 | 0 / 0 / 0 | 2663.8 |
| 9 | Western Medicine | #279 → #292 | 100.419 / 99.955 | 0 / 0 | 96.478 / 95.342 | 0 | 20 / 20 | 17 / 18 | 82.085 / 775.1 | 0 / 0 / 0 | 2548.0 |
| 10 | Substrate | #279 → #292 | 50.216 / 49.055 | 0 / 0 | 47.690 / 46.492 | 0 | 20 / 20 | 18 / 17 | 39.294 / 484.9 | 0 / 0 / 0 | 2779.9 |
| 11 | A Viable System | #277 → #292 | 47.601 / 46.399 | 0 / 0 | 43.042 / 41.847 | 0 | 20 / 20 | 18 / 18 | 26.849 / 210.3 | 0 / 0 / 0 | 500.4 |
| 12 | Agua Ravine | #280 → #294 | 46.488 / 31.004 | 0 / 0 | 39.758 / 27.728 | 0 | 20 / 20 | 16 / 16 | 22.826 / 354.6 | 0 / 1 / 0 | 2377.6 |
| 13 | Documentary Films | #277 → #294 | 34.538 / 34.011 | 0 / 0 | 31.876 / 30.712 | 0 | 20 / 20 | 18 / 19 | 25.521 / 456.0 | 0 / 1 / 0 | 2602.7 |
| 14 | Townsend | #284 → #294 | 34.278 / 32.952 | 0 / 0 | 30.412 / 29.096 | 0 | 20 / 20 | 17 / 15 | 24.140 / 309.7 | 0 / 0 / 0 | 1865.3 |
| 15 | Return to Form | #280 → #294 | 23.274 / 23.105 | 0 / 0 | 20.739 / 20.559 | 0 | 20 / 20 | 17 / 20 | 15.104 / 102.7 | 0 / 0 / 0 | 359.9 |
| 16 | Apoapsis | #277 → #294 | 24.111 / 22.759 | 0 / 0 | 20.860 / 19.513 | 0 | 20 / 20 | 19 / 17 | 14.180 / 125.7 | 0 / 0 / 0 | 364.2 |
| 17 | Moment | #283 → #294 | 12.786 / 12.568 | 0 / 0 | 14.947 / 9.119 | 0 | 20 / 20 | 18 / 18 | 6.956 / 238.3 | 0 / 3 / 0 | 2086.8 |
| 18 | Timbral Oscillations | #279 → #294 | 17.104 / 16.958 | 0 / 0 | 14.605 / 14.413 | 0 | 20 / 20 | 20 / 20 | 10.385 / 69.9 | 0 / 0 / 0 | 327.3 |
| 19 | Remembering | #280 → #294 | 15.853 / 15.710 | 0 / 0 | 13.631 / 13.476 | 0 | 20 / 20 | 18 / 16 | 9.559 / 63.9 | 0 / 0 / 0 | 314.7 |
| 20 | Didgeridoobeats | #283 → #295 | 6.496 / 4.120 | 0 / 0 | 4.889 / 2.516 | 0 | 20 / 20 | 15 / 15 | 1.693 / 13.4 | 0 / 0 / 0 | 160.9 |
| 21 | Buttafingers | #280 → #295 | 4.425 / 3.171 | 0 / 0 | 3.219 / 1.827 | 0 | 20 / 20 | 20 / 20 | 0.427 / 2.2 | 0 / 0 / 0 | 153.1 |
| 22 | Eyes Closed | #283 → #295 | 70.780 / 6.309 | 0 / 0 | 64.826 / 0.092 | 0 | 20 / 20 | 19 / 15 | 0.000 / 0.0 | 4 / 4 / 4 | 463.6 |
| 23 | Lullaby | #282 → #295 | 38.628 / 37.510 | 0 / 0 | 32.020 / 30.926 | 0 | 20 / 20 | 20 / 19 | 26.617 / 282.4 | 3 / 3 / 3 | 1973.8 |
| 24 | Ritual | #284 → #295 | 20.010 / 18.751 | 0 / 0 | 18.394 / 17.122 | 0 | 20 / 20 | 12 / 17 | 14.060 / 266.4 | 4 / 4 / 4 | 2418.2 |
| 25 | Little Bells | #280 → #295 | 8.265 / 0.779 | 0 / 0 | 22.933 / 0.096 | 0 | 20 / 20 | 16 / 15 | 0.000 / 0.0 | 4 / 4 / 4 | 157.6 |
| 26 | Homage | #281 → #295 | 19.410 / 18.272 | 0 / 0 | 16.348 / 15.196 | 0 | 20 / 20 | 18 / 17 | 13.809 / 99.7 | 4 / 4 / 4 | 1063.3 |
| 27 | Skyline | #284 → #295 | 16.642 / 15.839 | 0 / 0 | 14.804 / 13.984 | 0 | 20 / 20 | 10 / 14 | 12.235 / 127.3 | 4 / 4 / 4 | 1093.6 |
| 28 | Oxalis 1 | #280 → #293 | 18.084 / 11.943 | 0 / 0 | 15.485 / 9.347 | 0 | 20 / 20 | 16 / 14 | 7.459 / 125.9 | 4 / 4 / 4 | 1403.5 |
| 29 | Expand/Collapse | #280 → #293 | 13.950 / 12.857 | 0 / 0 | 12.069 / 10.927 | 0 | 20 / 20 | 20 / 18 | 8.281 / 176.9 | 4 / 4 / 4 | 943.2 |
| 30 | Bhairav | #277 → #293 | 13.882 / 10.709 | 0 / 0 | 10.469 / 7.587 | 0 | 20 / 20 | 16 / 18 | 6.131 / 140.0 | 4 / 4 / 4 | 1604.5 |
| 31 | Awash | #283 → #293 | 11.664 / 8.456 | 0 / 0 | 8.707 / 6.225 | 0 | 20 / 20 | 17 / 18 | 5.167 / 96.2 | 3 / 3 / 3 | 823.7 |
| 32 | Peace | #278 → #293 | 7.196 / 5.990 | 0 / 0 | 6.604 / 5.384 | 0 | 20 / 20 | 15 / 16 | 4.047 / 69.8 | 3 / 3 / 3 | 670.2 |
| 33 | 420hz Gamma Waves for Big Brain | #282 → #293 | 14.971 / 6.482 | 0 / 0 | 8.786 / 0.093 | 0 | 20 / 20 | 20 / 20 | 0.000 / 0.0 | 4 / 4 / 4 | 898.0 |
| 34 | Eno Machine | #278 → #293 | 7.333 / 2.207 | 0 / 0 | 7.712 / 0.100 | 0 | 20 / 20 | 14 / 14 | 0.000 / 0.0 | 3 / 3 / 3 | 393.0 |
| 35 | Lemniscate | #278 → #293 | 12.458 / 2.238 | 0 / 0 | 8.678 / 0.099 | 0 | 20 / 20 | 17 / 16 | 0.000 / 0.0 | 4 / 4 / 4 | 390.1 |
| 36 | Impact | #283 → #296 | 3.556 / 2.270 | 0 / 0 | 1.382 / 0.126 | 0 | 20 / 20 | 14 / 17 | 0.000 / 0.0 | 4 / 0 / 0 | 507.5 |
| 37 | aisatsana (generative remix) | #278 → #296 | 2.418 / 1.275 | 17 / 20 | 10.577 / 0.101 | 0 | 20 / 20 | 17 / 15 | 0.000 / 0.0 | 4 / 4 / 4 | 383.7 |
| 38 | Yesterday | #279 → #296 | 6.222 / 4.550 | 0 / 0 | 5.013 / 3.338 | 0 | 20 / 20 | 19 / 19 | 2.454 / 62.6 | 4 / 4 / 4 | 817.2 |
| 39 | Observable Streams | #278 → #296 | 5.046 / 3.402 | 0 / 0 | 2.306 / 0.122 | 0 | 20 / 20 | 17 / 16 | 0.000 / 0.0 | 4 / 2 / 2 | 525.5 |
| 40 | Neuroplasticity | #283 → #296 | 4.131 / 2.709 | 0 / 0 | 5.201 / 0.089 | 0 | 20 / 20 | 18 / 16 | 0.000 / 0.0 | 4 / 4 / 4 | 429.7 |
| 41 | Beneath Waves | #282 → #296 | 5.374 / 3.997 | 0 / 0 | 3.546 / 2.177 | 0 | 20 / 20 | 15 / 19 | 1.557 / 48.5 | 4 / 4 / 4 | 621.3 |
| 42 | Nakaii | #281 → #296 | 6.958 / 5.856 | 0 / 0 | 1.211 / 0.088 | 0 | 20 / 20 | 19 / 15 | 0.000 / 0.0 | 4 / 4 / 4 | 316.0 |
| 43 | Otherness | #284 → #296 | 5.992 / 4.360 | 0 / 0 | 1.663 / 0.090 | 0 | 20 / 20 | 17 / 18 | 0.000 / 0.0 | 4 / 4 / 4 | 300.2 |
| 44 | Drones | #277 → #298 | 3.345 / 2.219 | 0 / 1 | 1.169 / 0.100 | 0 | 20 / 20 | 20 / 20 | 0.000 / 0.0 | 4 / 4 / 4 | 309.8 |
| 45 | Meditation | #282 → #298 | 3.652 / 2.512 | 0 / 1 | 1.160 / 0.086 | 0 | 20 / 20 | 17 / 14 | 0.000 / 0.0 | 4 / 4 / 4 | 247.6 |
| 46 | Uun | #279 → #298 | 3.280 / 2.160 | 0 / 7 | 1.164 / 0.103 | 0 | 20 / 20 | 18 / 14 | 0.000 / 0.0 | 4 / 4 / 4 | 254.2 |
| 47 | Zed | #282 → #298 | 5.370 / 5.150 | 0 / 0 | 0.861 / 0.096 | 19 | 20 / 20 | 20 / 11 | 0.000 / 0.0 | 4 / 4 / 4 | 583.6 |
| 48 | Last Transit | #282 → #298 | 2.475 / 2.315 | 1 / 20 | 1.456 / 1.298 | 0 | 20 / 20 | 18 / 15 | 0.918 / 16.3 | 4 / 4 / 4 | 238.2 |
| 49 | At Sunrise | #278 → #298 | 2.615 / 1.289 | 0 / 20 | 1.366 / 0.103 | 0 | 20 / 20 | 18 / 15 | 0.000 / 0.0 | 4 / 4 / 4 | 221.9 |
| 50 | Sevenths | #279 → #298 | 3.813 / 2.194 | 3 / 16 | 1.060 / 0.119 | 17 | 20 / 20 | 19 / 17 | 0.000 / 0.0 | 3 / 3 / 3 | 383.5 |
| 51 | No Refrain | #280 → #298 | 2.653 / 1.508 | 0 / 20 | 1.209 / 0.101 | 0 | 20 / 20 | 15 / 18 | 0.000 / 0.0 | 4 / 4 / 4 | 288.8 |
| 52 | Transmission | #279 → #297 | 2.586 / 1.454 | 0 / 20 | 1.187 / 0.102 | 0 | 20 / 20 | 18 / 18 | 0.000 / 0.0 | 4 / 4 / 4 | 306.4 |
| 53 | Drones II | #277 → #297 | 2.489 / 1.337 | 0 / 20 | 1.185 / 0.100 | 0 | 20 / 20 | 18 / 20 | 0.000 / 0.0 | 4 / 4 / 4 | 233.9 |
| 54 | Day/Dream | #278 → #297 | 2.073 / 0.905 | 18 / 20 | 1.246 / 0.098 | 0 | 20 / 20 | 13 / 13 | 0.000 / 0.0 | 4 / 4 / 4 | 381.0 |
| 55 | Splash | #279 → #297 | 2.345 / 2.161 | 3 / 20 | 0.209 / 0.090 | 20 | 20 / 20 | 19 / 18 | 0.000 / 0.0 | 4 / 4 / 4 | 255.1 |
| 56 | Trees | #278 → #297 | 1.941 / 1.736 | 19 / 20 | 0.251 / 0.097 | 20 | 20 / 20 | 15 / 11 | 0.000 / 0.0 | 4 / 4 / 4 | 271.5 |
| 57 | Enough | #281 → #297 | 1.876 / 1.296 | 20 / 20 | 0.609 / 0.099 | 20 | 20 / 20 | 17 / 18 | 0.000 / 0.0 | 4 / 4 / 4 | 170.9 |
| 58 | Drone | #278 → #297 | 0.175 / 0.247 | 20 / 20 | 0.153 / 0.088 | 20 | 20 / 20 | 16 / 12 | 0.000 / 0.0 | N/A | — |

The frozen downstream groups are exact.

| Issue | Rank range | Count |
| --- | --- | ---: |
| #291 | 1–3 | 3 |
| #292 | 4–11 | 8 |
| #294 | 12–19 | 8 |
| #295 | 20–27 | 8 |
| #293 | 28–35 | 8 |
| #296 | 36–43 | 8 |
| #298 | 44–51 | 8 |
| #297 | 52–58 | 7 |

## Defect and optimization classification

### Station-specific playback and identity

| Station | Evidence and next verification |
| --- | --- |
| Animalia Chordata | Reference 0/40 observed, 120-second unsuccessful onset observation and independently verified exact-zero extended hold after readiness. Source inspection identified possible offset/duration use on the rendered voices. Reproduce with actual decoded/rendered length, scheduled source start/offset/duration, active voice counters and destination PCM. Fix only the demonstrated source/lifecycle cause, preserving the animal sound intervals and layering. Retest both connected and verified-saved pathways after source correction. |
| Pinwheels | Both full holds produced the browser `No available buffers for note: NaN` error and exact-zero tails of 56,873,600 and 56,371,840 consecutive stereo frames. The original and repeat retain distinct raw records. Capture offending note, probability branch, available buffer keys and recurrence scheduling, reproduce deterministically and show that future notes continue throughout the intended pattern. Short native candidates do not resolve sustained failure. |
| Above the Rain | Only 11/20 cold and 9/20 requested warm threshold observations, with failed/blocked warm requests retained. The held run captured an F5 missing-buffer error and a separate bounded failed initial-play repeat. Trace exact requested note, resolver, published note mappings and generated-note selection, including verified saved packs. Verify F5 coverage or a musically equivalent documented resolver and complete repeat-start/sustained evidence. |
| Spring Again | Two original warm no-output misses and exclusive raw repeat with 4,000,640 exact-zero ready-to-Stop stereo frames (90.717 s) after ordinary same-context cold output. A repeating nonempty phrase makes the silent scheduling outcome material. Inspect voice/transport ownership and scheduling across Stop/replay, isolate the station's generator state and prove repeated same-context replay. Native default journeys also failed near the startup watchdog. |
| Pulse-code Modulation | One cold no-signal attempt reported a NaN note; the bounded five-pair comparator produced 10/10 candidates without recurrence. Pinned source has stochastic pitch-class sets that may be empty, with an unguarded next-note choice before subsequent recurrence scheduling. Use a deterministic empty/excluded-note input and trace the exception before patching. Measure large render demand and both native paths independently. |
| Stream of Consciousness | Owner concern specifically covered boundary WAV 041 and representative WAV 045, including frequent cymbal crashes. The pinned score calls for a brushed ride every beat (60–100 BPM, 0.60–1.00 s spacing). All 25 actual delivered ride entries are deliberately adapted crash samples, and both 28-entry brush stir/hit groups use beach-rock textures. Network/readback and repeated attacks away from the capture boundary support a timbre issue. Compare the score with appropriately licensed ride and stir/hit sounds, isolate voices and obtain matched owner listening. Original sample redistribution rights remain unverified. Keep cadence, random variation and source musical rules. |
| Stratospheric | Default active memory pressure and both 4 GiB cold attempts reproduced attributed renderer low-memory kills. Larger saved readiness measured 45.862 s, with a renderer kill 0.224 s after service PLAYING and before any music threshold. Six exact-zero groups and repeated resumed PCM suggest source recurrence; a finite rendered-tail hypothesis remains open. Verify effect render duration, natural reverb/offsets and real waveform around quiet edges, separately from memory repair. |

The corresponding cohort source notes contain the precise generator package
versions and sample-index coverage. Any local package adaptation requires
a deterministic regression at the existing browser/native seam or the
relevant existing lower-level transport/piece test, plus actual music
comparison.

### Shared delivery, caching and lifecycle work

- **#286, web delivery and caching.** Source URL requests can recur even
  when selected samples and groups coincide, with decoded memory hits
  eliminating warm decode but leaving repeated per-piece effects rendering.
  Cohorts document page-level prewarm traffic, selected URLs, selected audio
  transfer and actual source/render groups. Normal and held-index profiles
  establish different prewarm conditions. Test in-flight request coordination,
  cancellation/priority, eviction and release of decoded memory, and
  constraints at 25/5/1 Mbps. Shared source groups such as `vsco2-piano-mf`
  merit equality and reuse checks. Network work must be distinguished from
  local render time and authored opening gaps. Ordinary browser access,
  station identity/entitlements and prepared-note semantics remain required.
- **#287, Android preparation.** Native intercepted media uses
  `Cache-Control: no-store`; the retained media-cache test is unavailable.
  Native Stop/Play recreated the service WebView in observed replay paths,
  preventing a same-context reuse claim. The native path also lacks some
  fetch/read/decode/render counters. Resource evidence ranges from ordinary
  output candidates to direct active renderer kills, watchdog-duration
  failures, page closures and separate post-Stop renderer disposal. Test
  bounded working sets, safe reuse where supported, connected cancellation,
  verified-saved reads without network and release of retired work. Verify
  actual output and exact failure phase. Do not infer a reused context from
  an installed replay label or prescribe a device memory minimum from these
  synthetic runs. Keep PCM attachment/timestamp limitations visible.
- **#288/#289, audio controls and handoff.** The preexisting source review in
  the [approved plan](../superpowers/plans/2026-12-20-music-station-performance.md)
  identified the outgoing web fade beginning before replacement readiness
  and independent native preparation ownership. The substantial measured
  preparation tail exposes that lifecycle risk for both paths. Existing
  behavioral seams should assert incumbent output and current station identity
  while a candidate prepares; latest selection wins; failure and cancellation
  retain incumbent output, Stop retires both, candidate cleanup cannot cancel
  incumbent schedules, and a ready candidate enables crossfade or resource-safe
  sequential fade. Add tests at the established real player and deterministic
  failure seams, including pause/resume/volume/mute, background/route/focus,
  navigation, interruption and rapid replacement. Destination-frame anomalies
  alone do not prove playback interruption or gain-ramp defects.
- **#290, offline revisions.** The baseline verified saved media packs
  including unsuccessful starts, demonstrating that successful storage
  integrity does not guarantee timely playback. Test optional staged optimized
  packs, checksum/revision correctness, interruption/cancellation/corruption
  preserving the previous verified pack, airplane-mode restart and rollback.
  Preserve the existing sample identities, manifest/index contracts and
  offline access/entitlement decisions.

### Preparation and media candidates

The catalog includes source-only paths, previously prepared asset groups,
and measured fallback OfflineAudioContext rendering. Pinned packages that
request a pre-rendered group can fall back to source samples and render
instrument effects locally. The score uses measured work; package imports
alone are insufficient to assign a render cost. Particularly demanding
candidates include the following.

- Soundtrack and Western Medicine show approximately 98.382 and 96.478
  seconds conditional warm onset p95 and 88.213 and 82.085 seconds median
  summed warm rendering respectively. Soundtrack repeats 744,451,016
  rendered bytes with warm source reuse and zero new decodes; inspect the
  authored 50-second reverb and long-tail behavior, as well as renderer
  capacity and the native 60-second watchdog. These are separate constraints.
- Stream of Consciousness, Substrate, Stratospheric, Pulse-code Modulation,
  A Viable System, Documentary Films, Agua Ravine, Lullaby and Townsend
  repeatedly allocate substantial rendered PCM. For example, Stratospheric
  repeated around 554 MiB rendered allocation warm, and A Viable System
  around 210 MiB. The repeated source-only preparations support evaluating
  equivalent rendered notes while preserving effect settings, original
  voice lengths and dynamic envelopes; evaluate each group against the
  cohort's actual requested keys, notes, format payloads and render operations.
  Native failure during a large preparation can be caused by capacity or
  lifecycle deadlines. Preserve the observed pressure and timeout distinction.
- Peace repeats approximately 73.2 MB allocation and four seconds of warm
  flute rendering despite source reuse. Remembering, Return to Form,
  Timbral Oscillations, Homage, Ritual, Skyline, Expand/Collapse, Oxalis 1,
  Bhairav, Apoapsis, Moment and Awash have actual nonzero repeated render
  costs. Trace their station-specific rendered keys and compared source/effect
  equivalence before accepting any prepared asset.
- Observable Streams and Little Bells demonstrate existing prepared groups.
  Observable Streams decodes roughly 192 MB selected prepared audio and
  retains repeated delivery despite no measured runtime render. Little
  Bells has long openings despite warm readiness often well below one
  second. Do not optimize their scheduled silence by trimming the authored
  pattern. No Refrain and At Sunrise also have prepared notes; preserve
  their exact coverage and attack/delay rules.

Historical August desktop measurements were scheduling-only: Moment
14.424 s cold and 15.386 s warm even with source reuse. The June Awash/Moment
work found roughly 11–18 s package activation and forcing AAC/MP3 did
not materially improve those pieces. See the
[earlier startup QA](../superpowers/qa/2026-08-14-atmosphere-startup-responsiveness.md) and
[June audio QA plan](../superpowers/plans/2026-06-19-atmosphere-performance-audio-qa.md).
The current exclusive #283 references instead observed first digital threshold
p95 of 12.786 s cold/14.947 s warm for Moment and 11.664/8.707 s for Awash.
Current median warm render work was 6.956 and 5.167 seconds respectively.
Moment's pinned fallback uses the same hum source for two different rendered
keys; establish exact musical equivalence before changing it. Awash's ocean
and guitar envelopes and varying offsets remain part of its music. Their
current owner artifact reviews were favorable in the four scoped excerpts
per station, separate from any historical sound or latency observations.

Use the existing render-plan, encoding and local staging workflows
(e.g. `lib/atmosphere/generative-fm-render-plan.js`,
`scripts/atmosphere-generative-render-plan.mjs`) with exact package version,
input sample hash, note coverage, effect settings and output checksum proof.
Evaluate Opus, AAC, MP3 and fallback WAV for approved supported outputs,
decoded fidelity, natural attacks, tail lengths, loops and compressed bytes.
Deduplicate only established identical assets or demonstrably equivalent
source and processing results. A prepared asset must preserve live
composition and the station's musical identity; metadata, compatibility and
rollback must be verified with existing downloaded packs. Publication to
media storage, provider writes and deployment require separate authorization.
No media or runtime change is part of #285.

## Comparative conditions, quiet passages and acceptance

Use the original proven application source and recorded Music journey as the
baseline. Each optimized candidate needs its own proven served build or APK
and matching exact station IDs; compare using the same capture configuration,
source media version, cache condition, workload and resource definitions.
Use accepted Play to first digital music threshold as the instrumented
measure alongside actual listening. Preserve readiness separately and capture
failures, left-censoring, attempt denominator, actual elapsed time and
independent score/timing evidence of an authored rest. Keep improvements
attributable to each shared runtime or station-local change. Relevant
behavioral and audio verification follows the existing testing matrix.

- Modern browser reference: Chromium 148.0.7778.96 on Linux x64 DAKS,
  Intel i5-14500/20 logical CPUs, approximately 32 GB RAM, 1440×900
  viewport. The original reference attempted 20 cold and 20 warm per
  station at configured 25 Mbps download/upload and 30 ms latency. Compare
  normal prewarm, intentionally unprepared fresh Play (held index released
  by Play), same-context warm and retained media-cache reopen separately.
  Screen 5 Mbps/75 ms and 1 Mbps/150 ms both normal and held-index as in
  the cohort. Record actual request/selected-byte counts, cache hits,
  CPU, sampled RSS, decoded/rendered bytes and readiness/onset. The
  short reference uses nominal five-second post-onset captures; bounded
  raw, cached, slow and long runs retain their own settings. Observe and
  retain any blocked or unsuccessful attempt.
- Host conditions: the original campaign includes guarded paired runs
  alongside other station holds, exclusive repeated comparators and ordinary
  shared DAKS work. A number of December 21 tests also overlapped the
  separately authorized storage archival and maintenance I/O whose heavy
  work ended at 09:31:24 UTC and final health checks at 09:33:15 UTC; the
  cohort receipts preserve exact run-specific work overlap. Compare an
  exclusive raw repeat against like conditions whenever host variability
  or a borderline outcome could otherwise obscure improvement. Preserve
  the earlier measurements and denominators.
- Native reference: API 36 Android 16 x86_64 synthetic AVD, WebView
  133.0.6943.137, configured 2 GiB (emulator runtime typically 2560 MiB)
  and separately admitted 4096 MiB comparisons where recorded. Connected
  configured profile uses 25 Mbps/40 ms; saved paths verify the downloaded
  Opus pack revision, restart for cold, airplane mode on, Wi-Fi/data off.
  Record replay prime and main actions, actual service document/session
  reuse, installed APK proof, renderer resource and UI/audio observations.
  The complete onset distributions, detailed native delivery counters
  and same-context reuse evidence remain missing where explicitly marked.
  Keep failed main journeys and incomplete PCM separate from a qualified
  complete onset, including a signal candidate during a failing journey.
- Sustained evidence uses actual output capture with original gain and
  verified raw archive, calibrated threshold/clip indexes and observed
  wall duration. The diagnostic known-sample calibration independently
  matched 5,289,327 consecutive active audio frames despite paired reported
  coordinate flags, supporting a capture-timestamp issue for the control.
  It does not establish that recorded station-specific flagged intervals
  are harmless. Analyze missing/overlapping boundaries, actual raw content,
  clipping, adjacent sample changes, signal/quiet regions, control state
  and source events; retain the candidate coordinates and exact audio.
  Recapture unobserved intervals with improved strict-continuity coverage
  and listen on suitable transducers without relying on source-level
  inference alone.

Some quiet intervals have plausible authored timing: Eno Machine's randomized
opening, Lemniscate's probabilistic entries, Little Bells' sparse chords,
aisatsana's phrase intervals, Awash's envelopes, Impact's reverse-piano
timing, Meditation's periodic exact-zero spans aligned with a delay,
and Stratospheric's sparse score and recurring sample/quiet spans. Eno Machine,
Lemniscate, Little Bells, Eyes Closed and other variable stations can have a
substantial post-readiness delay. Those target misses remain measurable and
their classification is open until exact note scheduling and audio agree.
Eyes Closed independently reproduced extremely late cold output and delayed
saved replay. Preserve the authored musical distribution even when a
delivery/preparation improvement shifts time to readiness. The repeated
Pinwheels silent tails with browser errors, Animalia's sustained zero
output and Spring Again's raw silent warm replay receive defect priority.
No ordinary quiet window is accepted solely by inference, and the remaining
indexed excerpts and native output still require reviewer disposition.

### Selected 90-minute concurrent-feature acceptance

The manifest records the selected demanding stations and a per-station
selection reason. Run the actual player after the necessary correction
so the failure does not consume the entire measurement window without music.
Selection covers all five station-specific confirmed web failure cases
(Animalia, Pinwheels, Above the Rain, Spring Again, Pulse-code Modulation),
Stream's fidelity concern, Stratospheric's persistent memory deaths,
Soundtrack, Western Medicine, Substrate, A Viable System, Agua Ravine,
Documentary Films, Moment, Timbral Oscillations, Eyes Closed, Lullaby,
Peace and Observable Streams. This includes severe preparation, lifecycle
failure, stochastic onset, native memory and an already prepared high-decode
path. These 19 selections retain the original 30-minute evidence as their
before reference. Use the existing workload harness with active animated
Clock, actual visualizer signal, selected and audibly mixed Atmosphere
layers, and station identity/readback. Verify the mixer layer and switching
controls actually exercise the intended workload throughout rather than
assuming feature presence. Collect sustained output, browser/native resources,
continuity and original-gain flagged and representative clips, exercise
handoff and cancellation separately, and obtain human listening on supported
physical output routes. An exclusive station-only hold is a distinct
comparison condition. All catalog stations still require individual
30-minute post-change/acceptance coverage as appropriate, including unchanged
lower-ranked controls.

### Compatibility and remaining decisions

Drone's web-only status is a confirmed existing catalog limitation. The
synthetic native `no-store` behavior and documented default/4 GiB guest
failures establish specific test-path limitations and meaningful engineering
pressure evidence. They do not establish a device-wide cutoff, minimum RAM
or unsupported contemporary hardware. The earlier owner session on installed
Galaxy S22 Ultra (Android 16, WebView 159) heard Little Bells and Moment
without issues through an earlier Stage 1 preview. The fixture APK source
and earlier physical preview are distinct; current physical startup and
sound on a supported Android release remain pending. No accepted current
Moto X Pure Edition, Galaxy Note 8, S24 Ultra, iPhone Safari or other
physical browser/device profile is established by the initial cohort
engineering campaign. Existing Clock-only exceptions do not resolve music
compatibility. Actual older/newer devices, supported browser formats,
Bluetooth/headphone/speaker and background/audio-focus/interruption/route
behavior, and complete native PCM attachment and same-context replay must
be verified under #299. Retain per-platform failed outcomes and record
customer-facing compatibility guidance only after reproducible evidence and
owner review.

#285 records the full engineering baseline, prioritized evidence, exact
manifest and comparative acceptance conditions. Complete focused
before/after source reviews and candidate fidelity verification in each
dependent ticket. No release acceptance, media publication or production
deployment is established by these measurements.
