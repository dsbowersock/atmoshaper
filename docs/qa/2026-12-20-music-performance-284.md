# Music performance baseline — rhythm and experimental stations B (#284)

[Issue #284](https://github.com/dsbowersock/atmoshaper/issues/284) establishes six unoptimized station baselines under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). See the [web](2026-12-20-music-performance-harness.md) and [native](2026-12-20-music-performance-native.md) measurement procedures. Original receipts and lossless PCM are retained under `test-results/music-performance-275/284/`. Closed receipt directories are verified and archived to the owner-authorized NAS, retaining the original local reference paths.

## Inventory and authored behavior

The executable catalog identifies six Generative.fm stations playable through `/music` and installed Android Music connected and verified downloaded Opus paths. Skyline is pinned at generator version `5.2.2` and the other five at `5.2.0`. December 21 read-only public metadata retrievals returned HTTP 200 for all 48 sample indexes and download manifests. Group keys, pitched note labels and ordered recording identities match across WAV, Opus, AAC and MP3 after removing format-specific URL prefixes and filename extensions. All WAV manifests report empty missing-note and rendered-asset lists. No requested prepared alternative is present in the published indexes for these six stations. Exact endpoint responses and SHA-256 receipts are retained in `public-format-metadata/`. Manifest payload bytes characterize published asset bundles independently of measured playback transfers or installed package size.

| Stable station id | Published groups and recording counts (requested prepared groups absent where applicable) | WAV / Opus / AAC / MP3 manifest payload bytes |
| --- | --- | ---: |
| `generative-fm-otherness` | `otherness` (8) | 75,072,620 / 5,642,535 / 5,196,686 / 6,818,807 |
| `generative-fm-ritual` | `vcsl-didgeridoo-sus` (3), `vsco2-violins-susvib` (11), `vcsl-bassdrum-hit-ff` (1), `vcsl-darbuka-1-f` through `vcsl-darbuka-5-f` (2 each) (`ritual__` prepared alternatives for all eight) | 36,265,004 / 2,676,920 / 2,294,463 / 3,022,101 |
| `generative-fm-skyline` | `itslucid-lofi-hats` (30), `itslucid-lofi-kick` (15), `itslucid-lofi-snare` (22), `vsco2-violins-susvib` (11) (`skyline__` alternatives for all four) | 32,959,680 / 2,366,089 / 2,063,292 / 2,692,498 |
| `generative-fm-stratospheric` | `guitar-coil-spank` (11), `guitar-dusty` (11) (`stratospheric__` alternatives for both) | 86,338,292 / 4,379,862 / 4,001,212 / 5,244,680 |
| `generative-fm-stream-of-consciousness` | `snare-brush-stir` (28), `snare-brush-hit-p` (28), `ride-brush-p` (25), `vsco2-piano-mf` (23) (absent `stream-of-consciousness__snare-brush-stir`, `stream-of-consciousness__vsco2-piano-mf-reverse` and `stream-of-consciousness__vsco2-piano-mf-low`) | 112,277,536 / 4,825,354 / 5,494,124 / 7,190,803 |
| `generative-fm-townsend` | `vsco2-flute-susvib` (10), `acoustic-guitar-chords-cmaj` (25) (`townsend__` alternatives for both) | 109,049,944 / 7,304,173 / 6,637,370 / 8,683,618 |

Package inspection at `@generative-music/piece-*/dist/esm.js` establishes the following authored behavior and possible investigation targets. Source findings do not establish the cause or intentionality of individual measured events.

- **Otherness** constructs a sampler from eight pitched recordings and a quieter low sine voice. A new note excluding the earlier MIDI pitch enters at +1.5 seconds, paired with the pitch class in octave 1; recurrence is randomized between 10 and 20 seconds. The sine envelope has a three-second attack and ten-second release, and scheduled rests and sample tails can yield low-level passages. No offline prerender utility is imported.
- **Ritual** sequentially prepares the didgeridoo and two pitch-shifted violin notes with 30-second generated reverb, then bass drum and five darbuka groups with 15-second reverb at wet 0.5 and one-second added render length. Didgeridoo attack begins at +1 second with a five-second fade and randomized half speed; overlapping recurrence is based on one third of its source duration. Violin phrases have randomized 20–40-second note spacing. Percussion varies beat density and rate with slow LFO gain. The percussion helper declares `activeSources` and removes ended sources from it but never appends the newly started source before `releaseAll` and `dispose` enumerate it. This is an ownership/lifecycle investigation candidate whose playback consequence remains to be measured.
- **Skyline** (version `5.2.2`) selects only specific source recordings at hat index 8, kick index 0 and snare index 10 for runtime preparation, although the sample library request lists the larger groups. These three fallbacks use 10-second reverb at wet 0.15 plus half a second of render length. The three rendered violin notes use a -24-semitone pitch shift and 30-second reverb at wet 0.5. A 4.32-second beat repeat combines randomized hats, kick, snare, low sine and panning with a violin drone and sparse extra notes. The percussion helper creates per-trigger gains and declares `activeSources` but never appends sources to it. Investigate disposal and resource behavior before suggesting changes. Its score also uses direct `Math.random()` in addition to the package transport; repeated starts are stochastic.
- **Stratospheric** uses two guitar-loop sets with generated 30-second reverb at wet 0.6. The score schedules individual first delays up to 90 seconds after subtracting the group's minimum. Playback probability varies inversely for the groups with the audio clock, and selected slowed recordings recur at randomized 30–90-second intervals at 0.75 playback rate. The score may produce sparse opening or later passages; assess measured timing alongside the audible score.
- **Stream of Consciousness** prepares brush-stir recordings with 15-second reverb at wet 0.6, six reversed piano notes and nine low-piano notes with 30-second reverb at wet 0.75, and uses ordinary decoded brush hits and rides. The first stir source uses array index zero, five-second fades, duration `stirBuffer.duration - 5` and recurrence `stirBuffer.duration - 10 - rng()*5`; compare actual selected duration against those bounds. Reverse piano starts with a calculated offset or delayed entry, regular measures combine arpeggios, brush textures and a low sine with tempo changes within 60–100 BPM. Uncertain source schedules remain investigation candidates.
- **Townsend** prepares flute with 50-second generated reverb plus two seconds of render length, then prepares guitar chords with Freeverb at room size 0.5, dampening 5000 and wet 0.2 plus 0.5 seconds. Flute intervals are randomized 5–15 seconds, with one starting at the minimum interval offset and slow amplitude modulation. Random guitar chords enter after 5–10 seconds, then recur at 5–15-second intervals. Quiet flute and intended guitar entrances must be retained when comparing startup and audio quality.

## Extended baseline holds

The immutable local QA served build is `B3hlpYW4BLc82tPPTT1b7`, bound to clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The corrected #276 harness records interleaved stereo Float32 PCM from the browser destination before any physical output transducer. The known-signal control established that matching PCM and paired frame-coordinate flags can coexist for that controlled waveform. Individual station coordinate flags still require strict capture disposition. The shared DAKS host runs separately serialized reference/native campaigns and independent sustained holds with workload and headroom recorded contemporaneously. Prior storage maintenance ended by 09:33:15 UTC, before the first #284 hold. No current-source physical device, installed native listening, interruption or lifecycle acceptance is asserted at this stage. Root coordinates station-specific listening when the owner is available. The project still requires a full catalog baseline before any optimization, media publication or production deployment.

### Otherness (`generative-fm-otherness`)

Campaign `otherness-hold`, profile start `2026-12-21T11:56:47.811Z`, runner `7bf8d713`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 A Viable System serialized reference and #282 Zed sustained hold overlapping at admission (MemAvailable 15,678,044 KiB); ordinary resident processes; storage maintenance ended 09:33:15 UTC; no native fixture at admission

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 4.227 / 2.617 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.985 / 1809.371 / 10.320 s |
| Missing / overlapping frame coordinates | 4,480 / 4,480 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 8 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 1 / 0.000 / 0.000 / 2.545 / 0.011 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 22 / 8 / 10 / 5,651,634 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 182 / 104 / 10 / 19,595,520 / 18,408,696 / 1 |
| Decode count / decoded allocation bytes / summed time | 9 / 150,142,984 / 3.106 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 2930.090 / 659.462 s |
| Peak / retained sampled browser-process RSS bytes | 1,269,481,472 / 1,259,409,408 |
| Peak / retained sampled JS heap bytes | 44,389,324 / 38,479,892 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,457,280 / 639,457,280 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 640,066,560 bytes. Original SHA-256 `0e8fb8face399c586152de7fac3bc95367781266285a7c8213d3a19ec2350729`; decompressed SHA-256 `0e8fb8face399c586152de7fac3bc95367781266285a7c8213d3a19ec2350729`. Index covers 36 unnormalized excerpts and candidate events {'below-threshold-window': 42, 'capture-discontinuity': 36}.

Below-threshold window starts by phase: pre-Play 25, opening 41, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-otherness-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 10.19 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-034-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-035-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-036-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

The measured onset follows readiness by 1.610 seconds, consistent with the authored +1.5-second note entry; source timing is relevant to first-signal classification. The 30-minute hold showed no entirely below-threshold active windows, despite the randomized note intervals. The separate #282 Zed hold ended during this campaign near 12:08 UTC. Its admission overlap remains recorded in the immutable profile. Further audible event classification and strict continuity remain open.

### Skyline (`generative-fm-skyline`)

Campaign `skyline-hold`, profile start `2026-12-21T12:28:36.172Z`, runner `9e733a93`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 A Viable System serialized reference active at admission (MemAvailable 16,593,972 KiB); #282 Zed hold ended earlier, ordinary resident processes, storage maintenance ended 09:33:15 UTC; no native fixture at admission

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 20.434 / 19.578 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.673 / 1822.984 / 9.317 s |
| Missing / overlapping frame coordinates | 48,128 / 48,128 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 78 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 7 / 0.000 / 0.000 / 19.536 / 0.009 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 108 / 78 / 25 / 2,395,623 / 3 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 268 / 190 / 25 / 16,394,302 / 15,209,461 / 1 |
| Decode count / decoded allocation bytes / summed time | 79 / 57,344,248 / 1.398 s |
| Offline render count / render allocation bytes / summed time | 19 / 133,503,596 / 14.196 s |
| Observed browser CPU / renderer task seconds | 3015.020 / 634.849 s |
| Peak / retained sampled browser-process RSS bytes | 1,831,874,560 / 1,324,171,264 |
| Peak / retained sampled JS heap bytes | 108,795,216 / 86,650,088 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 644,295,680 / 644,295,680 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 644,869,120 bytes. Original SHA-256 `d8f5dc6d39ea697b263c64678e56ceab022b6e45b2f0b550af7987548d370820`; decompressed SHA-256 `d8f5dc6d39ea697b263c64678e56ceab022b6e45b2f0b550af7987548d370820`. Index covers 142 unnormalized excerpts and candidate events {'below-threshold-window': 201, 'capture-discontinuity': 375}.

Below-threshold window starts by phase: pre-Play 3, opening 200, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-skyline-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 6.81 s)
- `context-0-140-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-141-representative-unflagged.wav` (representative music, 9.65 s)
- `context-0-142-representative-unflagged.wav` (representative music, 11.38 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

Startup measured 19 offline renders despite the package selecting only three ordinary percussion recordings and three violin-note keys for preparation. All 78 published Opus URLs were requested, so source selection alone does not bound transferred or decoded work. The first threshold follows readiness by 0.856 seconds. There were no wholly below-threshold active windows or browser/probe errors. High paired coordinate counts remain incomplete capture evidence. The largest coordinate event lies in the opening clip, `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, before the first signal. The separate active candidate `context-0-004-capture-discontinuity.wav` (6.10 s) is also selected for listening. The pinned percussion source tracking concern requires explicit repeated lifecycle/resource testing. #277 A Viable System's native fixture ran during the latter part of this hold and stopped at 12:56:46 UTC; #282 Gamma serialized reference began around 12:57 UTC. These overlap timings are separate from the immutable admission profile.

### Ritual (`generative-fm-ritual`)

Campaign `ritual-hold`, profile start `2026-12-21T13:00:51.507Z`, runner `92865330`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Gamma serialized web reference underway and first pair stabilized; #277 A Viable System synthetic fixture stopped at 12:56:46 UTC; admission MemAvailable 16,545,680 KiB, ordinary resident processes, storage maintenance ended 09:33:15 UTC; no native fixture at admission

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 22.547 / 21.295 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.598 / 1826.438 / 2.106 s |
| Missing / overlapping frame coordinates | 18,816 / 18,816 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 25 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 21.255 / 0.013 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 55 / 25 / 24 / 2,688,279 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 215 / 137 / 24 / 16,629,017 / 15,444,771 / 1 |
| Decode count / decoded allocation bytes / summed time | 26 / 66,040,824 / 1.216 s |
| Offline render count / render allocation bytes / summed time | 49 / 279,363,652 / 15.990 s |
| Observed browser CPU / renderer task seconds | 2969.560 / 634.630 s |
| Peak / retained sampled browser-process RSS bytes | 3,478,810,624 / 1,260,064,768 |
| Peak / retained sampled JS heap bytes | 54,691,740 / 49,765,020 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 645,550,080 / 645,550,080 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 646,051,840 bytes. Original SHA-256 `589ee2aad93304f91cce48a619dfe6cba2484c4cc17a38dd256a8b4f168b71d7`; decompressed SHA-256 `589ee2aad93304f91cce48a619dfe6cba2484c4cc17a38dd256a8b4f168b71d7`. Index covers 103 unnormalized excerpts and candidate events {'below-threshold-window': 222, 'capture-discontinuity': 152}.

Below-threshold window starts by phase: pre-Play 17, opening 221, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-ritual-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 8.23 s)
- `context-0-068-capture-discontinuity.wav` (largest coordinate candidate, 13.92 s)
- `context-0-101-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-102-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-103-representative-unflagged.wav` (representative music, 9.14 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

Actual measured preparation included 49 offline renders and 15.990 summed render seconds with sampled peak browser RSS 3.479 GB. First detected signal follows readiness by about 1.252 seconds. No active window was wholly below threshold. The unoptimized score's percussion ownership concern remains for repeat switching and Stop/disposal testing. #282 Gamma native ran during the hold from approximately 13:20 until its verified 13:25:09 UTC fixture release. #277 A Viable System transient 4 GiB fixture launched immediately afterward and continued through the end of the Ritual hold. Host memory was reduced under that overlapping workload; launch of the next heavy station will wait until fixture release and a renewed guard. The original profile and measurements remain unchanged.

### Stratospheric (`generative-fm-stratospheric`)

Campaign `stratospheric-hold`, profile start `2026-12-21T13:33:00.509Z`, runner `0f4bb4e2`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 transient A Viable System 4GiB fixture stopped exactly by13:32:37 UTC, both locks released and persistent config restored. #277 processing comparator receipts pending next startup stability; #282 Gamma completed. Admission MemAvailable16,246,296 KiB; ordinary resident processes, maintenance ended09:33:15 UTC

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 39.655 / 38.482 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.630 / 1842.083 / 200.922 s |
| Missing / overlapping frame coordinates | 8,448 / 8,448 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 22 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 38.453 / 0.001 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 50 / 22 / 23 / 4,392,459 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 210 / 132 / 23 / 18,347,942 / 17,160,527 / 1 |
| Decode count / decoded allocation bytes / summed time | 23 / 115,116,424 / 1.826 s |
| Offline render count / render allocation bytes / summed time | 67 / 580,967,652 / 30.231 s |
| Observed browser CPU / renderer task seconds | 2968.360 / 628.431 s |
| Peak / retained sampled browser-process RSS bytes | 6,076,547,072 / 1,292,537,856 |
| Peak / retained sampled JS heap bytes | 45,685,196 / 44,220,708 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 651,857,920 / 651,857,920 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 652,395,520 bytes. Original SHA-256 `48734df0dee1bb2fc2fbb7e784ef584c2b0e56d81868f2b9269e53e121374eca`; decompressed SHA-256 `48734df0dee1bb2fc2fbb7e784ef584c2b0e56d81868f2b9269e53e121374eca`. Index covers 62 unnormalized excerpts and candidate events {'below-threshold-window': 514, 'capture-discontinuity': 66}.

Below-threshold window starts by phase: pre-Play 2, opening 390, active post-onset 123, post-Stop 2.
6 active quiet groups; longest 6.095 s at 1513.735 s after threshold, peak 0, RMS 0. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-stratospheric-01-cold-listening/`):
- `context-0-003-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-051-below-threshold-window.wav` (longest active quiet passage, 12.10 s)
- `context-0-004-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-060-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-061-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-062-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

Preparation measured 67 offline renders totaling 580,967,652 allocated bytes, 30.231 cumulative render seconds and sampled peak browser-process RSS 6.077 GB. This warrants a demanding-station candidate for the later ranking, with memory caution on constrained devices. The six below-threshold active groups all had zero peak and RMS; their file-order durations were 6.095, 2.946, 1.016, 1.016, 1.016 and 0.406 seconds. The longest is at 1,513.735 seconds after first detected signal. The score's randomized 30–90-second recurrence and varying playback probabilities are compatible with sparse intentional spacing, but exact interval disposition requires source timing and listening. The retained capture is strictly incomplete. #277 Above the Rain serialized reference began after Stratospheric's startup stabilized at approximately 13:34:38 UTC (host memory recovered to 14,226,960 KiB); the overlap is recorded separately from launch profile.

### Townsend (`generative-fm-townsend`)

Campaign `townsend-hold`, profile start `2026-12-21T14:05:09.724Z`, runner `a423c6df`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Above the Rain serialized web cache/network matrix active, #282 Gamma completed and waiting station allocation. No native fixture at admission; admission MemAvailable15,290,376 KiB; ordinary resident processes, maintenance ended09:33:15 UTC

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 36.696 / 35.323 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.898 / 1841.676 / 3.964 s |
| Missing / overlapping frame coordinates | 13,952 / 13,952 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 35 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 35.276 / 0.016 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 65 / 35 / 26 / 7,324,251 / 4 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 250 / 147 / 26 / 21,279,189 / 20,092,330 / 1 |
| Decode count / decoded allocation bytes / summed time | 36 / 190,609,264 / 2.951 s |
| Offline render count / render allocation bytes / summed time | 39 / 324,749,404 / 27.031 s |
| Observed browser CPU / renderer task seconds | 2974.850 / 626.510 s |
| Peak / retained sampled browser-process RSS bytes | 3,001,004,032 / 1,549,180,928 |
| Peak / retained sampled JS heap bytes | 54,321,272 / 30,872,952 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 650,890,240 / 650,890,240 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 651,535,360 bytes. Original SHA-256 `85b8727c48c89e8b5144b150823d778fb350230853aae4a0313362a4395a72d4`; decompressed SHA-256 `85b8727c48c89e8b5144b150823d778fb350230853aae4a0313362a4395a72d4`. Index covers 78 unnormalized excerpts and candidate events {'below-threshold-window': 361, 'capture-discontinuity': 108}.

Below-threshold window starts by phase: pre-Play 24, opening 360, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-townsend-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 10.17 s)
- `context-0-007-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-076-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-077-representative-unflagged.wav` (representative music, 10.77 s)
- `context-0-078-representative-unflagged.wav` (representative music, 9.04 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

Preparation measured 39 offline render allocations totaling 324,749,404 bytes and 27.031 seconds summed render duration. The 36.696-second first threshold follows readiness by 1.372 seconds. All measured active windows included some above-threshold signal, with zero browser/probe errors; strict frame-coordinate coverage remains incomplete. The measured preparation cost supports inclusion among later ranking candidates while preserving the characteristic flute and guitar timing. #277 Above the Rain guarded native fixture launched around14:23 UTC and fully stopped14:29:59. #282 Beneath Waves web reference then began, with first pair stabilized by14:31:07. These workload transitions overlap the final part of the sustained hold and supplement the original profile.

### Stream of Consciousness (`generative-fm-stream-of-consciousness`)

Campaign `stream-of-consciousness-hold`, profile start `2026-12-21T14:37:11.254Z`, runner `02e4c312`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Beneath Waves serialized reference active after first pair stabilized14:31:07 UTC; #277 Above Rain native fixture stopped14:29:59 UTC. Both agents coordinated no native before this hold prep stabilizes, admission MemAvailable15,880,092 KiB; ordinary resident processes, maintenance ended09:33:15 UTC

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 62.439 / 61.313 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.958 / 1865.854 / 174.230 s |
| Missing / overlapping frame coordinates | 7,040 / 7,040 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 104 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 9 / 0.000 / 0.000 / 61.255 / 0.025 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 134 / 104 / 26 / 4,866,149 / 3 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 294 / 216 / 26 / 18,818,619 / 17,634,375 / 1 |
| Decode count / decoded allocation bytes / summed time | 105 / 155,961,768 / 2.634 s |
| Offline render count / render allocation bytes / summed time | 130 / 771,978,508 / 48.320 s |
| Observed browser CPU / renderer task seconds | 3398.510 / 649.337 s |
| Peak / retained sampled browser-process RSS bytes | 5,465,096,192 / 1,498,173,440 |
| Peak / retained sampled JS heap bytes | 92,466,980 / 67,765,588 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 659,706,880 / 659,706,880 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 660,208,640 bytes. Original SHA-256 `13f1170938c13970ebe0fd79fef01bbb415ab547a7dbcd89e8acb942d4f17d16`; decompressed SHA-256 `13f1170938c13970ebe0fd79fef01bbb415ab547a7dbcd89e8acb942d4f17d16`. Index covers 47 unnormalized excerpts and candidate events {'below-threshold-window': 614, 'capture-discontinuity': 58}.

Below-threshold window starts by phase: pre-Play 9, opening 613, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-stream-of-consciousness-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 9.66 s)
- `context-0-041-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-045-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-046-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-047-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening was pending at capture time. See the subsequent shortlist receipts. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

