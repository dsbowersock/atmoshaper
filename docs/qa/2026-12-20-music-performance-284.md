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

Owner listening pending for these clips. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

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

Owner listening pending for these clips. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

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

Owner listening pending for these clips. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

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

Owner listening pending for these clips. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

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

Owner listening pending for these clips. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

Preparation measured 39 offline render allocations totaling 324,749,404 bytes and 27.031 seconds summed render duration. The 36.696-second first threshold follows readiness by 1.372 seconds. All measured active windows included some above-threshold signal, with zero browser/probe errors; strict frame-coordinate coverage remains incomplete. The measured preparation cost supports inclusion among later ranking candidates while preserving the characteristic flute and guitar timing. #277 Above the Rain guarded native fixture launched around14:23 UTC and fully stopped14:29:59. #282 Beneath Waves web reference then began, with first pair stabilized by14:31:07. These workload transitions overlap the final part of the sustained hold and supplement the original profile.

