# Music performance — priority ranks 52–58 (#297)

Engineering candidate prepared on the integration source `91a147f75054ab19f8578d0a999721ea9fd5a7d1`. This record identifies station-level dispositions and the remaining real measurement campaign. Acceptance is pending.

## Original baseline

The source revision is `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, with station and hold identities from the [frozen catalog manifest](music-performance-285-ranking.json). All seven distribution and seven hold receipt hashes matched the original evidence on December 22. Each reference condition attempted 20 ordinary 25 Mbps cold and 20 warm starts. All 280 reached the digital threshold; strict frame capture is a separate metric. Median actual offline render duration and bytes were zero for both conditions on every station. Native candidate entries refer to an observed installed journey with actual main-play threshold information, with incomplete strict PCM coverage. Drone is web-only.

| Rank | Stable ID | Cold onset / ready p95 (s) | Cold ≤2s / ≤3s | Warm onset / ready p95 (s) | Warm ≤1s | Strict short cold / warm | Native journey + candidate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 52 | `generative-fm-transmission` | 2.586 / 1.454 | 0 / 20 | 1.187 / .102 | 0 | 18 / 18 | 4/4 |
| 53 | `generative-fm-drones-2` | 2.489 / 1.337 | 0 / 20 | 1.185 / .100 | 0 | 18 / 20 | 4/4 |
| 54 | `generative-fm-day-dream` | 2.073 / .905 | 18 / 20 | 1.246 / .098 | 0 | 13 / 13 | 4/4 |
| 55 | `generative-fm-splash` | 2.345 / 2.161 | 3 / 20 | .209 / .090 | 20 | 19 / 18 | 4/4 |
| 56 | `generative-fm-trees` | 1.941 / 1.736 | 19 / 20 | .251 / .097 | 20 | 15 / 11 | 4/4 |
| 57 | `generative-fm-enough` | 1.876 / 1.296 | 20 / 20 | .609 / .099 | 20 | 17 / 18 | 4/4 |
| 58 | `mlab-proof-drone` | .175 / .247 | 20 / 20 | .153 / .088 | 20 | 16 / 12 | web only |

The original seven holds each covered at least 1,800 wall seconds after detected signal. All have incomplete strict capture-coordinate coverage and favorable owner listening for the selected original-gain excerpts through Dell laptop speakers. Retain the exact excerpt scope and hold dispositions in the linked baseline reports. This work requires a new witnessed PCM hold, comparison with the legacy capture result, and human listening for each station.

The original reference median cold decoded bytes, old verified native Opus pack bytes and cold browser page-level media bytes were as follows. Page-level transfer includes opportunistic browser activity and is distinct from the selected sample transfer.

| Station | Cold decoded B | Native Opus verified pack B | Page-level cold media B | Cold / warm browser CPU s |
| --- | ---: | ---: | ---: | ---: |
| Transmission | 73,421,152 | 5,984,279 | 15,864,425 | 34 / 13 |
| Drones II | 46,109,912 | 1,970,261 | 15,285,938 | 32 / 13 |
| Day/Dream | 120,436,776 | 3,656,505 | 12,791,602 | 33 / 12 |
| Splash | 120,436,776 | 3,656,505 | 16,975,677 | 33 / 11 |
| Trees | 67,117,984 | 5,745,471 | 15,548,567 | 31 / 11 |
| Enough | 37,354,160 | 1,716,295 | 15,182,286 | 31 / 12 |
| Drone | 0 | web only | 12,813,848 | 23 / 11 |

## Station-specific assessment and changes

All six Generative.fm pieces are pinned to 5.2.0. There is no evidence of costly warm rendering in this group, so no additional prepared media or pack revision has been selected. The current shared delivery, cache, continuity and native changes must be measured on the actual ordinary station paths. One source ownership correction is prepared.

### Transmission

Retain the existing 12-note `transmission__vsco2-piano-mf` set shared by two distinct Samplers. The pinned score falls back to `Reverb(15)` wet .5 only when prepared media is unavailable. Its first bass/chord attacks occur at `+1`; tremolo alternates exact 1/.5 values and independent live chorus/filter modulation remain part of the composition. Original source recorded no offline render operations, with 12 decoded-memory sample hits and zero warm decode. First cold candidate on normal 5/1 Mbps was 9.399/43.895 s and warm post-readiness is consistently near the authored one-second attack offset. Retain the offset and assess delivery cost, modulation/transient artifacts, and actual fallback/old pack playback. [Original baseline](2026-12-20-music-performance-279.md).

### Drones II

The direct 11-URL violin buffer path has no render work. There are five initial low-pitch drones at `+1`, 40–60s recurrences, and three later independently scheduled drones with 45–90s recurrences, together with live AutoFilter and LFO. The pinned score created an `activeSources` array, removed an entry on natural end and disposed that array at stage end, but omitted registering every newly scheduled voice. The narrow ESM/CJS package patch adds ownership before start, drains it on retirement, and keeps the original natural-end removal. The source, note mapping, pitch ratios, delays, modulation, gain and assets remain as authored. The existing `BufferSource.set({reverse})` request has no corresponding setter in pinned Tone's BufferSource; the candidate intentionally retains the actual existing behavior. Any later alteration requires independent musical evidence.

A deterministic test executed the pinned CJS score and pinned utilities in their normal stage API against a controlled audio-node lifecycle, with five initial voices, two recurrences (one later drone), natural completion, retirement and a subsequent replay. The original failed the disposal assertion `[1,0,0,0,0,0,0]` (only the naturally completed voice disposed), while the patched source disposes all seven once, then all five replay voices once. It also retains the authored +1 source-start request and the original reverse-request flags. Existing transport-scope tests passed 9/9, and frozen inventory passed 1/1. A real Tone browser regression for both distributions uses short deterministic synthetic violin buffers solely for ownership and actual natural-end/replay behavior. The first actual measured proof is recorded below. Real station media, actual Stop/retire under player handoff, final timings and listening remain necessary. [Original baseline](2026-12-20-music-performance-277.md).

### Day/Dream

The direct 23-note piano path creates all source buffers and randomly spaces independent notes. Initial delays normalize to the earliest zero and each note starts at `+1`, with live local-time pitch interpolation. A rare separate cached-sequence warm threshold at 9.527 s remains unexplained after the original matched-clock five-pair raw repeat. Retain this observation explicitly. Exercise actual current stopped and already-advancing stage timing, ordinary/cached replay and repeat with an equivalent local-time context or document the difference. Confirm the authored pitch and zero-relative first scheduling. No station-specific change selected before real current evidence. [Original baseline](2026-12-20-music-baseline-278-treatment-room-starters.md).

### Splash

Direct 23-note piano, pitch shift −24, immediate first phrase and subsequent nonlinear note delays and sparse recurrence. Warm onset was under .21 s p95, while the cold misses coincided with readiness/delivery. Preserve timing, transients and the sparse phrase structure. Confirm current cold/cached media delivery and verified downloaded playback. [Original baseline](2026-12-20-music-performance-279.md).

### Trees

Retain the existing 13-note `trees__vsco2-piano-mf` prepared set, with the 23-note source fallback using Freeverb roomSize .6 and no additional render length. The live progression's first chord has randomized 0–100ms note offsets and the chord interval is 2–5s. Original near-target cold includes one >2s reference and one separate >2s cache-prime observation; separate five-pair raw repeat p95 was 1.640/.233s. Preserve all observations and remeasure shared delivery and existing pack. Original hold had 79 active below-threshold windows, all with nonzero signal, within an authored sparse progression; check actual quiet windows and owner listening. [Original baseline](2026-12-20-music-baseline-278-treatment-room-starters.md).

### Enough

Direct cor anglais pitched −24 with 5s linear attack/release, one designated immediate opening chord voice, remaining notes enter over two seconds and quiet 10s feedback delay. Both reference target counts were favorable. Preserve gain/shape, rests and the direct sample path. Recheck native warm verified pack where first threshold bracket was 2.708–2.756s despite readiness .586s. [Original baseline](2026-12-20-music-performance-281.md).

### Drone

The stable web-only `mlab-proof-drone` synthesizes two sine oscillators and a lower triangle through the existing filter and fade. It requests no instrument assets. Its incidental page/media-cache traffic is not oscillator sample traffic. Both original startup targets were met in all attempts. Preserve eligibility, onset and ownership across navigation, repeated selection, mixer use and Stop. Confirm no station-specific native/download entry and measure actual digital output after shared lifecycle changes. [Original baseline](2026-12-20-music-baseline-278-treatment-room-starters.md).

## Remaining source-bound evidence

Rebuild from the exact clean integrated candidate with private pinned dependencies. On each ordinary station run 20 independent cold/20 Stop-and-Play warm starts, targeted cache, normal/unprepared and 25/5/1 Mbps screens, and repeat variable targets with resource, request, sample, timing and PCM trace. Reuse published prepared paths and retain all six native pack identities. Demonstrate actual connected cold/warm and existing verified downloaded cold/warm on the guarded installed API36 fixture, including restart in airplane mode. No media publication is required for this change. Recheck the Drones II patched package with both actual pinned Tone bundles and user-facing real Stop, pending handoff, replay and retired-resource observations.

Run each station for at least 30 minutes using calibrated opt-in witness, raw lossless PCM preservation and independent legacy coordinate disposition. Compare before/after signal shapes, quiet windows, clipping, abrupt changes, actual output, retained resources, and obtain scoped owner listening for all representative and flagged regions. Preserve unverified device routes and candidate flags explicitly. No physical-device mutation, media publication or production action authorized by this branch. Record exact Codex and CodeRabbit source/correction coverage and any final verification/device limitations before acceptance.


## Actual pinned Drones II lifecycle control (December 22)

The separate stage-only composite `bee9424e06b52c91a4b9e79b0b7aa051489c64b2` is based on exact integration `a80a8ea91999772a8c7f9edf68b4caf81399a0ef` and includes the two independently prepared cohort commits. It contains no application build or publication. The private physical dependency copy was verified against the six integration patches before applying the Drones II patch, and the inherited Didgeridoobeats-only patch was reversed in that private copy. Both old and corrected actual Tone 14.9.17/Chromium 148 controlled package executions ran under the exclusive measurement lock. The original ESM and CJS control each observed five initial live sources and one natural completion, then two recurrences. The old source retired only the naturally completed voice and all six remaining sources stayed undisposed. The five replay voices also stayed undisposed when their stage retired. The corrected ESM and CJS executions disposed all seven initial/recurring sources (the first had already naturally ended) and all five replay sources. Every one of the 12 observed source starts retains `+1`. The actual requested playback rate sequence stays identical, eleven at 0.125 and the later drone's nearest E5 sample at `2 ** (-26 / 12)` (0.22272467953508485). Synthetic buffer identity and the real `BufferSource` lifecycle were controlled. This fixture muted the destination and did not provide musical output, normal station timing, or a resource leak measurement.

The exact logs in `test-results/music-performance-275/297` are `drones-ii-real-red.log` SHA-256 `a8a1f48eea48293d86d7b9e9f37e5d10a6d9933833b323ec39b09a9c41500c15` and `drones-ii-real-green.log` SHA-256 `bdcf241dae9090654279dc656a8169da998e545c6e1a241b899eb43a92be1e5b`. The shared private dependency receipt in `test-results/music-performance-275/298/stage-shared-private-dependencies.txt` is SHA-256 `27f7cbd6989d7361b91d57e6edcc18f9879dca67d669f1162d44f05b3b99b7c5`. The four focused test files completed 15/15 tests on the exact private dependencies. The exclusive campaign completed at 19:17:02 UTC, with both reference and native locks confirmed free at 19:18:12 UTC. Host memory available was 10,456 MiB, root disk free was 98 GiB and the OOM kill counter remained zero. Independent host telemetry is retained in the #298 results. No additional media was rendered for #297. All seven real station references, normal handoff/retirement and repeated replay, witnessed sustained audio, supported native and old saved playback, owner listening and reviews remain mandatory.