The actual first-signal latency of 62.439 seconds is a measured cold target miss, mostly during preparation (61.255 seconds activation). Observed 130 offline renders total 771,978,508 allocated bytes and 48.320 summed seconds; sampled peak browser-process RSS 5.465 GB. This supports later demanding-station prioritization. All measured active windows included some above-threshold signal. The pinned score's first brush-stir entry has a source-level duration concern: its index array entry zero is `snare-brush-stir-beach-rocks-percussion-one-shots-textures-1.opus.ogg`, with encoded length 10,601 bytes, matching two actual decode events of 283,184 bytes each, two Float32 channels (35,398 frames, about 0.803 seconds at 44.1 kHz, actual decode rate unavailable). These source lengths are consistent with observed equal-sized render allocations; the generic fallback defaults extra render length to zero and renders `buffer.duration + additionalRenderLength`. The score passes `stirBuffer.duration - 5` at start and subtracts 10–15 seconds for recurrence. The actual scheduled stir voice, Tone duration handling, and resulting behavior remain untraced. The full hold produced above-threshold activity without browser/probe errors, but that outcome cannot establish the stir voice's individual behavior or continuity. #282 Beneath Waves native fixture overlapped 14:46:19.979–14:50:25.443 UTC (admission and post-config receipt), after this station established actual music. Final browser closure was verified by15:08:58 UTC.

## Sustained evidence verification and remaining baseline checklist

Independent final readback `final-hold-audit/readback.json` verifies source provenance and station identity, normal 25 Mbps/30 ms configuration, at least 1,800 seconds after actual threshold and exact guarded snapshot counts for each of the six stations. Verified all six NAS directory references, 48 public metadata response SHA-256 receipts, original/compressed/decompressed SHA-256 chains (3,895,127,040 raw bytes, 3,528,889,951 compressed bytes), and 468 indexed unchanged-gain clip SHA hashes. Total observed scheduled wall playback after threshold is 10,804.742 seconds. Strict contiguous capture remains incomplete for all six, with paired coordinate flags preserved. Verification of the archive and source receipts establishes the sustained observation baseline, while human classification and strict quality acceptance are open. Closed receipt directories remain accessible from original links.

