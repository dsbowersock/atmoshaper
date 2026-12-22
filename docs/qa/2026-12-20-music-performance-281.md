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


Across Homage, Nakaii, Pulse-code Modulation and Spring Again, the WAV manifests match each of 23 `vsco2-piano-mf` and 11 `vsco2-violins-susvib` notes on source-relative path, dynamic layer, collection type and byte length. The Opus, AAC and MP3 manifests also match each note on encoded byte length and source byte length; each format retains 92 distinct piano URLs and 44 distinct violin URLs across the four stations. For a single source group, manifest Opus payloads are 3,656,505 piano bytes and 1,970,261 violin bytes. These are concrete candidate groups for compatible decoded reuse and deduplicated delivery. The manifests lack per-asset content hashes, so the payloads and any effects processing still require identity verification before reuse.

The installed piece source at `@generative-music/piece-*/dist/esm.js` establishes authored timing and musical contexts for identifying candidate intentional events. The actual generated note stream varies per attempt.

- **Enough** uses a pitch-shifted cor anglais sampler (−24 semitones), linear five-second attack and release, compressor and quiet 10-second feedback delay. The first nonempty chord guarantees one immediately scheduled note, with other attacks delayed up to two seconds. Random chord attempts recur 12–17 seconds apart. Slow attacks, rests and delay tails are expected.
- **Homage** uses source piano (−24 semitones) and a rendered-violin fallback that applies −24-semitone pitch shift and generated 50-second reverb. Both voices schedule their first attacks after one second. Subsequent piano and violin attacks recur independently with random delays up to ten seconds. Long quiet reverb tails and a slow modulated violin filter are authored.
- **Nakaii** uses source piano and violins pitched down 24 and 36 semitones respectively. Piano phrase spacing and pitches vary. The first piano attack is placed near one second, alongside violin attacks with 30–60 second repeat intervals. A very slow LFO modulates the violin gain. Low-level rests and shifts in relative voice level are plausible musical behavior.
- **Pulse-code Modulation** requests three rendered alternatives, applying generated 15-second reverb (wet 0.9) to source fallbacks. Violin samplers launch at +1 second and repeat every 25–30 seconds. Their filter and individual chord gains ramp over tens of seconds from zero. Piano and guitar are probabilistically scheduled in the middle of these slow chord transitions, and guitar has a three-second attack. Long fades and slow dynamic evolution are intentional. Its source schedules 24 violin sampler preparations concurrently, each requesting the same eight rendered notes. The installed utilities 5.2.0 `createPrerenderableSampledBuffers` coalesces in-progress operations by rendered instrument name, so duplicate rendering cannot be inferred from the sampler count. Three source fallbacks and 24 live sampler instances still warrant measured memory and render cost.
- **Soundtrack** requests cello and glockenspiel rendered groups with generated 50-second reverb and pitch shifts of −24 and −36 semitones. Cello starts at +1 second, and the optional glock attacks at randomized later times with exponential 0.05-second attack and ping-pong delay. Progressions recur after 30–50 seconds with a second chord tone after 11–21 seconds. Sustained tone and bell transients must be judged in this context.
- **Spring Again** requests piano with a Freeverb prerender fallback, plus source violin and cello samples. The live piano is routed through a 0.44-second feedback delay, with a repeating 5–7 notes-per-second phrase that mutates over time. Sparse, probabilistic violin and cello notes vary over the phrase repetitions. Delayed attacks and sparse string entrances are authored.

## Profile and interpretation

The web profile uses the real instrumented Chromium 148.0.7778.96 Music journey, 1440 × 900, DAKS Linux i5-14500/20 logical CPUs/32,779,522,048 bytes, loopback served build `B3hlpYW4BLc82tPPTT1b7` (clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`). The actual runner commit and workload are retained in each profile. Holds are at 25 Mbps/30 ms configured CDP latency, shared with other cohorts' sustained playback and serialized reference measurements, with raw stereo Float32 destination captures. Reference startup measurements and installed native attempts are recorded separately in the later sections and checklist. First signal is a threshold crossing, not physical-audibility proof. Clipping and abrupt-change candidates are detector evidence, with recorded offset and exact listening scope. The independent known-sample test established that paired coordinate flags can occur in a perfectly matching known waveform. It cannot establish completeness of station captures; strict frame coverage continues to require independent recorded evidence.

Current-source physical-device/route/lifecycle acceptance, exact audio discontinuity disposition, and device/network matrices are open. Older S22 listening belongs to its separate artifact receipt. Owner laptop listening, when available, is scoped to the selected original-gain excerpts and reported pops/clicks/distortion only. The baseline records these observations before any optimization or publication.

## Per-station sustained results

### Enough (`generative-fm-enough`)

Campaign `enough-hold`, profile start `2026-12-21T05:01:48.375Z`, runner `589b46c9`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #278 serialized Peace/Trees reference and #277 A Viable System extended station hold. Extended hold startup not isolated or serialized.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 1.836 / 1.262 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.463 / 1804.190 / 12.566 s |
| Missing / overlapping frame coordinates | 4,480 / 4,480 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 9 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 1 / 0.000 / 0.000 / 1.233 / 0.006 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 24 / 9 / 11 / 1,721,259 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 184 / 106 / 11 / 15,719,666 / 14,535,421 / 1 |
| Decode count / decoded allocation bytes / summed time | 10 / 37,354,160 / 0.718 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 2926.260 / 647.441 s |
| Peak / retained sampled browser-process RSS bytes | 1,120,886,784 / 1,106,882,560 |
| Peak / retained sampled JS heap bytes | 45,161,924 / 34,528,952 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 638,346,240 / 638,346,240 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 638,991,360 bytes. Original SHA-256 `ce62ff87881e0b18ef8d11d3abcebb08f8e6de46bd01a5334287485a943332f0`; decompressed SHA-256 `ce62ff87881e0b18ef8d11d3abcebb08f8e6de46bd01a5334287485a943332f0`. Index covers 35 unnormalized excerpts and candidate events {'below-threshold-window': 18, 'capture-discontinuity': 35}.

Below-threshold window starts by phase: pre-Play 2, opening 17, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-enough-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 7.80 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-033-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-034-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-035-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt through Dell laptop speakers: “No audible issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 5 excerpts below. Their paths are relative to `enough-hold/generative-fm-enough-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-001-below-threshold-window.wav` — SHA-256 `e3778c8ad5475d5e64a9703fcb5ad7ca65a4910345f16482fb139d4b1f7feb7f`
  - `context-0-002-capture-discontinuity.wav` — SHA-256 `f74b485b666c43a2a09cf482b6cc2493b2a3b519e046d7d2eee861d0ad774ef2`
  - `context-0-033-representative-unflagged.wav` — SHA-256 `96ae3deeeaa7db4d679294b536a07303a85dd66723ee4ecdd89d953e7200429b`
  - `context-0-034-representative-unflagged.wav` — SHA-256 `f22b1d1a5cb81b64929f7696489f8d19ce422194a545c5be755381bde4ab8ed7`
  - `context-0-035-representative-unflagged.wav` — SHA-256 `958b2089c142ba7d4257e021f129c6f1b261222300cb6c9d55bf646622c3eb0b`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.

### Homage (`generative-fm-homage`)

Campaign `homage-hold`, profile start `2026-12-21T05:33:07.262Z`, runner `93910210`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Above the Rain extended hold and #278 serialized reference/native campaigns, which may overlap. Extended hold startup not isolated or serialized.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 22.088 / 20.934 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.008 / 1824.000 / 28.949 s |
| Missing / overlapping frame coordinates | 5,120 / 5,120 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 34 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 20.885 / 0.010 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 64 / 34 / 26 / 5,644,646 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 224 / 146 / 26 / 19,621,009 / 18,436,213 / 1 |
| Decode count / decoded allocation bytes / summed time | 35 / 166,546,680 / 3.937 s |
| Offline render count / render allocation bytes / summed time | 7 / 104,555,708 / 16.596 s |
| Observed browser CPU / renderer task seconds | 3042.400 / 678.959 s |
| Peak / retained sampled browser-process RSS bytes | 1,946,632,192 / 1,077,006,336 |
| Peak / retained sampled JS heap bytes | 49,679,648 / 29,087,932 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 645,442,560 / 645,442,560 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 646,195,200 bytes. Original SHA-256 `aa0dad7bf3a7d12fdde5a9837216786dd57c6f0593c613dde2ffb36e8e68721a`; decompressed SHA-256 `aa0dad7bf3a7d12fdde5a9837216786dd57c6f0593c613dde2ffb36e8e68721a`. Index covers 43 unnormalized excerpts and candidate events {'below-threshold-window': 218, 'capture-discontinuity': 41}.

Below-threshold window starts by phase: pre-Play 3, opening 217, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-homage-01-cold-listening/`):
- `context-0-003-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-004-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-041-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-042-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-043-representative-unflagged.wav` (representative music, 5.69 s)

Owner listening receipt through Dell laptop speakers: “No issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 4 excerpts below. Their paths are relative to `homage-hold/generative-fm-homage-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-003-below-threshold-window-end.wav` — SHA-256 `c43b56de3161968d0dd0c895623a7cdf3ca1f261ad6d58cbfb541a3d2d5d54c2`
  - `context-0-004-capture-discontinuity.wav` — SHA-256 `84fdf586ef561bfe22649762394e4d5f9d67f49f7bc52c8cff7d36ae2d952ba4`
  - `context-0-041-representative-unflagged.wav` — SHA-256 `391edd072bf20010657f9c13757d9220c4909ce86b444c923475e91f4ab8ad89`
  - `context-0-042-representative-unflagged.wav` — SHA-256 `16b6df4412709c481062338dfd2bb00c0e00d9cd229bb265af7b5eb6e54ddb54`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.

### Nakaii (`generative-fm-nakaii`)

