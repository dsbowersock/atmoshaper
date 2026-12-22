# #287 Android connected and verified saved station preparation

## Source-bound observation comparator

The frozen catalog ranking was integrated at `66480e9e`. The original
measurement source `28077e97` had no sample-phase counters. Inspection found
identical source in the relevant native station source, offline-media,
player, runtime and service files at those two revisions. The observation-only
commit `b51360bacdb95521101bf12def3b873b3a290bfd` added aggregate timing and
allocation counters, with serial fetch/decode admission preserved. The clean
native build passed bundled-core assembly and lint. APK SHA-256:
`69d605e27eac535419251ff3e841067e0111a2dbea8a12c2efa045a37a0ad39f`.

The two representatives are aisatsana (23 selected Opus samples) and
Observable Streams (30 selected Opus samples, a larger decoded working set).
They use the guarded synthetic API 36 fixture with persistent 2G configuration.
The actual guest launch reports hw.ramSize 2560 and MemTotal 2,531,836 KiB. Both
measurement locks were held. Fresh and connected Stop/Play replay requested
25 Mbps/40 ms, with fresh 5 and 1 Mbps screens (40 ms each). The emulator
console reported the configured shaping. Java wire throughput is
unmeasured. Saved paths explicitly downloaded and verified complete local packs,
restarted the app in airplane mode and disabled Wi-Fi/mobile data. Each observed
journey requested eight seconds after observed output. The connected warm
prime requested one second. A retained native media-cache condition is
unavailable because native intercepted responses are no-store.

Eleven main journeys had observed readiness and a main-play PCM threshold
bracket. aisatsana connected replay failed during its prime. No initial PCM
capture met strict coverage. The failed prime still had a service ready
measurement (2.708 s request-to-ready), serial fetch 1.083 s and serial decode
0.848 s, and a PCM threshold candidate preceding observed station readiness.
The prime is excluded from valid replay comparisons. Three observed warm replays
recreated the service document and establish no same-context reuse.

Each aisatsana successful measured Play allocated 131,087,744 bytes of decoder
output PCM, loading 3,656,505 selected sample bytes, with 23 serial decodes.
Observable Streams allocated 209,012,096 bytes of decoder output PCM and loaded
6,353,166 selected sample bytes (30 decodes). Its full verified saved pack
contains 11,237,510 bytes. aisatsana's full pack is 3,656,505 bytes. Both saved
paths re-read and re-verified the whole pack before decode. The total
JavaScript-delivered connected bytes include index and manifest and differ
from selected sample bytes. Native HTTP transfer and isolated generator render
time are unavailable at this seam. The measured paths used the existing published Opus media and synthetic local packs.

### Same-context comparator extension and initial failures

The baseline APK was retained byte-identical. Runner commit `78b6b775` added
the same-service route using an ordinary generated mixer layer. The primary
fixture restored the baseline APK SHA matching `28077e97`, initial connectivity
and AVD configuration by 09:10:27 UTC. Two subsequent admission launches
observed an unavailable installed package. Both stopped without app writes.
A third guarded launch verified exact marker, an empty package-path and package
list, explicitly restored the original known baseline APK, verified its hash,
then installed the observation APK.

The connected same-context attempt did not establish sustained silence before
the prime Play and produced no attributable station measurement. The offline
same-context attempt had already explicitly downloaded and verified 3,656,505
bytes. Following app restart and airplane mode, after starting the mixer the
selection showed `Not downloaded` and timed out waiting for Ready offline.
Read-only source inspection found no pack mutation in generated noise playback.
The two prior ordinary saved restart journeys per station succeeded. The
fixture package-persistence anomaly and the missing saved selection are retained
as distinct unclassified observations. The evidence does not establish an application root cause or loss of existing owner data. The synthetic fixture restored the original
APK hash, connectivity and unchanged persistent configuration, completed guest
sync and stopped at 09:17:07 UTC.