The following per-station matrix tracks the completed baseline measurements. A normal 20-cold/20-warm modern reference distribution, media cache, unprepared held-index connection screens at 25/5/1 Mbps, normal screens at 5/1 Mbps and the four guarded connected/downloaded native routes are required for each station. Preserve actual failed attempts, and use bounded additional measurements for variable or borderline results. Record actual sample requests/transfers, decode/render work, startup readiness and first signal separately, peak/retained resources and verified installed package size. Native warm contexts may be recreated and initial PCM may be incomplete; preserve these limitations.

| Station | 30-minute observations | Reference/cached/connection | Android connected cold/replay and verified saved cold/replay | Owner shortlist and artifact disposition |
| --- | --- | --- | --- | --- |
| Otherness | Captured, strict incomplete | Measured, paired reference | Four observed candidates; strict incomplete | Owner shortlist favorable |
| Ritual | Captured, strict incomplete | Measured, exclusive reference | Four observed candidates; strict incomplete | Owner shortlist favorable |
| Skyline | Captured, strict incomplete | Measured, exclusive reference | Four observed candidates; strict incomplete | Owner shortlist favorable |
| Stratospheric | Captured, strict incomplete | Measured, exclusive reference | Four default and two larger cold requests failed; saved larger readiness only | Owner shortlist favorable, six zero-output quiet passages require classification |
| Stream of Consciousness | Captured, strict incomplete | Measured, exclusive reference | All four default routes failed; two larger cold comparators also failed | Cymbal timbre/fidelity concern open |
| Townsend | Captured, strict incomplete | Measured, exclusive reference | Four requested routes failed; replay primers failed | Owner shortlist favorable |

Current-source physical hardware/browser, remaining listening, device interruption and lifecycle acceptance, exhaustive audio candidate classification and selected demanding 90-minute concurrent use tests remain open. Parent coordinated the serialized reference/native lock queue and continues to coordinate acceptance. See the final checkpoint and owner listening receipts below. All preparation and source risks recorded here are current-output observations or specific source hypotheses for #285 ranking and eventual verified corrections; application/runtime optimizations and media mutations have not started.

### Otherness — paired reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 17 / 20 | 4.931 / 5.992 | 3.293 / 4.36 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 1.659 / 1.663 | 0.081 / 0.09 | 20 / 20 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 2.235 / 2.235 | 0.599 / 0.599 | 0 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 4.211 / 4.211 | 2.604 / 2.604 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 1.659 / 1.659 | 0.094 / 0.094 | 1 / 1 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 5.063 / 5.063 | 3.424 / 3.424 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 23.881 / 23.881 | 22.25 / 22.25 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 111.043 / 111.043 | 109.413 / 109.413 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 0 / 1 | 23.569 / 23.569 | 21.935 / 21.935 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 109.723 / 109.723 | 108.093 / 108.093 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 179 / 104 / 5 | 19.008 | 9 / 143.188 / 2469.4 | 0 / — / — | 36.59 | 1102.625 / 1050.109 | 21.135 / 18.311 | 0 / 3234.5 / 10.8 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.55 | 1065.68 / 1057.332 | 21.745 / 18.43 | 0 / 3.3 / 4.9 |
| 25 Mbps cached | 168 / 93 / 90 | 0 | 9 / 143.188 / 2597 | 0 / — / — | 34.06 | 1346.57 / 1240.254 | 20.504 / 18.347 | 0 / 559.8 / 11.5 |
| 25 Mbps cache-prime cold | 179 / 104 / 5 | 18.944 | 9 / 143.188 / 2488.2 | 0 / — / — | 39.65 | 1096.453 / 1065.254 | 20.793 / 18.398 | 0 / 2528.1 / 11 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.08 | 1072.883 / 1064.262 | 21.943 / 17.901 | 0 / 3.2 / 5.1 |
| 25 Mbps held index | 165 / 90 / 0 | 17.556 | 9 / 143.188 / 2719.2 | 0 / — / — | 33.41 | 1011.234 / 974.012 | 21.358 / 18.803 | 183.4 / 3196.4 / 11.7 |
| 5 Mbps held index | 165 / 90 / 0 | 17.555 | 9 / 143.188 / 2461.3 | 0 / — / — | 69.57 | 1035.773 / 1027.574 | 19.92 / 14.524 | 111.3 / 22096.6 / 11.9 |
| 1 Mbps held index | 146 / 71 / 0 | 13.959 | 9 / 143.188 / 1958.5 | 0 / — / — | 205.01 | 981.77 / 958.848 | 20.208 / 13.663 | 137 / 109233.7 / 10.5 |
| 5 Mbps normal | 179 / 104 / 11 | 17.555 | 9 / 143.188 / 2016.3 | 0 / — / — | 74.98 | 1125.773 / 1090.703 | 20.169 / 17.12 | 0 / 21900.3 / 9.4 |
| 1 Mbps normal | 160 / 85 / 9 | 13.959 | 9 / 143.188 / 1990.8 | 0 / — / — | 220.2 | 1021.664 / 997.871 | 20.084 / 14.179 | 0 / 108055.9 / 10.6 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`otherness-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 3, 'completed': 17}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 8 / 5 / 7175188 across 20 network receipts. Capture missing / overlapping 1024/1024, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`otherness-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 8 / 8; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 2816/2816, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`otherness-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 8 / 9 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`otherness-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 8 / 5 / 7107476 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`otherness-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 8 / 8; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`otherness-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 8 / 8 / 0 / 5651647 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`otherness-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 8 / 8 / 0 / 5651693 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`otherness-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 8 / 8 / 0 / 5651647 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`otherness-normal-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 8 / 11 / 5651428 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`otherness-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 8 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 8 / 9 / 5651485 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

The parent-approved second light paired web measurement used the exact scoped launcher `/tmp/music-277-284-light-pilot.sh` (SHA-256 `909a82f48166c7d62fb21c56b77f8d80f45640f1edc3c92f4dfa51d8a938ee25`) with Drones II under shared reference lock. Both participants passed ≥14 GiB live admission checks (Otherness 16,109,424 KiB, Drones II 16,112,428 KiB). `otherness-shared-pilot-20261221T154430Z/` retains raw events, participant status and 98 contemporaneous 10-second host samples. Sampled available memory range 13,983,968–16,601,676 KiB, swap-free minimum 18,660 KiB, sampled aggregate CPU busy p50/max 20.865%/26.843%. Union-of-wall-clock intersections with peer phases is recorded in `overlap-analysis.json`, preserving raw timestamps. The Otherness reference overlapped 563.358/563.432 seconds, cached 45.334/45.459, unprepared 25 Mbps 17.595/17.595, unprepared 5 Mbps 39.639/39.696, unprepared 1 Mbps 71.906/133.192. Both normal screens followed Drones II wrapper exit at15:57:05.396 UTC and had zero peer overlap. Otherness wrapper completed successfully at16:01:05.747 UTC. These are measured paired/condition-specific workloads, with no isolated-equivalence claim.

All 40 reference starts produced a signal candidate (17 cold and 18 warm strictly complete). Cold first signal ranged 4.235–6.001 seconds and warm 1.651–1.665 seconds. The post-readiness interval was tightly grouped at 1.603–1.639 seconds cold and 1.563–1.584 seconds warm, consistent with the score's +1.5-second initial note delay. Both target distributions missed the prescribed threshold, even where readiness was fast. Parent determined an additional exclusive repeat is unnecessary given the clear target misses and stable post-ready intervals. All 8 sample URLs were reused in warm contexts with no subsequent decode or offline render observations. The cold median decoded bytes was 143.188 MiB, and no actual offline rendering was recorded. Readiness and first music must continue to be compared separately during later shared preparation work.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 5.542 | 7.41–7.484 | 8.693 | 63188 / 137802 / 155299 | — / 298392 / — | — |
| warm-replay | 1 / 1 / 0 | 2.364 | 4.292–4.351 | 8.689 | 146056 / 147756 / 152356 | — / 297779 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.6 | 3.478–3.541 | 8.719 | 147258 / 151389 / 150693 | 94131 / 304517 / 291629 | 5642535 |
| downloaded-warm | 1 / 1 / 0 | 1.417 | 3.375–3.43 | 8.687 | 150612 / 150940 / 151099 | 307064 / 307366 / 302699 | 5642535 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / 0, — / 64 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 56 / 0, — / 88 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

The four supported default-guest routes produced candidate PCM over 8.686 seconds after first threshold each. Their complete startup distributions remain unavailable because initial attachment did not cover the beginning, and three routes had packet timestamp discontinuities. Both replay contexts were recreated. Saved cold/replay verify the same 5,642,535-byte Opus pack, matching the published manifest payload, and connectivity flags `airplane=1`, `wifi=0`, `mobileData=0`. Connected flags were `airplane=0`, `wifi=1`, `mobileData=0`. The filtered guest log shows WebView process deaths after STOPPED events; no active renderer crash or explicit WebView LMKD kill was observed in this scoped stream. Ordered locks released and persistent AVD config hash matched before/after; the after receipt was recorded16:06:35.761 UTC. No larger-memory comparator is warranted for these four successful partial output observations.

All six original-gain native PCM WAVs, including warm primers, were archived alongside compressed copies and clip indexes. Raw WAV originals are retained in the verified NAS directory as well. Optional native-artifact listening excerpt from the verified airplane-mode cold attempt is `otherness-native-downloaded-cold/attempt-1-listening/context-0-002-representative-unflagged.wav`. Listening should remain scoped to the actual captured signal and reported output route; physical-device acceptance is open.

Independent Otherness checkpoint readback verified all seven archived web campaign source/build identities, 40/40 reference threshold candidates (35 strict captures), eight additional cache/screen threshold observations (six strict captures), four native conditions and verified saved package/connectivity, all six retained PCM WAV/compressed/decompressed SHA chains and twelve native indexed clips. The exact fixture config receipts match. This station has an engineering baseline disposition with its remaining listening, strict continuity and physical acceptance items explicit. Parent directed a temporary pause to rotate the shared serial measurement queue. All five other station matrices remain pending per the checklist above, with their sustained observations already archived.

## Owner listening receipts — sustained browser shortlist

The owner reviewed these 24 original-gain excerpts on the Dell Laptop 25 built-in speakers and responded “No issues heard” for each listed station or pair, scoped to clicks, pops, distortion and unusual abrupt changes. The four per-station paths below resolve under the exact station evidence directory `<station>-hold/generative-fm-<station>-01-cold-listening/`. The following SHA-256 values were independently checked against both the archived WAV and its listening index on resumption.

