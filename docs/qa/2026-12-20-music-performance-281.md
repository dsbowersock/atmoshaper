# Music performance baseline — drones, strings and cinematic beds B (#281)

[Issue #281](https://github.com/dsbowersock/atmoshaper/issues/281) establishes the unoptimized six-station baseline under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). See the [web](2026-12-20-music-performance-harness.md) and [native](2026-12-20-music-performance-native.md) measurement procedures. This report concerns the existing playback path. Original measurements and lossless PCM evidence are retained under `test-results/music-performance-275/281/` (closed directories archived to the authorized audit NAS).

## Inventory and authored behavior

The executable catalog identifies these six Generative.fm entries as pinned at generator version `5.2.0`. All are playable in the web `/music` journey and are supported by the installed Android connected Music and verified downloaded Opus paths. A December 21 read-only public metadata inventory retrieved 48 successful sample index/manifest documents covering WAV, Opus, AAC and MP3. Their instrument and note coverage matches across all four formats. The exact metadata documents, HTTP statuses, URLs and SHA-256 receipts are retained under `public-format-metadata/`. No published rendered group for these six stations appears in any returned index. Encoded payload bytes describe the manifest and will be compared with actually verified native download sizes.

| Stable station id | Source groups and published note counts (requested rendered alternatives) | WAV / Opus / AAC / MP3 manifest payload bytes |
| --- | --- | ---: |
| `generative-fm-enough` | `sso-cor-anglais` (9) | 18,678,012 / 1,716,295 / 1,294,070 / 1,703,577 |
| `generative-fm-homage` | `vsco2-piano-mf` (23), `vsco2-violins-susvib` (11) (`homage__vsco2-violins-susvib`) | 113,399,940 / 5,626,766 / 5,775,962 / 7,592,114 |
| `generative-fm-nakaii` | `vsco2-piano-mf` (23), `vsco2-violins-susvib` (11) | 113,399,940 / 5,626,766 / 5,775,962 / 7,592,114 |
| `generative-fm-pulse-code-modulation` | `vsco2-violins-susvib` (11), `vsco2-piano-mf` (23), `acoustic-guitar` (9) (`pulse-code-modulation__` variants for all three) | 133,939,686 / 7,161,893 / 7,203,143 / 9,465,440 |
| `generative-fm-soundtrack` | `vsco2-cellos-susvib-mp` (13), `vsco2-glock` (6) (`soundtrack__` variants for both) | 35,898,508 / 1,986,910 / 1,736,319 / 2,384,031 |
| `generative-fm-spring-again` | `vsco2-piano-mf` (23), `vsco2-violins-susvib` (11), `vsco2-cello-susvib-f` (13) (`spring-again__vsco2-piano-mf`) | 154,022,582 / 7,732,785 / 7,646,643 / 10,062,402 |

The installed piece source at `@generative-music/piece-*/dist/esm.js` establishes authored timing and musical contexts for identifying candidate intentional events. The actual generated note stream varies per attempt.

- **Enough** uses a pitch-shifted cor anglais sampler (−24 semitones), linear five-second attack and release, compressor and quiet 10-second feedback delay. The first nonempty chord guarantees one immediately scheduled note, with other attacks delayed up to two seconds. Random chord attempts recur 12–17 seconds apart. Slow attacks, rests and delay tails are expected.
- **Homage** uses source piano (−24 semitones) and a rendered-violin fallback that applies −24-semitone pitch shift and generated 50-second reverb. Both voices schedule their first attacks after one second. Subsequent piano and violin attacks recur independently with random delays up to ten seconds. Long quiet reverb tails and a slow modulated violin filter are authored.
- **Nakaii** uses source piano and violins pitched down 24 and 36 semitones respectively. Piano phrase spacing and pitches vary. The first piano attack is placed near one second, alongside violin attacks with 30–60 second repeat intervals. A very slow LFO modulates the violin gain. Low-level rests and shifts in relative voice level are plausible musical behavior.
- **Pulse-code Modulation** requests three rendered alternatives, applying generated 15-second reverb (wet 0.9) to source fallbacks. Violin samplers launch at +1 second and repeat every 25–30 seconds. Their filter and individual chord gains ramp over tens of seconds from zero. Piano and guitar are probabilistically scheduled in the middle of these slow chord transitions, and guitar has a three-second attack. Long fades and slow dynamic evolution are intentional. The many concurrent sampler preparations are a source-level investigation candidate until measured.
- **Soundtrack** requests cello and glockenspiel rendered groups with generated 50-second reverb and pitch shifts of −24 and −36 semitones. Cello starts at +1 second, and the optional glock attacks at randomized later times with exponential 0.05-second attack and ping-pong delay. Progressions recur after 30–50 seconds with a second chord tone after 11–21 seconds. Sustained tone and bell transients must be judged in this context.
- **Spring Again** requests piano with a Freeverb prerender fallback, plus source violin and cello samples. The live piano is routed through a 0.44-second feedback delay, with a repeating 5–7 notes-per-second phrase that mutates over time. Sparse, probabilistic violin and cello notes vary over the phrase repetitions. Delayed attacks and sparse string entrances are authored.

## Profile and interpretation

The web profile uses the real instrumented Chromium 148.0.7778.96 Music journey, 1440 × 900, DAKS Linux i5-14500/20 logical CPUs/32,779,522,048 bytes, loopback served build `B3hlpYW4BLc82tPPTT1b7` (clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`). The actual runner commit and workload are retained in each profile. Holds are at 25 Mbps/30 ms configured CDP latency, shared with other cohorts' sustained playback and serialized reference measurements, with raw stereo Float32 destination captures. Reference startup measurements and installed native attempts are separately pending. First signal is a threshold crossing, not physical-audibility proof. Clipping and abrupt-change candidates are detector evidence, with recorded offset and exact listening scope. The independent known-sample test established that paired coordinate flags can occur in a perfectly matching known waveform. It cannot establish completeness of station captures; strict frame coverage continues to require independent recorded evidence.

Current-source physical-device/route/lifecycle acceptance, exact audio discontinuity disposition, and device/network matrices are open. Older S22 listening belongs to its separate artifact receipt. Owner laptop listening, when available, is scoped to the selected original-gain excerpts and reported pops/clicks/distortion only. The baseline records these observations before any optimization or publication.

## Per-station sustained results