The corrected runner records saved readiness and selected pack metadata both
before and after starting the mixer, and requires three consecutive exact-zero
waveform probes. It binds each preparation to the specific station, service
document, advancing Play revision and same-document monotonic pre-Play sample.
Host dispatch/collection timestamps are compared only on the host clock.
Resource timing scopes exclude prior prime entries. Historical baseline rows
preserve their original receipt schema and are limited to the verified fresh/
recreated documents. Corrected runner comparisons distinguish decoder output,
PCM copies returned on source-cache hits, and retained pristine cache bytes.

## Bounded native preparation

The optimization commit is `0ef5a4cf`, followed by the focused corrections
`c5684f59` and `808ec3c8`. Two admitted sample pipelines overlap read, checksum
and decode work while preserving the generator's requested result order.
Declared compressed payload sizes constrain active admission to 16 MiB, with
larger compatible individual files admitted alone under the original media
integrity limits. The byte limit is an admission weight and distinct from
decoded graph allocation. The runtime holds active permits until actual
settlement, including cancellation delayed by intercepted Java network or
WebView decode work. Aborted queued requests are removed immediately.
Metadata preparation admits one source at a time. Its two metadata reads
settle together on failure, preserving the first rejection. Early HTTP or size
rejections close response streams before releasing admission.

A live runtime context retains at most 16 MiB and 64 entries of pristine source
PCM. Each graph receives its own decoded or copied buffer to protect the
generator's mutable transforms. A large same-station working set keeps its
admitted subset. Source keys include validated identity and content digest,
with separate saved and connected trust domains. Connected reuse follows a
fresh read and hash. Saved reuse follows full pack verification, including the
revision and per-file checksums. A matching saved decode-failure marker forces
actual decoding. Generated/effect buffers remain
graph-local. Ordinary Stop leaves service and Android audio-focus semantics in
place, freeing the service context when the last active layer stops. A live
mixer layer permits measured same-service reuse. Persistent downloads are still
created only through the explicit download action.

The focused source tests cover metadata-first admission, shared URL work,
retry after invalid bytes, queued and active cancellation, oversized admission,
verified saved priority and corruption, saved decode markers, bounded retained
PCM and context lifetime, sibling settlement and live response cancellation.
The runtime tests cover in-order results, pristine graph copies, fresh connected
reads before PCM reuse, changed digest invalidation, graph-local generated
buffers, and obsolete reads holding permits until settlement. The harness tests
bind attempt identities and reject stale prime counters.

## Same-service connected and saved results

The corrected archived-APK comparator used a generated white-noise layer at
zero output, verified by three consecutive zero waveform probes before each
Play. The connected prime's host input was 09:51:18.695 UTC and ready
observation was 09:51:23.754 UTC. An unrelated, brief host test burst ran
09:51:19.375–09:51:21.940, with two focused test files around
09:51:24.440–09:51:26.830 during its first output. Those prime timings carry
the host-overlap annotation. The measured replay input at 09:51:35.051
followed both activities. Its preparation revision advanced in the retained
service document and the PCM capture was strictly complete.

The optimized connected prime and replay also supplied complete PCM coverage
with uncontaminated threshold brackets and advancing revisions in the same
service document. Matched connected replay observations:

| Metric | Serial observation | Optimized |
| --- | ---: | ---: |
| Service request to ready | 1,890.4 ms | 993.5 ms |
| UI ready upper bound | 1,970 ms | 1,068 ms |
| PCM threshold candidate | 12,889–12,954 ms | 12,034–12,083 ms |
| Selected compressed samples fetched | 23 | 23 |
| Selected compressed bytes delivered | 3,656,505 | 3,656,505 |
| Decoder outputs | 23 | 20 |
| Decoder output PCM bytes | 131,087,744 | 114,775,376 |
| Source PCM playback copies | unavailable in serial runtime | 3 (16,312,368 B) |
| Retained pristine cache occupancy | absent | 16,312,368 B (3 entries) |
| Peak sampled WebView PSS | 389,917 KiB | 395,191 KiB |
| Peak sampled WebView CPU | 60% | 136% |

The decoder output plus source-cache playback copies exactly reconciles
131,087,744 PCM bytes. Fetching the same 23 connected samples and checking their
fresh hashes remains necessary. The observed request-to-ready reduction is
47.4%. The improvement includes overlapping sample pipelines, three verified cache hits and variable metadata/host timings. Audible onset remains strongly affected by
the authored score.