Campaign `nakaii-hold`, profile start `2026-12-21T06:04:41.131Z`, runner `38c6e49c`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Apoapsis extended hold and #279 Western Medicine heavy serialized reference campaign may overlap. Extended hold startup not isolated or serialized.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 4.455 / 3.324 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.143 / 1806.527 / 134.529 s |
| Missing / overlapping frame coordinates | 3,200 / 3,200 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 34 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 3.265 / 0.030 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 64 / 34 / 25 / 5,644,773 / 5 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 224 / 146 / 25 / 19,645,616 / 18,458,792 / 1 |
| Decode count / decoded allocation bytes / summed time | 35 / 166,546,680 / 3.740 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 3049.950 / 692.416 s |
| Peak / retained sampled browser-process RSS bytes | 1,247,100,928 / 1,236,611,072 |
| Peak / retained sampled JS heap bytes | 47,477,560 / 44,797,716 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,278,080 / 639,278,080 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 639,959,040 bytes. Original SHA-256 `345be86ee1eb0e35ebc04958547678421a34a8aba2988e864ca89eb57ce84700`; decompressed SHA-256 `345be86ee1eb0e35ebc04958547678421a34a8aba2988e864ca89eb57ce84700`. Index covers 28 unnormalized excerpts and candidate events {'below-threshold-window': 44, 'capture-discontinuity': 26}.

Below-threshold window starts by phase: pre-Play 2, opening 43, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-nakaii-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 10.38 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-026-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-027-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-028-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt through Dell laptop speakers: “No issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 4 excerpts below. Their paths are relative to `nakaii-hold/generative-fm-nakaii-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-001-below-threshold-window.wav` — SHA-256 `46c616fc1e91fa5b45f34feef3da4479c413a87d09141d572217f55019f0d408`
  - `context-0-002-capture-discontinuity.wav` — SHA-256 `94c3d455db148676f1c57e7b6a797396435d248127ef7f4b9df2be50f24a1e86`
  - `context-0-026-representative-unflagged.wav` — SHA-256 `abb8b973382f97f912c5526dd7f614b2695ffb4eb48558ed21479b46d6ac4812`
  - `context-0-027-representative-unflagged.wav` — SHA-256 `89f481f2fb44d1e0658cb16e6f2da58b244f3459f530879ce0b4323e4feb64ff`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.

### Soundtrack (`generative-fm-soundtrack`)

Campaign `soundtrack-hold`, profile start `2026-12-21T06:35:55.029Z`, runner `9eb22902`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Bhairav extended hold and #279 Western Medicine heavy serialized reference campaign. Extended hold startup not isolated or serialized. Available memory checked before admission.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 130.000 / 128.827 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.560 / 1933.917 / 57.133 s |
| Missing / overlapping frame coordinates | 3,968 / 3,968 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 19 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 128.777 / 0.008 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 44 / 19 / 21 / 1,995,514 / 5 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 204 / 126 / 21 / 15,971,442 / 14,787,197 / 1 |
| Decode count / decoded allocation bytes / summed time | 20 / 52,114,160 / 1.430 s |
| Offline render count / render allocation bytes / summed time | 46 / 744,451,020 / 117.344 s |
| Observed browser CPU / renderer task seconds | 3312.600 / 743.820 s |
| Peak / retained sampled browser-process RSS bytes | 4,445,245,440 / 1,224,093,696 |
| Peak / retained sampled JS heap bytes | 46,606,532 / 25,467,780 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 683,468,800 / 683,468,800 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 684,185,600 bytes. Original SHA-256 `c1ec5d8f15a08527091c2c36f0b84a7716684f78f96d0474dd9f043aa91dd9c0`; decompressed SHA-256 `c1ec5d8f15a08527091c2c36f0b84a7716684f78f96d0474dd9f043aa91dd9c0`. Index covers 35 unnormalized excerpts and candidate events {'below-threshold-window': 1279, 'capture-discontinuity': 32}.

Below-threshold window starts by phase: pre-Play 18, opening 1278, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-soundtrack-01-cold-listening/`):
- `context-0-004-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-003-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-033-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-034-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-035-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt through Dell laptop speakers: “No issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 4 excerpts below. Their paths are relative to `soundtrack-hold/generative-fm-soundtrack-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-004-below-threshold-window-end.wav` — SHA-256 `34aecbd06e69e4904fddb62a49c0ce0fdc9caef3b47b02261fbcd4557d692f52`
  - `context-0-003-capture-discontinuity.wav` — SHA-256 `80e152b841cc68ca4bb8073836efebb84213bcffe9cb68c8d17b9c79a49cf54b`
  - `context-0-033-representative-unflagged.wav` — SHA-256 `853580ed51237f79c87d71ea6435f25928cc0a5dd73004abccdcca1c3ef6603b`
  - `context-0-034-representative-unflagged.wav` — SHA-256 `2e437e0c82a98f7802425e90e3ea7997ea2f9f4f9ade8f52296c4b57a517dd4d`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.

### Spring Again (`generative-fm-spring-again`)

Campaign `spring-again-hold`, profile start `2026-12-21T07:09:14.242Z`, runner `2064b729`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Documentary Films extended hold and #279 Western Medicine serialized startup/network screens. Extended hold startup not isolated or serialized. Available memory checked before admission.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 14.879 / 14.295 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.614 / 1818.921 / 18.948 s |
| Missing / overlapping frame coordinates | 11,520 / 11,520 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 47 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 4 / 0.000 / 0.000 / 14.261 / 0.003 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 77 / 47 / 25 / 7,757,620 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 248 / 159 / 25 / 21,756,850 / 20,572,601 / 1 |
| Decode count / decoded allocation bytes / summed time | 48 / 220,709,440 / 5.055 s |
| Offline render count / render allocation bytes / summed time | 13 / 63,132,380 / 8.762 s |
| Observed browser CPU / renderer task seconds | 3391.020 / 683.230 s |
| Peak / retained sampled browser-process RSS bytes | 1,600,638,976 / 1,590,013,952 |
| Peak / retained sampled JS heap bytes | 107,528,012 / 97,608,468 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 642,897,920 / 642,897,920 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 643,507,200 bytes. Original SHA-256 `832794ad6deb4fa26d1de82f2999a78127328cc6a63a7afbc33cdda375b6e523`; decompressed SHA-256 `832794ad6deb4fa26d1de82f2999a78127328cc6a63a7afbc33cdda375b6e523`. Index covers 77 unnormalized excerpts and candidate events {'below-threshold-window': 146, 'capture-discontinuity': 89}.

Below-threshold window starts by phase: pre-Play 18, opening 145, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-spring-again-01-cold-listening/`):
- `context-0-003-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-045-capture-discontinuity.wav` (largest coordinate candidate, 9.86 s)
- `context-0-075-representative-unflagged.wav` (representative music, 11.17 s)
- `context-0-076-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-077-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt through Dell laptop speakers: “No issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 4 excerpts below. Their paths are relative to `spring-again-hold/generative-fm-spring-again-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-003-below-threshold-window-end.wav` — SHA-256 `4bfb818d4bf5c76f0bf40e53ab29887d0bb7922dc7bbce65d30ee756791d6eff`
  - `context-0-045-capture-discontinuity.wav` — SHA-256 `97a63af9800fbaf5274f271e9f42beff11e69f13130caf45f305b1a4a2df2a01`
  - `context-0-075-representative-unflagged.wav` — SHA-256 `a45307ac06ad9c37942c25bcb08ef531577bf3204b9043e9cae841f433c7dd6e`
  - `context-0-076-representative-unflagged.wav` — SHA-256 `c8597567f8b7d4aa25c50ad71c5cfe8f6a1d72d8260f671a11de69cca9efeb9a`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.

### Pulse-code Modulation (`generative-fm-pulse-code-modulation`)

Campaign `pulse-code-modulation-hold`, profile start `2026-12-21T07:40:39.412Z`, runner `ff2645af`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; guarded admission MemAvailable 16,224,156 KiB at 07:40 UTC; #277 Drones established source-only hold and #279 Yesterday serialized browser reference, both coordinated; no emulator during expensive activation. Extended hold startup not isolated or serialized.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 50.878 / 49.583 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.947 / 1853.663 / 303.937 s |
| Missing / overlapping frame coordinates | 4,224 / 4,224 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 43 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 4 / 0.000 / 0.000 / 49.544 / 0.008 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 73 / 43 / 25 / 7,184,634 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 233 / 155 / 25 / 21,161,948 / 19,980,546 / 1 |
| Decode count / decoded allocation bytes / summed time | 44 / 207,623,472 / 5.250 s |
| Offline render count / render allocation bytes / summed time | 85 / 514,544,196 / 39.634 s |
| Observed browser CPU / renderer task seconds | 3194.470 / 668.393 s |
| Peak / retained sampled browser-process RSS bytes | 3,696,717,824 / 1,533,067,264 |
| Peak / retained sampled JS heap bytes | 53,692,840 / 38,305,768 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 655,907,840 / 655,907,840 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 656,588,800 bytes. Original SHA-256 `6afefd1f9c5f17c6b9043041a2d84def9700d3d7afb4243b468a62d9430482d7`; decompressed SHA-256 `6afefd1f9c5f17c6b9043041a2d84def9700d3d7afb4243b468a62d9430482d7`. Index covers 34 unnormalized excerpts and candidate events {'below-threshold-window': 501, 'capture-discontinuity': 33}.

Below-threshold window starts by phase: pre-Play 3, opening 500, active post-onset 0, post-Stop 1.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-pulse-code-modulation-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 7.32 s)
- `context-0-032-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-033-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-034-representative-unflagged.wav` (representative music, 8.84 s)

Owner listening receipt through Dell laptop speakers: “No issues heard”. The requested check covered clicks, pops, distortion and unusual abrupt changes in the 4 excerpts below. Their paths are relative to `pulse-code-modulation-hold/generative-fm-pulse-code-modulation-01-cold-listening/` and each WAV was independently hash-verified against the archived index on resumption.
  - `context-0-003-below-threshold-window-end+capture-discontinuity.wav` — SHA-256 `3bb45189821b58aec5f78cd837bbe66c125d50bd6a0232db7bbb96be5e94458b`
  - `context-0-032-representative-unflagged.wav` — SHA-256 `6c9ff2149d4936d44b441abe21305104cb56e0a1179e1aca164721c34e6f62c5`
  - `context-0-033-representative-unflagged.wav` — SHA-256 `6ad742edfbe33e0e5d65edf4cddce322cc92af256ca14b38e45f368cd333d52e`
  - `context-0-034-representative-unflagged.wav` — SHA-256 `24aa437ac29aa2280b98e3e8b274c5b5aa94fcfc7da122f8489db34f104c873c`

Remaining indexed excerpts, quiet/silence and strict frame-continuity disposition, physical and installed acceptance remain open.


## Preparation allocation investigation