| Station / archive clip | Raw file frame interval | SHA-256 |
| --- | --- | --- |
| otherness / `context-0-001-below-threshold-window.wav` | 117697–566860 | `edbcb1b239754d0650ff1d4612251642ff27a1ad4d8405d68fbf4d01cbebcf0b` |
| otherness / `context-0-002-capture-discontinuity.wav` | 759220–1028300 | `66726197e57c7185533651aca861b4c56c2e9b4a0dedaa5ec819b741b9a134f1` |
| otherness / `context-0-034-representative-unflagged.wav` | 3434693–3963893 | `21216a07292e7a831dbbeab95e7bf217e10e3d58295286076991f92303ed70a4` |
| otherness / `context-0-035-representative-unflagged.wav` | 41852160–42381360 | `3579e8a9cd1cdee28be316324bced210222ed94495b4a0fe3df4bd7cdbbde2e4` |
| skyline / `context-0-003-below-threshold-window-end+capture-discontinuity.wav` | 884660–1185100 | `5cd561602a1e555bc30425c6dbb9b274542582e10f42999810b8e59baa3cc0a5` |
| skyline / `context-0-004-capture-discontinuity.wav` | 1332660–1601740 | `a64bf25c232ef1021a59aa86c8bc8f159004857fd1c75eaa9b4c41bd0138e424` |
| skyline / `context-0-140-representative-unflagged.wav` | 3099600–3628800 | `2b8a75cfc5991d407a897e4a3e09971436307ad14f9aad3d68761678a5c634f9` |
| skyline / `context-0-141-representative-unflagged.wav` | 40131840–40557440 | `975805c37d32b478919014cf4f0d48e90a82dd7fa0c31d00e1436603f6c825da` |
| ritual / `context-0-003-below-threshold-window-end+capture-discontinuity.wav` | 1081780–1444940 | `647e3ea846f23a18720f9f47c18feaf373c2ef36cd9723358b83c0b42a5e7c7a` |
| ritual / `context-0-068-capture-discontinuity.wav` | 53560500–54174540 | `5f02b9c8d8501c3f2930a07de51b44d4503c55408e343a309ff2c303c95a57e3` |
| ritual / `context-0-101-representative-unflagged.wav` | 3108560–3637760 | `2d780f258f222c35f9ed10b8a797e11c98ce83863defed052a5be51c25c94e17` |
| ritual / `context-0-102-representative-unflagged.wav` | 40265680–40794880 | `31027df2def5a48b1f44aa253632ef6a6397e552dcceba1743a33c58c3ec1044` |
| stratospheric / `context-0-003-below-threshold-window-end.wav` | 1870260–2134860 | `52e6de93c264285bf7823e4c6f5586016595d809ef514060a66fe23954a9af98` |
| stratospheric / `context-0-051-below-threshold-window.wav` | 68626740–69160140 | `cd11edbc79e07c266d8675573c082930e080e4c11fa07026cd43a187f00f783f` |
| stratospheric / `context-0-004-capture-discontinuity.wav` | 10731700–11000780 | `10e3591a6ccccbf5316c5f4f6546a75dd67e42fdb885e860886dcdccb1ffeb3b` |
| stratospheric / `context-0-060-representative-unflagged.wav` | 3500571–4029771 | `93351489b2a5f3ffd436bbc1f41219913c84f1960d868f5c3678b5f9d6e48480` |
| townsend / `context-0-003-below-threshold-window-end+capture-discontinuity.wav` | 1731380–2179660 | `00f9b7a17f2efd7d5f436c1697e929a061e20a5eacea0e07704ddc84510d266d` |
| townsend / `context-0-007-capture-discontinuity.wav` | 6041140–6310220 | `81ae3e7613e9fa932ceebead50f3e923dcabc029325ade65a03accec862b706b` |
| townsend / `context-0-076-representative-unflagged.wav` | 3491257–4020457 | `aecde4b66e1cc288917ceec6fc64efc5f7221ac295252a2400165c8a68f6c201` |
| townsend / `context-0-077-representative-unflagged.wav` | 40042240–40517120 | `8a1e7fa4dd4342f12fc4db1d3f59f24b610ddbb717153e78d9f20449d3436fb6` |
| stream-of-consciousness / `context-0-003-below-threshold-window-end+capture-discontinuity.wav` | 2672180–3098060 | `71ad562b97f4f26d9cc5af8846b61f3e7f7cfc4ee17d188e9894867dbd208562` |
| stream-of-consciousness / `context-0-041-capture-discontinuity.wav` | 74607540–74876620 | `31ce40cb94992334271125e7d08e7c8e1184caaeac51d9a2f58b3151ffec6bb3` |
| stream-of-consciousness / `context-0-045-representative-unflagged.wav` | 3502824–4032024 | `297af71ea5a4b3bd86829e4940e97f8329d2b475482572d36febcd699066cd45` |
| stream-of-consciousness / `context-0-046-representative-unflagged.wav` | 41246800–41776000 | `9fc8a235618cf6efd5edbc459f4bfa60796daf215d972bfd9747ad661d4ed530` |

The owner subsequently clarified the Stream of Consciousness listening result, referring primarily to boundary clip 041 and representative clip 045: “Mostly boundary and representative have lots of cymbal crashes and I'm not sure if that's how it's supposed to sound. We can review that later, but I wanted to note it will on my mind”. Five stations therefore have favorable scoped listening receipts. Stream of Consciousness remains open for musical fidelity review, with the initial artifact response and subsequent concern both retained. The six measured quiet zero-output groups in Stratospheric remain a separate duration/source question. The owner did not certify each automated flag, uninterrupted 30-minute delivery or native/device sound.

### Stream of Consciousness — percussion timbre investigation

The pinned `@generative-music/piece-stream-of-consciousness` 5.2.0 score schedules `randomRide()` on all eight beats in `playMeasure()`. Tempo stays in the programmed 60–100 BPM range (beat interval approximately 0.60–1.00 s), with small timing variation. The ride voice randomly selects from `ride-brush-p` and varies its playback rate between 0.95 and 1.05; snare hits, synth kick, piano and reverse-piano voices also contribute to the mix. The score names a brushed ride role. The current adaptation delivers a different recorded instrument timbre to that score.

All 25 ordered entries in the pinned station's delivered `ride-brush-p` group are named `ride-brush-p-cymbal-crash-{1…25}` in Opus, with equivalent sample identities in the other three index formats. Both `snare-brush-stir` and `snare-brush-hit-p` have 28 corresponding beach-rock percussion texture entries. The mapping is deliberate in `lib/atmosphere/generative-fm-sample-coverage.js` (`Signature Sounds cymbal crash ride-brush replacement`, `Signature Sounds beach-rock brush-stir replacement`, `Signature Sounds beach-rock brush-hit replacement`) and `lib/atmosphere/generative-fm-first-batch-samples.js` (cymbal crash and beach-rock file selection). The sustained run actually requested the Opus group entries, as recorded by the network and decode receipts. The published mappings retained the package-facing sample groups and the authored score's event cadence.