The corrected archived saved comparator failed after verified download and
force-stop/restart before the mixer was started. The UI showed Not downloaded
and the selected metadata read returned null. This establishes the missing
selection independently of the generated layer, with fixture persistence
uncertainty retained. Both ordinary archived saved cold/replay observations
per representative had succeeded.

The optimized same-service saved path observed Ready offline and the same
3,656,505-byte pack descriptor hash
`427dd81037166f1ad159440b9fe6540d7ca275eab865d698f39eed38cfbc4c0d`
both before and after starting the silent mixer, following an airplane-mode
restart. Both prime and replay had complete actual PCM evidence, with
service document reuse and advancing revisions. Replay re-read and fully
verified the saved pack (39.3 ms local store, 29.7 ms verification), read 20
selected samples and produced 20 decodes plus three source-cache playback
copies (16,312,368 PCM bytes). It made zero media fetches. Service prep was
502.3 ms and UI readiness upper bound was 601.4 ms. The actual threshold
bracket was 11,522–11,581 ms with no pre-Play contamination. Peak sampled
WebView PSS was 403,865 KiB. The archived saved context failure leaves no
paired latency delta for this condition.

## Existing saved pack compatibility

A separate ordinary saved cold control installed the byte-identical archived
observation APK in the guarded fixture, explicitly downloaded Observable
Streams, verified its complete 11,237,510-byte pack and restarted in airplane
mode with Wi-Fi and mobile data disabled. It observed the actual PCM threshold
at 11,138–11,204 ms. The pack's descriptor SHA-256 was
`7ab0ab1743f54652d6ac392a9fab32735b85ea155306ba15cb563489dde46467`.

The exact optimized APK was then installed by ordinary `adb install -r`
preserving the synthetic app data. The candidate used the existing downloaded
cold condition with download-if-missing omitted. It verified the same pack
size and descriptor SHA-256, restarted in airplane mode, re-read the full
pack, verified its checksums, made zero media fetches, and produced the same
209,012,096 decoder output PCM bytes. Its actual PCM threshold was
11,252–11,301 ms. Both initial captures remain incomplete. The exact old
descriptor and verified pack remained playable across the candidate update.


## Matched primary optimized observations

The candidate APK SHA-256 was
`25f1470281233144d790c8fe406edbae3cc217606172564e17907a6c183a26f6`
with clean app source `808ec3c82443ab4284c94d9faceb82d0d0b826e8`. Its bundled
offline core, Android lint, debug build and repository TypeScript check passed.
The optimized primary matrix used the same `808ec3c8` runner source as its app build proof. The archived primary retained its earlier `b51360ba` runner. The dedicated API 36
fixture retained its 2G configured memory, with actual memory recorded in
the evidence. The primary matrix started at 09:53:56 UTC and completed its
last ordinary condition by 10:02:47 UTC. All twelve candidate journeys
observed station readiness and a PCM threshold. Eleven had a successful
baseline pair and all eleven reduced service request-to-ready time. None of
the primary initial PCM captures met strict coverage.

Times below are milliseconds. Request→ready is the internal service-document
wall duration and UI readiness is an observation bound. The PCM brackets
are actual emulator capture threshold candidates and do not establish musical
recognition or exact onset when initial coverage is missing. The connected
25/5/1 labels are the emulator's configured Wi-Fi profiles. Actual bandwidth
enforcement is evaluated separately below. Each warm row is the ordinary
Stop/Play path, which recreated the service in the observed attempts.