The recorded offline render arrays retain individual allocation sizes and elapsed times. The pinned Tone 14.9.17 `Reverb` constructor calls `generate()`, with a default 0.01-second pre-delay. `generate()` creates a stereo offline context of decay plus pre-delay. The Homage, Soundtrack and Pulse-code Modulation fallbacks explicitly call `.generate()` after constructing their Reverb as well. At the measured 44.1 kHz stereo Float32 rate, 50.01 seconds is exactly 17,643,528 bytes and 15.01 seconds is exactly 5,295,528 bytes.

| Station | Matching impulse-duration observations | Allocation bytes / summed operation time | Remaining render observations / allocation bytes / summed time |
| --- | ---: | ---: | ---: |
| Homage | 4 × 17,643,528 B | 70,574,112 / 0.404 s | 3 / 33,981,596 / 16.192 s |
| Soundtrack | 30 × 17,643,528 B | 529,305,840 / 4.247 s | 16 / 215,145,180 / 113.098 s |
| Pulse-code Modulation | 56 × 5,295,528 B | 296,549,568 / 2.358 s | 29 / 217,994,628 / 37.276 s |

The allocation-size matches, together with the actual package source, identify repeated impulse-generation work as a concrete preparation investigation candidate. The matching counts also align with two generated impulses per requested authored render note (2, 15 and 28 notes respectively). The observer records render operations and sizes without labeling each effect or note, so causal attribution remains subject to a controlled candidate comparison. The summed timings may overlap, and the remaining long render work is also substantial. Preserve the authored reverb and its musical character during any later optimization and verify actual output against the baseline.

## Startup and installed baseline measurements

### Enough — paired reference and network baselines

The reference and network campaigns used paired browser-only pilot `20261221T213000Z` with #283 Didgeridoobeats, after #282 final measurement and archive closed. Both participants passed two live 14 GiB admission checks (Enough initial/final 15,605,648/15,561,672 KiB; Didgeridoobeats 15,587,636/15,588,324 KiB); the shared lock excluded the emulator and exclusive reference work. Actual recorded host samples (Enough n=75) show minimum/median available memory 13,130,016/14,563,600 KiB and sampled aggregate CPU busy p50/max 22.73/30.06%. The union of actual peer campaign overlap was 475.011/475.061 wall seconds during reference, 77.171/77.171 cached, 14.155/14.155 held25, 22.755/22.755 held5, 62.364/62.434 held1, 28.260/28.260 normal5 and 67.215/67.517 normal1. Both wrappers exited zero. The shared overlap JSON SHA-256 is `89bcf4717ba5a4addcfe21ac4f0e2e1499a1b3301a5c9bba8918fc7c61f814bd`, archived under `enough-shared-pilot-20261221T213000Z/` with exact dual admission, campaign events, host telemetry and derived summaries. This is a recorded paired profile, with a separate bounded exclusive comparator due the near-two-second cold threshold goal.

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 17 / 20 | 1.686 / 1.876 | 1.142 / 1.296 | 20 / 20 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 0.54 / 0.609 | 0.082 / 0.099 | 20 / 20 / 20 | 0 |
| 25 Mbps cached | 2 / 1 / 2 | 0.755 / 0.891 | 0.29 / 0.305 | 2 / 2 / 2 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 1.566 / 1.651 | 1.038 / 1.042 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 0.464 / 0.495 | 0.064 / 0.086 | 2 / 2 / 2 | 0 |
| 25 Mbps held index | 1 / 0 / 1 | 1.351 / 1.351 | 0.892 / 0.892 | 1 / 1 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 7.858 / 7.858 | 7.341 / 7.341 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 40.631 / 40.631 | 40.119 / 40.119 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 8.264 / 8.264 | 7.807 / 7.807 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 40.756 / 40.756 | 40.192 / 40.192 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 181 / 106 / 6 | 14.479 | 10 / 35.624 / 793.7 | 0 / — / — | 31.46 | 979.891 / 944.641 | 20.9 / 19.033 | 0 / 1107.6 / 7 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.61 | 959.715 / 941.605 | 21.223 / 18.107 | 0 / 3.5 / 2.8 |
| 25 Mbps cached | 169 / 94 / 93 | 0 | 10 / 35.624 / 795.3 | 0 / — / — | 27.38 | 1289.426 / 1133.859 | 20.822 / 15.584 | 0 / 235.9 / 7.2 |
| 25 Mbps cache-prime cold | 181 / 106 / 6 | 14.393 | 10 / 35.624 / 660.5 | 0 / — / — | 30.65 | 980.883 / 938.062 | 20.927 / 20.927 | 0 / 1001.1 / 6.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.59 | 960.219 / 937.953 | 21.592 / 17.914 | 0 / 3.5 / 2.9 |
| 25 Mbps held index | 166 / 91 / 0 | 13.862 | 10 / 35.624 / 963.6 | 0 / — / — | 28.06 | 933.719 / 899.184 | 21.879 / 18.126 | 64.5 / 793.8 / 7 |
| 5 Mbps held index | 147 / 72 / 0 | 10.266 | 10 / 35.624 / 746.3 | 0 / — / — | 39.96 | 894.234 / 886.488 | 21.22 / 15.086 | 69.6 / 7237.7 / 7.8 |
| 1 Mbps held index | 123 / 48 / 0 | 5.527 | 10 / 35.624 / 704.2 | 0 / — / — | 95.91 | 852.336 / 849.281 | 21.664 / 14.035 | 138 / 39944.7 / 7.4 |
| 5 Mbps normal | 178 / 103 / 12 | 13.223 | 10 / 35.624 / 796 | 0 / — / — | 48.26 | 949.691 / 940.695 | 20.708 / 18.33 | 0 / 7776.4 / 6.2 |
| 1 Mbps normal | 138 / 63 / 11 | 5.652 | 10 / 35.624 / 711.8 | 0 / — / — | 105.66 | 878.84 / 867.559 | 19.798 / 14.232 | 0 / 40136.6 / 6.6 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`enough-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 24 / 9 / 6 / 2367892 across 20 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`enough-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 2, 'completed': 18}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 9 / 9; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`enough-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 12 / 9 / 12 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`enough-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 24 / 9 / 6 / 2277743 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`enough-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 9 / 9; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`enough-unprepared-25`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 9 / 9 / 0 / 1721322 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`enough-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 9 / 9 / 0 / 1721373 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`enough-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 9 / 9 / 0 / 1721292 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`enough-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 24 / 9 / 12 / 1721161 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`enough-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 9 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 24 / 9 / 11 / 1721259 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The bounded exclusive five-pair raw comparator `enough-exclusive-repeat/` began after both paired wrappers and archive work closed, with measured pre-admission MemAvailable 16,400,400 KiB. All five cold attempts detected signal and completed the strict hold (p50/p95 1.611/1.809 s, readiness 1.069/1.359 s). All five warm attempts also detected signal and completed strict coverage (p50/p95 0.477/0.533 s, readiness 0.081/0.084 s). Ten attempts had zero missing/overlapping frames, clipping/abrupt-change windows or probe errors. Twenty indexed original-gain clips across ten receipt indexes and five unique raw contexts were retained with SHA-verified lossless readback. The exclusive sample is kept separate from the 20×20 paired reference population. Both profiles support the measured responsive source-only preparation behavior and constrain the initial target-near result; physical route and full 30-minute strict continuity remain open.

#### Enough — installed native baseline

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 5.322 | 6.712–6.763 | 8.705 | 69799 / 136622 / 154155 | — / 164389 / — | — |
| warm-replay | 1 / 1 / 0 | 1.505 | 2.907–2.973 | 8.709 | 174190 / 174190 / 171281 | — / 163707 / — | — |
| downloaded-cold | 1 / 1 / 0 | 0.687 | 1.897–1.959 | 8.728 | 146842 / 149780 / 150724 | 87018 / 171361 / 172251 | 1716295 |
| downloaded-warm | 1 / 1 / 0 | 0.586 | 2.708–2.756 | 8.693 | 150509 / 151268 / 150917 | 168088 / 174974 / 173984 | 1716295 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / 0, — / 20 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 12 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / 0, 0 / 84 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The fixture reported identical persistent config SHA-256 before/after and actual guest MemTotal 2,531,832 KiB. The saved Opus pack (1,716,295 bytes) matches its manifest exactly; both saved attempts retained airplane mode and Wi-Fi/mobile data disabled. All four conditions observed actual emulator PCM, none had complete initial attachment/packet coverage, and neither warm replay reused the service audio document. The two primes and four condition recordings are retained in six original indexes (12 original-gain clips) with SHA-verified lossless raw readback. The connected and saved candidate onset brackets remain engineering observations with physical and actual service-warm performance open. Native sample request/transfer/read/decode/render counters are unavailable as recorded in the harness.

The scoped native Chromium stream includes renderer-crash log lines at 21:49:22.061, 21:49:45.730 and 21:50:04.803 UTC. ActivityManager records the matching renderer kill reason as `isolated not needed` in each case. They follow the fresh, warm-prime and warm-replay final recorded probe samples respectively (21:49:18.678, 21:49:41.955 and 21:50:02.221 UTC), which were running signals before UI Stop. All four measured conditions observed requested post-onset output with no recorded harness playback failure. The observed lifecycle diagnostics do not establish a low-memory playback failure; a larger-guest comparator is therefore not required by this evidence. Physical lifecycle and sustained installed behavior remain to be tested.


### Nakaii — paired reference and network baselines

The reference and network campaigns used paired browser-only pilot `20261221T231300Z` with #283 Eyes Closed after #284 Stream fixture and archive quiet. Both passed two live 14 GiB admission checks (Nakaii initial/final 15,898,048/15,898,048 KiB; Eyes Closed 15,910,324/15,897,560 KiB). Nakaii's recorded 95 host samples show min/median available memory 11,298,096/12,987,212 KiB and aggregate sampled CPU busy p50/max 21.37/28.95%. The Nakaii reference intersected 531.696/531.765 wall seconds with Eyes Closed's reference; cached, held25/5/1 and normal5/1 overlap totals were 83.422, 19.126, 32.876, 116.728, 38.494 and 118.421 seconds respectively (their entire measured campaign durations). Eyes Closed's much longer stochastic reference continued after Nakaii exited, with 940.763/1,330.893 seconds peer overlap and no peer overlap in its cache and network screens. Both wrappers finished zero. The exact overlap JSON SHA-256 `8429c571eca82cdcf76125cfd2979e463d573d29cd892112020d2647bb48a38f` is retained under `nakaii-shared-pilot-20261221T231300Z/`, with admission, events, host telemetry and derived summaries. Nakaii's near-one-second warm miss and cold variability warrant a separate bounded exclusive comparator. The paired medians and p95 values remain recorded profile evidence; they are not pooled with the exclusive distribution.

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 19 / 20 | 3.94 / 6.958 | 2.808 / 5.856 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 15 / 20 | 1.151 / 1.211 | 0.081 / 0.088 | 20 / 20 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 1.698 / 1.731 | 0.553 / 0.591 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 3.874 / 4.046 | 2.738 / 2.862 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 1 / 2 | 1.129 / 1.202 | 0.076 / 0.08 | 2 / 2 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 5.289 / 5.289 | 4.122 / 4.122 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 19.254 / 19.254 | 18.093 / 18.093 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 93.765 / 93.765 | 92.638 / 92.638 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 19.595 / 19.595 | 18.478 / 18.478 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 92.426 / 92.426 | 91.298 / 91.298 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 221 / 146 / 21 | 18.104 | 35 / 158.831 / 3521.7 | 0 / — / — | 35.71 | 1122.266 / 1079.199 | 21.297 / 18.007 | 0 / 2763.1 / 17.6 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.28 | 1098.031 / 1086.207 | 21.7 / 19.584 | 0 / 3 / 7 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 35 / 158.831 / 4182 | 0 / — / — | 31.49 | 1370.98 / 1275.855 | 21.201 / 21.201 | 0 / 512.8 / 15.3 |
| 25 Mbps cache-prime cold | 221 / 146 / 21 | 17.971 | 35 / 158.831 / 3263.2 | 0 / — / — | 35.57 | 1127.484 / 1081.754 | 20.827 / 19.37 | 0 / 2694 / 17.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.33 | 1092.129 / 1063.809 | 21.516 / 17.586 | 0 / 2.8 / 6.4 |
| 25 Mbps held index | 191 / 116 / 0 | 17.604 | 35 / 158.831 / 3130.7 | 0 / — / — | 36.7 | 1078.027 / 1053.172 | 21.439 / 16.54 | 128.4 / 3940.4 / 16.1 |
| 5 Mbps held index | 191 / 116 / 0 | 16.965 | 35 / 158.831 / 3845.5 | 0 / — / — | 59.69 | 1033.992 / 1033.992 | 20.804 / 17.052 | 113.9 / 17905.4 / 17.7 |
| 1 Mbps held index | 155 / 81 / 0 | 11.421 | 35 / 158.831 / 3526.1 | 0 / — / — | 182.97 | 1004.664 / 1004.664 | 19.698 / 12.75 | 227.9 / 92362.4 / 18.9 |
| 5 Mbps normal | 221 / 146 / 27 | 17.604 | 35 / 158.831 / 3609.4 | 0 / — / — | 69.91 | 1104.219 / 1098.699 | 21.169 / 16.013 | 0 / 18434.1 / 17.9 |
| 1 Mbps normal | 187 / 112 / 26 | 11.422 | 35 / 158.831 / 3390.7 | 0 / — / — | 186.38 | 1012.148 / 992.914 | 19.821 / 13.302 | 0 / 91250.6 / 18.6 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`nakaii-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6169917 across 20 network receipts. Capture missing / overlapping 768/768, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`nakaii-reference`). Formats {'opus': 20}; outcomes {'completed': 15, 'capture-incomplete': 5}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 2560/2560, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`nakaii-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`nakaii-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6029443 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`nakaii-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`nakaii-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644685 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`nakaii-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644686 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`nakaii-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644742 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`nakaii-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 27 / 5644720 across 1 network receipts. Capture missing / overlapping 0/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`nakaii-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 26 / 5644709 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

