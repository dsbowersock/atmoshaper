# Shared priority station recipe calibration

The rank 12–19 implementation extends the local-only [priority station preparation workflow](2026-12-22-music-performance-291-priority-stations.md) through reviewed per-station recipes. The existing first-priority preparation path remains separately scoped. The generic fixture calls the pinned `@generative-music/utilities` preparation helper for every individual role. It retains the source collection ordering, exact note map, authored nearest-note pitch calculation, reverse or selected array ordinal, additional render length, source options and Tone effect. Independent representative same-seed repeats establish numerical repeatability. Direct instruments copy exact existing source-format bytes and link each sidecar note/ordinal to the original WAV object in the frozen manifests.

## Actual render control

The initial representative Spring Again stage at code `4f13e638` completed all eleven actual Freeverb piano-role renders and preserved direct sidecars. Its first exact-checksum reference assertion failed. The two C3 Float32 masters had the same stereo 44.1kHz header and 2,182,454 samples but different content hashes `7fa0c1c5ad51d2d02a6d49d0fd3416a1fa2d17d49139a43fc143ce28b868f013` and `821bde6cbc67a35b1abefc39b198de58ff5929fbe6505088d2b20565427c9462`. Independent raw readback found peak absolute difference 3.234e-6, RMS error 8.333e-8 and correlation 0.999999999991706. The failed attempt and all output remain retained.

The following actual Chromium 148.0.7778.96 controls each rendered the original single role and three independent same-seed realizations through the same pinned utility, using fresh fixture documents and exact source inputs. The real source was the archived Spring Again C3 role's selected production WAV recording, with its original verified byte count; the synthetic controls used a fixed 44,100 Hz float sinusoidal source with a smooth envelope. All independent repeats retained identical WAV headers, channel geometry and frame counts.

| Pinned repeat profile | Peak absolute difference, maximum | Relative peak difference, maximum | Relative RMS error, maximum | Minimum correlation |
| --- | ---: | ---: | ---: | ---: |
| Actual Freeverb piano source and authored options | 3.5763e-6 | 9.8242e-6 | 4.8449e-6 | 0.999999999988253 |
| Synthetic reversed array, Freeverb positional `.5`, wet `.5`, +.5 second | 1.5348e-6 | 5.5902e-6 | 3.5578e-6 | 0.999999999993621 |
| Actual Reverb(15) source, +12 pitch shift, reverse, +1 second, fade options | 0 | 0 | 0 | 1 |
| Synthetic Reverb(45) exact key with +1 second | 0 | 0 | 0 | 1 |

These repeat controls establish the tested Chromium/Freeverb numerical variance and exact seeded Reverb repeatability. The corrected generic code `74a3417c35cddb4663fe3ec85809432ab1756879` compares unshifted Float32 data at exact geometry. For the tested Freeverb numerical variance, it requires absolute peak error ≤1e-5, relative peak error ≤3e-5, relative RMS error ≤2e-5, correlation ≥0.9999999995 and finite nonzero signal. Reverb retains exact sample equality. Unit controls reject altered gain, one-frame shift, changed frame count, silence and nonfinite values. The separate codec comparisons and actual listening gates remain in force; this control does not establish whole-score fidelity or audible equivalence.

## Corrected representative stage and compatible local successor

The actual rerun used the existing archived 281 format metadata, read-only source delivery and the Spring Again recipe captured at SHA-256 `c6ecc54297a2e5708a3e2cbed4fde05dc0927221a141f17636a549ffa1a2e402`. All eleven prepared piano roles were rendered through the pinned helper, all four format decoders evaluated, and the independent Freeverb C3 repeat passed. Its same-shape peak difference was 4.292e-6, relative peak 1.1789e-5, relative RMS 4.5784e-6 and correlation 0.9999999999894271. Across all prepared piano roles:

| Browser-decoded candidate | Minimum correlation to Float32 master | Maximum peak error | Maximum aligned lag (frames) | Frame length difference range | Rendered payload bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lossless Float32 WAV | 1 | 0 | 0 | 0 | 63,132,348 |
| Opus | 0.997594 | 0.026209 | 0 | -1–0 | 1,985,540 |
| AAC | 0.999360 | 0.014155 | 0 | -1–0 | 2,215,022 |
| MP3 | 0.999524 | 0.019246 | 0 | 0 | 2,875,192 |

The 24 direct string roles retain their exact existing WAV and sidecar note/key order and recorded payloads. The actual direct sidecar reads total 4,076,280 bytes Opus, 3,465,792 AAC and 4,573,938 MP3. Each payload matched the archived declared byte count and source-object identity; actual fetched bytes receive a SHA-256. The sealed successor separately verifies the old ordinary offline pack and the optimized pack. All 24 old Opus direct payloads fetched independently for the old pack had the exact staged input SHA-256. The calibrated stage's 171 URL records and the sealed fixture's 197 URL records passed byte-count and SHA-256 readback. The verified old pack is 7,732,785 bytes and the sealed candidate is 6,061,820 bytes. Direct source copies do not claim historical encoded-byte identity for formats lacking a frozen payload digest.

Evidence is preserved under the dedicated audit results `294/representative-repeat-control` (all sixteen WAV controls and four comparative receipts), `294/spring-again-representative.log` (original failure), and `294/spring-again-representative-v2*.log`. The local stage in the dedicated output directory `music-performance-275-294-stage/spring-again-representative-v2/fixture.json` has SHA-256 `4b0836c89a6149c3ccedebb72b39b2c801ae1a3a0fbc29ffdd2e6ec57dc12242`; its verified sealed fixture `spring-again-representative-v2-sealed/fixture.json` has SHA-256 `ff195c6d7bcd1e44833cecbc50ea10fda4b1a45b6feb039c8a78995b79fe5b8d`. Both are local through the final station-specific playback checks. Neither this preparation proof nor the compatible pack readback publishes or replaces production media. Actual sustained playback, human listening and device acceptance belong to each station's assigned ticket.