| Condition | Request→ready (ms) | UI ready upper (ms) | PCM threshold bracket (ms) | Fetch/decode peak active | Candidate journey |
| --- | ---: | ---: | --- | --- | --- |
| aisatsana saved cold | 901 → 528 | 1,252 → 906 | 2,783–2,845 → 2,405–2,468 | —/1 → —/2 | observed |
| aisatsana saved replay | 929 → 521 | 1,185 → 806 | 2,689–2,734 → 2,328–2,387 | —/1 → —/2 | observed |
| aisatsana connected cold, 1 | 2,462 → 1,796 | 2,835 → 2,213 | 4,388–4,462 → 3,775–3,830 | 1/1 → 2/2 | observed |
| aisatsana connected cold, 25 | 2,560 → 1,181 | 3,223 → 1,910 | 4,726–4,776 → 3,434–3,478 | 1/1 → 2/2 | observed |
| aisatsana connected cold, 5 | 2,484 → 1,610 | 2,871 → 2,059 | 4,421–4,469 → 3,580–3,642 | 1/1 → 2/2 | observed |
| aisatsana connected replay, 25 | — → 931 | — → 1,318 | — → 2,799–2,883 | —/— → 2/2 | observed |
| Observable saved cold | 1,379 → 811 | 1,781 → 1,152 | 9,851–9,919 → 11,059–11,124 | —/1 → —/2 | observed |
| Observable saved replay | 1,420 → 777 | 1,682 → 1,048 | 11,370–11,433 → 4,305–4,350 | —/1 → —/2 | observed |
| Observable connected cold, 1 | 3,382 → 1,877 | 3,771 → 2,340 | 12,362–12,438 → 12,677–12,731 | 1/1 → 2/2 | observed |
| Observable connected cold, 25 | 3,090 → 2,013 | 3,501 → 2,540 | 13,407–13,473 → 7,125–7,187 | 1/1 → 2/2 | observed |
| Observable connected cold, 5 | 3,441 → 1,873 | 3,943 → 2,246 | 9,701–9,771 → 8,932–8,995 | 1/1 → 2/2 | observed |
| Observable connected replay, 25 | 2,718 → 1,426 | 3,115 → 1,777 | 12,065–12,117 → 9,423–9,493 | 1/1 → 2/2 | observed |

| Condition | Fetch sum ms | Decode sum ms | Decoder PCM B | App PSS KiB | WebView PSS KiB | App/WebView peak CPU % | Candidate retained PCM B |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| aisatsana saved cold | — → — | 848 → 945 | 131,087,744 → 131,087,744 | 158,433 → 147,800 | 265,924 → 267,320 | 24/96 → 24/184 | 16,312,368 |
| aisatsana saved replay | — → — | 886 → 930 | 131,087,744 → 131,087,744 | 155,559 → 149,646 | 392,262 → 274,242 | 24/96 → 20/184 | 16,312,368 |
| aisatsana connected cold, 1 | 942 → 1,011 | 781 → 840 | 131,087,744 → 131,087,744 | 162,028 → 152,598 | 260,228 → 272,072 | 76/68 → 56/96 | 16,261,696 |
| aisatsana connected cold, 25 | 940 → 1,044 | 822 → 863 | 131,087,744 → 131,087,744 | 152,902 → 150,953 | 259,028 → 275,531 | 68/68 → 84/20 | 16,312,368 |
| aisatsana connected cold, 5 | 909 → 937 | 804 → 821 | 131,087,744 → 131,087,744 | 160,198 → 151,788 | 259,977 → 272,146 | 64/64 → 80/36 | 16,312,368 |
| aisatsana connected replay, 25 | — → 704 | — → 900 | — → 131,087,744 | — → 160,132 | — → 271,227 | —/— → 56/12 | 16,312,368 |
| Observable saved cold | — → — | 1,269 → 1,413 | 209,012,096 → 209,012,096 | 153,102 → 149,149 | 373,610 → 383,910 | 32/100 → 20/180 | 15,868,104 |
| Observable saved replay | — → — | 1,325 → 1,339 | 209,012,096 → 209,012,096 | 153,705 → 148,337 | 345,101 → 361,130 | 20/92 → 16/192 | 15,868,104 |
| Observable connected cold, 1 | 1,343 → 1,009 | 1,291 → 1,337 | 209,012,096 → 209,012,096 | 154,702 → 154,041 | 348,890 → 368,489 | 68/72 → 60/120 | 15,868,104 |
| Observable connected cold, 25 | 1,357 → 1,246 | 1,286 → 1,346 | 209,012,096 → 209,012,096 | 160,251 → 151,767 | 356,411 → 368,850 | 72/68 → 72/128 | 15,868,104 |
| Observable connected cold, 5 | 1,377 → 1,203 | 1,292 → 1,348 | 209,012,096 → 209,012,096 | 153,532 → 151,719 | 348,064 → 368,196 | 72/68 → 72/120 | 15,868,104 |
| Observable connected replay, 25 | 1,252 → 1,151 | 1,261 → 1,415 | 209,012,096 → 209,012,096 | 177,377 → 169,502 | 355,573 → 368,344 | 56/72 → 56/20 | 15,868,104 |