The bounded exclusive five-pair raw comparator `nakaii-exclusive-repeat/` began after both paired wrappers and archive work closed, with measured pre-admission MemAvailable 15,925,460 KiB. All five cold attempts detected signal and completed the strict hold (p50/p95 3.992/4.419 s, readiness 2.823/3.220 s). All five warm attempts detected signal (p50/p95 1.190/1.206 s, readiness 0.078/0.080 s); four completed strict coverage and one retains paired 512-frame missing/overlapping coordinate flags. Ten attempts had zero clipping/abrupt-change windows or probe errors. Twenty indexed original-gain clips across ten receipt indexes and five unique raw contexts were retained with SHA-verified lossless readback. The exclusive sample remains separate from the paired twenty-attempt population. Its narrower cold range supports a profile-sensitive preparation-variability investigation while first-onset cold still misses the target. The warm threshold after near-immediate readiness is consistent with the authored approximately one-second initial attack offset; the target miss is retained and musical timing should be preserved. Strict continuity of the flagged windows and physical acceptance remain open.

#### Nakaii — installed native baseline

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 13.61 | 15.08–15.147 | 8.689 | 69395 / 136782 / 152860 | — / 300226 / — | — |
| warm-replay | 1 / 1 / 0 | 3.318 | 4.757–4.832 | 8.665 | 146064 / 149681 / 150395 | — / 318391 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.58 | 2.929–3.005 | 8.748 | 145526 / 148292 / 147380 | 92425 / 316859 / 302408 | 5626766 |
| downloaded-warm | 1 / 1 / 0 | 1.534 | 2.952–3.037 | 8.652 | 149919 / 150007 / 148967 | 305269 / 305269 / 295690 | 5626766 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 36 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 52 / 0, — / 64 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The persistent fixture config SHA-256 was unchanged and actual guest MemTotal 2,531,832 KiB. The saved Opus pack (5,626,766 bytes) matches the manifest; both saved attempts verified airplane mode, Wi-Fi and mobile data disabled. All four conditions observed actual PCM with requested post-onset hold duration, incomplete initial attachment and additional packet-coordinate flags on three paths. The connected cold capture had zero packet gaps but still lacked initial coverage. Both warm attempts recreated their service audio document. The two prime and four condition recordings retain six indexes (14 original-gain clips) with verified lossless raw readback. Complete native startup quantiles, physical route, and service-warm reuse remain open. Native sample request/transfer/read/decode/render counters are unavailable as recorded in the harness.

Chromium renderer log entries at 23:51:17.435, 23:51:44.032 and 23:52:04.870 UTC follow the fresh, warm-prime and warm-replay last observed running probes (23:51:14.790, 23:51:41.044, 23:52:01.887 UTC), with matching ActivityManager process kills for `isolated not needed`. All four measured paths observed output and recorded UI Stop without a playback attempt failure. These diagnostics do not establish a guest low-memory playback failure; no larger-profile comparison is warranted by them. Physical lifecycle and complete native audio coverage remain open.


