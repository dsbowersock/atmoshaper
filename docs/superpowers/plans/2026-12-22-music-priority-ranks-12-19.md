# Music priority ranks 12–19 (#294)

This ticket follows the approved [music station preparation plan](2026-12-20-music-station-performance.md) and the immutable [catalog ranking](../../qa/music-performance-285-ranking.json). The assigned eight station identities and source catalog URLs remain stable.

## Preparation and investigation

- Agua Ravine — prepare the exact 13 piano and six vibraphone note roles, preserving randomized phrase length, reversal and quiet opening. Recheck the constrained native preparation failure.
- Documentary Films — prepare the exact eight trumpet, four trombone and one tuba notes with the pinned 45-second Reverb configuration. Trace trombone attack-time parsing on a reused/advancing context before changing that path. Preserve generated pitch, spacing and live filters/delay.
- Townsend — four flute notes through the existing Reverb and two-second render extension, plus the 25 ordered guitar recordings through the original Freeverb and half-second extension. Preserve distinct source order, live modulation and timing.
- Return to Form — 16 exact prepared piano notes, original Freeverb, live delay and stochastic phrase rules preserved.
- Apoapsis — 12 reversed piano notes and 12 violin notes with separate original Freeverb options, one-second extensions and original violin release options. Preserve quiet attack/tail behavior and live long-delay graphs.
- Moment — three independent nine-note Reverb groups. Both hum render calls use `alex-hum-1` in the pinned package. Preserve that source behavior in both distinct rendered roles and their independent effect realizations. Do not change the pinned source-group mismatch without separate fidelity evidence and an owner decision.
- Timbral Oscillations — 14 even-index piano notes with default Freeverb, preserving the live modulation, delay and synthesis graph.
- Remembering — 13 named piano notes with the original positional Freeverb setting and wet value. Preserve the score's repeated pitch options, random jitter and rests.

The shared station preparation script accepts reviewed declarative per-piece recipes as a local-only extension to the priority workflow. Direct source instruments retain exact verified source-format payloads. The stage uses the original frozen archived source metadata and rendered sample roles, recorded deterministic per-role seeds, pinned Tone rendering and a same-seed pinned utility reference for one role of each prepared group. Verify exact Float32 masters and actual Chromium codec decodes. Compare frame length, lag, correlation, peak, RMS, clipping, nonfinite samples, transient/quiet envelopes and end edges. Keep source and final stage metadata and hashes immutable. Local fixtures never alter the published catalog or replace an existing pack unless the supported explicit optional update journey is exercised in the synthetic fixture.

## Verification sequence

1. Run focused recipe tests and independently review the stage seam and station-specific source delta. Confirm applicable real Tone regressions and unchanged intended score behavior.
2. Render the exact station groups from frozen public source metadata and preserve the local candidate descriptors and all role hashes. Seal the actual optional successor with original compatible source-pack proof. For any stage or regression failure retain the receipt before scoped correction.
3. Use a clean, source-bound candidate web and native build. Measure ordinary published-source and local prepared media with the same actual playback entry point; record 20 cold and 20 warm attempts per station, cache/network screens including 25/5/1 Mbps, transport/readiness, actual onset, resource records and failures. Local routed fixture timings describe preparation and controlled delivery, not CDN throughput.
4. Verify native connected and saved cold/warm paths on the dedicated synthetic emulator, preserving existing packs and rollback. Test changed staged revisions with the optional verified successor only in a local fixture and distinguish setup failures from failed station starts.
5. Collect at least 30 minutes of actual output per station. Preserve original coordinate flags and use the calibrated witness when available. Record clipping, quiet passages, discontinuities, raw hashes and representative/flagged exact-gain listening excerpts. Owner listening and physical-route acceptance remain separate from digital capture. Retain the baseline evidence and all stage-specific resources through final acceptance.

The parent owns the shared integration branch, independent Codex/CodeRabbit review and subsequent demanding-station 90-minute concurrent workload tests. Use the global reference lock for heavyweight phases and coordinate native admission. Media publication and production deployment require separate authorization.