The historical 2026-06-19 remaining-generator rollout in legacy repository `dsbowersock/massagelab`, commit `4a126b4c796336ce1ea48dce8ac4fb69f8c1b589` and [PR #83](https://github.com/dsbowersock/massagelab/pull/83), introduced this replacement. `docs/wiki/atmosphere-audio.md` records verification of the available local libraries, the previously uncovered percussion and brush groups, and acceptance of the Signature Sounds site-wide CC0 evidence for the corresponding packs. The legacy PR describes coverage, targeted checks and hosted asset availability/CORS/range checks. No station-specific listening comparison is documented in that PR. The package's code license does not establish raw sample redistribution rights. The examined evidence does not establish whether the package's original brushed ride recordings have compatible hosted-media redistribution rights.

A small read-only waveform diagnostic used the four original-gain float32 WAV excerpts the owner actually reviewed (`stream-cymbal-diagnostic/analysis.json`, reproducibility script beside it, both archived with manifest verification). The two specifically questioned excerpts have these measured characteristics:

| Excerpt | Raw frame-order seconds relative to first threshold | Maximum absolute PCM sample / clipped samples | Strongest derivative-attack correlation lag in 0.60–1.00 s / coefficient |
| --- | --- | --- | --- |
| Boundary 041 | 1624.437–1630.538 | 0.064073 / 0 | 0.91 s / 0.203 |
| Representative 045 | 12.085–24.085 | 0.067665 / 0 | 0.79 s / 0.220 |
| Representative 046 (also listened) | 867.957–879.957 | 0.060708 / 0 | 0.85 s / 0.211 |

The diagnostic uses 10 ms bins and the frame-to-frame first-difference RMS rise over the preceding 50 ms as a high-frequency attack proxy. The largest correlation within the authored beat range is modest in each excerpt. Boundary 041 includes prominent attack rises at 0.54, 1.45, 3.27 and 5.12 s (intervals 0.91, 1.82, 1.85 s, approximately one or two programmed beats). Representative 045 includes rises at 2.44, 3.26, 4.05, 4.88, 6.48, 8.12, 9.73 and 10.53 s (differences 0.82, 0.79, 0.83, 1.60, 1.64, 1.61, 0.80 s). These repeated attacks are consistent with the score's cadence, but the mixed signal is not an isolated percussion stem and the method cannot identify individual buffer triggers. The relative timestamps describe captured frame order with the first threshold as origin, with strict output continuity still incomplete.

Boundary 041's specific coordinate candidate occurs at 3.000–3.102 seconds into the excerpt. The corresponding signal window has 256 reported missing and 256 overlapping frames, peak 0.014367 and maximum adjacent sample delta 0.001169, with no clipped samples. Several prominent attacks occur away from that reported coordinate event. Representative 045 has no source-group candidate flags and also elicited the cymbal concern. The full run had zero clipping and zero abrupt-change flags. These observations support a real current adaptation/timbre issue for follow-up rather than assuming the owner's concern arose from the boundary candidate. They cannot exclude other delivery defects or prove that every particular sound is an intended musical event.

Preserve this concern in #285 ranking and the later musical-fidelity review. Verification should compare the pinned score using source-appropriate licensed brush/soft ride and suitable stir/hit recordings against the currently delivered crash/texture family, with isolated percussion attribution and owner listening of matched musical sections. Any proposed alternative needs source-specific redistribution evidence and the required human review. Playback scheduling, current assets and publication have not changed during this baseline.

### Stream of Consciousness — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 10 / 20 | 53.862 / 54.749 | 52.736 / 53.625 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 13 / 20 | 50.933 / 51.752 | 49.83 / 50.614 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 52.04 / 52.04 | 50.912 / 50.912 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 0 / 1 | 54.005 / 54.005 | 52.896 / 52.896 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 0 / 1 | 51.758 / 51.758 | 50.631 / 50.631 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 55.082 / 55.082 | 53.957 / 53.957 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 68.384 / 68.384 | 67.259 / 67.259 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 139.981 / 139.981 | 138.833 / 138.833 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 69.362 / 69.362 | 68.243 / 68.243 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 140.493 / 140.493 | 139.393 / 139.393 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 288 / 213 / 27 | 16.79 | 105 / 148.737 / 2450.2 | 130 / 736.216 / 42418 | 158.09 | 5223.352 / 2856.914 | 27.468 / 16.335 | 0 / 52688.2 / 23.6 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 129 / 736.216 / 42266.4 | 133.95 | 6502.598 / 3092.57 | 27.21 / 19.8 | 0 / 49800.4 / 18.6 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 105 / 148.737 / 2908.2 | 130 / 736.216 / 42345.4 | 155.42 | 7562.797 / 2975.02 | 26.816 / 15.478 | 0 / 50863.5 / 24.7 |
| 25 Mbps cache-prime cold | 288 / 213 / 27 | 16.79 | 105 / 148.737 / 2425.3 | 130 / 736.216 / 42766.5 | 159.04 | 5215.742 / 2619.082 | 28.293 / 14.134 | 0 / 52848.4 / 24.1 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 129 / 736.216 / 42856.6 | 139.17 | 6532.836 / 2955.727 | 28.11 / 16.86 | 0 / 50602.1 / 18.9 |
| 25 Mbps held index | 261 / 186 / 0 | 16.817 | 105 / 148.737 / 2454.4 | 130 / 736.216 / 42133.2 | 161.57 | 5199.086 / 2658.113 | 29.346 / 15.373 | 98.3 / 53807.4 / 23.9 |
| 5 Mbps held index | 261 / 186 / 0 | 16.817 | 105 / 148.737 / 2576.1 | 130 / 736.216 / 42215.7 | 180.08 | 5136.746 / 2864.406 | 23.589 / 15.351 | 60.3 / 67151.9 / 21.4 |
| 1 Mbps held index | 261 / 186 / 0 | 16.817 | 105 / 148.737 / 2408.1 | 130 / 736.216 / 42038.7 | 299.83 | 4911.605 / 2643.098 | 21.903 / 19.08 | 190.8 / 138593.5 / 21.4 |
| 5 Mbps normal | 291 / 216 / 27 | 16.817 | 105 / 148.737 / 2414.3 | 130 / 736.216 / 41999.4 | 187.5 | 5079.648 / 2625.309 | 20.987 / 14.562 | 0 / 68195.2 / 22.8 |
| 1 Mbps normal | 289 / 215 / 25 | 16.817 | 105 / 148.737 / 2336.1 | 130 / 736.216 / 41932.6 | 309.73 | 5084.195 / 2878.34 | 21.358 / 15.466 | 0 / 139343.1 / 22.7 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`stream-of-consciousness-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 10, 'completed': 10}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 131 / 104 / 27 / 4837206 across 20 network receipts. Capture missing / overlapping 3200/3200, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`stream-of-consciousness-reference`). Formats {'opus': 20}; outcomes {'completed': 13, 'capture-incomplete': 7}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 104 / 104; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 3456/3456, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`stream-of-consciousness-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`stream-of-consciousness-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 131 / 104 / 27 / 4837446 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`stream-of-consciousness-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 104 / 104; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 640/640, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`stream-of-consciousness-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 104 / 104 / 0 / 4866098 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`stream-of-consciousness-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 104 / 104 / 0 / 4866081 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`stream-of-consciousness-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 104 / 104 / 0 / 4866190 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`stream-of-consciousness-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 134 / 104 / 27 / 4865859 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`stream-of-consciousness-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 104 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 134 / 104 / 25 / 4865886 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

The exclusive web block began 22:03:06.891 UTC on 2026-12-21 after the previous synthetic fixture and archival workload closed, host admission MemAvailable 16,519,552 KiB. No peer benchmark ran during the block. The reference included all 20 cold and 20 warm actual candidate onsets (23 strictly complete captures), with 8 additional cache/network candidates (5 strictly complete). Cold ranged 53.198–54.800 s and warm 50.622–52.057 s. All startup targets were missed. The cold median observed 105 decode operations and 130 offline renders; the warm median observed 104 selected URL memory hits, no additional decode work or transfer, but 129 offline renders totaling a median 736.216 MiB and 42.266 s. Median warm activation alone took 49.800 s. Media-cache replay also decoded 105 sources and repeated the offline renders. The comparative results support prioritizing the actual repeated rendering work, preserving the score's approximate 1.1 s post-ready threshold interval and reviewed station timbre. The slower link screens increase readiness latency without removing that preparation cost. This stable distribution is many times above the targets and no further exclusive startup repeat was requested. All web wrappers finished by 22:58:43 UTC; host MemAvailable then 15,945,684 KiB.

#### Installed connected/saved engineering screen

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531828 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 67525 / 133591 / — | — / 1811320 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 150469 / 153847 / — | 96154 / 1117753 / — | 4825354 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 4825354 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 92 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 24 / —, 0 / 92 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

Default guest admission recorded host MemAvailable 15,942,708 KiB. All four requested routes failed, two at a warm primer before a replay context could be established. The fresh connected and downloaded cold captures peaked at only 0.0000610352 (2 signed PCM16 least-significant-bit steps) with no threshold candidate. The connected warm primer had a 13.069–13.118 s digital threshold bracket and 1.798 s post-threshold captured frames; saved warm primer 6.582–6.653 s and 2.272 s. Both primers peaked at only 0.0001220703 (4 signed PCM16 least-significant-bit steps), had no readiness receipt, timestamp discontinuities and target closure. These are low-amplitude excursions and do not establish actual station music. Both warm replay measurements remained unexercised following primer failure. The available raw PCM and packet receipts, including failure captures, are retained.

The saved routes verified the same 4,825,354-byte pack revision `9e99b5916f726c015f69048581c344a979a1c4519fb116462b6c79d5efbf9853`, with airplane `1`, Wi-Fi `0`, mobile data `0`. Connected cold reported Wi-Fi `2` during state transition and warm reported `1`, both airplane `0` and mobile data `0`, and console network configuration was 25 Mbps each direction with 40 ms latency.

During fresh connected preparation, Android logs show service BUFFERING at 22:59:29.735. The guest low-memory killer explicitly killed `com.google.android.webview:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:0` pid 3623, UID 99000, oom_score_adj 1, at 23:00:06.707, freeing 1,219,288 KiB RSS and 1,515,436 KiB swap, due to device swap at 24 KiB and 335% thrashing. The process death was recorded 23:00:07.008. The connected warm primer reproduced a renderer LMKD at 23:02:10.129 for pid 6464, UID 99001, oom_score_adj 1, freeing 1,182,976 KiB RSS and 1,488,244 KiB swap, due to device swap at 4 KiB and 427% thrashing. The process death was recorded at 23:02:10.398. The scoped default saved-attempt logs contain additional background WebView process kills (oom_score_adj 905) but do not prove an active renderer LMKD for either saved path. The renderer failure, high observed PSS and station's substantial actual preparation workload are directly observed emulator findings. Device-class extrapolation remains open. The default fixture shut down with both ordered locks released and the configuration checksum unchanged at 23:05:58.109 UTC.

#### Bounded larger-memory connected/saved cold comparator

The station-specific foreground renderer kills justified a parent-approved 4 GiB ephemeral override for only the two cold entry points, unchanged APK and playback watchdog. The persistent fixture config remained unchanged.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013808 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | 26.156–26.211 | 8.548 | 75907 / 143192 / — | — / 4412071 / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 147518 / 148444 / — | 96322 / 4413432 / — | 4825354 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 164 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 14, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 8 / 36 / —, 0 / 112 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.

The 4 GiB guest's measured MemTotal was 4,013,808 KiB. Its connected cold candidate bracket 26.156–26.211 s represents only an original PCM peak of 0.0001220703 and no readiness/playing evidence; 8.548 s of subsequent captured frames were timestamp-discontinuous. The saved cold attempt had a peak of 0.0000610352 and no candidate. Both attempts failed with target closure despite larger WebView PSS peaks of 4,412,071/4,413,432 KiB (connected/saved). Connected logs show BUFFERING transitioned to ERROR at 23:07:55.523, then renderer death at 23:07:55.764. Saved BUFFERING began at 23:10:07.978, transitioned to ERROR at 23:11:08.021, then renderer death at 23:11:28.657. The approximately 60-second ERROR sequence is consistent with the existing startup watchdog, while no explicit active sandbox renderer LMKD appears in this scoped larger-guest log. Background WebView processes still experienced memory pressure. Increasing guest memory removed the directly observed low-memory renderer-kill pattern in these comparison attempts, but did not produce readiness or established station music within the unchanged watchdog. Neither guest profile demonstrates acceptable native playback here. The verified offline pack and connectivity match the default receipt, and setting restoration and fixture shutdown were recorded at 23:11:31.526 UTC; both locks released. No larger warm attempt was justified.

All thirteen closed web/native campaign directories were SHA-verified on the authorized NAS and retained at their original local reference paths. Independent `stream-engineering-readback/readback.json` verified the 48 threshold candidates, 28 strict browser captures, six native requested conditions with zero completed observations, configured profile/build identities, three verified saved pack receipts, both fixture configuration checksum pairs, six original WAV/raw/compressed/decompressed SHA chains and sixteen excerpt hashes. Native raw originals remain archived alongside their compressed copies and clips. The audible percussion concern recorded earlier remains open, as do strict continuous capture and physical acceptance. Parent coordinates the fair serialized measurement schedule; four further station matrices remain outstanding.

### Stratospheric — source and exact-zero passage follow-up

The pinned score 5.2.0 chooses per-buffer initial randomized delays up to 90 seconds, then recurs at randomized 30–90-second intervals with time-varying playback probabilities for the coil-spank and dusty guitar groups. Each triggered source plays at rate 0.75. Both groups request a 30-second reverb with wet 0.6, but `createPrerenderableBuffers` receives no additional-render-length parameter. The pinned utility defaults that parameter to zero and uses `buffer.duration + additionalRenderLength` for each source render. The held run’s 22 substantive source decodes have exactly matching 22 actual render allocation sizes (3,763,192 bytes twice, 4,456,424 bytes ten times, 4,639,568 bytes six times and 8,797,096 bytes four times); the 44 additional 10,587,528-byte allocations and one four-byte event are separately recorded. At 44.1 kHz these source-size allocations would correspond to approximately 10.667–24.935 seconds per 2-channel source and 14.222–33.247 seconds at playback rate 0.75. Decode/output sample rate equality is unverified. The current finite rendered buffers and randomized score provide a source-level explanation for potential real sparse spacing and a separate risk of truncated reverb tails.

An additional read-only diagnostic verified the original held receipt SHA-256 `fca100b33185652f6a51a5f35a25df8031992b114fb705c04cdca6bd3ddb46db` and exact original-gain WAV hashes below, expanding the six indexed quiet passages to their complete consecutive exact-zero frame intervals within the selected archived excerpts. `stratospheric-quiet-diagnostic/analysis.json` SHA-256 `aac274785e688e559d2373f90485d6bdc217a4c82e7b5a6221975c5fb7624aba` preserves the results, reproduced by the adjacent script. No source or original PCM changes were made.

| Clip / SHA-256 | Exact zero file-frame interval | Duration (s) | File starting frame modulo 128 | Adjacent left/right peak immediately before zero |
| --- | --- | ---: | ---: | ---: |
| `context-0-022-below-threshold-window+capture-discontinuity.wav` / `307eb15f996153c7c98aa15e55463d2b6b541741dfdd24979c2fe8d5a2f92d82` | 34973016–35108230 | 3.066077 | 88 | 0.014363 |
| `context-0-027-below-threshold-window.wav` / `e94f05a080957d4bec7af862ccb562f93bc33f2744f3d1a9ac5b1222f671952a` | 40810112–40832640 | 0.510839 | 0 | 0.000779 |
| `context-0-027-below-threshold-window.wav` / `e94f05a080957d4bec7af862ccb562f93bc33f2744f3d1a9ac5b1222f671952a` | 40832845–40881414 | 1.101338 | 77 | 0.002528 |
| `context-0-049-below-threshold-window.wav` / `a7659f3c2174bb74a47bf90f589ecb79575c0befa32bb877cc272796e8921cd4` | 65422868–65471622 | 1.105533 | 20 | 0.001509 |
| `context-0-051-below-threshold-window.wav` / `cd11edbc79e07c266d8675573c082930e080e4c11fa07026cd43a187f00f783f` | 68757592–69028230 | 6.136916 | 88 | 0.015361 |
| `context-0-059-below-threshold-window.wav` / `d72c3dffef77df15fb61fb7d057993b33b522b9e1ff7c1eff3676d289a160ceb` | 81223768–81275654 | 1.176553 | 88 | 0.000591 |

All six groups have zero reported missing and overlapping frames inside their indexed windows. Most zero-run boundaries start at a non-128-aligned captured file frame although strict overall coordinates remain incomplete. Two separate runs, the longer interval in clip 027 and clip 049, have byte-identical first 10 ms of resumed stereo PCM (SHA-256 `912739d18acc8ba62ec2d984d948250ac7b5cd00cd1f463f6d3c416a4bec7f37`). This supports recurring rendered-buffer source onset instead of treating those zero passages as proven dropped audio. The longest original quiet excerpt 051 was reviewed by the owner with the favorable scoped audible-artifact response. The exact preceding sample is still nonzero when the quiet period begins (maximum absolute channel value 0.015361), and a similar edge appears in 022 (0.014363). The automated abrupt-change classifier was clear and the owner reported no audible issue for 051. The observed edges and source-length reverb rendering warrant preserving the possible truncated-tail concern for ranking and later source/audio verification. They neither prove all silence intended nor establish a transport defect. Scheduling of individual voice events and musical-fidelity disposition remain open.

### Skyline — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 10 / 20 | 16.286 / 16.642 | 15.521 / 15.839 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 14 / 20 | 14.619 / 14.804 | 13.816 / 13.983 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 0 / 1 | 14.891 / 14.891 | 14.116 / 14.116 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 0 / 1 | 16.192 / 16.192 | 15.269 / 15.269 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 14.733 / 14.733 | 13.962 / 13.962 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 0 / 1 | 17.068 / 17.068 | 16.252 / 16.252 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 0 / 1 | 24.227 / 24.227 | 23.437 / 23.437 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 1 | 65.935 / 65.935 | 65.204 / 65.204 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 0 / 1 | 25.332 / 25.332 | 24.555 / 24.555 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 65.12 / 65.12 | 64.328 / 64.328 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 262 / 187 / 27 | 14.481 | 79 / 54.688 / 877.7 | 19 / 127.319 / 12247.5 | 64.66 | 1895.195 / 1663.891 | 22.837 / 21.594 | 0 / 15488.2 / 7.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 18 / 127.319 / 12235.1 | 47.86 | 2576.477 / 1929.559 | 26.585 / 16.254 | 0 / 13800.5 / 5 |
| 25 Mbps cached | 184 / 109 / 107 | 0 | 79 / 54.688 / 954.4 | 19 / 127.319 / 12271.3 | 60.18 | 3435.355 / 3217.906 | 27.87 / 27.87 | 0 / 14082.2 / 8.2 |
| 25 Mbps cache-prime cold | 262 / 187 / 27 | 14.48 | 79 / 54.688 / 866.2 | 19 / 127.319 / 12223.3 | 64.72 | 1900.906 / 1680.41 | 27.807 / 16.384 | 0 / 15237.1 / 7.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 18 / 127.319 / 12291.8 | 47.25 | 2588.727 / 2039.828 | 24.344 / 15.327 | 0 / 13947.8 / 4.6 |
| 25 Mbps held index | 235 / 160 / 0 | 14.505 | 79 / 54.688 / 875.1 | 19 / 127.319 / 12303.5 | 66.24 | 1881.414 / 1642.176 | 24.883 / 24.883 | 102.6 / 16114.3 / 7.8 |
| 5 Mbps held index | 235 / 160 / 0 | 14.505 | 79 / 54.688 / 944.8 | 19 / 127.319 / 12301.1 | 75.11 | 1822.465 / 1635.66 | 24.914 / 18.14 | 75.2 / 23322.8 / 7.5 |
| 1 Mbps held index | 199 / 125 / 0 | 8.183 | 79 / 54.688 / 887.8 | 19 / 127.319 / 12122 | 147 | 1774.371 / 1546.391 | 20.7 / 15.25 | 188.2 / 64980.9 / 9.2 |
| 5 Mbps normal | 265 / 190 / 27 | 14.504 | 79 / 54.688 / 960.6 | 19 / 127.319 / 12444.9 | 87.98 | 1756.781 / 1672.074 | 22.072 / 22.072 | 0 / 24523.5 / 7.6 |
| 1 Mbps normal | 231 / 156 / 25 | 8.323 | 79 / 54.688 / 940.3 | 19 / 127.319 / 12268.3 | 156.85 | 1787.965 / 1577.184 | 21.303 / 16.355 | 0 / 64293.4 / 8.1 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`skyline-reference`). Formats {'opus': 20}; outcomes {'completed': 10, 'capture-incomplete': 10}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 105 / 78 / 27 / 2369839 across 20 network receipts. Capture missing / overlapping 4352/4352, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`skyline-reference`). Formats {'opus': 20}; outcomes {'completed': 14, 'capture-incomplete': 6}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 78 / 78; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 7552/7552, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`skyline-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`skyline-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 105 / 78 / 27 / 2369945 across 1 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`skyline-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 78 / 78; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`skyline-unprepared-25`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 78 / 0 / 2394993 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`skyline-unprepared-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 78 / 0 / 2395286 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`skyline-unprepared-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 78 / 0 / 2395166 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`skyline-normal-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 108 / 78 / 27 / 2394929 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`skyline-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 78 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 108 / 78 / 25 / 2395059 across 1 network receipts. Capture missing / overlapping 640/640, clipping / abrupt windows 0/0.

Skyline's exclusive web reference started 2026-12-22 05:43:10.701 UTC with host MemAvailable 14,775,920 KiB, after #281's verified quiet handoff. Across all 40 reference attempts, each had an actual digital threshold candidate, with 24 strict observations. All eight additional cache/network attempts had a threshold candidate, one with strict observation. Cold threshold range 15.944–16.682 s and warm 14.495–14.819 s both miss the targets clearly. Warm replay had 78 selected URL memory hits, zero decode/transfer work, but median 18 repeated offline renders totaling 127.319 MiB and 12.235 cumulative seconds, comparable to 19 cold render events and 12.247 cumulative seconds. Median warm activation was 13.801 s. The network screens further isolate delivery cost but preserve the preparation workload. No repeat is warranted given the stable target miss. The exclusive full web matrix completed by 06:07:26 UTC, host MemAvailable 15,500,512 KiB.

#### Installed connected/saved engineering screen

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 38.228 | 39.4–39.464 | 8.693 | 60795 / 136670 / 127175 | — / 1079370 / — | — |
| warm-replay | 1 / 1 / 0 | 18.453 | 19.888–19.929 | 8.678 | 145001 / 150071 / 127279 | — / 1092950 / — | — |
| downloaded-cold | 1 / 1 / 0 | 16.713 | 18.05–18.119 | 8.752 | 162957 / 166563 / 122130 | 94030 / 1117506 / 1124732 | 2366089 |
| downloaded-warm | 1 / 1 / 0 | 16.563 | 17.933–17.975 | 8.728 | 122210 / 124813 / 110780 | 1119850 / 1119850 / 1076416 | 2366089 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 84 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, — / 104 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

The verified same-build native fixture was admitted with host MemAvailable 15,458,072 KiB. All four native entry points had observed digital threshold candidates and readiness, with 8.678–8.752 seconds of post-candidate frame capture. Initial attachment and timestamp gaps prevent strict completeness. Native PCM peak ranges were approximately 0.000488–0.000549 across the four paths at the captured digital output level, so audible fidelity remains a listening and output-level verification question. No playback attempt failed. Both warm paths recreated service contexts, precluding same-context replay inference. Both verified saved routes had 2,366,089-byte Opus pack revision `1e061d1752665ce38d46099bd2c1612d2222ffa353ecafc240903ecca43dfd41`, airplane `1`, Wi-Fi `0`, mobile data `0`; connected routes verified airplane `0`, Wi-Fi `1`, mobile data `0`. No active WebView LMKD or error was observed in the scoped native log; relevant renderer exits followed STOPPED or the service lifecycle. No larger-guest comparator is warranted. Both locks released and persistent AVD config hash matched before/after, with shutdown receipt at 06:13:04.487 UTC.

Independent `skyline-engineering-readback/readback.json` verified all seven archived web campaigns containing 48 threshold observations (25 strict), four observed native routes (none strict), the verified saved connectivity and package payloads, all six original native WAV/compressed/decompressed SHA chains and 24 clip hashes. The original-gain WAV files and archived copies remain available. The owner’s favorable scoped web shortlist is recorded above; strict continuity, native/physical listening and device lifecycle acceptance remain open.

### Ritual — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 12 / 20 | 19.698 / 20.01 | 18.412 / 18.751 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 17 / 20 | 18.1 / 18.394 | 16.838 / 17.122 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 18.536 / 18.536 | 17.302 / 17.302 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 19.74 / 19.74 | 18.478 / 18.478 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 18.033 / 18.033 | 16.785 / 16.785 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 19.325 / 19.325 | 18.468 / 18.468 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 27.459 / 27.459 | 26.22 / 26.22 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 1 | 68.169 / 68.169 | 66.908 / 66.908 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 27.814 / 27.814 | 26.779 / 26.779 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 67.096 / 67.096 | 65.864 / 65.864 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 212 / 137 / 21 | 15.155 | 26 / 62.981 / 1230.5 | 49 / 266.422 / 14009.7 | 73.38 | 3286.703 / 3276.527 | 25.001 / 19.523 | 0 / 18375.1 / 10.7 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 48 / 266.422 / 14060.5 | 54.57 | 4299.23 / 3335.906 | 26.94 / 17.753 | 0 / 16820.4 / 5.4 |
| 25 Mbps cached | 184 / 109 / 107 | 0 | 26 / 62.981 / 1515 | 49 / 266.422 / 14270.5 | 70.28 | 3816.605 / 3483.352 | 26.009 / 16.872 | 0 / 17266.5 / 10.3 |
| 25 Mbps cache-prime cold | 212 / 137 / 21 | 15.118 | 26 / 62.981 / 1231.3 | 49 / 266.422 / 14081.1 | 75.31 | 3281.684 / 3277.477 | 24.66 / 22.701 | 0 / 18440.1 / 11.3 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 48 / 266.422 / 14075 | 54.71 | 4420.516 / 3338.902 | 28.992 / 19.816 | 0 / 16769.5 / 4.9 |
| 25 Mbps held index | 182 / 107 / 0 | 14.729 | 26 / 62.981 / 1069 | 49 / 266.422 / 14113 | 70.22 | 3256.125 / 3212.215 | 27.156 / 24.736 | 49.9 / 18382.2 / 9.5 |
| 5 Mbps held index | 182 / 107 / 0 | 14.729 | 26 / 62.981 / 1323.9 | 49 / 266.422 / 14047.7 | 87.76 | 3236.586 / 3228.645 | 26.009 / 24.37 | 59.9 / 26123.2 / 10.7 |
| 1 Mbps held index | 146 / 72 / 0 | 8.408 | 26 / 62.981 / 1422.5 | 49 / 266.422 / 14131.2 | 159.04 | 3182.699 / 3179.535 | 20.023 / 17.552 | 232.5 / 66636.5 / 11.1 |
| 5 Mbps normal | 212 / 137 / 27 | 14.729 | 26 / 62.981 / 989.4 | 49 / 266.422 / 14229.4 | 94.13 | 3304.582 / 3294.848 | 23.865 / 23.251 | 0 / 26743.8 / 10 |
| 1 Mbps normal | 176 / 102 / 26 | 8.547 | 26 / 62.981 / 1207.2 | 49 / 266.422 / 14105.1 | 160.66 | 3200.574 / 3200.574 | 20.723 / 15.145 | 0 / 65824 / 11 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`ritual-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 8, 'completed': 12}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 55 / 25 / 21 / 3134907 across 20 network receipts. Capture missing / overlapping 3328/3328, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`ritual-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 25 / 25; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 6656/6656, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`ritual-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`ritual-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 55 / 25 / 21 / 3095866 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`ritual-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 25 / 25; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`ritual-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 25 / 25 / 0 / 2688492 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`ritual-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 25 / 25 / 0 / 2688236 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`ritual-unprepared-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 25 / 25 / 0 / 2688418 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`ritual-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 55 / 25 / 27 / 2688402 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`ritual-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 25 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 55 / 25 / 26 / 2688501 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

Ritual's exclusive web reference started 2026-12-22 06:14:49.198 UTC with host MemAvailable 15,436,568 KiB after Skyline's archive/readback completed. All 40 reference attempts yielded a threshold candidate, 29 with strict coverage; all eight additional screens yielded a candidate, seven with strict coverage. Cold candidate range 19.358–20.501 s and warm 17.785–18.407 s show stable large target misses. Actual cold runs perform 26 decode and 49 offline render events, with warm median 25 sample URL memory hits, zero new decode/transfer, and 48 repeated offline renders (266.422 MiB, 14.060 cumulative seconds; median activation 16.820 s). This preparation cost remains despite caching and is distinct from the approximately 1.2-second post-readiness interval. No further controlled repeat is needed for classification. All seven exclusive web campaigns closed by 06:41:34 UTC; host MemAvailable 15,462,664 KiB.

#### Installed connected/saved engineering screen

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 28.93 | 35.625–35.667 | 9.104 | 68374 / 135671 / 116276 | — / 2442650 / — | — |
| warm-replay | 1 / 1 / 0 | 21.042 | 29.323–29.382 | 8.695 | 137293 / 145021 / 136847 | — / 2425020 / — | — |
| downloaded-cold | 1 / 1 / 0 | 20.765 | 29.364–29.415 | 8.79 | 152049 / 155302 / 83914 | 90606 / 2471833 / 2446755 | 2676920 |
| downloaded-warm | 1 / 1 / 0 | 21.819 | 29.987–30.072 | 8.676 | 85534 / 101390 / 82755 | 2405787 / 2476258 / 2398069 | 2676920 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 52 / 0, — / 104 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 104 / 4. PCM attachment covered false, service session reused false, packet timestamp discontinuities 7, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Default guest admitted host MemAvailable 15,486,784 KiB. All four conditions gave readiness and digital candidates, with 8.676–9.104 seconds of captured frames after the candidate, but all had incomplete initial attachment and timestamp discontinuities. Captured PCM maxima were 0.000214–0.000244 (7–8 signed PCM16 LSBs), and the threshold occurred approximately 6.7–8.7 seconds after reported readiness. Native audio audibility and identity need further verification. No attempt failed; both replays recreated the service WebView. Saved cold/replay verified 2,676,920-byte Opus pack revision `54e3bd853c8ca0fa07f77dd6bd45f7b6b803ee08cffaba9e0221287526ffdba1`, airplane `1`, Wi-Fi `0`, mobile data `0`; connected cold Wi-Fi `2` during transition and warm Wi-Fi `1`, both airplane `0`, mobile data `0`.

There was measurable guest memory pressure (peak WebView PSS 2,425,020–2,476,258 KiB) but the scoped low-memory renderer kills occurred after stopping, not during a failed active preparation. Specifically, the connected cold STOPPED event was 06:43:11.235 UTC and renderer pid 3683 was killed at 06:43:11.337 (oom_score_adj 900, 929,144 KiB RSS and 1,570,144 KiB swap, 640 KiB swap available). The warm primer STOPPED event at 06:43:57.175 preceded renderer pid 6331 kill at 06:43:57.240 (oom_score_adj 900, 1,077,712 KiB RSS and 1,413,140 KiB swap, 308 KiB available and 234% thrashing). Background WebView service kills (oom_score_adj 905) also appear. The observed memory pressure warrants later resource attention, while the active routes reached readiness and candidates and no larger-memory comparison is justified here. Default fixture stopped with persistent config unchanged and both locks released at 06:48:02.119 UTC.

Independent `ritual-engineering-readback/readback.json` verified the seven archived web campaigns (48 threshold candidates, 36 strict), four native routes with observed candidates and incomplete PCM, saved pack/connectivity, six original native raw/compressed/decompressed WAV SHA chains and 22 individual clip hashes. The owner reported no audible artifacts in the held browser shortlist, and installed/physical listening, strict continuity and device lifecycle remain open.

### Townsend — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 17 / 20 | 33.445 / 34.278 | 32.165 / 32.952 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 15 / 20 | 29.987 / 30.412 | 28.742 / 29.096 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 30.591 / 30.591 | 29.198 / 29.198 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 33.169 / 33.169 | 31.922 / 31.922 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 30.079 / 30.079 | 28.769 / 28.769 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 35.566 / 35.566 | 34.346 / 34.346 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 57.897 / 57.897 | 56.708 / 56.708 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 168.401 / 168.401 | 167.003 / 167.003 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 56.148 / 56.148 | 54.932 / 54.932 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 168.782 / 168.782 | 167.396 / 167.396 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 247 / 147 / 21 | 19.504 | 36 / 181.779 / 2883.3 | 39 / 309.705 / 23997.4 | 107.8 | 2916.695 / 2811.637 | 29.896 / 18.697 | 0 / 32135.7 / 6.4 |
| 25 Mbps warm | 26 / 1 / 1 | 0 | 0 / — / — | 37 / 309.705 / 24139.7 | 84.48 | 4500.457 / 3057.973 | 34.54 / 23.395 | 0 / 28726.1 / 4.3 |
| 25 Mbps cached | 209 / 109 / 107 | 0 | 36 / 181.779 / 3450.3 | 39 / 309.705 / 23960.2 | 98.62 | 5191.512 / 2961.152 | 29.846 / 17.545 | 0 / 29167.8 / 6.1 |
| 25 Mbps cache-prime cold | 247 / 147 / 21 | 19.503 | 36 / 181.779 / 2837.7 | 39 / 309.705 / 23866.5 | 107.85 | 2913.59 / 2754.684 | 29.108 / 18.713 | 0 / 31893.1 / 6.6 |
| 25 Mbps cache-prime warm | 26 / 1 / 1 | 0 | 0 / — / — | 37 / 309.705 / 24269.4 | 83.53 | 4487.395 / 3056.859 | 29.632 / 26.37 | 0 / 28755 / 4 |
| 25 Mbps held index | 217 / 117 / 0 | 19.162 | 36 / 181.779 / 3070.1 | 39 / 309.705 / 24012.5 | 110.35 | 2902.387 / 2726.566 | 30.013 / 18.592 | 100 / 34214.7 / 6.5 |
| 5 Mbps held index | 217 / 117 / 0 | 19.162 | 36 / 181.779 / 3162.4 | 39 / 309.705 / 23968.2 | 142.71 | 2827.832 / 2726.148 | 30.815 / 18.494 | 100.8 / 56575 / 6.7 |
| 1 Mbps held index | 215 / 116 / 0 | 19.162 | 36 / 181.779 / 2759.4 | 39 / 309.705 / 24335 | 335.99 | 2792.531 / 2753.238 | 25.835 / 18.552 | 184.6 / 166783.7 / 6.7 |
| 5 Mbps normal | 247 / 147 / 27 | 19.162 | 36 / 181.779 / 2976 | 39 / 309.705 / 23857 | 148.64 | 2870.887 / 2746.094 | 30.922 / 18.22 | 0 / 54900.6 / 6.2 |
| 1 Mbps normal | 245 / 146 / 25 | 19.162 | 36 / 181.779 / 3178.2 | 39 / 309.705 / 24084.7 | 337.61 | 2826.547 / 2746.18 | 25.995 / 19.331 | 0 / 167363.8 / 6.3 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`townsend-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 65 / 35 / 21 / 7683385 across 20 network receipts. Capture missing / overlapping 1792/1792, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`townsend-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 5, 'completed': 15}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 35 / 35; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 3200/3200, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`townsend-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`townsend-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 65 / 35 / 21 / 7681881 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`townsend-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 35 / 35; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`townsend-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 35 / 35 / 0 / 7324343 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`townsend-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 35 / 35 / 0 / 7324320 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`townsend-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 35 / 35 / 0 / 7324228 across 1 network receipts. Capture missing / overlapping 1408/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`townsend-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 65 / 35 / 27 / 7324383 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`townsend-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 35 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 65 / 35 / 25 / 7324483 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.

