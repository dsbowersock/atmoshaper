# Web Music sample delivery and caching (#286)

## Measurement scope and source identities

The [approved music performance plan](../superpowers/plans/2026-12-20-music-station-performance.md),
[ADR 0007](../decisions/0007-music-station-preparation-and-handoff.md), and
[frozen #285 assessment](2026-12-22-music-performance-285-catalog.md) provide the
catalog baseline and the acceptance targets. Its completed review and aggregate
CI receipt is retained on integration commit `fc3d05e5`. The frozen ranking
manifest SHA-256 is
`e0fa274ee375e50c25b405c4a0c2d3be7707703feeee129fbfdbea71bec7f557`.
The four representatives cover
synthetic Drone (incidental page traffic control), aisatsana (fast prepared
piano), Observable Streams (large prepared decoded working set), and Moment
(repeated expensive instrument rendering). Observable Streams and Otherness
also exercise source retention across repeated station changes.

The immutable application baseline is
`28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, served build
`B3hlpYW4BLc82tPPTT1b7`. Its original distributions retain 20 cold and 20 warm
attempts per representative. On December 22, a new clean guarded runner
`e2f3732c` matched one cold, one same-context warm, and one media-cached
attempt per representative against that immutable preview. The runner read
byte-identical copies of the original BUILD_ID and source proof and
independently verified the served build before PCM writes. All 12 reached
digital signal and seven met strict short capture. The clean initial #286
candidate `1d50da976ec060ed5758b33062140ba306061a77` served build
`hE5HsOwRj3gsmnrkvWcQm`. It completed three fresh, three same-context warm and
three cached-media attempts for every representative (36/36 signal, 28 strict),
17 normal or deliberately held-index connection screens (17/17 signal, ten
strict), and an eight-transition same-context switch exercise.

The final reviewed candidate is
`595ca88ca44bab1d4a9a356abf9a6c59c4213214`, served build
`bISnTYxbqaLCynNMngR7e`, built at 10:24:07 UTC from an independently
clean detached checkout. The previous candidate build is retained
separately. The final runner records the browser-reported connection
effective type, downlink estimate, data-saver preference and device memory at
each Play boundary. The final reference campaign began at 10:25:58 UTC and completed 24 of
24 digital candidates, 23 with strict capture. The final connection
campaign began at 10:32:31 UTC and completed all 12 digital candidates,
seven strict, and released all four held sample-index responses.
The final switch began at 10:40:16 UTC. The exclusive quiet handoff
was at 10:41:35 UTC. All seven asset-backed cold reference observations
reported 4g, 10 Mbps, data saver false and 32 GiB device memory,
completed 12 selected compressed warmups, and had 12 selected
cache-hit rows. Final receipt readback found zero probe/browser errors,
zero clipped samples and zero abrupt-change candidates across these
three campaigns. One reference receipt was left-censored. Reference
and network snapshots preserved 142,965,760 and 133,969,920 bytes,
respectively, with 1,280 and 1,152 paired missing/overlapping frame
coordinates. The final measured application/harness paths are
unchanged after merging integration tip `5c4bd3a5` into the feature
branch.

All new captures use desktop Chromium 148.0.7778.96 at 1440 × 900 on DAKS.
Connection profiles use CDP 25/5/1 Mbps at 30/75/150 ms latency, respectively.
Reference observations hold five seconds after detected output and the
connection screens hold eight. The paired before controls and both candidate
campaigns use the exclusive reference lock after other benchmark work became
quiet. Ordinary resident processes remained. The original full distributions
include the host-load context recorded in their cohort reports. Drone's
cached-page condition exercises app/runtime restart without an instrument-media
cache.

The raw receipt outcome counts a digital threshold candidate from the actual
WebAudio output branch. Strict capture also requires the requested interval's
frame coverage. Annotated incomplete records retain their actual signal and
readiness measurements. Human listening and physical acceptance are tracked
below. Conditional original p50/p95 values describe the observed populations.
New bounded observations use median and observed range. Certified target
percentile assessment remains pending.

## Measured implementation

- Hosted sources coalesce by literal URL and audio context. The pinned
  `@generative-music/web-provider` 3.0.0 uses fail-fast `Promise.all` for
  cache and decode work. The wrapper admits one group of at most 12 individual
  URL operations, delegates each operation to the vendor, and waits for all
  admitted operations to settle. Subsequent groups retire failed or obsolete
  consumers synchronously. Shared live consumers of other valid URLs retain
  their own results. The existing vendor `has` and `save` behavior, browser
  encoded cache entries, and format order Opus/AAC/MP3/WAV remain the
  compatibility interfaces.
- Graph leases keep active source references alive through deactivation,
  including a fade, and release references at terminal cleanup. The retained
  decoded-source budget is 256 MiB per context, or 96 MiB for a browser
  reporting at most 4 GiB device memory, with a 512-entry idle limit. Measured
  cold source working sets of 120.4, 192.0 and 149.2 MB support a desktop budget
  capable of retaining one of the representative stations. Required active
  leases may exceed the budget. Eviction releases cache references to unused
  sources. Decoded source bytes are estimated as frame length × channel count
  × four bytes. Generator effect renders, graph allocations, and renderer RSS
  are separate measurements.
- Non-URL generator keys remain private to their graph. Pinned 5.2.0 package
  code review identified in-place buffer reversal in Awash's prepared ocean
  drum and Western Medicine's prepared guitar harmonics, marimba, harp and
  piano. Lullaby's explosion source also receives a package-specific buffer
  property. Those exact source collections remain graph-owned. The other
  inspected reversal paths clone or slice their source before mutation.
  Release removes graph-private records even when another source from the
  same cancelled request is finishing. Cross-URL byte identity remains
  unproven, so the shared key uses the literal hosted URL.
- Eight idle starters now prepare metadata/modules sequentially. Metadata
  is immediately available on focus and after centering. Compressed warmup
  follows a 650 ms centered dwell on a reported connection above 5 Mbps, or
  direct no-button mouse/pen hover with a 250 ms payload dwell. It selects the
  first 12 unique compressed URLs, with two active fetches and a 2 MiB limit
  per response (24 MiB theoretical selection maximum). Data saving or a
  reported connection at or below 5 Mbps excludes optional payload admission.
  A missing connection API permits direct pointer hover. Pointer departure
  cancels its own interest, station or category changes retire obsolete
  interests, and Play cancels pending optional work. The provider retains
  independent still-current consumers. WAV payloads stay on the intentional
  playback path.
- Startup timing, actual dispatch/settlement and post-release cache events are
  recorded alongside real digital output and CDP network/resource samples.
  Successful source captures preserve the selected format and existing
  live generative package execution.

## Reference and constrained-path comparisons

The initial removal of unrelated idle payload work substantially reduced
incidental page transfer across the catalog representatives. Drone fell from
80 media rows and 12.22 MiB to ten rows and 0.14 MiB at the reference link,
with first threshold near 0.16 s. The original mixed-load baseline and the
new quiet matched runs produced consistent cold Drone transfers. The
matched aisatsana cold baseline reached a peak of 18 simultaneously outstanding
*completed* sample network requests across preparation. The candidate's first
aisatsana cold observation peaked at 12, also the reference campaign maximum. This CDP estimate uses recorded request start
and finish times. It excludes rows lacking a finish time, and the vendor
admission counter independently bounds the candidate's logical URLs.

On the initial candidate, aisatsana reliably reached first threshold in
2.712–2.745 s at the fast link compared with 1.594 s in the quiet control.
This reflects the loss of fully warmed sample payloads before deliberate Play.
The additional centered dwell refinement addresses that measured trade-off.
The initial variant's 5 and 1 Mbps normal starts improved across all three
asset-backed representatives. Moment's 1 Mbps first threshold fell from
133.126 s to 51.551 s and its held-index 1 Mbps observation from 134.922 s
to 51.479 s. Moment still allocates and renders costly instrument effects on
warm replay. The later ranked station work owns those package-specific costs.

The final refinement restored the sampled fast-link cold target for aisatsana.
All three final cold threshold candidates were strictly captured and observed
at 1.858–1.905 s (median 1.875 s), compared with the initial median of
2.723 s and original median of 1.764 s. Readiness fell from an initial
1.528 s median to 0.693 s. The three final cold runs completed the 12-URL
selected prewarm within the faster reported connection. Observable Streams'
final cold median was 3.425 s versus 4.323 s initially, 3.699 s in the
original distribution and 3.981 s in the quiet matched control. Its three
cold readings ranged from 3.228 to 3.521 s. Moment's final single cold
reading was 10.968 s versus the initial median of 11.544 s and matched
11.934 s. Drone's final cold observation remained 0.172 s with ten page
media rows and approximately 147 KB transferred. The initial reduction
in unrelated page traffic was retained. The final aisatsana first cold
run had 35 selected CDP rows, 23 unique hosted source URLs, 12 selected
cache-hit rows, zero failed sample rows and approximately 3.795 MB page
media transfer. This compares with 46 selected rows and approximately
12.8 MB page media in the quiet control.

The final 25 Mbps browser reported 4g and a 10 Mbps downlink estimate.
At configured 5 Mbps, aisatsana reported 4.5 Mbps and completed no
optional prewarm. Observable Streams reported 5.1 Mbps and had nine
selected cache-hit rows after partial optional preparation. Moment
reported 5.05 Mbps and completed 12 selected warmup URLs. Their measured
final thresholds were 7.721, 9.085 and 15.358 s, respectively, compared
with original normal 5 Mbps values of 9.841, 18.422 and 33.235 s.
The policy uses the browser estimate. These three configured 5 Mbps
profiles returned different browser-reported downlink estimates. Deterministic
fixtures separately verify the exact reported 5 Mbps and data-saving
conditions.

At configured 1 Mbps, reported downlink was 0.85 Mbps for aisatsana
and Moment, 1 Mbps for Observable Streams and 0.95 Mbps for Drone.
All reported effective type 4g. No asset-backed station admitted
optional compressed warmup. Their candidate times were 32.083,
55.668, 51.567 and 0.164 s respectively. The original corresponding
normal results were 49.212, 88.520, 133.126 and 0.172 s. Deliberately
held-index final 25 Mbps aisatsana, Observable Streams and Moment
reached threshold in 2.810, 4.137 and 11.756 s. The final held-index
1 Mbps aisatsana candidate reached threshold in 32.177 s. Additional
held-index 5/1 Mbps asset cases were retained from the initial candidate.
The final normal-5 Drone reported 5 Mbps and uses no sample sources.
Completed selected-sample concurrency peaked at 12 on both final
candidate reference and connection campaigns. The completed-sample URL classification in
the CDP screen gave zero for Observable Streams. Its independent
provider counters establish the logical admission count. Provider dispatch/settlement telemetry independently
counts 30 URL admissions, at most 12 per group. Low-level threshold-only
observations are enumerated below.

The tables identify both candidate variants. Time cells are seconds. Media
cells give observed page media request rows and CDP transfer MiB,
including carrier/artwork/index requests. CDN payload subtotal and actual
provider-dispatch records remain in the per-attempt evidence. Aborted and
unfinished requests can lack transfer counters. CPU/RSS cells give sampled
browser-process CPU seconds and peak sampled RSS MiB. RSS can count shared
pages more than once. Decode work cells give calls, allocated MiB, summed
decode elapsed seconds and summed offline-render elapsed seconds. Cumulative
decode/render work can overlap in wall time.

| Station | Condition | Original p50/p95 signal s | Quiet before signal/ready s | Initial signal median (range) / ready s | Final signal median (range) / ready s | Initial / final candidates |
| --- | --- | --- | --- | --- | --- | --- |
| Drone | cold | 0.168/0.175 | 0.160 / 0.204 | 0.163 (0.163–0.166) / 0.155 | 0.172 / 0.154 | 3/3 (2 strict) / 1/1 (1 strict) |
| Drone | warm | 0.148/0.153 | 0.150 / 0.067 | 0.142 (0.141–0.148) / 0.076 | 0.142 / 0.074 | 3/3 (2 strict) / 1/1 (1 strict) |
| Drone | media-cached | 0.221/0.221 | 0.237 / 0.162 | 0.206 (0.197–0.210) / 0.111 | 0.197 / 0.110 | 3/3 (2 strict) / 1/1 (1 strict) |
| aisatsana | cold | 1.764/2.418 | 1.594 / 0.449 | 2.723 (2.712–2.745) / 1.528 | 1.875 (1.858–1.905) / 0.693 | 3/3 (3 strict) / 3/3 (3 strict) |
| aisatsana | warm | 1.217/10.577 | 1.231 / 0.081 | 1.227 (1.208–10.590) / 0.083 | 1.217 (1.207–1.217) / 0.073 | 3/3 (3 strict) / 3/3 (3 strict) |
| aisatsana | media-cached | 1.636/1.636 | 1.543 / 0.346 | 1.543 (1.487–1.549) / 0.363 | 1.520 (1.516–1.564) / 0.349 | 3/3 (3 strict) / 3/3 (3 strict) |
| Observable Streams | cold | 3.699/5.046 | 3.981 / 2.547 | 4.323 (3.976–4.358) / 2.670 | 3.425 (3.228–3.521) / 1.918 | 3/3 (2 strict) / 3/3 (3 strict) |
| Observable Streams | warm | 1.765/2.306 | 1.527 / 0.073 | 1.757 (1.342–1.771) / 0.080 | 1.334 (1.333–1.781) / 0.079 | 3/3 (2 strict) / 3/3 (2 strict) |
| Observable Streams | media-cached | 2.516/2.516 | 2.323 / 0.626 | 2.177 (2.128–2.333) / 0.636 | 2.369 (1.927–2.401) / 0.642 | 3/3 (1 strict) / 3/3 (3 strict) |
| Moment | cold | 12.675/12.786 | 11.934 / 11.547 | 11.544 (11.498–11.587) / 11.352 | 10.968 / 10.696 | 3/3 (3 strict) / 1/1 (1 strict) |
| Moment | warm | 9.284/14.947 | 9.897 / 9.288 | 9.296 (9.263–9.391) / 8.952 | 9.084 / 8.897 | 3/3 (2 strict) / 1/1 (1 strict) |
| Moment | media-cached | 9.981/9.981 | 10.174 / 9.794 | 9.870 (9.765–10.044) / 9.661 | 9.766 / 9.436 | 3/3 (3 strict) / 1/1 (1 strict) |

| Station | Condition | Matched / initial / final media rows and MiB | Matched / initial / final decode calls, MiB, decode s, render s | Matched / initial / final CPU s and peak RSS MiB |
| --- | --- | --- | --- | --- |
| Drone | cold | 80 / 12.22 → 10 / 0.14 → 10 / 0.14 | 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 | 23.95 / 888 → 22.64 / 847 → 21.40 / 844 |
| Drone | warm | 1 / 0.00 → 1 / 0.00 → 1 / 0.00 | 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 | 13.07 / 897 → 13.13 / 853 → 10.43 / 829 |
| Drone | media-cached | 80 / 0.00 → 2 / 0.00 → 2 / 0.00 | 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 | 17.41 / 1300 → 16.64 / 1210 → 16.87 / 1178 |
| aisatsana | cold | 103 / 12.20 → 35 / 3.51 → 45 / 3.62 | 24 / 114.86 / 2.32 / 0.00 → 24 / 114.86 / 1.47 / 0.00 → 24 / 114.86 / 2.12 / 0.00 | 31.04 / 1058 → 30.15 / 1012 → 27.50 / 1002 |
| aisatsana | warm | 1 / 0.00 → 1 / 0.00 → 1 / 0.00 | 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 | 11.82 / 1031 → 15.02 / 1005 → 13.89 / 1004 |
| aisatsana | media-cached | 80 / 0.00 → 12 / 0.00 → 22 / 0.00 | 24 / 114.86 / 2.25 / 0.00 → 24 / 114.86 / 2.46 / 0.00 → 24 / 114.86 / 2.16 / 0.00 | 29.16 / 1395 → 26.90 / 1487 → 27.76 / 1490 |
| Observable Streams | cold | 110 / 13.19 → 42 / 6.08 → 52 / 6.19 | 31 / 183.13 / 3.94 / 0.00 → 31 / 183.13 / 2.99 / 0.00 → 31 / 183.13 / 3.98 / 0.00 | 34.69 / 1141 → 37.07 / 1115 → 32.65 / 1117 |
| Observable Streams | warm | 1 / 0.00 → 1 / 0.00 → 1 / 0.00 | 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 → 0 / 0.00 / 0.00 / 0.00 | 13.37 / 1103 → 13.92 / 1094 → 13.94 / 1092 |
| Observable Streams | media-cached | 80 / 0.00 → 12 / 0.00 → 22 / 0.00 | 31 / 183.13 / 4.08 / 0.00 → 31 / 183.13 / 3.94 / 0.00 → 31 / 183.13 / 4.08 / 0.00 | 34.65 / 1708 → 32.80 / 1634 → 31.67 / 1674 |
| Moment | cold | 134 / 17.62 → 37 / 4.82 → 47 / 4.94 | 24 / 142.32 / 2.24 / 6.94 → 24 / 142.32 / 1.76 / 7.05 → 24 / 142.32 / 2.43 / 6.97 | 53.79 / 3112 → 53.37 / 2989 → 49.85 / 3049 |
| Moment | warm | 1 / 0.00 → 1 / 0.00 → 1 / 0.00 | 0 / 0.00 / 0.00 / 6.94 → 0 / 0.00 / 0.00 / 6.99 → 0 / 0.00 / 0.00 / 6.96 | 38.88 / 3117 → 34.79 / 3067 → 32.10 / 3078 |
| Moment | media-cached | 117 / 0.00 → 14 / 0.00 → 24 / 0.00 | 24 / 142.32 / 2.44 / 7.24 → 24 / 142.32 / 2.19 / 6.97 → 24 / 142.32 / 2.20 / 6.89 | 53.12 / 3283 → 50.02 / 3274 → 50.16 / 3413 |

| Station | Condition | Original / initial / final signal s | Original / initial / final readiness s | Original / initial / final media rows and MiB | Original / initial / final CPU s and peak RSS MiB | Initial / final strict |
| --- | --- | --- | --- | --- | --- | --- |
| Drone | normal-5 | 0.161 → 0.166 → 0.167 | 0.758 → 0.231 → 0.226 | 37 / 4.39 → 10 / 0.14 → 10 / 0.14 | 26.11 / 889 → 27.23 / 832 → 28.28 / 840 | 1/1 (0 strict) / 1/1 (1 strict) |
| Drone | normal-1 | 0.172 → 0.160 → 0.164 | 3.281 → 0.727 → 0.742 | 19 / 0.04 → 10 / 0.14 → 10 / 0.14 | 30.98 / 862 → 35.23 / 850 → 36.95 / 846 | 1/1 (0 strict) / 1/1 (1 strict) |
| aisatsana | normal-5 | 9.841 → 7.616 → 7.721 | 8.616 → 6.489 → 6.524 | 103 / 12.20 → 35 / 3.62 → 33 / 3.62 | 50.79 / 1031 → 47.01 / 999 → 48.69 / 993 | 1/1 (1 strict) / 1/1 (0 strict) |
| aisatsana | normal-1 | 49.212 → 32.156 → 32.083 | 48.054 → 31.017 → 30.948 | 77 / 7.06 → 33 / 3.62 → 33 / 3.62 | 118.84 / 1011 → 85.00 / 969 → 88.36 / 1020 | 1/1 (0 strict) / 1/1 (0 strict) |
| aisatsana | held-25 | 6.402 → 2.853 → 2.810 | 5.240 → 1.639 → 1.617 | 103 / 15.70 → 26 / 3.61 → 26 / 3.61 | 39.58 / 1040 → 32.65 / 1016 → 31.13 / 998 | 1/1 (1 strict) / 1/1 (1 strict) |
| aisatsana | held-5 | 14.324 → 7.708 → — | 13.149 → 6.536 → — | 87 / 13.38 → 26 / 3.61 → — | 53.79 / 1021 → 39.80 / 976 → — | 1/1 (1 strict) / — |
| aisatsana | held-1 | 61.187 → 32.234 → 32.177 | 60.005 → 31.024 → 31.034 | 60 / 7.49 → 26 / 3.61 → 26 / 3.61 | 135.98 / 1078 → 82.41 / 965 → 87.94 / 1024 | 1/1 (1 strict) / 1/1 (1 strict) |
| Observable Streams | normal-5 | 18.422 → 14.371 → 9.085 | 17.101 → 11.118 → 7.644 | 110 / 13.19 → 40 / 6.19 → 51 / 5.83 | 69.67 / 1144 → 53.39 / 1062 → 49.31 / 1070 | 1/1 (1 strict) / 1/1 (0 strict) |
| Observable Streams | normal-1 | 88.520 → 54.704 → 55.668 | 87.214 → 52.975 → 52.928 | 94 / 11.45 → 40 / 6.19 → 40 / 6.19 | 184.94 / 1153 → 126.54 / 1056 → 127.56 / 1051 | 1/1 (0 strict) / 1/1 (1 strict) |
| Observable Streams | held-25 | 5.784 → 4.162 → 4.137 | 4.480 → 2.714 → 2.728 | 110 / 18.27 → 33 / 6.19 → 33 / 6.19 | 41.71 / 1104 → 30.53 / 1042 → 33.25 / 1082 | 1/1 (1 strict) / 1/1 (1 strict) |
| Observable Streams | held-5 | 25.765 → 15.355 → — | 21.839 → 11.175 → — | 110 / 18.27 → 33 / 6.19 → — | 78.56 / 1123 → 55.74 / 1063 → — | 1/1 (0 strict) / — |
| Observable Streams | held-1 | 105.419 → 54.328 → — | 103.763 → 53.029 → — | 76 / 13.07 → 33 / 6.19 → — | 205.79 / 1077 → 123.09 / 1037 → — | 1/1 (1 strict) / — |
| Moment | normal-5 | 33.235 → 17.935 → 15.358 | 32.888 → 17.752 → 15.168 | 134 / 17.02 → 37 / 4.94 → 47 / 4.94 | 94.84 / 3022 → 68.17 / 3047 → 69.45 / 3015 | 1/1 (1 strict) / 1/1 (0 strict) |
| Moment | normal-1 | 133.126 → 51.551 → 51.567 | 132.811 → 51.248 → 51.377 | 133 / 17.02 → 35 / 4.94 → 35 / 4.94 | 252.14 / 2990 → 131.58 / 2977 → 133.48 / 3000 | 1/1 (0 strict) / 1/1 (0 strict) |
| Moment | held-25 | 12.090 → 11.570 → 11.756 | 11.873 → 11.203 → 11.421 | 105 / 17.02 → 27 / 4.93 → 27 / 4.93 | 51.15 / 3015 → 48.65 / 3023 → 49.66 / 2994 | 1/1 (0 strict) / 1/1 (1 strict) |
| Moment | held-5 | 33.988 → 18.154 → — | 33.806 → 17.932 → — | 105 / 17.02 → 29 / 4.93 → — | 86.59 / 3040 → 64.24 / 2972 → — | 1/1 (1 strict) / — |
| Moment | held-1 | 134.922 → 51.479 → — | 134.714 → 51.129 → — | 104 / 17.02 → 27 / 4.93 → — | 259.94 / 2991 → 125.36 / 2987 → — | 1/1 (1 strict) / — |

## Source retention and repeated switches

The final reference results report 546 unique URL demands, with 364
actual dispatches and 182 decoded-cache hits across 34 admitted groups.
The final network results report 251 demands and actual dispatches
across 23 groups. Repeated-switch results report 182 demands, 93
actual dispatches and 89 cache hits across 11 groups. Each total
sums terminal per-request statistics. The observed maximum group
size is 12. Coalesced, cancelled and obsolete URL counters were zero
in these successfully completed workloads. Targeted concurrent
provider tests independently demonstrate a shared URL dispatch,
retirement of queued obsolete chunks while a live consumer succeeds,
and fail-fast vendor work remaining within the admission bound.
The browser fixtures exercise cancellation in actual runtime
preparation. Coalescing savings on successful serial playback
are therefore unmeasured.

Every measured first-variant warm replay of the three asset-backed stations
reused its source working set with zero vendor URL dispatches and zero
source decoder calls. Cold and cached-media runtimes each admitted the
same source count. A cached-media page still requires a fresh context decode.

| Station | Cold URL groups / admitted URLs | Warm memory hits / admitted URLs | Decoded source bytes on activation |
| --- | --- | --- | --- |
| aisatsana | 2 / 23 | 23 / 0 | 120,436,768 |
| Observable Streams | 3 / 30 | 30 / 0 | 192,029,744 |
| Moment | 2 / 23 | 23 / 0 | 149,231,088 |

The first candidate exercised eight actual alternating Observable Streams
and Otherness selections. Every recorded new title reached playing before
the harness waited three seconds and began the next transition. Their combined
source leases reached 342,172,720 bytes in the same audio context, exceeding
the 268,435,456-byte idle limit while both graphs held references. Every
release checkpoint returned to at most 266,677,336 retained bytes. Subsequent
Observable starts reused 20 of 30 source URLs, and Otherness reused three of
eight after its first visit. The final Stop released all leases, retained
259,990,576 bytes in 33 cache entries, and recorded 60 cumulative evictions.
Peak sampled browser RSS was 1,465,331,712 bytes. The recorder preserved
16,844,800 snapshot bytes exactly with zero probe errors. Its 1,152 paired
missing/overlapping frame coordinates and the existing handoff gaps remain
open audio-continuity evidence.

The final candidate repeated all eight observed transitions with the
same playing and new-title checks. The leased peak, release-bound
high-water mark, revisits, eviction count and terminal cache values
matched the initial candidate exactly. The final warm observations
likewise recorded all source hits, zero vendor dispatches and zero
source decode calls. The terminal Stop left zero source leases.
The final switch preserved 16,629,760 PCM snapshot bytes exactly,
with 2,048 paired missing/overlapping frames. Sampled peak browser
RSS was 1,469,874,176 bytes, sampled CPU 97.54 s, and terminal sampled
JS heap 27,321,780 bytes. Initial switch sampled CPU was 96.8 s.
The final initial switch capture is strict. Audio handoff and
through-transition continuity remain acceptance work under #288.

## Source verification and listening

The source-bound disk checkout uses a private dependency clone from the
pinned baseline lock. The initial candidate production Browser QA build,
full TypeScript check, and six focused browser fixtures passed (one
project-gated case skipped). The fixtures cover held real decoder payloads,
held sample-index Stop, cancellation during provider decode, piece activation,
scheduling, and Previous/Next playback ownership. Focused source and provider
tests, including the pointer-dwell and private-release correction tests,
passed on the final branch. The initial independent code review identified and
rechecked fail-fast vendor capacity, failed consumer lifetime, obsolete mixer
preparation and stale controller abort identity. The final refinement review
checked centered dwell, release of private records, and pointer withdrawal.
Review records are retained by the integration coordinator.

The final exact build and full TypeScript check passed. The repository
`test:generative-media-delivery`, `test:music-performance`, and runtime
controller tests passed with 95, 27 and 14 cases respectively. All ten final
desktop Chromium fixtures passed, including real synthetic decoder startup
after fast centered dwell, metadata-only behavior at 5 Mbps and data saving,
quick mouse departure, touch contact, sustained pointer hover and
ownership/cancellation cases. The additional mobile Chromium mixer activation
fixture passed. The bounded source reviews cover the implementation and
correction ranges ending at `54b85f88`, `e2f3732c`, `1d50da97`,
`ab0ebe4a`, and `a427a819`. Reviewed `595ca88c` adds only reported-browser
resource evidence to the measurement runner.
The final listening index contains eight original-gain, 5.5-second
PCM16 excerpts (before/final for Drone, aisatsana, Observable Streams
and Moment). The before clips use cold run 01 for all four. The final
clips use cold run 01 except aisatsana run 02 and Observable Streams
run 03. Each selected receipt has strict short capture, and the final
Observable selection has original-gain clip peak 0.04992. An earlier
selection using final Observable run 01 had peak approximately 0.00032
and remains separately indexed. The owner has deferred listening and
these eight excerpts are pending disposition. The evidence retains
the original gain. The digital threshold and a peak screen of 0.005
leave musical audibility unresolved.

The low-level candidate screen included 16 actual Observable Streams
receipts across the matched before, both candidates and switch
profiles. The requested hold can be quiet even when a later receipt
window contains stronger musical output. The exact paths, frame
offsets, peaks and capture states are in the hashed JSON; the entries
below use shortened receipt paths. All 16 have zero nonfinite samples.

| Campaign / receipt | Requested hold peak | Receipt peak | Capture outcome |
| --- | ---: | ---: | --- |
| `before/quiet-control/observable-streams-probe-01-cached.json` | 0.0005020 | 0.0005570 | capture-incomplete |
| `before/quiet-control/observable-streams-probe-01-warm.json` | 0.0003801 | 0.0006416 | capture-incomplete |
| `after/reference/observable-streams-probe-01-cached.json` | 0.0005465 | 0.0153444 | capture-incomplete |
| `after/reference/observable-streams-probe-01-cold.json` | 0.0005575 | 0.0006810 | capture-incomplete |
| `after/reference/observable-streams-probe-01-warm.json` | 0.0003585 | 0.0003585 | completed |
| `after/reference/observable-streams-probe-02-cached.json` | 0.0003874 | 0.0190844 | capture-incomplete |
| `after/reference/observable-streams-probe-02-warm.json` | 0.0004052 | 0.0232788 | capture-incomplete |
| `network/held-25/observable-streams-probe-01-cold.json` | 0.0006839 | 0.0257276 | completed |
| `switches/with-otherness/observable-streams-probe-01-cold.json` | 0.0003241 | 0.0622468 | completed |
| `final-reference/reference/observable-streams-probe-01-cold.json` | 0.0003250 | 0.0534725 | completed |
| `final-reference/reference/observable-streams-probe-01-warm.json` | 0.0004682 | 0.0393442 | capture-incomplete |
| `final-reference/reference/observable-streams-probe-02-cached.json` | 0.0003265 | 0.0005182 | completed |
| `final-reference/reference/observable-streams-probe-02-cold.json` | 0.0003375 | 0.0251005 | completed |
| `final-reference/reference/observable-streams-probe-03-cached.json` | 0.0003239 | 0.0003976 | completed |
| `final-reference/reference/observable-streams-probe-03-warm.json` | 0.0004546 | 0.0022943 | completed |
| `final-switches/with-otherness/observable-streams-probe-01-cold.json` | 0.0005129 | 0.0640310 | completed |

Shared sample-delivery engineering and the bounded measurements are
complete. Owner listening, station-specific target certification,
long-duration 30/90-minute stress, physical output acceptance and
transition continuity remain open in the integrated plan. The larger
Moment render cost remains a later ranked station optimization.

## Post-measurement review corrections

CodeRabbit review 6459069047 identified two sample-delivery correctness
findings after the measured candidate. The provider now accounts for each
admitted vendor URL independently within the global 12-URL cap. A settled
URL frees its slot even if an obsolete sibling remains in vendor work.
Queued records retain the live-consumer and coalescing checks. Dispatch
groups now describe the URLs admitted in each refill, so their counts
need not match the group counts from the earlier measurements. Center
dwell scheduling also reports whether it armed a timer. A later notification
for the same center can retry after a constrained connection declined the
first schedule. Bandwidth changes alone do not start new warmup work.

The added controlled decoder regression holds the original 12 URL operations,
retires their caller with its exact abort reason, then releases eleven. It
verifies the next station can complete while the remaining obsolete URL is
held, and records a peak of twelve physical requests. The added timer
regression verifies a declined 5 Mbps schedule stays idle even after
bandwidth increases, then accepts a fresh same-center notification and
waits the full 650 ms dwell. The focused media-delivery suite and targeted
JavaScript type checks passed. The before and candidate performance figures
above retain their original exact build and source identities; these review
corrections have focused correctness evidence and await integrated
performance acceptance.

## Evidence

Evidence resides in `test-results/music-performance-275/286/` alongside the
immutable original cohort and ranking receipts. The first variant and the quiet
matched controls remain independently indexed. Readback checked all profile
proofs, receipt source identities, and raw snapshot lengths.

- `initial-campaign.sha256` SHA-256
  `23d54189f8cbf23743e87d4e441dbd31000f164ccaf443a7aae5c6f7128cecec`.
- `initial-readback.json` SHA-256
  `597fccbb605bcc53ed6b0ebc22219cab5bac85ed41950aa2dbc0b6d983366774`.
- `final-campaign.sha256` SHA-256
  `b5762bf05508baa71b6501f1a813f0762464bafcd83455cf1077c0ee0ef0ff21`.
- `final-readback.json` SHA-256
  `483713990c02f783064071abc7e7fd4f0b876cd5f9b9f677920648d0255bd263`.
- `low-level-candidates.json` SHA-256
  `e72809d697754f9d692d16d798e260ee60c4f0968fa4f2b45eedd3159dc57473`.
- `listening-final/index.json` SHA-256
  `0f637555192bab661cd034b18ecdbd4098cbddfbccea05287c1e457b09b0e894`.
- `listening-final/before-index.json` SHA-256
  `ccf6e90e78edd9136421f4924e8084c10bc0e279b47e1eb49a784f8015c716cc`.
- `listening-final/final-index.json` SHA-256
  `6f2b4c816ba078fc5f130a5f4fefd05ac80ff0af90b52665b9295fdbd8a92c97`.
- `listening-final-threshold-selection/index.json` SHA-256
  `58965b85981a08ca0e99b46968e666b29332fffebd4a4358457b0175c7d9b171`.

The measurement build, private dependency clone and preview are local
development artifacts. The separately authorized media publication and
deployment gates remain tracked by the approved project plan.

## Owner listening update

The owner reviewed eight original-gain 5.5-second before/after excerpts
from the threshold-selection set on the Dell laptop 25 speakers. Drone,
aisatsana and Moment had no reported audible problems. The updated
Observable Streams run01 excerpt was inaudible. The exact owner and clip
receipt `test-results/music-performance-275/286/owner-2026-12-22-final-preparation-comparisons.json`
SHA-256 `e9f029edad15b1b9717283375b64b9a391ed38fba61ee8ba5486373a2b3ae70c`
records the scope of that listening. A separate updated run03 captured
stronger output (original-gain 5.5-second peak approximately 0.04992).
On December 26 the owner heard instruments only in roughly the last half
second on the Dell laptop 25 built-in speakers and could not judge quality.
The exact stereo WAV (242,550 frames at 44,100 Hz) had half-second RMS levels
of −93.8 to −81.5 dBFS over the first five seconds and −42.0 dBFS in the last
half second, consistent with that report. The WAV and source index hashes
match `286/owner-2026-12-26-observable-after-03.json` (SHA-256
`4207c8015280b40834910b3dbac98c5763f79b1d34c108192b9c1375577cf579`).
Quality remains unresolved.

In the exact before cold01, after cold01 and after cold03 receipts, the media URL set and encoded/decoded byte and
channel count multisets match; each has 31 decode records totaling
192,029,752 bytes including the capability probe. The authored score has a
quiet cor anglais branch, variable first piano-note timing and a later
violin part. The actual run01 threshold and excerpt do not determine
which musical instrument was audible. Observable Streams requires the
#296 controlled same-seed, role-level actual audition and output diagnosis,
including cold and same-service warm transport timing. No output gain or
score change has been made in response to the quiet excerpt.