The phase measurements for the two connected 25 Mbps configured cold routes
and the two verified saved cold routes were:

| Condition | Module ms | Index/manifest ms | Pack store/verify ms | Selected sample hash ms | Request count | JS delivered B |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| aisatsana connected | 27.5→28.4 | 735.5/728.4→163.9/165.0 | 20.4/—→16.5/— | 19.6→24.3 | 25→25 | 3,673,209→3,673,209 |
| Observable connected | 44.1→50.1 | 370.0/372.9→629.8/637.1 | 18.3/—→19.6/— | 29.4→40.8 | 32→32 | 6,398,562→6,398,562 |
| aisatsana saved | 33.5→28.0 | — | 17.7/20.5→15.9/12.7 | — | 0→0 | 0→0 |
| Observable saved | 42.9→47.7 | — | 30.8/50.5→28.7/53.9 | — | 0→0 | 0→0 |

The source input coverage and decoder output counts were identical across
matched fresh/recreated journeys. Aisatsana used 23 selected Opus samples,
and Observable Streams used 30. Native saved local pack reads and verified
revisions matched the earlier observations on all four ordinary candidate
saved journeys, with no media requests. Fetch and decode sums can increase
while overlapping work reduces wall time. The 25 Mbps configured aisatsana
fresh metadata timing was also lower in the candidate, so its full
request-to-ready improvement includes metadata variance. The corresponding
piece activation wall time was 1,797 ms before and 991 ms after.

The measured cold and saved preparation gains coexist with authored first
note timing. Observable saved cold, for example, prepared in 811 ms instead of
1,379 ms, and its PCM candidate arrived later in that one stochastic
observation. These small representative matrices establish engineering
comparisons without a startup percentile or a whole-catalog audible latency
claim.

Resource CPU percentages are recent sampled Android process utilization,
and PSS represents the maximum sampled attributed app or WebView processes.
The peak combined compressed admission weight across the candidate primary
matrix was 618,855 bytes with two concurrent pipelines. Peak retained pristine
PCM was 16,312,368 bytes, within the 16 MiB bound. The filtered primary logs contain nine archived and ten optimized Chromium
renderer termination lines labeled "crash detected" (code -1), near
connected Stop/cleanup windows. Every candidate primary journey observed
readiness and PCM before its cleanup. The logs contain no direct LMKD
kill entries, and the termination cause remains unclassified. Parallel
preparation can increase instantaneous CPU and the bounded pristine cache
adds PCM memory. Active graph and generator allocation remain separate
working sets. The cache-hit telemetry counts PCM copied to the playback
graph and its byte size. Copy operation duration is not independently measured.

The candidate recreated connected aisatsana replay's host input was
09:54:56.261 UTC and UI readiness was observed at 09:54:57.579. A coordinator
reported two lightweight focused web test files around 09:54:58 for 2.4
seconds, overlapping its PCM onset/hold. The internal and UI readiness times
preceded that overlap. The archived ordinary connected prime failed, so this
candidate replay has no matched ordinary replay latency baseline.

For the three strict same-service replay captures, the emulator recorded the
following actual unscaled S16 stereo digital output. Each receipt had full
initial coverage and no reported packet gaps. The small peak levels make
listening assessment especially important.