Townsend's exclusive web reference started 2026-12-22 06:49:21.595 UTC with host MemAvailable 15,373,600 KiB, following the verified quiet Ritual closure. All 40 reference attempts had actual digital threshold candidates, 32 with strict coverage; all eight additional cache/network attempts had candidates, seven strictly complete. Cold candidate range 33.182–34.879 s and warm 29.696–30.548 s are stable large target misses. Cold median 36 decode operations and 39 offline renders allocated 309.705 MiB in render output and 23.997 cumulative seconds. Warm median 35 URL memory hits eliminated decode/transfer but repeated 37 renders, allocating essentially the same 309.705 MiB with 24.140 cumulative seconds and 28.726 seconds activation. The 1 Mbps screens yielded actual candidates at 168 seconds; the 25 Mbps and cached conditions remain preparation-dominated. No additional reference repeat was warranted. All seven exclusive web campaigns were complete by 07:29:47 UTC, host MemAvailable 15,366,316 KiB.

#### Installed connected/saved engineering screen

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 62917 / 138548 / — | — / 1905733 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 153674 / 156184 / 119693 | 99837 / 1447340 / 1907089 | 7304173 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 7304173 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 116 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

Default fixture admission host MemAvailable 15,420,988 KiB. All four requested native routes failed before meaningful playback could be established. The two cold attempts and both warm primers each peaked at 0.0000610352 (2 signed PCM16 LSBs), below the configured playback threshold, with no readiness or first-signal candidate. The two measured replay entry points remained unexercised following primer failure. Saved cold and warm verified the 7,304,173-byte Opus pack revision `b05fe3ac06525e445c8497633b2876df46b6e5470ac48afb9163a30dd6954aa3` and airplane `1`, Wi-Fi `0`, mobile data `0`. Connected cold had airplane `0`, transitional Wi-Fi `2`, mobile data `0`; connected warm had airplane `0`, Wi-Fi `1`, mobile data `0`.