### Homage — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 19.08 / 19.41 | 17.942 / 18.272 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 17 / 20 | 16.249 / 16.348 | 15.096 / 15.196 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 1 / 2 | 16.693 / 17.028 | 15.549 / 15.885 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 1 / 2 | 18.948 / 19.026 | 17.796 / 17.878 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 16.196 / 16.252 | 15.053 / 15.104 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 19.404 / 19.404 | 18.264 / 18.264 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 33.92 / 33.92 | 32.783 / 32.783 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 107.809 / 107.809 | 106.669 / 106.669 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 34.931 / 34.931 | 33.79 / 33.79 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 107.594 / 107.594 | 106.448 / 106.448 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 221 / 146 / 21 | 18.093 | 35 / 158.831 / 2763.3 | 7 / 99.712 / 13792.6 | 71.7 | 1842.898 / 1831.742 | 22.159 / 16.715 | 0 / 17909.8 / 8.5 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 6 / 99.712 / 13808.8 | 50.18 | 2590.484 / 2544.48 | 19.926 / 14.801 | 0 / 15083 / 4.6 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 35 / 158.831 / 2917.6 | 7 / 99.712 / 13787.5 | 67.17 | 3807.816 / 3787 | 21.059 / 15.26 | 0 / 15516.3 / 8.3 |
| 25 Mbps cache-prime cold | 221 / 146 / 21 | 18.057 | 35 / 158.831 / 2498.9 | 7 / 99.712 / 13770.3 | 72.01 | 1839.305 / 1820.895 | 21.309 / 14.156 | 0 / 17764.3 / 8.7 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 6 / 99.712 / 13843.7 | 48.95 | 2582.988 / 2484.289 | 20.325 / 14.375 | 0 / 15037 / 5.1 |
| 25 Mbps held index | 191 / 116 / 0 | 17.582 | 35 / 158.831 / 2703.9 | 7 / 99.712 / 13977.2 | 69.35 | 1796.969 / 1755.316 | 23.191 / 16.128 | 95.6 / 18134.5 / 8.7 |
| 5 Mbps held index | 191 / 116 / 0 | 17.582 | 35 / 158.831 / 3339.4 | 7 / 99.712 / 13815.7 | 95.89 | 1786.652 / 1748.891 | 20.76 / 14.564 | 62.7 / 32687.3 / 9.3 |
| 1 Mbps held index | 164 / 90 / 0 | 13.148 | 35 / 158.831 / 2626.8 | 7 / 99.712 / 13924.5 | 218.26 | 1757.148 / 1724.926 | 21.73 / 14.438 | 158.5 / 106470.6 / 9.7 |
| 5 Mbps normal | 221 / 146 / 27 | 17.582 | 35 / 158.831 / 2493.6 | 7 / 99.712 / 13852.7 | 104.3 | 1843.66 / 1832.836 | 22.054 / 13.092 | 0 / 33757.2 / 8.9 |
| 1 Mbps normal | 200 / 126 / 25 | 13.87 | 35 / 158.831 / 2819.3 | 7 / 99.712 / 14015.7 | 224.28 | 1775.527 / 1761.203 | 20.006 / 13.126 | 0 / 106413.8 / 9.6 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`homage-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6180241 across 20 network receipts. Capture missing / overlapping 1408/1408, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`homage-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 4480/4480, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`homage-cache`). Formats {'opus': 2}; outcomes {'completed': 1, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`homage-cache`). Formats {'opus': 2}; outcomes {'completed': 1, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6142728 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`homage-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`homage-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644686 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`homage-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644595 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`homage-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644574 across 1 network receipts. Capture missing / overlapping 1280/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`homage-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 27 / 5644249 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`homage-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 25 / 5644834 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The exclusive seven-campaign matrix held the reference lock with no other benchmark (admission 01:10:53.749 UTC at 15,933,524 KiB available). The campaign wrapper exited zero at 01:39:07.880 UTC. Recorded 170 host samples retain min/median available memory 11,979,212/13,998,412 KiB and aggregate CPU busy p50/max 14.16/18.46%. Exact phase start/end and host samples are archived under `homage-exclusive-telemetry/`. All 20 cold runs generated seven offline renders allocating 104,555,708 bytes (median summed 13.793 s), and all 20 warm runs generated six offline renders allocating 104,555,704 bytes (median summed 13.809 s) despite 34 sample-memory hits and zero warm decode events. Repeated expensive preparation and cached-media cold misses are consistent with the absent published rendered violin group; the measurements support preparing compatible renders ahead of playback and investigating retained prepared reuse while preserving reverb fidelity. All measured startup target misses remain recorded.

#### Homage — installed native baseline

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 31.539 | 33.006–33.059 | 8.736 | 68378 / 133351 / 129861 | — / 1071027 / — | — |
| warm-replay | 1 / 1 / 0 | 20.457 | 21.932–21.973 | 8.757 | 149470 / 154925 / 140442 | — / 1071708 / — | — |
| downloaded-cold | 1 / 1 / 0 | 19.149 | 20.537–20.608 | 8.688 | 158253 / 162343 / 119906 | 97414 / 1064600 / 1070929 | 5626766 |
| downloaded-warm | 1 / 1 / 0 | 18.628 | 20.029–20.1 | 8.669 | 126163 / 132355 / 118681 | 94027 / 1088778 / 1078477 | 5626766 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, — / 108 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The persistent fixture config SHA-256 remained unchanged and actual guest MemTotal was 2,531,832 KiB. Verified saved Opus packs of 5,626,766 bytes match the manifest exactly, with both saved journeys in airplane mode and Wi-Fi/data disabled. All four conditions observed actual PCM, with incomplete initial attachment and packet gaps in three paths, no harness playback failure, and both warm attempts recreating their service audio document. Native preparation remains costly even offline, with candidate output ~20 seconds after Play and peak sampled WebView PSS exceeding 1,064,000 KiB in every condition. This supports comparing compatible prepared renders in the installed paths. The two prime and four condition recordings retain six lossless-verified indexes and 27 indexed original-gain clips. Complete native startup, physical route, full continuity, and service-warm acceptance remain open. Native sample request/transfer/read/decode/render counters are unavailable as recorded in the harness.

Chromium renderer log entries at 01:41:24.784, 01:42:09.379 and 01:42:47.533 UTC follow the fresh, warm-prime and warm-replay last observed running probes (01:41:21.489, 01:42:07.083 and 01:42:44.547 UTC) and matching ActivityManager kills for `isolated not needed`. No playback failure or explicit attributable guest low-memory kill was recorded in these four candidate attempts; no larger-profile comparison is required by this evidence. Physical sustained and lifecycle behavior remain open.


### Spring Again — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 16 / 20 | 12.252 / 12.508 | 11.694 / 11.946 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 17 / 18 | 8.575 / 8.747 | 7.993 / 8.107 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 9.14 / 9.294 | 8.713 / 8.738 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 12.202 / 12.234 | 11.579 / 11.667 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 8.531 / 8.572 | 8.026 / 8.08 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 12.78 / 12.78 | 12.349 / 12.349 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 0 / 1 | 31.614 / 31.614 | 31.43 / 31.43 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 127.711 / 127.711 | 127.476 / 127.476 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 33.026 / 33.026 | 32.564 / 32.564 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 128.49 / 128.49 | 128.301 / 128.301 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 245 / 159 / 21 | 20.132 | 48 / 210.485 / 3778.5 | 13 / 60.208 / 6910.9 | 57.8 | 1284.594 / 1276.102 | 29.515 / 20.852 | 0 / 11668.8 / 2 |
| 25 Mbps warm | 12 / 1 / 1 | 0 | 0 / — / — | 11 / 60.207 / 6884.4 | 33.5 | 1424.043 / 1376.562 | 29.404 / 22.057 | 0 / 7982.3 / 1 |
| 25 Mbps cached | 195 / 109 / 106 | 0 | 48 / 210.485 / 3677.7 | 13 / 60.208 / 6949.8 | 52.68 | 1728.504 / 1484.254 | 30.371 / 22.843 | 0 / 8686.7 / 2 |
| 25 Mbps cache-prime cold | 245 / 159 / 21 | 20.13 | 48 / 210.485 / 3741.3 | 13 / 60.208 / 6840.4 | 56.02 | 1274.176 / 1274.176 | 28.119 / 16.483 | 0 / 11553.9 / 2 |
| 25 Mbps cache-prime warm | 12 / 1 / 1 | 0 | 0 / — / — | 11 / 60.207 / 6852.2 | 30.89 | 1423.297 / 1366.102 | 29.164 / 17.583 | 0 / 8012.9 / 1 |
| 25 Mbps held index | 215 / 129 / 0 | 19.62 | 48 / 210.485 / 3632.2 | 13 / 60.208 / 6949.9 | 53.36 | 1222.746 / 1212.188 | 30.494 / 26.393 | 82.7 / 12235.6 / 1.9 |
| 5 Mbps held index | 215 / 129 / 0 | 19.62 | 48 / 210.485 / 4018.7 | 13 / 60.208 / 7067 | 87.47 | 1215.254 / 1209.461 | 20.812 / 18.26 | 68.8 / 31335.2 / 2 |
| 1 Mbps held index | 194 / 109 / 0 | 15.907 | 48 / 210.485 / 3535.5 | 13 / 60.208 / 6816 | 240.47 | 1188.168 / 1188.168 | 22.278 / 19.888 | 169 / 127276.6 / 2.1 |
| 5 Mbps normal | 245 / 159 / 27 | 19.619 | 48 / 210.485 / 3632.6 | 13 / 60.208 / 6966.8 | 100.43 | 1285.398 / 1270.43 | 21.346 / 18.749 | 0 / 32536.9 / 2 |
| 1 Mbps normal | 226 / 140 / 25 | 16.023 | 48 / 210.485 / 3666.5 | 13 / 60.208 / 6988.7 | 261.02 | 1217.105 / 1196.305 | 21.63 / 15.865 | 0 / 128273.2 / 2 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`spring-again-reference`). Formats {'opus': 20}; outcomes {'completed': 16, 'capture-incomplete': 4}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 77 / 47 / 21 / 8294670 across 20 network receipts. Capture missing / overlapping 768/768, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`spring-again-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'no-signal': 2, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 47 / 47; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 4608/4608, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`spring-again-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`spring-again-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 77 / 47 / 21 / 8293346 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`spring-again-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 47 / 47; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 640/640, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`spring-again-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 47 / 47 / 0 / 7757764 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`spring-again-unprepared-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 47 / 47 / 0 / 7757397 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`spring-again-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 47 / 47 / 0 / 7757463 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`spring-again-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 77 / 47 / 27 / 7757034 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`spring-again-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 47 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 77 / 47 / 25 / 7757298 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

The exclusive seven-campaign wrapper admitted at 01:46:35.119 UTC with 15,030,240 KiB MemAvailable and finished zero at 02:12:50.361. Its 158 recorded host samples show min/median available 13,585,136/14,581,940 KiB, sampled aggregate CPU busy p50/max 12.86/17.72%. Exact phase/host records are archived under `spring-again-exclusive-telemetry/`. Every cold iteration performed 13 offline renders allocating 63,132,380 bytes (median summed 6.911 s), and every warm iteration 11 renders allocating 63,131,864 bytes (median 6.884 s) despite all 47 source URLs cached and zero warm decode. Preparation target misses persist even on media cache.

Two independent warm attempts (05 and 12) reported Playing but had no digital threshold crossing for the full 90-second post-readiness observation. `spring-again-reference/warm-no-signal-analysis.json` derives exact individual receipts, signal-file SHA-256 hashes and control timing without changing the originals. Both measured all-zero peak and sum-of-squares in every sampled window, with zero browser/probe errors.

| Warm attempt | Ready / Play-to-Stop (s) | Captured seconds / sampled windows / post-Play pre-Stop windows | Missing / overlap frames | Max peak / nonzero windows | Receipt SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 05 | 8.085 / 99.010 | 100.673 / 991 / 975 | 512 / 512 | 0 / 0 | `52024c88945c58a43ffaad514305b35fcef2ef5489f42f269fa823934afbc334` |
| 12 | 8.068 / 98.857 | 100.470 / 989 / 974 | 384 / 384 | 0 / 0 | `5cfb0bbcc63e72427eb8e5c759d2f2e3f6e95af09459e2fa1edba828a217a8db` |

Both warm attempts used 47 cached source URLs, zero decode calls and 11 offline renders, then entered Playing and ended via ordinary Stop. In the complete 20-attempt warm denominator two no-signal outcomes remain explicit and first-threshold percentiles use the 18 observed signals. The repeated zero-window observations are unexpected for the authored immediately repeating piano phrase and suggest an intermittent playback or capture-path defect. Raw PCM was not retained in these original standard short attempts and strict capture coordinates were incomplete; attribution and full audible disposition remain open. A separately scoped five-pair raw comparator is authorized to investigate recurrence without changing runtime behavior.

#### Spring Again — bounded exclusive raw recurrence

The separately admitted five-pair raw comparator `spring-again-exclusive-repeat/` used 25 Mbps with 90-second first-signal wait and pre-admission 15,891,052 KiB MemAvailable. Cold p50/p95 12.268/12.499 s, readiness 11.651/11.921 s, all five observed and four strict-complete. Warm p50/p95 among four signal observations 8.614/8.646 s, readiness p50/p95 over all five 8.006/8.058 s, four strict-complete and one `no-signal`. No clipping or abrupt-change candidates. The new five-pair distribution remains separate from the original twenty-attempt warm denominator.

The comparator pair05 warm raw recording independently repeated the zero-output event with Playing readiness 8.0578 s, ordinary Stop after 98.8674 s, 47 source memory hits, no decode, 11 offline renders and no browser/probe errors. Its strict coordinates retain 768 missing and 768 overlapping frames. Actual same-context raw PCM offsets were read back for every recorded frame. The `exact-zero-raw-readback.json` includes original receipt and signal hashes, controls, warm/cold slices and raw snapshot/byte checks. The final raw 44,083,200-byte file SHA-256 `21f32b6b4fe8f81fc0024e0da1325cca5bd7fc244a42fc8599636dd536ae8ad8` matches lossless decompressed readback; guarded snapshot expected and available both 44,047,360 bytes.

| Observed raw window interval | Half-open raw frame offsets | Frames / seconds | Float32 samples / nonzero samples | Peak / RMS |
| --- | --- | --- | --- | --- |
| Same context preceding cold | 232,960–1,070,720 | 837,760 / 18.997 | 1,675,520 / 595,578 | 0.055459 / 0.007716 |
| All 990 warm windows | 1,070,720–5,505,920 | 4,435,200 / 100.571 | 8,870,400 / 0 | 0 / 0 |
| Full post-Play pre-Stop windows | 1,079,680–5,434,240 | 4,354,560 / 98.743 | 8,709,120 / 0 | 0 / 0 |
| Full post-readiness pre-Stop windows | 1,433,600–5,434,240 | 4,000,640 / 90.717 | 8,001,280 / 0 | 0 / 0 |

The cold observation detected music 11.835 s after Play. Every actual captured warm sample in the enumerated intervals was exactly zero. This confirms repeated sustained loss of observed destination output in the bounded raw run, with strict timestamp-coordinate and direct transducer coverage still open. The ten original-gain receipt indexes contain 32 excerpts across five unique losslessly archived raw contexts. The cold representative and silent warm middle/end clips are indexed separately. No owner listening on these new short comparator excerpts is claimed.

The pinned Spring Again 5.2.0 piece `dist/esm.js` SHA-256 `282f47e511c561ad4415396ccd8369d9d059d88809ccc1fe2a5fef512b7b6ac0` uses a nonempty phrase and 5–7 notes/second. Its `repeat` helper begins with `schedule()` and uses `Transport.scheduleOnce` without an explicit initial time, then reschedules after the phrase interval. The live piano phrase should begin and repeat without an authored 90-second opening rest, and the healthy cold and warm observations support that interpretation. Scheduler/graph/lifecycle or capture-route attribution still requires controlled causal verification before modification. Preserve the intended phrase, mutations, string probability and delay. The original two warm failures and independent raw reproduction remain a concrete playback defect investigation for catalog ranking.


#### Spring Again — installed synthetic native paths

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 67062 / 134522 / — | — / 426053 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 148186 / 151614 / — | 99737 / 407719 / — | 7732785 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 7732785 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / —, — / 36 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / —, 0 / 92 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default attempts failed to observe the threshold, including both saved attempts with verified 7,732,785-byte pack and airplane mode enabled (Wi-Fi and mobile data disabled). Neither warm attempt passed its independent priming stage, so actual warm replay and reuse were unavailable. The four original capture payloads are retained even though they never crossed the signal threshold. Exact decoded PCM readback before lossless compression found 32.961 / 33.037 / 33.030 / 33.035 s respectively, 48 kHz stereo signed 16-bit, with peak exactly 2 integer sample units in every capture (449 / 680 / 728 / 595 nonzero samples). These incomplete, nearly silent payloads and null station ID in all last Web Audio probes support a failed start in the synthetic fixture. They do not establish continuity for the time outside the payload, and their amplitude differs from the web exact-zero measurement. Both warm priming attempts are recorded in their separate `attempt-1-prime.json` receipts, peak WebView PSS 392,277 / 428,156 KiB respectively.

The connected fresh/prime renderer closures occur 59.547 / 59.537 s after Play dispatch, with the recorded death reason `isolated not needed` and Chromium crash code -1. The saved fresh/prime last live probes occurred at 60.083 / 59.930 s after Play dispatch, with later isolated renderer cleanup alongside the harness restart. Immutable source `native/android/app/src/main/java/com/atmoshaper/app/NativeAudioService.kt:206,371–375,505–516,612` has a 60-second startup deadline and station-failure cleanup which can destroy the WebView through `NativeAudioEngine.kt:110–114`. The deadline and observed timing match a watchdog/cleanup hypothesis. The logs contain no contemporaneous attributed LMK or guest pressure signal for these playback failures, so a larger guest comparison is not justified here. Playback failure cause and the independent browser warm silent-start defect remain open. Default fixture stopped and persistent config SHA-256 `822876c2c4c4619756f8b4f0b8d5a4864f62d504da05fb8b0ebecb41aecbb295` was rechecked unchanged.

Archive paths under `test-results/music-performance-275/281/` are `spring-again-native-fresh-cold`, `spring-again-native-warm-replay`, `spring-again-native-downloaded-cold`, `spring-again-native-downloaded-warm`, `spring-again-native-cached-media`, and `spring-again-native-launch-receipts`. The latter contains `spring-again-native-diagnostic.json` with exact original PCM and receipt hashes, sample counts, last probes, host/fixture diagnostics and timing. All six completed directories were SHA-verified after archival. Native audible quality is unresolved because no signal was observed by the threshold detector. No additional owner listening conclusion is claimed.


### Pulse-code Modulation — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 19 | 41.403 / 42.991 | 40.031 / 41.581 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 19 / 20 | 38.017 / 38.238 | 36.671 / 36.906 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 38.581 / 39.017 | 37.24 / 37.651 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 41.292 / 42.937 | 39.956 / 41.442 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 37.812 / 37.991 | 36.498 / 36.698 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 42.99 / 42.99 | 41.352 / 41.352 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 62.264 / 62.264 | 60.972 / 60.972 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 158.96 / 158.96 | 157.619 / 157.619 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 62.506 / 62.506 | 61.176 / 61.176 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 157.647 / 157.647 | 156.361 / 156.361 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 230 / 155 / 21 | 19.525 | 44 / 198.005 / 3325.3 | 85 / 490.708 / 31057.7 | 126.44 | 3901.895 / 2755.992 | 27.06 / 18.453 | 0 / 40001.4 / 6.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 84 / 490.708 / 31076.4 | 102.82 | 3825.043 / 2913.66 | 26.978 / 18.108 | 0 / 36655.3 / 4.4 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 44 / 198.005 / 4035.2 | 85 / 490.708 / 30837.4 | 120.23 | 4342.738 / 2633.262 | 26.807 / 14.398 | 0 / 37210 / 5.9 |
| 25 Mbps cache-prime cold | 230 / 155 / 21 | 19.493 | 44 / 198.005 / 3172.3 | 85 / 490.708 / 30738.2 | 123.6 | 3913.746 / 2392.363 | 27.423 / 16.476 | 0 / 39927.6 / 5.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 84 / 490.708 / 30954.5 | 99.06 | 3813.16 / 2691.312 | 24.895 / 21.005 | 0 / 36483.9 / 4.1 |
| 25 Mbps held index | 200 / 125 / 0 | 19.055 | 44 / 198.005 / 3234.6 | 85 / 490.708 / 31073.6 | 126.67 | 3732.641 / 2314.352 | 27.769 / 14.437 | 71.6 / 41251.7 / 5.8 |
| 5 Mbps held index | 200 / 125 / 0 | 19.055 | 44 / 198.005 / 3200.4 | 85 / 490.708 / 30942.8 | 161.67 | 3979.441 / 2316.438 | 22.978 / 15.753 | 96.5 / 60845.4 / 6.2 |
| 1 Mbps held index | 200 / 125 / 0 | 19.055 | 44 / 198.005 / 3541.7 | 85 / 490.708 / 31053.1 | 316.33 | 3801.363 / 1909.699 | 22.319 / 14.598 | 267.4 / 157321 / 7.2 |
| 5 Mbps normal | 230 / 155 / 27 | 19.055 | 44 / 198.005 / 3195.5 | 85 / 490.708 / 31213.7 | 163.21 | 3747.48 / 2255.93 | 22.268 / 14.476 | 0 / 61144.4 / 6.2 |
| 1 Mbps normal | 228 / 154 / 27 | 19.054 | 44 / 198.005 / 3373.9 | 85 / 490.708 / 31040.8 | 319.13 | 3567.273 / 2247.461 | 22.298 / 15.621 | 0 / 156330.9 / 6 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`pulse-code-modulation-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 1, 'no-signal': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 73 / 43 / 21 / 7678071 across 20 network receipts. Capture missing / overlapping 1664/1664, clipping / abrupt windows 0/0.
  Recorded errors {'Error: No available buffers for note: NaN': 1}, probe errors {}, UI failed state after Play (ms) [].