| Strict replay | Stereo frames | Peak normalized amplitude | Clipped samples | Largest sample delta | Frames above candidate threshold |
| --- | ---: | ---: | ---: | ---: | ---: |
| Archived connected | 1,064,619 | 0.00088501 | 0 | 0.00006104 | 177,304 |
| Optimized connected | 1,022,857 | 0.00076294 | 0 | 0.00006104 | 106,624 |
| Optimized saved | 997,572 | 0.00073242 | 0 | 0.00006104 | 109,771 |

## Actual cellular route and network constraint limits

The ordinary native runner enabled Wi-Fi and disabled cellular data while
setting emulator bandwidth. Aisatsana's 3,656,505 selected compressed bytes
were delivered in under one second of serial read time in the archived
configured 1 Mbps condition, which is incompatible with an actual sustained
1 Mbps cap. The configured Wi-Fi figures above therefore cannot certify
throttled Java media delivery.

Harness-only revision `07f3e6c609ff383cbf8caa95d666a64a91d5fa20` added
system default network transport verification with focused regression tests.
The old and optimized app APK source proofs remained `b51360ba` and
`808ec3c8`. The runner selected airplane0, Wi-Fi0 and mobile data1,
verified an Android default CELLULAR network before Play and checked it
after successful playback. The console reported the requested speeds and
40 ms latency. No external or host network configuration was changed.

At the configured 25 Mbps rate, both APKs observed readiness and actual
PCM while their respective default CELLULAR networks remained stable
before and after playback. Internal preparation was 1,770.3 ms before
and 1,123.5 ms after. Actual threshold candidates were 4,050–4,104 ms
before and 3,172–3,237 ms after. Both initial captures were incomplete.
Each read the same 3,656,505 selected sample bytes. The archived sum of
serial sample fetch durations was 705.6 ms and candidate piece activation
wall time was 853.1 ms. Both are shorter than the theoretical 1,170 ms
minimum to deliver those bytes at a sustained 25 Mbps cap. Console speed
configuration remains insufficient proof of effective Java-intercepted
media throttling, even on the verified cellular transport. Wire bytes and
actual bottleneck throughput remain unmeasured.

The configured 5 Mbps and 1 Mbps archived tests verified default CELLULAR
before Play but lost their service WebView pages before readiness or a
music threshold observation. Late preparation probes were unavailable
after the renderer termination, so actual sample bytes/time and after-route
state could not be established. Optimized cellular 5 Mbps exhibited the
same observed failure. Renderer termination was logged by Chromium and
no directly attributed LMKD event established a cause. The synthetic
fixture route and failure observations are retained for constrained-network
acceptance. No repeated attempts or external traffic shaping were added.

Optimized cellular 1 Mbps reproduced the same page-closure failure. The
complete bounded comparison is six attempts:

| Configured cellular rate | Full aisatsana selected payload minimum at that rate | Archived result | Optimized result |
| --- | ---: | --- | --- |
| 25 Mbps | 1,170 ms | CELLULAR verified before/after, prep 1,770 ms, 3,656,505 B, PCM 4,050–4,104 ms | CELLULAR verified before/after, prep 1,124 ms, same bytes, PCM 3,172–3,237 ms |
| 5 Mbps | 5,850 ms | CELLULAR verified before Play, page closed before readiness or attributable PCM | Same observed failure shape |
| 1 Mbps | 29,252 ms | CELLULAR verified before Play, page closed before readiness or attributable PCM | Same observed failure shape |

The cellular comparisons did not establish effective controlled bandwidth.
The observed 25 Mbps preparation gain remains an engineering comparison on
the verified transport. The synthetic low-rate failures leave constrained
native playback acceptance open.

## Review and verification

The clean application source passed `npm run typecheck` and the
source-bound Android bundled-core build and lint. The targeted native source
suite passed 7/7 and the native runtime review suite 7/7, including actual
source order/ownership fixtures. Downloads tests passed 4/4. Repository
`test:native-website-contract`, `test:offline-media`, and
`test:music-performance` passed. The final cellular harness added a
transport parser regression, with all 13 direct native harness tests
and targeted ESLint/diff checks passing. The branch contains bounded
independent Codex review corrections for metadata sibling settlement,
early rejected-body close, attempt attribution, and request/runtime metric
scope. Full integration QA and the required hosted source-review gates
remain part of the parent campaign.