The connected cold log showed BUFFERING at 07:30:32.190, ERROR at 07:31:32.205 and renderer death at 07:31:32.330. The connected warm primer reproduced BUFFERING at 07:33:19.465, ERROR at 07:34:19.520 and renderer death at 07:34:19.651. Both sequences are consistent with the unchanged 60-second watchdog and renderer lifecycle. There were background WebView service memory kills (oom_score_adj 905). The scoped stream showed no active sandbox renderer LMKD for Townsend. The saved paths closed their target without a separately observed ERROR transition or direct active renderer kill in the scoped log; their precise failure cause remains open. The cold WebView sampled PSS peaks were 1,905,733 and 1,447,340 KiB respectively. With no directly attributed active-memory failure, parent agreed an additional larger-memory comparator was unwarranted. The default fixture released both locks and restored its persistent config at 07:38:38.945 UTC.

Independent `townsend-engineering-readback/readback.json` verified seven archived web campaigns (48 threshold candidates, 39 strict), the four failed native requests, both saved pack/connectivity receipts, all four original native raw/compressed/decompressed WAV SHA chains and ten clip hashes. The held browser owner listening shortlist remains favorable; native failure disposition, strict continuity, physical-device acceptance and lifecycle remain open.

### Stratospheric — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 19 / 20 | 39.806 / 40.374 | 38.667 / 39.236 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 37.828 / 48.785 | 36.633 / 36.765 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 0 / 1 | 37.903 / 37.903 | 36.739 / 36.739 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 39.695 / 39.695 | 38.506 / 38.506 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 37.805 / 37.805 | 36.665 / 36.665 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 39.526 / 39.526 | 38.354 / 38.354 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 53.091 / 53.091 | 51.933 / 51.933 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 1 | 119.855 / 119.855 | 118.689 / 118.689 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 53.922 / 53.922 | 52.745 / 52.745 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 118.922 / 118.922 | 117.738 / 117.738 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 207 / 132 / 19 | 17.181 | 23 / 109.784 / 1928.3 | 67 / 554.054 / 30420 | 121.16 | 5634.953 / 4690.602 | 26.129 / 16.64 | 0 / 38620.6 / 1.3 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 66 / 554.054 / 30592.5 | 102.09 | 6003.508 / 4491.973 | 21.838 / 15.721 | 0 / 36623.8 / 0.3 |
| 25 Mbps cached | 182 / 107 / 104 | 0 | 23 / 109.784 / 2019.7 | 67 / 554.054 / 30283.7 | 118.69 | 6281.207 / 5744.375 | 26.768 / 24 | 0 / 36714.9 / 1.2 |
| 25 Mbps cache-prime cold | 207 / 132 / 19 | 17.161 | 23 / 109.784 / 2215.3 | 67 / 554.054 / 30184.4 | 120.54 | 5888.18 / 5385.469 | 26.155 / 25.133 | 0 / 38480.4 / 1.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 66 / 554.054 / 30666.2 | 103.26 | 6128.645 / 5300.199 | 25.878 / 14.865 | 0 / 36652.9 / 0.5 |
| 25 Mbps held index | 179 / 104 / 0 | 16.365 | 23 / 109.784 / 1940.1 | 67 / 554.054 / 30544.7 | 113.72 | 5521.27 / 3806.945 | 23.279 / 16.023 | 68 / 38257 / 1.3 |
| 5 Mbps held index | 179 / 104 / 0 | 16.365 | 23 / 109.784 / 1971.1 | 67 / 554.054 / 30372.7 | 137.59 | 5781.23 / 5266.184 | 20.99 / 15.091 | 59.8 / 51846.2 / 1.2 |
| 1 Mbps held index | 176 / 101 / 0 | 15.049 | 23 / 109.784 / 1701.6 | 67 / 554.054 / 30541.6 | 257.32 | 5797.75 / 3797.465 | 20.741 / 14.526 | 245.2 / 118414.5 / 1.2 |
| 5 Mbps normal | 207 / 132 / 25 | 16.365 | 23 / 109.784 / 1769.7 | 67 / 554.054 / 30442.4 | 151.11 | 5847.691 / 4029.797 | 20.675 / 14.985 | 0 / 52718.8 / 1.3 |
| 1 Mbps normal | 202 / 128 / 23 | 15.048 | 23 / 109.784 / 2069.6 | 67 / 554.054 / 30484 | 262.65 | 5785.113 / 4036.137 | 21.225 / 15.558 | 0 / 117710.8 / 1.3 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`stratospheric-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 50 / 22 / 19 / 5247164 across 20 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`stratospheric-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 22 / 22; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1280/1408, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`stratospheric-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 25 / 22 / 23 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`stratospheric-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 50 / 22 / 19 / 5225977 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`stratospheric-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 22 / 22; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`stratospheric-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 22 / 0 / 4392323 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`stratospheric-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 22 / 0 / 4392289 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`stratospheric-unprepared-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 22 / 22 / 0 / 4392432 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`stratospheric-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 50 / 22 / 25 / 4392072 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`stratospheric-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 22 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 50 / 22 / 23 / 4392420 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