- **25 Mbps warm** (`pulse-code-modulation-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 43 / 43; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1280/1280, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`pulse-code-modulation-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`pulse-code-modulation-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 73 / 43 / 21 / 7643659 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`pulse-code-modulation-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 43 / 43; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`pulse-code-modulation-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 43 / 43 / 0 / 7184609 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`pulse-code-modulation-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 43 / 43 / 0 / 7184747 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`pulse-code-modulation-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 43 / 43 / 0 / 7184635 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`pulse-code-modulation-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 73 / 43 / 27 / 7184591 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`pulse-code-modulation-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 43 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 73 / 43 / 27 / 7184486 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

All seven exclusive campaigns ran from 02:34:01.875 to 03:23:51.668 UTC, no other benchmark. Host 299 ten-second samples, MemAvailable min/median 11,571,324/13,524,272 KiB, CPU busy median/max 14.53/17.98%. The browser repeats 514,544,196 bytes of render allocation across all cold activations (85 operations, median summed render 31.058 s), and the warm median 84 operations allocates essentially the same bytes and consumes 31.076 s despite the runtime's 43/43 decoded source memory hits and zero decodes. Cached page restart still incurs 85 renders. Preparation dominates measured 25 Mbps latency, while throttled media delivery substantially increases the held and normal 1 Mbps onsets. Preserve authored reverb, low-register drones, piano/guitar chord textures and musical identities while reducing preparation and fixing verified startup failures.

One cold attempt (pair 10) reached readiness at 41.834 s but no threshold in its 132.812 s observation (Play-to-Stop 132.959 s). It reports all 1,325 detector windows below threshold, peak and maximum delta zero, 5,936,000 captured frames and paired 384/384 frame coordinates, no probe error, and browser error `Error: No available buffers for note: NaN`. Original window receipt `pulse-code-modulation-reference/generative-fm-pulse-code-modulation-10-cold.json` SHA-256 `08dc50a59a0721672289dc5fc9783f3339e18a9c26fa95fa9009c509fa835f6a` is bound by `no-signal-nan-analysis.json`. It contains 85 renders, 514,544,196 allocated output bytes and 31.260 s summed render, 44 decoded inputs. The short reference retains window data without original raw PCM. The paired warm attempt recovered signal, and the other 19 cold and all 20 warm attempts observed thresholds. This is a functional failed-start observation plus browser exception. Strict initial/post-onset continuity and audibility outside the detector scope remain open.

The exact installed `@generative-music/piece-pulse-code-modulation` ESM SHA-256 `29674a276073f743536c0d01d7c223345df2a824ab759780ac23b5295b1b4eac` shows that `getSimilarPitchClasses()` filters compatible scale members with stochastic probability and can yield empty pitch classes. In `playChord()`'s scheduled callback, the first note is chosen from potentially empty `notes`, and a second pitch is selected from notes excluding the first pitch class without guarding an empty list. Utilities `getRandomElement([])` returns `undefined` and `getPitchClass(undefined)` returns `null`; the concatenated invalid note can reach Tone's `Sampler._findClosest()` and throw the observed NaN error. These statements occur before scheduling the next `playChord(nextNotes)`, providing a plausible path to truncated recurrence when initially no drone gains are opened. Exact RNG state and failing branch were not captured. A bounded five-pair raw comparator is authorized for the observed exception/no-signal outcome. No source has been modified.

The seventh campaign wrapper and all eight closed web/telemetry directories have completed SHA-verified archival. Retain these 40 attempted reference starts in the original distribution regardless of the separate comparator.

#### Pulse-code Modulation — bounded exclusive raw comparator

The separately guarded 25 Mbps five-pair `pulse-code-modulation-exclusive-repeat` campaign (03:25–03:34 UTC, prelaunch MemAvailable 14,783,016 KiB) repeated the reference conditions with raw destination PCM, extended 360 s setup/startup and 90 s signal wait. All 10 threshold observations completed the measured strict short hold. Cold p50/p95 41.423/41.606 s (5/5), warm 38.210/38.245 s (5/5). No browser or probe error recurred in these 10 observations. All retained windows report zero clipping or abrupt-change candidates, with total frame-coordinate flags 768/768 cold and 256/256 warm (outside the completed strict hold). The recording indexes bind all 10 receipt sources and 43 original-gain excerpts to 5 lossless raw contexts. Archive SHA verification completed on 105 files (120,750,254 bytes). No new owner listening receipt is claimed. The original 1/20 observed cold no-signal and NaN exception remains unresolved despite the five-repeat sample returning signal every time; stochastic score failure and full fidelity/physical continuity remain open.

#### Pulse-code Modulation — installed synthetic native default guest

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531828 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 67700 / 134992 / — | — / 2122946 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 147258 / 152430 / — | 99601 / 2256754 / — | 7161893 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 7161893 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / —, — / 108 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / —, 0 / 104 / —. PCM attachment covered true, service session reused —, packet timestamp discontinuities 89, coverage reasons ['timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default path attempts failed before the station was observed. Both warm attempts failed at priming, so actual replay and session reuse remained unavailable. Both saved paths had verified 7,161,893-byte pack and airplane mode enabled with Wi-Fi/data disabled. Exact decoded PCM payloads (original 48 kHz stereo signed 16-bit) retained 33.033 / 33.101 / 33.077 / 32.985 s, with peak 2 / 2 / 2 / 4 integer sample units and 471 / 6,562 / 6,540 / 7,316 nonzero samples. These are partial, near-zero signals under the station threshold, not complete audible timelines. Peak WebView PSS 2,122,946 / 2,158,113 / 2,256,754 / 2,204,777 KiB in four attempts including primes approached actual 2,531,836 KiB guest RAM. Native ready and onset remain unobserved.

Contemporaneous guest `am_low_memory` records for every attempt (7/12/10/10 combined memory pressure and target renderer death events), together with repeated unrelated guest process deaths, preceded renderer deaths 49.869 / 40.197 / 40.599 / 38.442 s after Play dispatch, all before the source's 60 s startup deadline. There is no explicit attributed `lmkd` target kill record; pressure and renderer failure correlation is directly observed. Saved pack and cache availability do not remove preparation/pressure in this fixture. The exact per-attempt evidence, raw hashes, pressure and renderer log lines, sample counts and last live probe records are indexed in `pulse-code-modulation-native-launch-receipts/pulse-code-modulation-native-diagnostic.json`. The four path and unavailable cached-media receipts plus launch bundle were SHA-verified and fixture stopped by 03:44 UTC with persistent config SHA unchanged. Based on the observed memory pressure and failed starts, a bounded two-cold-path 4 GiB transient comparator is authorized. Default failures remain the original denominator.

#### Pulse-code Modulation — bounded larger guest cold comparator

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013808 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 44.788 | 50.81–50.882 | 8.668 | 75675 / 142989 / 124002 | — / 3213263 / — | — |
| downloaded-cold | 1 / 1 / 0 | 41.978 | 45.544–45.605 | 8.645 | 153448 / 154451 / 114646 | 100380 / 3210943 / 3215187 | 7161893 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 60 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 108 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 8, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.

Exact two-cold-path 4 GiB transient override admitted 03:45:29 UTC (MemAvailable 15,094,500 KiB). Connected and verified saved cold both observed threshold candidates with 8.668/8.645 s captured after onset, compared with both default cold failures. Peak measured renderer PSS exceeded 3.21 million KiB in both larger-guest runs, above the default guest's total RAM. Native readiness and signal latency remained many seconds beyond targets; strict startup and packet continuity remained incomplete, and no broader device performance conclusion is available. The saved test had the same verified 7,161,893-byte pack, airplane mode with Wi-Fi and data disabled. A contemporaneous `am_low_memory` event still occurred in the larger saved path but the attempt completed its candidate hold without playback failure. These data support memory-sensitive preparation and the need for memory reduction. They do not identify a particular allocation as the cause of the default failure. No larger warm path was added; the two cold comparisons provide the intended discrimination and the default warm attempts remain failed at priming. Two raw receipt indexes and eight original-gain native excerpts are SHA-bound, and the three comparator campaign/launch directories were archived with verification. The exact fixture stopped by 03:48:50 UTC and persistent config hash matched unchanged. Native listening, complete coverage, repeatability and real device acceptance remain open.


### Soundtrack — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 17 / 20 | 98.73 / 99.184 | 97.509 / 97.976 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 19 / 20 | 97.807 / 98.382 | 96.588 / 97.165 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 97.744 / 97.792 | 96.51 / 96.566 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 98.431 / 98.633 | 97.229 / 97.409 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 97.461 / 97.615 | 96.233 / 96.419 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 98.998 / 98.998 | 97.762 / 97.762 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 103.829 / 103.829 | 102.631 / 102.631 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 130.088 / 130.088 | 128.869 / 128.869 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 103.926 / 103.926 | 102.713 / 102.713 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 131.5 / 131.5 | 130.273 / 130.273 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 201 / 126 / 16 | 14.366 | 20 / 49.7 / 1031.5 | 46 / 709.964 / 87795.5 | 267.74 | 4934.402 / 3559.59 | 21.334 / 14.254 | 0 / 97479.9 / 5.8 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 45 / 709.964 / 88212.7 | 249.73 | 5069.316 / 3383.84 | 19.943 / 15.053 | 0 / 96567.8 / 4.3 |
| 25 Mbps cached | 179 / 104 / 102 | 0 | 20 / 49.7 / 1091.1 | 46 / 709.964 / 87697.3 | 261.53 | 5224.738 / 3418.992 | 19.946 / 14.366 | 0 / 96479.9 / 5.3 |
| 25 Mbps cache-prime cold | 201 / 126 / 16 | 14.28 | 20 / 49.7 / 888.5 | 46 / 709.964 / 87473.3 | 265.77 | 4937.387 / 3220.465 | 20.962 / 14.426 | 0 / 97199.3 / 5 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 45 / 709.964 / 88267.6 | 248.12 | 5046.672 / 3708.012 | 17.466 / 15.397 | 0 / 96216.9 / 3.8 |
| 25 Mbps held index | 176 / 101 / 0 | 14.102 | 20 / 49.7 / 1020.1 | 46 / 709.964 / 87763.5 | 267.74 | 4757.711 / 3225.059 | 21.959 / 14.12 | 52.7 / 97677.3 / 6.4 |
| 5 Mbps held index | 176 / 101 / 0 | 14.102 | 20 / 49.7 / 968.7 | 46 / 709.964 / 88080.8 | 278.47 | 4909.598 / 3166.008 | 21.913 / 13.457 | 62.3 / 102536.7 / 5.8 |
| 1 Mbps held index | 174 / 100 / 0 | 14.101 | 20 / 49.7 / 985.2 | 46 / 709.964 / 88078.8 | 326.44 | 4577.66 / 3205.629 | 21.677 / 15.043 | 171.2 / 128666.9 / 5.8 |
| 5 Mbps normal | 201 / 126 / 22 | 14.102 | 20 / 49.7 / 1376.7 | 46 / 709.964 / 87850.8 | 282.67 | 4782.699 / 3234.488 | 20.967 / 15.107 | 0 / 102680.9 / 6.1 |
| 1 Mbps normal | 199 / 125 / 20 | 14.101 | 20 / 49.7 / 1264.9 | 46 / 709.964 / 88014.5 | 334.32 | 4608.938 / 3236.844 | 20.193 / 15.271 | 0 / 130242.1 / 5.8 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`soundtrack-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 44 / 19 / 16 / 2272336 across 20 network receipts. Capture missing / overlapping 1792/1792, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`soundtrack-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 19 / 19; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 2176/2176, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`soundtrack-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 19 / 21 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`soundtrack-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 44 / 19 / 16 / 2182270 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`soundtrack-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 19 / 19; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`soundtrack-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 19 / 19 / 0 / 1995574 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`soundtrack-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 19 / 19 / 0 / 1995623 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`soundtrack-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 19 / 19 / 0 / 1995548 across 1 network receipts. Capture missing / overlapping 896/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`soundtrack-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 44 / 19 / 22 / 1995391 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`soundtrack-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 19 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 44 / 19 / 20 / 1995496 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

All seven exclusive campaigns ran from 03:49:40.539 to 05:24:19.579 UTC, with the 20×20 reference taking 4,357.401 seconds. Host telemetry 568 ten-second samples, min/median MemAvailable 9,263,620 / 10,757,576 KiB, CPU busy median/max 14.94/19.90%. Host swap reached zero free, with no observed cumulative host OOM kills. All cold entries performed 46 offline operations and allocated 744,451,020 render bytes, with nearest-rank median summed render time 87.796 s. All warm entries performed 45 operations allocating 744,451,016 bytes and nearest-rank median 88.213 s despite all 19 sample URLs being source-memory hits and zero decode. Cached page restart repeated the heavy render. Browser peak sampled median process RSS exceeds 4.8 GiB in both cold and warm phases. This preparation path is a high priority candidate for render reuse/preparation changes, preserving 50-second authored reverb, sustained bowed textures, glockenspiel material and silence/decay behavior. Existing selected-media transfer itself is approximately 2 MB and the 1 Mbps normal first-signal 131.500 s still includes nearly 88 s rendering. All original reference attempts observed signal, with four incomplete strict holds and no probe/browser errors. No separate repeat needed to establish this stable, severe measured startup miss. All eight closed web and telemetry directories were archive SHA-verified.

#### Soundtrack — installed synthetic native default guest

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 62658 / 132287 / — | — / 2727701 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 154826 / 158358 / — | 93509 / 2474623 / — | 1986910 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 1986910 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default path attempts failed to observe the station. Both warm attempts failed at independent priming, so actual replay and service reuse were unavailable. Verified saved pack 1,986,910 bytes, airplane mode with both Wi-Fi and mobile data disabled, did not resolve startup. Exact original decoded PCM payloads captured 33.032 / 33.134 / 33.028 / 33.097 s, 48 kHz stereo signed 16-bit peak 2 integer units each, with 377 / 7,407 / 274 / 5,627 nonzero samples. These incomplete near-zero recordings establish no threshold observed during the available digital payload, without proving continuous physical silence outside that payload. Peak sampled aggregate WebView PSS 2,727,701 / 2,015,207 / 2,474,623 / 2,711,059 KiB includes the two priming attempts, with the guest total RAM 2,531,836 KiB. The launch and per-condition event snapshots retain directly observed `am_low_memory` and guest process deaths associated with all four attempts. Target renderer death occurred 55.972 / 40.234 / 43.717 / 47.797 s after Play dispatch, before the source's 60 s startup deadline. No explicit attributed `lmkd` target kill line is present. The per-condition snapshots are used because the stream itself ceased earlier than the last two paths. The diagnostic `soundtrack-native-launch-receipts/soundtrack-native-diagnostic.json` retains sample counts, raw and receipt SHA hashes, timings, pressure/renderer events and exact source hypothesis. All six default campaign/launch directories are SHA verified, exact fixture stopped and configuration hash preserved by 05:33 UTC. Given pressure and four failed starts, the approved bounded 4 GiB two-cold comparison will distinguish whether a larger guest permits observed output or merely defers failure to the existing deadline. Original default failures remain recorded.

#### Soundtrack — bounded larger guest cold comparator

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013808 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 75527 / 141720 / — | — / 3604659 / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 149071 / 150893 / — | 90448 / 3621536 / — | 1986910 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1035, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.

The larger-guest connected and verified-saved cold attempts also both failed before readiness or observed threshold. Host preflight 15,054,232 KiB at 05:34:27 UTC, actual guest MemTotal 4,013,808 KiB. Peak sampled WebView PSS 3,604,659 / 3,621,536 KiB and contemporaneous `am_low_memory` events still occurred. The last live probe in the connected attempt was 59.733 s after dispatch (AudioContext suspended, currentTime zero, null station ID). The renderer killed with reason `isolated not needed` at 59.205 s and death at 59.399 s; asynchronous observation ordering is retained. Saved attempt last probe 60.076 s after dispatch (running, peak zero, null station ID), followed by page closure and later fixture-stop-associated renderer cleanup. The existing 60 s native startup deadline and cleanup path support the timeout hypothesis in these larger attempts; guest pressure was also present, so a unique failure cause remains unresolved. The larger guest does not yield audio here. The measured web generation takes approximately 99 s even under an exclusive profile, beyond the existing native startup deadline.

Original incomplete PCM captured 33.030 / 33.785 s, peak 2 signed-16-bit sample units (231 / 65,668 nonzero samples). The exact verified saved pack remains 1,986,910 bytes, airplane mode on and Wi-Fi/data disabled. The raw payload and packet receipts remain preserved and neither generated an observed station threshold. Archive `soundtrack-4g-native-launch-receipts/soundtrack-4g-native-diagnostic.json` binds original receipts, PCM hashes and event timing. All three directories were SHA-verified. Fixture stopped by 05:40 UTC with the persistent config unchanged. No larger warm attempts were added. Soundtrack has severe measured preparation and guest pressure across both guest sizes, and installed startup remains failed under the current deadline. Preserve musical intent and reassess actual audio and device acceptance after approved implementation changes.

## Cohort baseline disposition and remaining acceptance

All six stations have independently scheduled 1,800-second post-onset browser holds. All six have completed the required engineering startup matrices and attempted installed paths, including documented failures and scoped comparators. All measurements were made against the immutable unoptimized web build and APK. A final independent audit completed at 05:42:22 UTC on December 22 and read back and losslessly decoded 60 distinct original PCM contexts (4,432,990,032 bytes), verified original and compressed PCM checksums for 80 indexed receipt sources, 471 original-gain WAV excerpts, all 48 metadata receipts, and the exact 25 owner-selected excerpt hashes. It also verified each campaign assignment, original sample count/denominator, source/build binding, downloaded connectivity, recorded fixture configuration restoration, paired web admission and archived comparator receipts. The SHA-verified audit script, result and zero exit receipt are retained in `test-results/music-performance-275/281/final-cohort-audit/`.

Across the six original web short matrices there were 306 attempted starts (six times 20 cold, 20 warm, two cold/warm/cached triplets and five network screens), 303 observed thresholds and 270 strict completed short captures. The distinct 40 bounded additional web comparison attempts yielded 39 threshold observations and 37 strict completed captures. All six sustained holds observed audio and independently remained capture-incomplete. All 24 default synthetic native path attempts and six unavailable native media-cache conditions have receipts. Enough, Homage and Nakaii each produced all four candidate threshold observations, while Spring Again, Pulse-code Modulation and Soundtrack each failed both initial cold paths and both warm priming stages. The four additional authorized 4 GiB cold observations produced two incomplete candidates for Pulse-code Modulation and two failed starts for Soundtrack. No native path met complete PCM coverage. The selected web listening receipts are six owner responses over 25 clips, scoped to clicks, pops, distortion and abrupt changes through Dell laptop speakers. All other indexed events, full PCM continuity, fidelity and installed/physical quality acceptance remain open.

| Station | Web startup/cache/network result | Installed Android result | Remaining listening / physical / continuity items | Baseline disposition candidate |
| --- | --- | --- | --- | --- |
| Enough | Recorded paired 20×20/cache/network matrix and separate exclusive five-pair comparator | Recorded all four default native candidate paths and verified saved pack; strict PCM/reuse incomplete | Five selected web excerpts reviewed; remaining indexed events, complete frame and physical/device path | Source-only 0 offline renders, 1.836 s first signal in one observed hold; preserve linear attack, measure repeatability and actual route. |
| Homage | Recorded exclusive 20×20/cache/network matrix | Recorded all four default native candidate paths and verified saved pack; strict PCM/reuse incomplete | Four selected web excerpts reviewed; remaining indexed events, coverage and physical paths | Rendered violin fallback 7 offline renders/20.885 s activation; prioritize preparation and warm replay evidence, preserve long reverb. |
| Nakaii | Recorded paired 20×20/cache/network matrix and separate exclusive five-pair comparator | Recorded all four default native candidate paths and verified saved pack; strict PCM/reuse incomplete | Four selected web excerpts reviewed; remaining indexed events, coverage and physical paths | Source-only 0 offline renders, 4.455 s threshold and 3.324 s readiness; investigate delivery and expected authored timing. |
| Soundtrack | Recorded exclusive 20×20/cache/network matrix; all observed, four strict coverage incomplete | All four default attempts failed, observed guest pressure; bounded 4 GiB both cold attempts failed under original deadline | Four selected web excerpts reviewed; remaining indexed events, coverage and physical paths | High-priority 90-minute concurrent test candidate: 130.000 s first signal, 128.777 s activation, 46 offline renders, 744 MB allocated render bytes, 4.445 GB peak sampled RSS. |
| Spring Again | Recorded exclusive 20×20/cache/network matrix; two exact-zero warm detector misses and bounded raw comparator recurrence | All four default attempts made, both cold/prime paths failed before observed audio; warm replay unavailable, verified saved pack | Four selected web excerpts reviewed; remaining indexed events, coverage and physical paths | 14.879 s threshold, 13 offline renders, 8.762 s summed render; repeated silent warm defect confirmed by raw destination PCM, investigate lifecycle/scheduling and preparation while preserving intended sound. |
| Pulse-code Modulation | Recorded exclusive 20×20/cache/network matrix; one NaN cold failure, bounded raw comparison 10/10 observed without recurrence | All four default paths attempted; all failed, pressure observed; bounded 4 GiB both cold onset candidates, strict coverage incomplete | Four selected web excerpts reviewed; remaining indexed events, coverage and physical paths | 50.878 s threshold, 49.544 s activation, 85 offline renders, 514.5 MB allocation, and peak RSS 3.697 GB; high-priority preparation and concurrent-workload candidate. |

The measured short reference profiles used 25 Mbps/30 ms, 5 Mbps/75 ms and 1 Mbps/150 ms, fresh cold/warm Stop/replay and actual media-cached page restart. Pair pilots recorded peer overlap and separate exclusive comparators. The other four stations' reference campaigns acquired the exclusive reference lock. All native attempts acquired native lock then reference lock, verified the exact disposable fixture marker and guest memory, and used immutable APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926` (proof `/tmp/atmoshaper-spec-275-276/output/android/music-performance-build-proof.json`). Fixture configuration restored after every block, final fixture stopped by 05:40 UTC. No benchmark or expensive archive work remains active. The evidence directories remain available for integration and acceptance verification; reclaim the authorized NAS audit space after the complete initiative and final verification as requested by the owner.

Actual 90-minute concurrent workload, current-source physical Android/older Android, iPhone Safari, desktop physical output routes, background/lock, call, Bluetooth/headphone route/network interruption, remaining listening and strict continuity checks remain open for catalog acceptance. The six candidate dispositions are for catalog ranking and implementation planning; none implies an optimization or playback-quality acceptance. The original failing or capture-incomplete observations remain preserved, and measured candidate onsets do not imply complete audio coverage. No media write, source/runtime optimization or deployment has been performed in this cohort.