The signed synthetic instrumentation APK
`8748c3c1930ac54dbd0a946faf2d0b6e627b4a9d893d447aa49ff7fe4e8c2e77`
ran the existing NativeMusicJourneyTest class on the exact marker-bound
API36 fixture. Candidate results were two passes (idle native Music controls
and existing catalog/search/credits/eligibility) and one failure (focus
interruption). The granted transient Android focus request did not produce
the expected Interrupted state at NativeMusicJourneyTest.kt line 66.
The bounded focus-only comparator against the byte-identical archived
APK, using the identical instrumentation APK, reproduced the same failure
at line 66. Both instrumentation outputs explicitly contain FAILURES even
though the shell wrapper exited zero. The comparison leaves the interruption
behavior open for later acceptance. The focus and service Kotlin owners
are unchanged by this ticket.

## Evidence and listening

All actual preview and measurement operations used the dedicated synthetic
fixture and existing public media. The exact original fixture APK
`533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`,
radio settings and persistent AVD configuration were restored, the
task-installed instrumentation package was removed, and the final emulator
stopped with restoration_status=0 at 10:22:15 UTC. Both exclusive locks
were released. No physical device was modified or evaluated. Existing
download media publication and production rollout require separate approval.

Raw local evidence root:
`/home/derrick/atmoshaper/test-results/music-performance-275/287/`.

- `observation/` contains the primary archived comparator APK, proof and
  12 main journey records.
- `observation-context/`, `observation-context-retry1/`,
  `observation-context-retry2/`, and `observation-context-retry3/`
  retain refused admissions, failed same-context selections and the corrected
  strict connected comparison including host-overlap annotations.
- `optimized/` contains the exact candidate APK, ordinary and source-bound
  build proofs, 12 primary records, two same-service records, the prior-pack
  upgrade comparison, and the candidate instrumentation artifact/log.
- `cellular-comparison/` contains six actual configured CELLULAR-route
  attempts and the old focus-only comparator.
- The raw evidence SHA-256 manifest is `evidence.sha256`, 391 files and
  272,637,957 bytes, manifest SHA-256
  `b3e04ef2e05cbd0c2c673458d10d9268ae72b25cd1fe3821a1d9d1ccae7e1dfe`.
- `listening/index.json` indexes 11 original-gain WAV excerpts with
  exact raw-frame positions, source hashes, excerpt hashes and capture
  limitations. Its SHA-256 is
  `249d5627344c18278638836697d1effc319684e60d784202c0ad6b268f626579`.
- `listening/plus48db/index.json` indexes nine separately derived local
  listening aids, with fixed +48 dB amplitude gain (factor 251.188643150958),
  nearest S16 rounding, source hashes, derived hashes, zero clipped samples
  and largest normalized peak 0.2222900390625. Its SHA-256 is
  `8cbebb5ca20d610a5471bcdabcd7ed33204e7dec73c97b535164483793babdb2`.
  The separate derivative manifest `listening/plus48db/derived.sha256`
  has SHA-256
  `0c57e826e03c458f5a939799d162d0697c70f69aeb0198b22ae5d5251df29c14`.
  Use amplified variants solely for audible artifact review. Gain and
  requantization can alter perceived fidelity. Original-gain sources remain
  authoritative for audio measurement and fidelity assessment.

The raw manifest and separate fixed-gain derivative manifest both passed
independent SHA-256 readback at 10:25:56 UTC. The raw manifest preserves
its original evidence scope. The native branch merged the current docs-only
integration tip `fc3d05e5` before this report and the app source in the
measured APK proof remains `808ec3c8`.

### Outstanding acceptance

The code and representative measured engineering comparisons are complete.
Owner listening review of the new native candidate is pending. Final
physical-device and strict sustained continuity campaign, native bandwidth-cap proof,
interruption and full catalog regression acceptance remain open. The measured
same-service requests prepared faster and exact source reuse was observed on
connected and verified saved paths. The observed musical threshold timing
does not establish the approved cold/warm audible startup distributions.
The subsequent station-specific and handoff tickets retain their approved
scope and acceptance gates.