Stratospheric's exclusive web reference started 2026-12-22 07:40:03.678 UTC with host MemAvailable 15,385,628 KiB, following Townsend's verified quiet closure. All 40 reference attempts yielded threshold candidates, 37 with strict coverage; all eight additional screens yielded candidates, six with strict coverage. Cold candidate range 39.446–41.114 s and warm 37.390–50.046 s were clear target misses. Warm readiness stayed substantially tighter (36.193–38.196 s). Four warm attempts 03, 04, 07 and 17 had post-readiness threshold intervals 11.850, 12.463, 13.305 and 6.508 s, respectively. Other warm attempts and all cold attempts were approximately 1.14–1.20 s after readiness. The longer post-readiness intervals may arise from the pinned score's randomized initial delay/probability pattern described earlier, and individual voice timing is unverified. This distinction is important for ranking and subsequent musical-start verification. No extra controlled repeat was warranted because all attempts clearly miss the target and the prescribed distribution captured stochastic onset differences.

The cold median 23 source decode events and 67 render events allocate 554.054 MiB of rendered PCM in 30.420 cumulative seconds. Warm replay had 22 source URL memory hits, zero additional decode or network transfer, yet repeated 66 offline render events allocated 554.054 MiB in 30.593 cumulative seconds. Activation medians were 38.621 s cold and 36.624 s warm. Maximum sampled browser-process RSS reached 5,903 MiB cold and 6,541 MiB warm, consistent with exclusive heavy admission. Additional slow-link screens increased delivery latency without eliminating preparation. All seven exclusive web campaigns closed by 08:24:37 UTC, host MemAvailable 15,959,464 KiB.

#### Installed connected/saved engineering screen

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | 28.482–28.524 | 2.181 | 72430 / 134978 / — | — / 2497507 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | 20.182–20.223 | 0.783 | 146618 / 150347 / — | 94167 / 2320300 / — | 4379862 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 4379862 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 84 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 54, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 17, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

The default native fixture admitted host MemAvailable 16,005,624 KiB. All four requested routes failed with no reported readiness. Both cold paths and warm primers produced only threshold excursions with original PCM maxima of 0.0001220703 (4 signed PCM16 LSBs), with incomplete attachment/timestamps and only 0.783–2.931 seconds of captured frames after the excursions. The connected warm primer candidate was 21.955–22.009 s with 2.931 s afterward, saved warm primer 20.828–20.874 s with 1.965 s afterward. Measured replay entry points remained unexercised following primer failures. None establishes audible station music. The saved routes verified 4,379,862-byte Opus pack revision `df3f1e03963cdc595cb0043e26a558fae78dd0ecc29aed1519d74e437d08f76a`, airplane `1`, Wi-Fi `0`, mobile data `0`; connected routes airplane `0`, Wi-Fi `1`, mobile data `0`.

The default connected fresh BUFFERING transition at 08:25:23.540 was followed by an attributed renderer low-memory kill at 08:25:54.561, pid 3619 UID 99000 oom_score_adj 1, freeing 1,200,276 KiB RSS and 1,555,568 KiB swap, with zero KiB swap remaining and 324% thrashing. Process death at 08:25:54.753 preceded ERROR at 08:25:54.816. Connected warm primer reproduced active sandbox LMKD at 08:28:07.387, pid 6294 UID 99001 oom_score_adj 1, freeing 1,119,992 KiB RSS and 1,534,644 KiB swap with zero KiB left and 303% thrashing, with ERROR at 08:28:07.666. The downloaded cold renderer death was logged 08:30:37.594 and ERROR 08:30:37.646, without an explicit matching LMKD record in the scoped log. The downloaded warm primer recorded active sandbox LMKD at 08:31:52.970, pid 10779 UID 99005 oom_score_adj 1, freeing 1,170,756 KiB RSS and 1,554,492 KiB swap (4 KiB remaining, 305% thrashing) before process death at 08:31:53.139 and ERROR at 08:31:53.227. These direct pressure events differ from ordinary post-STOP renderer disposal. Default fixture shutdown readback confirmed unchanged config and both locks released at 08:32:14.857 UTC.

#### Bounded larger-memory connected/saved cold comparator

The parent approved only the two cold paths with a transient 4 GiB guest override, given the directly attributable default renderer deaths. Host admission MemAvailable was 15,913,632 KiB. The APK, playback watchdog and capture paths were unchanged.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013804 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 76611 / 143113 / — | — / 4388585 / — | — |
| downloaded-cold | 1 / 0 / 0 | 45.862 | —–— | — | 147609 / 148616 / — | 98035 / 4596169 / — | 4379862 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / —, — / 108 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / —, 0 / 104 / —. PCM attachment covered true, service session reused —, packet timestamp discontinuities 86, coverage reasons ['timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.

The larger guest actually had MemTotal 4,013,804 KiB. Both comparator routes failed, with no threshold candidate and a maximum PCM sample 0.0000610352 (2 signed PCM16 LSBs). The downloaded cold route produced readiness at 45.862 s, with service PLAYING at 08:37:16.611; the renderer was killed only 0.224 s later and ERROR followed at 08:37:17.364. Thus readiness in the larger saved guest did not establish first music. Direct active renderer kills persisted at the larger memory configuration. Connected kill at 08:34:21.078, pid 3631 UID 99000 oom_score_adj 1, freed 1,980,176 KiB RSS and 2,695,028 KiB swap, with 208 KiB remaining and 307% thrashing. ERROR followed 08:34:21.351. Saved cold kill at 08:37:16.835, pid 7004 UID 99002 oom_score_adj 1, freed 1,962,616 KiB RSS and 2,699,512 KiB swap, with 4 KiB remaining and 300% thrashing; renderer death was recorded 08:37:17.280. Sampled WebView PSS reached 4,388,585/4,596,169 KiB. No further warm comparator was warranted. The saved route verified the same pack and offline flags. The larger guest stopped and both ordered locks released at 08:37:40.609 UTC, with unchanged persistent fixture config. These observations provide direct severe emulator memory-pressure evidence, while results on physical device classes and musical/quiet-interval disposition remain open.

Independent `stratospheric-engineering-readback/readback.json` verified all seven web matrices (48 threshold candidates, 43 strict), all six attempted native routes (no successfully observed music), three saved pack/connectivity receipts, both config checksum pairs, six original native raw/compressed/decompressed WAV chains and 23 individual clip hashes. All thirteen closed campaign directories were SHA-verified on the dedicated NAS; the original-gain WAVs remain available. The owner’s held-browser audible-artifact receipt and separate detailed exact-zero/source analysis are recorded above.

## Final six-station engineering baseline checkpoint (2026-12-22)

All six assigned stations now have their sustained, reference, cache, network and synthetic installed engineering observations, with the actual native failure and strict-audio coverage gaps recorded rather than treated as passes. The six sustained browser sessions exceeded 1,800 observed seconds after actual threshold each (total 10,804.742 seconds). The complete web matrices contain 120 reference cold attempts, 120 reference warm attempts and 48 additional cache/connection attempts. All 288 had digital threshold candidates, 212 had strict per-attempt capture, and none of the six longer sustained runs achieved strict continuity. Owner review covered 24 hashed held-browser clips across all six stations, five favorable within the requested audible-artifact scope and Stream of Consciousness with the later explicit percussion timbre concern.

| Station | Web cold p50 / p95 (s) | Web warm p50 / p95 (s) | Web threshold candidates / strict | Default native observed / requested | Larger native observed / requested |
| --- | --- | --- | --- | --- | --- |
| Otherness | 4.931 / 5.992 | 1.659 / 1.663 | 48 / 41 | 4 / 4 | — |
| Ritual | 19.698 / 20.010 | 18.100 / 18.394 | 48 / 36 | 4 / 4 | — |
| Skyline | 16.286 / 16.642 | 14.619 / 14.804 | 48 / 25 | 4 / 4 | — |
| Stratospheric | 39.806 / 40.374 | 37.828 / 48.785 | 48 / 43 | 0 / 4 | 0 / 2 |
| Stream of Consciousness | 53.862 / 54.749 | 50.933 / 51.752 | 48 / 28 | 0 / 4 | 0 / 2 |
| Townsend | 33.445 / 34.278 | 29.987 / 30.412 | 48 / 39 | 0 / 4 | — |
| Total | — | — | 288 / 212 | 12 / 24 | 0 / 4 |

All 28 requested synthetic installed routes retain their individual receipts. Twelve default routes yielded readiness and digital candidates with incomplete PCM coverage (Otherness, Ritual, Skyline). The other twelve default and all four bounded larger-memory routes lacked successful observed playback; a larger Stratospheric saved attempt reached readiness and promptly lost its active renderer before any music threshold. Failed warm primers are included as requested attempts but cannot establish replay performance. The eight guest configuration before/after receipt pairs matched, including two transient larger-memory profiles. The final native fixture restoration completed 08:37:40.609 UTC, both ordered locks released.

The final independent aggregate `final-engineering-audit/readback.json` SHA-256 `748db0f5138e0bbad0f2143fb8de11199224b0f49570e1e9aa58d29eb8be7290` verifies all six station campaign readbacks, every one of the 288 attempt receipt hashes and all 28 native run hashes, 34 raw/compressed WAV SHA chains with their independently verified decompression digests, 107 indexed native excerpt hashes and 24 selected owner excerpt SHA hashes. The repeated full held PCM readback matches the earlier archived receipt exactly, independently re-verifying 48 public sample-index/download-manifest receipts, six sustained archives, all 3,895,127,040 original PCM bytes after lossless decompression and 468 original-gain excerpt hashes. The authorized NAS evidence directory retains the original local paths. It is reserved for the overall specification work and owner-requested cleanup after final acceptance.

The baseline evidence is ready for the required catalog-wide #285 classification and ranking. Specific source-level follow-ups include the Stream brush-to-crash/texture adaptation and stir-duration concern, Stratospheric sparse score/finite rendered-reverb tail evidence, the repeated warm offline rendering work in five stations, and directly observed guest renderer memory-pressure failures in Stream and Stratospheric. Townsend’s connected watchdog-consistent failures and saved target closure remain separately classified. Current-source installed-device and physical/browser acceptance, exact voice attribution, all unresolved quiet and candidate regions, continuous capture, longer workload and interruption/lifecycle verification remain explicit gates for the overall specification. No application/runtime optimization, media change, publication, or production deployment occurred in this ticket.
