# Music performance baseline — rhythm and experimental stations A (#283)

[Issue #283](https://github.com/dsbowersock/atmoshaper/issues/283) establishes the unoptimized six-station baseline under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). See the [web](2026-12-20-music-performance-harness.md) and [native](2026-12-20-music-performance-native.md) measurement procedures. Original measurements, SHA-256 receipts and lossless PCM are retained under `test-results/music-performance-275/283/` (closed directories archived to the authorized audit NAS, with the original paths retained).

## Inventory and authored behavior

The executable catalog identifies six Generative.fm entries, each pinned at generator version `5.2.0`, and includes the actual `/music` web player and installed Android Music with connected and verified downloaded Opus paths. December 21 read-only public retrievals returned HTTP 200 for all 48 sample indexes and manifests. Pitched notes and ordered unpitched recordings match exactly across the WAV, Opus, AAC and MP3 indexes after removing format-specific filename suffixes. The WAV manifests report empty missing-note and rendered-asset lists. No requested prepared group is present in the published indexes for these six. Exact public URLs, responses and computed hashes are preserved at `public-format-metadata/` with the 49-file verified archive. Manifest payload bytes describe the published package and are recorded separately from measured delivery bytes or verified saved-pack size.

| Stable station id | Published groups and recording counts (requested but absent prepared alternatives) | WAV / Opus / AAC / MP3 manifest payload bytes |
| --- | --- | ---: |
| `generative-fm-awash` | `vcsl-ocean-drum` (3), `dry-guitar-vib` (8) (`awash__` alternatives for both) | 33,470,412 / 2,378,182 / 2,305,194 / 3,048,244 |
| `generative-fm-didgeridoobeats` | `vcsl-didgeridoo-sus` (3), `itslucid-lofi-hats` (30), `itslucid-lofi-kick` (15), `itslucid-lofi-snare` (22) (`didgeridoobeats__vcsl-didgeridoo-sus`) | 19,634,738 / 898,383 / 919,018 / 1,180,809 |
| `generative-fm-eyes-closed` | `dan-tranh-gliss-ps` (25), `vsco2-piano-mf` (23) | 180,055,428 / 9,801,110 / 9,917,137 / 12,990,067 |
| `generative-fm-impact` | `vsco2-piano-mf` (23) | 90,344,504 / 3,656,505 / 4,180,851 / 5,488,464 |
| `generative-fm-moment` | `acoustic-guitar` (9), `alex-hum-1` (5), `alex-hum-2` (9) (`moment__` alternatives for all three) | 134,496,510 / 5,074,597 / 5,260,249 / 6,792,895 |
| `generative-fm-neuroplasticity` | `guitar-namaste` (4), `vsco2-piano-mf` (23) | 101,187,364 / 4,469,704 / 4,933,246 / 6,476,487 |

Package source inspected at `@generative-music/piece-*/dist/esm.js` gives the following authored behavior to preserve in playback and compare against actual audible evidence. Source observations alone do not determine whether an individual captured event is deliberate or defective.

- **Awash** creates the guitar and ocean-drum buffers with generated 7-second reverb and additional two- and one-second render lengths respectively when prepared groups are absent. Intro scheduling subtracts the minimum random ocean delay from the group and starts a source at +1 second with a three-second fade and half-speed playback; later ocean sounds may be reversed and recur at randomized intervals. One guitar attack is scheduled first and the rest enter at randomized offsets. Guitar attacks and releases are ten and fifteen seconds, with feedback delay, filtering and modulation. A slow first detected threshold and quiet sections require source-aware listening.
- **Didgeridoobeats** loads the drum recordings and generates Freeverb (room size 0.7, wet 0.5, one-second added render length) for the didgeridoo fallback. The didgeridoo first schedules at +1 second and starts its buffer at +1 second relative to that event, with stochastic recurrence and occasional lower speed. Drum patterns enter after five seconds and use 75-second gain envelopes, randomized percussion selection and beat spacing. Percussive attacks and deliberately rising/falling drum gain are authored. Source cleanup of an ended didgeridoo source computes its current index `i` but splices the earlier sample `index`; this is a code-level ownership concern for later resource investigation rather than an observed degradation.
- **Eyes Closed** uses a selected `dan-tranh-gliss-ps` recording and pitch-shifts piano by -24 semitones. Despite requesting all 25 glissando URLs, the score explicitly creates a buffer from array entry zero. It starts that texture at +1 second, picks a randomized offset up to 120 seconds and duration 60–120 seconds, applies five-second fades and overlaps its successor. Piano phrase/chord entrances are scheduled after random 30–90-second intervals through slow filters. The opening fade, evolving tone and sparse piano entries are intentional. Measure actual resource work independently of authored scheduling.
- **Impact** builds a forward and a reverse piano sampler from the same 23 source recordings. The reverse note starts after a one-second schedule; another event at its computed buffer duration triggers a regular arpeggio and schedules the next reverse note. Optional notes and additional chords occur at fractions of that duration. The rising reversed notes, sharp forward piano attacks and timing are characteristic of the score. No prerender utility is imported; actual decode and rendering are measured separately.
- **Moment** serially prepares three samplers with generated 10-second reverb at wet 0.5. Its requested groups include `alex-hum-2`, but the pinned fallback source for both hum samplers is `alex-hum-1` with different rendered keys. Preserve the measured current sound and that source distinction for later investigation. Hum attack and release are three seconds; randomized guitar delays are normalized by the earliest event, with sparse hums and repeated guitar attacks. The historical latency evidence and the earlier #276 owner-favorable short excerpt remain separate from the required extended current-build hold.
- **Neuroplasticity** loads four named guitar notes and a pitched piano sampler, then uses a modulated filter and 1.5-second feedback delay. Random guitar delays are normalized by the earliest event; guitar sources start at +1 second, play at rate 0.6 for a source duration of 14 seconds, fade in/out over five seconds and recur every 30–45 seconds. Piano enters after an authored 10–20-second randomized delay and repeats at that cadence. These slow attacks, sparse notes and decay tails should survive any later preparation changes.

## Maintenance workload correction (December 21)

Root confirmed at approximately 10:27 UTC that the background storage maintenance originally notified at 08:58 UTC finished heavy archive/export/removal I/O at 09:31:24 UTC and final lightweight Docker checks at 09:33:15 UTC. Impact overlapped the notified activity after 08:58 until its hold closed near 09:17. Neuroplasticity overlapped from launch near 09:18 through the confirmed end times. Didgeridoobeats and Eyes Closed launched after maintenance ended; their original profiles noted the end as unverified at capture time. The original profiles/archived notes remain unchanged with this correction kept as a separate supplement in `workload-correction/maintenance-end.txt`. No effect on latency or quality is inferred from the timing.


## Extended baseline holds

Measurements use the immutable local QA served build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The corrected #276 browser measurement harness binds provenance and retains interleaved stereo Float32 PCM before the physical output transducer. A separate calibrated known-signal run established that matched PCM can coexist with paired frame-coordinate flags; this does not establish uninterrupted capture of any given station. Actual flags remain incomplete strict capture coverage until disposition. Physical speaker listening, device/OS/lifecycle routes, and station-specific candidate classification remain open. The shared DAKS host compares separately serialized reference/native campaigns and independent prolonged holds with contemporaneous workload recorded in each profile. No runtime optimization, media publication or production deployment has begun.

### Impact (`generative-fm-impact`)

Campaign `impact-hold`, profile start `2026-12-21T08:47:19.440Z`, runner `7bf8d713`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Animalia Chordata extended hold and #280 No Refrain serialized reference; admission MemAvailable approximately 15 GiB, ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 3.287 / 2.063 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1801.019 / 1806.222 / 8.670 s |
| Missing / overlapping frame coordinates | 9,984 / 9,984 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 23 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 1.961 / 0.001 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 52 / 23 / 25 / 3,668,369 / 4 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 212 / 134 / 25 / 17,646,138 / 16,463,906 / 1 |
| Decode count / decoded allocation bytes / summed time | 24 / 120,436,776 / 3.021 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 2901.730 / 687.359 s |
| Peak / retained sampled browser-process RSS bytes | 1,257,066,496 / 1,069,486,080 |
| Peak / retained sampled JS heap bytes | 46,693,540 / 37,996,176 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,098,880 / 639,098,880 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 639,887,360 bytes. Original SHA-256 `964e5d21d09f3c8fac6cdd9a6e7156e818202b99d53ff56e77306d6335d265c1`; decompressed SHA-256 `964e5d21d09f3c8fac6cdd9a6e7156e818202b99d53ff56e77306d6335d265c1`. Index covers 92 unnormalized excerpts and candidate events {'below-threshold-window': 209, 'capture-discontinuity': 78}.

Below-threshold window starts by phase: pre-Play 3, opening 31, active post-onset 177, post-Stop 1.
52 active quiet groups; longest 1.016 s at 1193.584 s after threshold, peak 0, RMS 0. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-impact-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 9.22 s)
- `context-0-064-below-threshold-window+capture-discontinuity.wav` (longest active quiet passage, 7.12 s)
- `context-0-040-below-threshold-window+capture-discontinuity.wav` (largest coordinate candidate, 6.41 s)
- `context-0-090-representative-unflagged.wav` (representative music, 10.26 s)
- `context-0-091-representative-unflagged.wav` (representative music, 10.57 s)
- `context-0-092-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt relayed by root December 21 at approximately 17:24 UTC. The owner listened through Dell laptop speakers and reported “No issues heard,” scoped to clicks, pops, distortion and abrupt changes in these four exact original-gain excerpts:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-001-below-threshold-window.wav` | 110970–517580 | `57d4ffb8218b25ff30d5593414b49c8cf0062c7b5b91684e5598c5f4772059c9` |
| `context-0-064-below-threshold-window+capture-discontinuity.wav` | 52892980–53206860 | `733824d3e80777862fc5cffdfc38810302016188d3ce825391e15c7552c8ad89` |
| `context-0-090-representative-unflagged.wav` | 3265920–3718400 | `e28fafaa39be57f7122abb91d15826b7fbd61b60381e5f181b9b31889ed01644` |
| `context-0-091-representative-unflagged.wav` | 40037760–40503680 | `496da34c2cda6bb759695cae283f180aa9e5f06ba410f76c49b19f6d15f4eeb3` |

The quiet interval's intendedness and complete capture continuity remain open, as do two other shortlisted clips (`040`, `092`), fuller candidate listening, all physical/current-build native output acceptance and route checks.

The live score schedules its next reverse-piano attack after a one-second delay, with forward arpeggios triggered from the prior reverse note's duration. The 177 entirely below-threshold active windows include a longest exactly zero 1.016-second passage. These are plausible authored gaps between notes, but that exact interval still requires listening, candidate classification and comparison with source-level event timing. No browser/probe exceptions were observed. `host-overlap-note.txt` preserves the Animalia repeat and subsequent serialized No Refrain native/Oxalis reference overlaps, plus the 08:58 UTC notification of background Docker archive exports and off-host Clock evidence copying. The original launch profile is unchanged, and those overlapping workloads are not established causes of any flags.

### Neuroplasticity (`generative-fm-neuroplasticity`)

Campaign `neuroplasticity-hold`, profile start `2026-12-21T09:18:04.636Z`, runner `d5428752`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Animalia Chordata extended repeat and #280 Oxalis 1 serialized browser reference/network work; admission MemAvailable approximately 15.3m KiB, background Docker archive exports and completed Clock evidence off-host copies active since 08:58 UTC notification (end unverified), ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 4.103 / 2.765 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.993 / 1808.559 / 33.867 s |
| Missing / overlapping frame coordinates | 2,816 / 2,816 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 27 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 2.712 / 0.018 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 57 / 27 / 27 / 4,483,718 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 217 / 139 / 27 / 18,455,767 / 17,274,962 / 1 |
| Decode count / decoded allocation bytes / summed time | 28 / 142,121,296 / 3.594 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 2952.610 / 672.062 s |
| Peak / retained sampled browser-process RSS bytes | 1,159,417,856 / 1,151,893,504 |
| Peak / retained sampled JS heap bytes | 44,597,184 / 39,376,180 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,313,920 / 639,313,920 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 639,959,040 bytes. Original SHA-256 `b0541f2de5a234901e3b19eae6a7b9c1880048cf1ae6c9b48d731b72be764920`; decompressed SHA-256 `b0541f2de5a234901e3b19eae6a7b9c1880048cf1ae6c9b48d731b72be764920`. Index covers 27 unnormalized excerpts and candidate events {'below-threshold-window': 42, 'capture-discontinuity': 22}.

Below-threshold window starts by phase: pre-Play 18, opening 39, active post-onset 2, post-Stop 2.
1 active quiet groups; longest 0.203 s at 253.296 s after threshold, peak 9.5199088e-05, RMS 3.5696403e-05. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-neuroplasticity-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 10.04 s)
- `context-0-004-below-threshold-window.wav` (longest active quiet passage, 6.20 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-025-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-026-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-027-representative-unflagged.wav` (representative music, 12.00 s)

Owner receipt relayed by root on December 21 at approximately 17:26 UTC. The owner listened through Dell laptop speakers and reported “No issues heard” for clicks, pops, distortion and abrupt changes in the following exact original-gain excerpts:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-001-below-threshold-window.wav` | 101665–544460 | `f17cec7680d6f09d67b68bb637cc9be1cafadb53d1ac4a8b0c3237246b2ec64d` |
| `context-0-004-below-threshold-window.wav` | 11452980–11726540 | `2eee2cb258823c614c3a287cd2923748127ac1dad43923f36ad3b8791fc8a106` |
| `context-0-002-capture-discontinuity.wav` | 1776180–2045260 | `e9470b366fb6a6c69bb5c78c7edb9d67e3a0110bb80939f40909486ed5f73d0d` |
| `context-0-025-representative-unflagged.wav` | 3418581–3947781 | `7cb934986a76d10884411ea6450771a9eec63c8af5dfd817c25181488d2bad08` |

Quiet intent, full capture continuity, all other unreviewed excerpts and current-build physical/native output remain open.

Only two active wholly below-threshold windows form one 0.203-second candidate at nonzero peak. Slow fades, staggered guitar entrances, feedback delay and sparse piano recurrences are part of the score. Their relationship to this exact candidate remains unverified. The mid-hold workload transitioned through #282 Beneath Waves and #280 Oxalis native then Pinwheels reference. `host-overlap-note.txt` records those changes and the separately notified maintenance workload, without attributing the flags to any concurrent work.

### Didgeridoobeats (`generative-fm-didgeridoobeats`)

Campaign `didgeridoobeats-hold`, profile start `2026-12-21T09:48:46.238Z`, runner `c8ec1173`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Beneath Waves active extended hold and #280 Pinwheels serialized cache/network screens; admission MemAvailable approximately 15.1m KiB, background Docker archive exports and completed Clock evidence off-host copies notified at 08:58 UTC (end unverified), ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 8.277 / 5.919 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.408 / 1811.403 / 2.743 s |
| Missing / overlapping frame coordinates | 11,776 / 11,776 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 70 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 6 / 0.000 / 0.000 / 5.852 / 0.014 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 100 / 70 / 27 / 923,250 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 263 / 182 / 27 / 14,901,125 / 13,714,302 / 1 |
| Decode count / decoded allocation bytes / summed time | 71 / 24,208,160 / 0.551 s |
| Offline render count / render allocation bytes / summed time | 5 / 14,032,732 / 1.873 s |
| Observed browser CPU / renderer task seconds | 3033.050 / 684.749 s |
| Peak / retained sampled browser-process RSS bytes | 1,075,548,160 / 935,997,440 |
| Peak / retained sampled JS heap bytes | 78,428,368 / 70,084,440 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 640,174,080 / 640,174,080 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 640,819,200 bytes. Original SHA-256 `04935616daf6b268fd37c5184cad31db841fdfa3b690be284428e016d44d7967`; decompressed SHA-256 `04935616daf6b268fd37c5184cad31db841fdfa3b690be284428e016d44d7967`. Index covers 78 unnormalized excerpts and candidate events {'below-threshold-window': 83, 'capture-discontinuity': 95}.

Below-threshold window starts by phase: pre-Play 11, opening 80, active post-onset 2, post-Stop 2.
2 active quiet groups; longest 0.102 s at 1390.019 s after threshold, peak 5.7467128e-05, RMS 2.1494157e-05. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-didgeridoobeats-01-cold-listening/`):
- `context-0-001-merged-candidates.wav` (opening music, 14.18 s)
- `context-0-058-below-threshold-window.wav` (longest active quiet passage, 7.02 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-076-representative-unflagged.wav` (representative music, 9.65 s)
- `context-0-077-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-078-representative-unflagged.wav` (representative music, 12.00 s)

Owner receipt relayed by root on December 21 at approximately 17:26 UTC. The owner listened through Dell laptop speakers and reported “No issues heard” for clicks, pops, distortion and abrupt changes in the following exact original-gain excerpts:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-001-merged-candidates.wav` | 53721–678860 | `22e0ccc83d92a5aff2aa66855f49b26a14d6b21dafac08a37d0def2f938c1539` |
| `context-0-058-below-threshold-window.wav` | 61718580–62027980 | `c4427735ccf4acbebac4729416c24e79c7e40d737705a5ce61c9f1fe90706918` |
| `context-0-002-capture-discontinuity.wav` | 539700–808780 | `787ee5fc3848feb03d4253d9b3853c6f5b3ce4627ce8396f557530e9a2235d02` |
| `context-0-076-representative-unflagged.wav` | 3239040–3664640 | `88f77df4bf2e057660a0ef68bb308d4d4a4a82611bc9574456d27f7add4fab3c` |

Quiet intent, full capture continuity, all other unreviewed excerpts and current-build physical/native output remain open.

Didgeridoobeats had two separate active below-threshold windows, each with nonzero PCM in the captured signal. The score's staggered didgeridoo and percussion entrances, randomized note patterns and 75-second drum gain envelopes give a possible musical context. Exact audible disposition remains open. The measured small encoded package still incurred 70 unique sample URL requests and five real offline renders. The post-onset recording shows no observed clipping, large-change, uncaught browser or probe flags. The source ended-buffer bookkeeping concern needs targeted repeated lifecycle and retained-resource evidence; the sampled RSS and JS peak/retained values do not establish a leak. Additional Last Transit and Pinwheels native/Remembering reference overlaps are preserved in `host-overlap-note.txt`.

### Eyes Closed (`generative-fm-eyes-closed`)

Campaign `eyes-closed-hold`, profile start `2026-12-21T10:19:27.543Z`, runner `4ce83eb2`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Last Transit extended hold and #280 Remembering serialized browser reference/cache/network campaign; admission MemAvailable approximately 15.3m KiB, background Docker archive exports and completed Clock evidence off-host copies notified at 08:58 UTC (end unverified), ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 52.465 / 5.399 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.875 / 1856.914 / 169.795 s |
| Missing / overlapping frame coordinates | 2,816 / 2,816 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 48 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 4 / 0.000 / 0.000 / 5.341 / 0.026 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 78 / 48 / 25 / 9,828,701 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 238 / 160 / 25 / 23,826,912 / 22,642,666 / 1 |
| Decode count / decoded allocation bytes / summed time | 49 / 285,269,392 / 6.695 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 3066.650 / 684.667 s |
| Peak / retained sampled browser-process RSS bytes | 1,400,369,152 / 1,393,397,760 |
| Peak / retained sampled JS heap bytes | 44,400,784 / 20,441,512 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 656,373,760 / 656,373,760 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 657,090,560 bytes. Original SHA-256 `fc9e979d9f6a0fba0f4d3e265732af76cf505162b5547bac9790ab4a6c6166e5`; decompressed SHA-256 `fc9e979d9f6a0fba0f4d3e265732af76cf505162b5547bac9790ab4a6c6166e5`. Index covers 29 unnormalized excerpts and candidate events {'below-threshold-window': 519, 'capture-discontinuity': 22}.

Below-threshold window starts by phase: pre-Play 18, opening 516, active post-onset 2, post-Stop 9.
2 active quiet groups; longest 0.102 s at 1695.026 s after threshold, peak 9.7591248e-05, RMS 3.6040445e-05. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-eyes-closed-01-cold-listening/`):
- `context-0-005-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-024-below-threshold-window.wav` (longest active quiet passage, 6.10 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-027-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-028-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-029-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening relayed by root December 21 at approximately 17:29 UTC. The owner listened through Dell laptop speakers and reported “No issues heard,” scoped to clicks, pops, distortion and abrupt changes in the four exact original-gain excerpts below:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-005-below-threshold-window-end.wav` | 2416820–2681420 | `cd98582497ba81f88d8af85bbc78bb9749835bf2d80d6286983de692023b20b0` |
| `context-0-024-below-threshold-window.wav` | 77170100–77439180 | `9cbf838c00d99bc8191df3a2ae8cd2c00bf9e0e523249a673122b6a4a0395ab8` |
| `context-0-002-capture-discontinuity.wav` | 597940–867020 | `80e152b841cc68ca4bb8073836efebb84213bcffe9cb68c8d17b9c79a49cf54b` |
| `context-0-027-representative-unflagged.wav` | 3506945–4036145 | `883deff59573bfc75a14c72d9686b1030aaeb20f137b1024a861e80c9ca452f1` |

Opening timing, quiet intent, full capture continuity, other unreviewed excerpts and current physical/native output acceptance remain open.

The first threshold was 47.066 seconds later than readiness despite a successful 5.341-second activation. The published first `dan-tranh-gliss-ps` sample, `dan-tranh-gliss-ps-spanish-guitars-signaturesounds-org-01.opus.ogg` (423,892 manifest bytes), uniquely matches an observed decode row with 11,591,592 decoded bytes across two channels, equivalent to 1,448,949 frames (about 32.856 seconds if decoded at the measured 44.1 kHz output rate; the decode-row sample rate is not separately recorded). The pinned piece chooses offset `rng()^3 * 120` seconds and requests 60–120 seconds of that first recording, while both pitched piano streams independently schedule initial entries after 30–90 seconds. This is a source-supported explanation candidate for long opening silence, including selecting an offset beyond the actual buffer. The runtime random offset and per-voice signal were not captured, so the cause of this attempt's opening remains open. Preserve the measured miss, genuine 30-minute hold after signal and two nonzero active below-threshold windows. The report retains all 48 delivered sample URLs despite the generator using glissando array entry zero. `host-overlap-note.txt` records actual Remembering native, Lullaby and Return to Form overlaps and the separate maintenance timing correction.

### Awash (`generative-fm-awash`)

Campaign `awash-hold`, profile start `2026-12-21T10:51:32.086Z`, runner `85d1a510`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Lullaby active extended hold and #280 Return to Form serialized browser reference/cache/network campaign; admission MemAvailable approximately 14.1m KiB; prior storage maintenance ended09:31:24 heavy I/O and09:33:15 final checks, no maintenance continuing, ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 12.813 / 10.435 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.226 / 1815.060 / 55.509 s |
| Missing / overlapping frame coordinates | 3,456 / 3,456 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 11 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 1 / 0.000 / 0.000 / 10.393 / 0.013 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 28 / 11 / 12 / 2,384,704 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 186 / 109 / 12 / 16,337,036 / 15,152,197 / 1 |
| Decode count / decoded allocation bytes / summed time | 12 / 66,937,808 / 1.647 s |
| Offline render count / render allocation bytes / summed time | 23 / 100,845,404 / 7.026 s |
| Observed browser CPU / renderer task seconds | 2977.350 / 665.860 s |
| Peak / retained sampled browser-process RSS bytes | 1,654,333,440 / 1,152,098,304 |
| Peak / retained sampled JS heap bytes | 46,713,348 / 37,222,024 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 641,571,840 / 641,571,840 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 642,145,280 bytes. Original SHA-256 `0f81e06e92a9734e1d8ccaa27853ff6ebe4c4b76e16bd83cde6e7c754c305e2e`; decompressed SHA-256 `0f81e06e92a9734e1d8ccaa27853ff6ebe4c4b76e16bd83cde6e7c754c305e2e`. Index covers 31 unnormalized excerpts and candidate events {'below-threshold-window': 126, 'capture-discontinuity': 28}.

Below-threshold window starts by phase: pre-Play 3, opening 125, active post-onset 0, post-Stop 3.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-awash-01-cold-listening/`):
- `context-0-003-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-004-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-029-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-030-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-031-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening relayed by root December 21 at approximately 17:29 UTC. The owner listened through Dell laptop speakers and reported “No issues heard,” scoped to clicks, pops, distortion and abrupt changes in the four exact original-gain excerpts below:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-003-below-threshold-window-end.wav` | 593460–858060 | `35c4dc9295f0ba24bd83d906dd8911d3813c6c61d81c1d7707c082bcc56b69bb` |
| `context-0-004-capture-discontinuity.wav` | 3044020–3313100 | `bfca2da7fef04197c0934845d25792d3df1e11b7716ef6cbef8167a584c98fb8` |
| `context-0-029-representative-unflagged.wav` | 2647120–3176320 | `231cce55a863484dcc95947fc93edd2e43866d851f6f08bf3810089ce46a8895` |
| `context-0-030-representative-unflagged.wav` | 40144971–40674171 | `a7ea65c6bcc1e882ef96ab1745970a4f2d4422cfbb7d7a5abbb5ad8017ed22aa` |

Opening timing, quiet intent, full capture continuity, other unreviewed excerpts and current physical/native output acceptance remain open.

The 10.393-second activation included 23 real offline render allocations totaling 100,845,404 bytes despite only 11 selected sample URLs. The guitar and ocean-buffer reverb, slow attack and fade timing are established score behavior. This is a measured preparation cost candidate for the catalog ranking; warm reuse still needs the serialized reference trial. Every below-threshold window start was outside the active post-onset interval, while continuity remains unresolved due to paired coordinate flags. The actual Lullaby to Meditation and Return to Form/Agua Ravine fixture overlap is preserved in the measurement note, with no inferred effect.

### Moment (`generative-fm-moment`)

Campaign `moment-hold`, profile start `2026-12-21T11:22:23.957Z`, runner `0df6eda3`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #282 Meditation active extended hold; #280 Agua Ravine default warm-only fixture stopped and locks released at11:21:26 UTC, larger native fixture admission deferred until Moment signal and resources stabilize; MemAvailable approximately 16.2m KiB, storage maintenance ended09:31:24 heavy I/O and09:33:15 final checks, ordinary resident processes, no native emulator at launch

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 12.988 / 12.764 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.428 / 1815.263 / 10.129 s |
| Missing / overlapping frame coordinates | 19,584 / 19,584 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 23 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 12.726 / 0.001 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 52 / 23 / 20 / 5,712,560 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 212 / 134 / 20 / 19,654,960 / 18,468,689 / 1 |
| Decode count / decoded allocation bytes / summed time | 24 / 149,231,096 / 2.104 s |
| Offline render count / render allocation bytes / summed time | 82 / 249,842,684 / 7.780 s |
| Observed browser CPU / renderer task seconds | 2913.490 / 644.950 s |
| Peak / retained sampled browser-process RSS bytes | 3,236,618,240 / 1,316,741,120 |
| Peak / retained sampled JS heap bytes | 49,431,500 / 30,061,048 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 642,252,800 / 642,252,800 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 642,826,240 bytes. Original SHA-256 `8bb6121a2d93e22b18fb466e8900b9672e57d652771671789ba9746bf8b76b0d`; decompressed SHA-256 `8bb6121a2d93e22b18fb466e8900b9672e57d652771671789ba9746bf8b76b0d`. Index covers 98 unnormalized excerpts and candidate events {'below-threshold-window': 128, 'capture-discontinuity': 148}.

Below-threshold window starts by phase: pre-Play 2, opening 127, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-moment-01-cold-listening/`):
- `context-0-003-below-threshold-window-end.wav` (opening music, 6.00 s)
- `context-0-025-capture-discontinuity.wav` (largest coordinate candidate, 9.15 s)
- `context-0-096-representative-unflagged.wav` (representative music, 7.62 s)
- `context-0-097-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-098-representative-unflagged.wav` (representative music, 12.00 s)

Owner current full-hold listening receipt relayed by root December 21 at approximately 17:32 UTC. The owner listened through Dell laptop speakers and reported “No issues heard,” scoped to clicks, pops, distortion and abrupt changes in these four exact original-gain excerpts:

| Clip | Raw context-0 frame range | SHA-256 |
| --- | --- | --- |
| `context-0-003-below-threshold-window-end.wav` | 674100–938700 | `cffe48300c00353d261a9c2c220870570929e42c10cb79a8adc9a044eeb37f24` |
| `context-0-025-capture-discontinuity.wav` | 15166900–15570380 | `eb841151a87869971fede1a4fdbb1c2b7943d1d09968e9489f70a03ac985ad34` |
| `context-0-096-representative-unflagged.wav` | 3113600–3449600 | `be964d1f0f7849fd78d00808ba875a32de5bb3703634f4d805a1848f9ed834e1` |
| `context-0-097-representative-unflagged.wav` | 40224839–40754039 | `530d9828aa411809815995a83fcdc9572cde54963c56d2cc135be5dba34985ae` |

This is a distinct current-build sustained-run receipt, separate from the prior #276 short opening and older S22 preview. Quiet intent, full capture continuity, other unreviewed excerpts and current physical/native output acceptance remain open.

Moment's 12.726-second activation included 82 real offline render allocations totaling 249,842,684 bytes and cumulative offline render time 7.780 seconds. The measured signal appeared 0.224 seconds after readiness. The old #276 Moment excerpt (owner “sounds good” for the short opening) does not accept this separately captured extended current-build run, nor its coordinate candidates. All wholly below-threshold window starts were outside active post-onset playback. Its prepared group absence and the pinned fallback source for the two distinct hum keys warrant source-equivalent comparison and later ranking; prepare/cached/warm performance still requires the serialized startup trials. `host-overlap-note.txt` records the source-bound native fixture admissions after Moment output stabilized and the other extended hold. No optimization has begun.

## Startup and native measurement matrices

Impact and Meditation (#282) were explicitly paired as a controlled browser-only reference pilot on December 21, ID `20261221T161500Z`. The individually identified paired browser pilots use a shared reference lock; native and other scheduled short comparisons hold the exclusive lock. Physical/transducer verification remains unavailable for the current build. The preserved source-bound first observations are not replaced by bounded exclusive repeats. The fixture and previous #277 archive work were quiet before the paired admission. Both participants independently sampled available host memory at least 14 GiB before launch (15,767,368 and 15,770,932 KiB at paired admission); shared locks excluded native work. Original identity, event times, precise peer state and 81 Impact host resource samples are retained in `impact-shared-pilot-20261221T161500Z/`. Separately archived cross-analysis `impact-paired-pilot-analysis/analysis.json` uses event-time intersections and union of peer overlap. Impact reference wall time 515.073 seconds, of which 515.008 seconds overlapped peer campaigns (503.604 reference and 11.404 cache). Sampled aggregate host memory min/median/max 13,708,936/14,327,836/16,155,784 KiB, including runtime values below the admission threshold; minimum sampled free swap 45,216 KiB. Aggregate CPU p50/max 21.442%/29.791%. Wrapper exit0 and all seven complete campaign directories archived. No causal startup impact is inferred from the workload overlap.


### Impact — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 14 / 20 | 3.338 / 3.556 | 2.071 / 2.27 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 17 / 20 | 1.34 / 1.382 | 0.114 / 0.126 | 20 / 20 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 1.81 / 1.81 | 0.606 / 0.606 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 3.074 / 3.074 | 1.812 / 1.812 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 1.364 / 1.364 | 0.114 / 0.114 | 1 / 1 / 0 | 0 |
| 25 Mbps held index | 1 / 0 / 1 | 4.173 / 4.173 | 2.923 / 2.923 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 12.845 / 12.845 | 11.548 / 11.548 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 61.219 / 61.219 | 59.968 / 59.968 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 13.292 / 13.292 | 12.023 / 12.023 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 60.275 / 60.275 | 59.024 / 59.024 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 16.2 | 24 / 114.857 / 2452.1 | 0 / — / — | 34.8 | 1161.879 / 1129.801 | 21.045 / 18.616 | 0 / 2043 / 0.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.89 | 1150.02 / 1142.867 | 21.34 / 18.79 | 0 / 58.5 / 0.2 |
| 25 Mbps cached | 175 / 100 / 98 | 0 | 24 / 114.857 / 3184.8 | 0 / — / — | 28.82 | 1489.621 / 1322.688 | 21.338 / 20.656 | 0 / 524 / 1 |
| 25 Mbps cache-prime cold | 209 / 134 / 20 | 16.196 | 24 / 114.857 / 2312.5 | 0 / — / — | 35.01 | 1174.793 / 1116.859 | 20.688 / 19.396 | 0 / 1784.2 / 0.9 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 14.84 | 1206.695 / 1131.914 | 20.796 / 19.422 | 0 / 57 / 0.2 |
| 25 Mbps held index | 180 / 105 / 0 | 15.701 | 24 / 114.857 / 2376.8 | 0 / — / — | 32.97 | 1146.523 / 1106.324 | 20.605 / 17.688 | 122.7 / 2767.5 / 1 |
| 5 Mbps held index | 174 / 99 / 0 | 13.553 | 24 / 114.857 / 2493.8 | 0 / — / — | 48.53 | 1074.195 / 1070.723 | 21.97 / 14.006 | 154.1 / 11364.3 / 0.9 |
| 1 Mbps held index | 137 / 62 / 0 | 7.491 | 24 / 114.857 / 2529.6 | 0 / — / — | 128.72 | 1026.336 / 1015.723 | 18.457 / 14.52 | 137.3 / 59799.5 / 1.1 |
| 5 Mbps normal | 209 / 134 / 26 | 15.463 | 24 / 114.857 / 2708.9 | 0 / — / — | 57.56 | 1140.785 / 1025.738 | 19.824 / 15.276 | 0 / 11966.7 / 1 |
| 1 Mbps normal | 166 / 91 / 25 | 7.687 | 24 / 114.857 / 1869.3 | 0 / — / — | 137.42 | 1060.406 / 1060.406 | 20.261 / 13.699 | 0 / 58972.2 / 0.9 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`impact-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 6, 'completed': 14}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 20 / 4191883 across 20 network receipts. Capture missing / overlapping 1792/1792, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`impact-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 23 / 23; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 640/640, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`impact-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 18 / 12 / 17 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`impact-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 20 / 4187607 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`impact-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 23; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`impact-unprepared-25`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 3668215 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`impact-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 3668485 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`impact-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 3668325 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`impact-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 26 / 3668195 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`impact-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 25 / 3668344 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The Impact paired cold and warm onset values missed the 3- and 1-second goals on every attempt respectively, despite 20 observed thresholds per condition. The first reverse piano note in the pinned score is scheduled at +1 second, and the measured warm readiness remains near 0.1 seconds. The measured post-ready delay and small early peak support investigating score timing, with source duration and exact audible disposition still unresolved. The actual onset values remain target misses. The separate bounded five-pair exclusive repeat follows the shared pilot; the original distributions and peer telemetry remain intact.

#### Impact bounded exclusive raw comparator

`impact-exclusive-repeat` ran five cold/warm pairs on the same 25 Mbps / 30 ms profile at `2026-12-21T16:37:02.930Z`, exclusive reference lock and no peer short/native workload, actual admission MemAvailable 17,002,280 KiB. All ten candidate thresholds observed. Cold p50/p95 **3.418/3.596 s**, readiness 2.108/2.289 s, three strict complete; warm p50/p95 **1.325/1.341 s**, readiness 0.103/0.106 s, five strict complete. All five cold and warm observations again miss their respective 3-second and 1-second targets. The scored approximately one-second scheduled reverse attack remains material source context. This bounded comparison establishes the startup misses also occur in the measured exclusive profile and does not replace the paired 20×20 distribution or attribute an effect to pairing.

All 10 raw condition receipt indices and five shared-context compressed originals retained in the 84-file SHA-verified archive. Initial indexing removed one raw context after verifying the cold archive while its warm receipt still needed the same file. The warm extractor stopped with explicit missing source; the exact compressed original was restored byte-for-byte with SHA readback and the corrected process verifies both conditions before removing each raw original once. `index-recovery.txt` records the successful recovery. No measured receipt or PCM evidence was lost. Listening and individual candidate dispositions remain pending.

#### Impact installed native default profile

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531828 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 / 0 | 11.505 | —–— | — | 70407 / 135959 / 151731 | — / 376299 / — | — |
| warm-replay | 1 / 1 / 0 / 0 | 2.723 | —–— | — | 147262 / 148969 / 154288 | — / 376246 / — | — |
| downloaded-cold | 1 / 1 / 0 / 0 | 1.307 | —–— | — | 146660 / 150112 / 151069 | 90599 / 386815 / 387235 | 3656505 |
| downloaded-warm | 1 / 1 / 0 / 0 | 1.212 | —–— | — | 150950 / 151106 / 144075 | 380278 / 519644 / 518634 | 3656505 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 36 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '2', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 60 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 3656505, 'revision': 'dbf7f9c6897ecad18ec79f469eeb452b7a16d52b438d38f2b59cc896cee195dc'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 3656505, 'revision': 'dbf7f9c6897ecad18ec79f469eeb452b7a16d52b438d38f2b59cc896cee195dc'}; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

Impact default native fixture closed at 16:43:53 UTC with identical persistent config hashes and selected fixture restoration. All four supported UI journeys observed with actual captured PCM peak 6.103515625e-5 (two signed-16-bit amplitude levels, below 1e-4 threshold), including verified 3,656,505-byte saved pack with airplane mode and Wi-Fi/data disabled. No candidate threshold or complete PCM startup. Late attachment and packet gaps remain capture limitations, and the repeated warm runs recreated the service context. Keep the original output at measured gain; its absence of a threshold cannot establish audible failure, or playback quality. Earlier browser short readings establish a quiet reverse-piano opening; the native measurement still needs a separate bounded 20-second connected-cold and saved-cold repeat approved by root after Apoapsis. Raw capture and indexed original-gain excerpts, distinct unavailable cached-media attempt, launch/config and scoped renderer receipts all checksum archived.

#### Impact bounded 20-second native diagnostics

Root approved two separate longer cold observations after all four primary default journeys captured PCM below threshold. Apoapsis exact fixture released at 17:26:38.494 UTC, the archive finished, and Impact was admitted with MemAvailable 16,897,424 KiB at 17:28 UTC under both exclusive locks; no other browser/emulator work. The same configured 2 GiB / actual 2560 MiB fixture and exact immutable source APK were used. Connected cold and verified saved cold only, both configured 20-second duration. Original four default below-threshold journeys and cache-unavailable receipt retained. Both longer attempts produced candidate threshold PCM; the connected candidate appeared near the end of observation with only 0.535 seconds after onset, while the saved candidate had 20.685 seconds of measured output afterward. Peak .0001831/.0006714 respectively is substantially attenuated. Initial attachment and one saved timing-gap limitation keep onset incomplete and distribution p95 unavailable. Exact verified 3,656,505-byte saved pack and airplane/Wi-Fi/data checks remain recorded. Config before/after SHA identical, fixture shut down, archive quiet by17:30:53 UTC. These are observed digital candidates; actual physical listening and continuity remain open.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 1 / 0 | 3.792 | 25.209–25.258 | 0.535 | 75134 / 133647 / 150400 | — / 377527 / — | — |
| downloaded-cold | 1 / 1 / 1 / 0 | 1.324 | 14.131–14.2 | 20.685 | 149000 / 152138 / 144827 | 91622 / 377295 / 377493 | 3656505 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 88 / 0, — / 72 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'short-hold'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 3656505, 'revision': 'dbf7f9c6897ecad18ec79f469eeb452b7a16d52b438d38f2b59cc896cee195dc'}; failure None.


The separately approved light Neuroplasticity/Zed (#282) paired reference pilot ID `20261221T173115Z` started after both guarded Impact diagnostic and archive release. Dual memory admissions 15,797,340/15,794,484 KiB, no other short browser/emulator work. Both complete wrapper exits, seven Neuroplasticity campaign directories, identity/events and 87 host samples are checksum archived at `neuroplasticity-shared-pilot-20261221T173115Z/` with independent cross-analysis `neuroplasticity-paired-pilot-analysis/analysis.json`. Reference wall time 541.811 seconds, peer overlap 541.739 seconds (519.170 reference, 22.569 cached). Sampled host available memory min/median/max 11,968,252/13,178,400/15,694,156 KiB, free swap minimum 0 KiB, sampled aggregate CPU busy p50/max 22.124%/33.261%. Admission guard applied before measured concurrent launch; later minimum reflects actual observed workload. No startup or audible effect is inferred from overlap. Neuroplasticity wrapper exited 17:46:09.809 UTC; Zed ended 17:48:03.298 UTC.


### Neuroplasticity — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 3.868 / 4.131 | 2.523 / 2.709 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 16 / 20 | 1.409 / 5.201 | 0.083 / 0.089 | 18 / 18 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 1.886 / 1.886 | 0.503 / 0.503 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 3.929 / 3.929 | 2.669 / 2.669 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 1.346 / 1.346 | 0.084 / 0.084 | 1 / 1 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 4.662 / 4.662 | 3.403 / 3.403 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 16.442 / 16.442 | 15.063 / 15.063 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 74.779 / 74.779 | 73.16 / 73.16 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 16.362 / 16.362 | 14.705 / 14.705 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 74.184 / 74.184 | 72.822 / 72.822 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 214 / 139 / 21 | 17.053 | 28 / 135.537 / 3026 | 0 / — / — | 36.44 | 1076.723 / 1044.684 | 21.198 / 18.949 | 0 / 2480.8 / 13.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.81 | 1053.75 / 1046.293 | 21.859 / 19.061 | 0 / 3.2 / 6.5 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 28 / 135.537 / 3253.1 | 0 / — / — | 33.08 | 1341.965 / 1221.871 | 20.474 / 18.864 | 0 / 460.2 / 14 |
| 25 Mbps cache-prime cold | 214 / 139 / 21 | 17.063 | 28 / 135.537 / 2768.4 | 0 / — / — | 36.68 | 1070.703 / 1050.109 | 21.309 / 18.579 | 0 / 2624.6 / 15.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.93 | 1066.945 / 1050.285 | 21.979 / 19.63 | 0 / 3.2 / 7.4 |
| 25 Mbps held index | 184 / 109 / 0 | 16.475 | 28 / 135.537 / 2976.6 | 0 / — / — | 37.36 | 1035.031 / 1006.078 | 21.678 / 16.054 | 74.8 / 3276.4 / 18.9 |
| 5 Mbps held index | 184 / 109 / 0 | 15.836 | 28 / 135.537 / 2509 | 0 / — / — | 57.26 | 1014.625 / 1000.367 | 20.294 / 16.989 | 113.5 / 14909 / 11.2 |
| 1 Mbps held index | 144 / 69 / 0 | 9.115 | 28 / 135.537 / 2694.3 | 0 / — / — | 151.69 | 947.684 / 932.602 | 20.324 / 14.343 | 240.4 / 72876.3 / 14 |
| 5 Mbps normal | 214 / 139 / 27 | 16.475 | 28 / 135.537 / 3054.9 | 0 / — / — | 59.97 | 1073.598 / 1058.422 | 19.424 / 18.786 | 0 / 14664.4 / 12.3 |
| 1 Mbps normal | 180 / 105 / 27 | 10.154 | 28 / 135.537 / 2800.8 | 0 / — / — | 156.17 | 963.875 / 942.168 | 20.511 / 13.595 | 0 / 72765 / 15.2 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`neuroplasticity-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 57 / 27 / 21 / 5090338 across 20 network receipts. Capture missing / overlapping 1408/1536, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`neuroplasticity-reference`). Formats {'opus': 20}; outcomes {'completed': 16, 'capture-incomplete': 4}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 27 / 27; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 2560/2688, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`neuroplasticity-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 25 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`neuroplasticity-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 57 / 27 / 21 / 5100893 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`neuroplasticity-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 27 / 27; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`neuroplasticity-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 27 / 0 / 4484120 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`neuroplasticity-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 27 / 0 / 4483911 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`neuroplasticity-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 27 / 0 / 4483923 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`neuroplasticity-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 57 / 27 / 27 / 4483809 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`neuroplasticity-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 27 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 57 / 27 / 27 / 4483685 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

All 20 cold and warm reference thresholds observed. Warm p95 5.201 seconds and maximum 8.621 seconds despite warm readiness p95 0.089 seconds; 18/20 warm signals ≤3 seconds but none ≤1 second. The score schedules guitar streams with randomized offsets normalized by minimum, five-second fades, later piano entries and feedback delays. Stochastic threshold crossing or an actual replay scheduling issue are candidates, with per-voice event causation unverified. The measured misses and unusually variable warm delay warrant the approved separate five-pair exclusive raw comparison.

#### Neuroplasticity bounded exclusive raw comparator

`neuroplasticity-exclusive-repeat` ran five cold/warm pairs starting `2026-12-21T17:56:30.832Z` at 25 Mbps/30 ms, exclusive reference lock with no other short browser/emulator campaign, MemAvailable 15,974,948 KiB upon admission. All ten digital thresholds observed. Cold p50/p95 **4.047/4.124 s** (ready 2.625/2.787 s, strictly complete 5/5); warm **1.339/1.399 s** (ready 0.078/0.079 s, strictly complete 4/5). All cold and warm target observations missed their respective threshold. The 5.201-second paired warm p95 and 8.621-second maximum were not reproduced during these five exclusive draws; this bounded result cannot establish pairing caused those variances or certify absence on later replay. The five shared-context originals and ten exact condition receipt indices were losslessly verified and archived, 85 files. Owner listening of these comparator clips remains pending.

#### Neuroplasticity installed native default profile

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 1 / 0 | 13.686 | 16.514–16.578 | 8.721 | 63267 / 135218 / 152186 | — / 277545 / — | — |
| warm-replay | 1 / 1 / 1 / 0 | 3.229 | 7.027–7.106 | 8.694 | 161076 / 162790 / 162179 | — / 286651 / — | — |
| downloaded-cold | 1 / 1 / 1 / 0 | 1.437 | 4.459–4.522 | 8.667 | 146866 / 149247 / 150190 | 91677 / 291095 / 277544 | 4469704 |
| downloaded-warm | 1 / 1 / 1 / 0 | 1.299 | 5.243–5.306 | 8.644 | 149610 / 149808 / 149950 | 277807 / 440051 / 439501 | 4469704 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 24 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '2', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 60 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 4469704, 'revision': '50a3af510bc9ec6f6df35fef7c28ee9dbea5f9a10cf11b942ad58ed373537fed'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 92 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 4469704, 'revision': '50a3af510bc9ec6f6df35fef7c28ee9dbea5f9a10cf11b942ad58ed373537fed'}; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

Neuroplasticity actual four candidate PCM brackets were observed in connected cold and replay plus verified saved cold and replay, each with more than 8.6 seconds sampled afterward. No complete native onset or strict signal acceptance because of late attachment and packet gaps; both observed warm service sessions recreated. Verified 4,469,704-byte saved pack and airplane/Wi-Fi/data flags recorded. Cached-media attempt retained unavailable due native intercepted media no-store. Persistent AVD config matched before and after exact dedicated fixture shutdown at 18:03:37 UTC; all launch/condition evidence, including originals and original-gain clips, checksum archived by 18:03:43 UTC. Start-target/physical route/listening and fuller continuity acceptance remain open.

### Didgeridoobeats + Enough controlled paired browser baseline

The explicitly authorized light browser-only pair `20261221T213000Z` began after #282's completed native fixture and final archive verification became quiet at 21:29:35 UTC. Both participants sampled DAKS host memory before independent initial and final admission; all four samples were above the 14 GiB guard (Enough 15,605,648/15,561,672 KiB; Didgeridoobeats 15,587,636/15,588,324 KiB). Both reference campaigns began at 21:30:08 UTC. Original station identity, both admission receipts, timestamps, peer state, all 87 Didgeridoobeats host samples and cross-analysis (SHA-256 `89bcf4717ba5a4addcfe21ac4f0e2e1499a1b3301a5c9bba8918fc7c61f814bd`) are checksum archived in `didgeridoobeats-shared-pilot-20261221T213000Z/`. The observed reference campaign lasted 635.720 seconds with 635.491 seconds of peer campaign union overlap. Cached overlap 52.299/52.356 seconds, held 25 and 5 Mbps 20.596/20.596 and 21.685/21.685 seconds, held 1 Mbps 16.486/52.625 seconds; both normal screens had zero peer overlap after Enough's 21:42:35.683 wrapper exit. The sampled host available memory min/median/max was 13,120,424/14,668,624/16,292,320 KiB, free swap minimum zero, sampled CPU busy p50/max 22.355%/30.039%. The lower in-run minimum is retained as actual observation following valid admission. No startup or audible effect is inferred. Didgeridoobeats wrapper exit0 at 21:44:39.539 UTC; all seven closed profiles checksum archived.


### Didgeridoobeats — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 15 / 20 | 6.186 / 6.496 | 3.824 / 4.12 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 15 / 20 | 4.754 / 4.889 | 2.397 / 2.516 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 5.072 / 5.072 | 2.684 / 2.684 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 0 / 1 | 5.772 / 5.772 | 3.351 / 3.351 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 4.867 / 4.867 | 2.497 / 2.497 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 6.527 / 6.527 | 4.148 / 4.148 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 0 / 1 | 8.105 / 8.105 | 5.713 / 5.713 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 1 | 31.678 / 31.678 | 29.37 / 29.37 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 10.319 / 10.319 | 7.976 / 7.976 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 33.328 / 33.328 | 30.966 / 30.966 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 260 / 182 / 21 | 13.522 | 71 / 23.087 / 485.9 | 5 / 13.383 / 1749.8 | 38.82 | 1001.492 / 964.074 | 22.482 / 21.129 | 0 / 3786.2 / 13.1 |
| 25 Mbps warm | 4 / 1 / 1 | 0 | 0 / — / — | 3 / 13.382 / 1692.9 | 21.18 | 1022.605 / 1000.422 | 29.439 / 19.646 | 0 / 2377.2 / 9.4 |
| 25 Mbps cached | 187 / 109 / 108 | 0 | 71 / 23.087 / 478.4 | 5 / 13.383 / 1751.7 | 37.29 | 1213.309 / 1171.426 | 22.842 / 21.513 | 0 / 2643.8 / 12.9 |
| 25 Mbps cache-prime cold | 260 / 182 / 23 | 13.414 | 71 / 23.087 / 484.7 | 5 / 13.383 / 1653.6 | 37.28 | 1007.645 / 947.363 | 22.835 / 21.196 | 0 / 3312.1 / 12.6 |
| 25 Mbps cache-prime warm | 4 / 1 / 1 | 0 | 0 / — / — | 3 / 13.382 / 1756.7 | 24.24 | 1024.777 / 1024.777 | 28.782 / 16.29 | 0 / 2475.7 / 10.1 |
| 25 Mbps held index | 230 / 152 / 0 | 13.079 | 71 / 23.087 / 469 | 5 / 13.383 / 1851.3 | 39.79 | 974.152 / 940.969 | 23.073 / 22.839 | 113.9 / 3987.4 / 13.2 |
| 5 Mbps held index | 211 / 133 / 0 | 9.482 | 71 / 23.087 / 428.9 | 5 / 13.383 / 1721.5 | 40.58 | 925.215 / 898.465 | 22.821 / 17.188 | 92.8 / 5581.3 / 13 |
| 1 Mbps held index | 181 / 103 / 0 | 4.101 | 71 / 23.087 / 407.2 | 5 / 13.383 / 1500.3 | 81.7 | 901.453 / 891.609 | 19.838 / 16.981 | 142.1 / 29164.9 / 11.4 |
| 5 Mbps normal | 260 / 182 / 27 | 13.079 | 71 / 23.087 / 403 | 5 / 13.383 / 1507 | 52.56 | 967.223 / 967.223 | 23.128 / 20.36 | 0 / 7939.1 / 11.2 |
| 1 Mbps normal | 215 / 138 / 24 | 4.743 | 71 / 23.087 / 626.5 | 5 / 13.383 / 1499.5 | 92.77 | 895.082 / 867.195 | 19.54 / 14.889 | 0 / 30925.1 / 15.4 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`didgeridoobeats-reference`). Formats {'opus': 20}; outcomes {'completed': 15, 'capture-incomplete': 5}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 100 / 70 / 21 / 1387729 across 20 network receipts. Capture missing / overlapping 4096/4096, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`didgeridoobeats-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 5, 'completed': 15}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 70 / 70; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 4864/4864, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`didgeridoobeats-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 27 / 0 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`didgeridoobeats-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 100 / 70 / 23 / 1274669 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`didgeridoobeats-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 70 / 70; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`didgeridoobeats-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 70 / 70 / 0 / 922816 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`didgeridoobeats-unprepared-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 70 / 70 / 0 / 923123 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`didgeridoobeats-unprepared-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 70 / 70 / 0 / 923034 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`didgeridoobeats-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 100 / 70 / 27 / 922954 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`didgeridoobeats-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 70 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 100 / 70 / 24 / 923073 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.

All 20 reference cold and 20 warm digital candidate thresholds were observed; strict capture completed for 15/20 in each condition. Cold min/max 5.856/7.151 seconds, warm 4.580/4.965 seconds. All starts missed the 3-second cold and 1-second warm targets by a wide margin. No near-target or unanticipated startup variability warranted the bounded exclusive comparator in this cohort. The native journeys below were then measured exclusively. The measured warm work includes three fallback renders (~13.382 MiB, median render time 1692.9 ms) and zero decode operations; warm candidate time remains around 2.36 seconds after readiness. Scheduling, retained graph work and authorial fades are relevant to later diagnosis; individual cause and continuity remain open.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 / 0 | — | —–— | — | 66645 / 134566 / — | — / 158353 / — | — |
| warm-replay | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 / 0 | — | —–— | — | 144444 / 148136 / — | 83559 / 164393 / — | 898383 |
| downloaded-warm | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 898383 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / —, — / 88 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / —, 0 / 88 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 898383, 'revision': 'fa832e5e8def6fb8253994ddeb0e76390e58d6dcbee219b397c52c060f51beb9'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 898383, 'revision': 'fa832e5e8def6fb8253994ddeb0e76390e58d6dcbee219b397c52c060f51beb9'}; failure None.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The default connected cold, connected replay prime, verified saved cold, and verified saved replay prime all produced a CDP target-closed failure before readiness and threshold. The independent original PCM captures lasted 33.034, 33.038, 33.040 and 33.027 seconds respectively with peak 0.00006103515625 (below the 0.0001 digital candidate threshold); the replay attempt records are retained separately from priming and have no candidate. Chromium explicitly logged renderer crash code -1 at 21:54:10.624 and 21:56:59.586 UTC on the connected journeys. The isolated-process retirement and guest boot `am_low_memory` event at 21:52:45.194 UTC were retained, with no station-attributed LMK event identified. The guest lmkd boot tracepoint attach failure constrains the diagnostic confidence. Saved journeys verified the existing 898,383-byte pack and exact disconnected flags, preserving the offline failure measurement. All four actual failures and cached unavailable condition remain the default baseline. A larger-memory comparator was considered and not run because no station-attributed pressure evidence was identified. No causal inference about the renderer exits or pressure. The exact fixture stopped and matched persistent AVD config SHA-256 at 22:02:26.064 UTC. All six native directories were checksum archived, including four original and warm-prime PCM evidence chains. Native output, playback and physical fidelity acceptance remain open.

### Eyes Closed + Nakaii controlled paired browser baseline

The authorized no-render paired pilot `20261221T231300Z` began following Stream of Consciousness' stopped fixture/config proof at 23:11:31.526 UTC and quiet archive at 23:12:30 UTC. Both live initial/final guard checks exceeded 14 GiB (Eyes Closed 15,910,324/15,897,560 KiB, Nakaii 15,898,048/15,898,048 KiB). Startup timeout remained 300 seconds; first-signal wait was explicitly 120 seconds for Eyes Closed because of its stochastic glissando start and scheduled piano entrances. All 201 host samples, admission receipts and exact event overlap are checksum archived under `eyes-closed-shared-pilot-20261221T231300Z/`; `cross-campaign-overlap.json` SHA-256 `8429c571eca82cdcf76125cfd2979e463d573d29cd892112020d2647bb48a38f`. The reference wall was 1330.893 seconds with 940.763 seconds of overlap across Nakaii's seven measured campaigns, including 531.696 reference seconds. All six subsequent Eyes Closed cache/network campaigns had zero peer overlap after Nakaii's wrapper exit at 23:28:36.157 UTC. Host memory sampled min/median/max 11,264,360/13,814,020/15,898,380 KiB, minimum free swap zero, CPU aggregate p50/max 14.736%/28.859%. Lower runtime minima remain explicit in the receipt following valid admission; no causal effect is inferred. Both wrappers exited0; Eyes Closed exact wrapper exit at 23:46:20.556 UTC and all seven profiles checksum archive verified.


### Eyes Closed — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 19 / 20 | 6.189 / 70.78 | 4.859 / 6.309 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 15 / 20 | 1.184 / 64.826 | 0.08 / 0.091 | 12 / 12 / 0 | 0 |
| 25 Mbps cached | 1 / 0 / 1 | 1.963 / 1.963 | 0.815 / 0.815 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 6.081 / 6.081 | 4.936 / 4.936 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 1.171 / 1.171 | 0.078 / 0.078 | 1 / 1 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 7.767 / 7.767 | 6.618 / 6.618 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 34.253 / 34.253 | 33.12 / 33.12 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 1 | 215.813 / 215.813 | 166.158 / 166.158 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 32.524 / 32.524 | 31.386 / 31.386 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 247.348 / 247.348 | 164.285 / 164.285 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 235 / 160 / 21 | 22.784 | 49 / 272.054 / 5684.7 | 0 / — / — | 42.41 | 1247.16 / 1225.422 | 21.557 / 18.546 | 0 / 4816 / 18.2 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 14.71 | 1250.82 / 1240.488 | 21.336 / 17.783 | 0 / 7.1 / 10.3 |
| 25 Mbps cached | 193 / 118 / 116 | 0 | 49 / 272.054 / 5421.2 | 0 / — / — | 31.87 | 1514.207 / 1444.512 | 19.872 / 19.76 | 0 / 775.3 / 15.6 |
| 25 Mbps cache-prime cold | 235 / 160 / 21 | 22.798 | 49 / 272.054 / 4423.7 | 0 / — / — | 40.73 | 1250.301 / 1250.301 | 21.07 / 18.975 | 0 / 4896.1 / 15.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.58 | 1255.887 / 1245.418 | 20.565 / 19.781 | 0 / 6.6 / 10.8 |
| 25 Mbps held index | 205 / 130 / 0 | 21.594 | 49 / 272.054 / 5057.1 | 0 / — / — | 38.19 | 1179.281 / 1157.922 | 21.703 / 16.105 | 98.8 / 6478.4 / 15.9 |
| 5 Mbps held index | 205 / 130 / 0 | 21.594 | 49 / 272.054 / 4459.5 | 0 / — / — | 82.06 | 1154.324 / 1147.418 | 21.125 / 14.012 | 67.5 / 33006.6 / 19.4 |
| 1 Mbps held index | 205 / 130 / 0 | 21.594 | 49 / 272.054 / 4724.7 | 0 / — / — | 380.44 | 1169.391 / 1149.348 | 21.121 / 15.119 | 184.7 / 165925.2 / 19.8 |
| 5 Mbps normal | 235 / 160 / 27 | 21.594 | 49 / 272.054 / 4739.8 | 0 / — / — | 90.11 | 1256.434 / 1253.52 | 21.621 / 15.792 | 0 / 31342.1 / 18.6 |
| 1 Mbps normal | 235 / 160 / 25 | 21.594 | 49 / 272.054 / 4766.5 | 0 / — / — | 432.64 | 1208.125 / 1208.125 | 20.192 / 15.246 | 0 / 164240.3 / 19.9 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`eyes-closed-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 48 / 21 / 11076737 across 20 network receipts. Capture missing / overlapping 2176/2176, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`eyes-closed-reference`). Formats {'opus': 20}; outcomes {'completed': 15, 'capture-incomplete': 5}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 48 / 48; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 6912/6912, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`eyes-closed-cached`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 24 / 35 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`eyes-closed-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 48 / 21 / 11091521 across 1 network receipts. Capture missing / overlapping 256/384, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`eyes-closed-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 48 / 48; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`eyes-closed-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 48 / 48 / 0 / 9828502 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`eyes-closed-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 48 / 48 / 0 / 9828555 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`eyes-closed-unprepared-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 48 / 48 / 0 / 9828736 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`eyes-closed-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 48 / 27 / 9828371 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`eyes-closed-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 48 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 78 / 48 / 25 / 9828258 across 1 network receipts. Capture missing / overlapping 768/768, clipping / abrupt windows 0/0.

All 40 reference digital candidates were observed and all missed their respective cold/warm goals. Cold min/max 5.780/73.110 seconds with seven results above 30 seconds (readiness for those 4.611–6.309 seconds); warm min/max 1.168/79.857 seconds with eight results above 30 seconds (readiness for those 0.077–0.097 seconds, values rounded). Thirteen cold and twelve warm candidates occurred under ten seconds, while the delayed portion remains plainly represented in the full distribution. Warm preparation performed no decode or offline render; all 48 selected source URLs were memory hits. The observed variation is compatible with the pinned score's random glissando offset outlasting the decoded source and later piano entrances, a source-based hypothesis pending exact voice/event attribution. Slow-connection readiness was additionally material (held 1 Mbps ready166.158 and threshold215.813 seconds; normal 1 Mbps ready164.285 and threshold247.348). No delayed or failed attempt was discarded. Given near-target warm and large post-ready variability, the independently authorized five-pair exclusive raw comparator below retained the same 120-second first-signal wait and a distinct population.

The separately scoped `eyes-closed-exclusive-repeat` ran five raw cold/warm pairs exclusively at 25 Mbps/30 ms, started `2026-12-21T23:55:06.857Z` with available host memory 15,888,848 KiB. The 120-second first-signal wait was preserved. All ten candidate thresholds were observed. Cold p50/p95 **6.032/81.130 seconds**, readiness 4.736/4.986 seconds, strict 5/5. Warm p50/p95 **1.177/1.185 seconds**, readiness 0.079/0.084 seconds, strict 3/5. All exceeded their respective cold/warm limits. The long cold candidate at 81.130 seconds after 4.736 seconds readiness recurred in this exclusive sample; the paired warm long delays were not reproduced by these five warm draws. The samples are too limited to infer that warm delays are absent or caused by concurrent work. The original paired distribution remains unchanged. Five shared-context raw captures and ten exact receipt indices with 26 original-gain indexed clips were losslessly verified and checksum archived in 87 files (84,102,807 bytes). Those comparison clips are separate from the owner's selected sustained-hold listening receipts.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 1 / 0 | 20.437 | 22.028–22.075 | 8.663 | 62019 / 137649 / 154667 | — / 453495 / — | — |
| warm-replay | 1 / 1 / 1 / 0 | 5.072 | 6.656–6.713 | 8.751 | 146535 / 150844 / 154396 | — / 474759 / — | — |
| downloaded-cold | 1 / 1 / 1 / 0 | 2.427 | 4.089–4.146 | 8.799 | 150011 / 152693 / 151371 | 103153 / 442106 / 439292 | 9801110 |
| downloaded-warm | 1 / 1 / 1 / 0 | 2.362 | 66.284–66.341 | 8.722 | 153027 / 153303 / 152644 | 446431 / 446605 / 444351 | 9801110 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / 0, — / 52 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '2', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 56 / 0, — / 80 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 9801110, 'revision': '8a1e9e797f08344eb90fbacffa232a5cd3c4851e810b93c468d3d229aec31720'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 9801110, 'revision': '8a1e9e797f08344eb90fbacffa232a5cd3c4851e810b93c468d3d229aec31720'}; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The four independent Eyes Closed native journeys each detected a PCM candidate and captured more than 8.66 seconds after onset. The verified saved replay reproduced the long post-readiness behavior independently (candidate 66.284–66.341 seconds after 2.362 seconds readiness). All native captures lacked initial contiguous attachment; three also had timestamp discontinuities. Both warm replays recreated the service WebView. The downloaded 9,801,110-byte pack and airplane mode with Wi-Fi/mobile data disabled were verified; the native intercepted response no-store rule explains the unavailable cached-media condition. Both connected and saved cold candidates and one delayed replay were measured under the original profile, so no further extended native diagnostic was needed for candidate observation. The fixture stopped and matched persistent AVD config SHA-256 at 00:05:38.035 UTC December 22; all six condition/launch directories checksum archived. No installed physical route, full continuity, strict first onset or station acceptance follows from these candidates.

### Awash exclusive browser baseline

Awash ran all seven short browser campaigns under the exclusive reference lock beginning `2026-12-22T00:06:29.627Z` after Eyes Closed's dedicated fixture and archive were quiet. Admission and reference pre-launch available host memory 15,893,512 KiB; the exact workload and subsequent campaign admissions are retained in each profile. All seven wrappers returned 0 and the last campaign completed at 00:24:20 UTC. All 48 attempts yielded digital candidates; 42 strict short captures completed. Every profile was checksum archive verified before native launch.


### Awash — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 17 / 20 | 10.618 / 11.664 | 8.32 / 8.457 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 8.441 / 8.707 | 6.167 / 6.225 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 8.504 / 8.504 | 6.4 / 6.4 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 10.088 / 10.088 | 8.277 / 8.277 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 7.873 / 7.873 | 6.098 / 6.098 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 9.234 / 9.234 | 7.427 / 7.427 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 17.509 / 17.509 | 15.045 / 15.045 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 56.834 / 56.834 | 54.675 / 54.675 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 17.736 / 17.736 | 15.556 / 15.556 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 56.694 / 56.694 | 54.549 / 54.549 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 183 / 109 / 8 | 15.371 | 12 / 63.837 / 1067.5 | 23 / 96.174 / 5188.1 | 45.9 | 1556.746 / 1128.516 | 22.182 / 19.971 | 0 / 8281.4 / 9.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 22 / 96.174 / 5167.3 | 29.14 | 1647.305 / 1199.656 | 26.731 / 16.923 | 0 / 6150.4 / 6.1 |
| 25 Mbps cached | 180 / 106 / 101 | 0 | 12 / 63.837 / 1222.8 | 23 / 96.174 / 5213.2 | 38.54 | 2056.426 / 1728.555 | 21.636 / 19.99 | 0 / 6365.1 / 9.4 |
| 25 Mbps cache-prime cold | 183 / 109 / 8 | 15.355 | 12 / 63.837 / 1238.4 | 23 / 96.174 / 5118 | 45.28 | 1565.488 / 1530.898 | 21.996 / 21.589 | 0 / 8239.8 / 10.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 22 / 96.174 / 5104.4 | 30.33 | 1641.691 / 1017.816 | 28.561 / 14.978 | 0 / 6082.5 / 6.2 |
| 25 Mbps held index | 166 / 92 / 0 | 14.45 | 12 / 63.837 / 947.9 | 23 / 96.174 / 5243.8 | 45.94 | 1558.074 / 1381.348 | 21.64 / 19.619 | 138.7 / 7253.4 / 9.1 |
| 5 Mbps held index | 166 / 92 / 0 | 14.45 | 12 / 63.837 / 956.5 | 23 / 96.174 / 5194.4 | 58.98 | 1522.859 / 995.082 | 21.785 / 15.166 | 97 / 14912.6 / 9.3 |
| 1 Mbps held index | 123 / 49 / 0 | 7.09 | 12 / 63.837 / 963.4 | 23 / 96.174 / 5243.4 | 128.73 | 1512.047 / 972.023 | 21.077 / 15.523 | 175.8 / 54463.5 / 10.6 |
| 5 Mbps normal | 183 / 109 / 14 | 14.45 | 12 / 63.837 / 1020.8 | 23 / 96.174 / 5175 | 63.66 | 1567.32 / 1032.5 | 22.486 / 17.168 | 0 / 15522.4 / 9.5 |
| 1 Mbps normal | 143 / 69 / 11 | 7.09 | 12 / 63.837 / 980.6 | 23 / 96.174 / 5126.9 | 128.07 | 1497.809 / 977.828 | 21.184 / 14.031 | 0 / 54513.1 / 10.7 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`awash-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 3, 'completed': 17}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 8 / 3350128 across 20 network receipts. Capture missing / overlapping 1536/1536, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`awash-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 11 / 11; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1920/1920, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`awash-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 25 / 11 / 21 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`awash-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 8 / 3333550 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`awash-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 11; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`awash-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 2384569 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`awash-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 2384558 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`awash-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 2384531 across 1 network receipts. Capture missing / overlapping 896/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`awash-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 14 / 2384578 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`awash-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 11 / 2384595 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.

Cold candidate min/max 10.133/12.840 seconds; warm7.946/12.290 seconds, all far outside their respective timing targets. The reference warm median readiness 6.167 seconds includes 22 offline renders of 96.174 MiB (median 5167.3 ms), zero decodes and all 11 selected source URLs memory hits. Cold median 23 renders of the same byte size with 12 decodes. The media-cached candidate 8.504 seconds despite zero transferred media bytes demonstrates remaining computational/scheduling work under this actual cache path. On the 1 Mbps profiles the readiness around 54–55 seconds dominates the measured candidate times. All preserved distributions are from the exclusive profile; no added comparator was needed to distinguish shared-pilot workload. Existing authored timing and continuous music identity remain constraints for later preparation work.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 1 / 0 | 12.276 | 15.512–15.572 | 8.716 | 66850 / 136569 / 129404 | — / 837238 / — | — |
| warm-replay | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 1 / 1 / 0 | 7.671 | 11.973–12.03 | 8.726 | 155836 / 161739 / 122986 | 91471 / 813819 / 259299 | 2378182 |
| downloaded-warm | 1 / 1 / 1 / 0 | 7.874 | 10.927–10.977 | 8.755 | 134591 / 139268 / 129876 | 815230 / 843499 / 841650 | 2378182 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 64 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 2378182, 'revision': 'bda056a28aabd59ee8a5ef87c456df7a2fa50833a5e30f3e0f5885c630cb59dc'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 2378182, 'revision': 'bda056a28aabd59ee8a5ef87c456df7a2fa50833a5e30f3e0f5885c630cb59dc'}; failure None.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

Awash default produced three actual PCM candidates (connected cold, verified saved cold and saved replay), each with more than 8.7 seconds of post-candidate recording. The connected warm replay failed during priming before readiness with CDP target closed. The prime captured 28.647 seconds of PCM below the 0.0001 digital candidate threshold (peak 0.00006103515625). The exact connected renderer crash messages at 00:26:24.090 and 00:27:10.259 UTC and prior boot low-memory at 00:25:32.068 UTC were retained; no station-attributed LMK event was identified, and the lmkd boot tracepoint attach failure constrains the diagnostic confidence. The saved pack was 2,378,182 bytes with airplane mode on and Wi-Fi/data off. Saved replay recreated the service WebView. All candidates lack initial strict attachment and both saved paths have timestamp gaps. The native cache condition was intentionally retained unavailable under the runtime no-store policy. The exact default emulator stopped and persistent AVD config SHA-256 matched at `2026-12-22T00:31:03.452Z`. Six original native/launch directories checksum archive verified. With three default candidate journeys and one prime-closure failure, a single separately authorized same-default connected warm retry on a fresh fixture was subsequently measured as a bounded diagnostic.

The separately preserved `awash-retry-native-warm-replay` exercised one connected replay on a fresh API36 fixture with the same default 2560 MiB actual guest RAM and 25 Mbps/40 ms profile. The priming and replay succeeded with a candidate 10.448–10.526 seconds (readiness 7.367 seconds), 8.642 seconds after the onset, WebView sampled PSS peak 824,410 KiB and app peak 137,085 KiB. Initial attachment is incomplete with two packet timestamp gaps; the service WebView was recreated. The earlier default prime closure was not reproduced on this one retry, and its original failure remains the baseline. No causal claim or larger memory experiment. The exact fixture stopped and config SHA-256 matched at `2026-12-22T00:33:10.679Z`. The two scoped retry directories including indexed PCM and launch logs were checksum archived. Native strict capture and physical playback acceptance remain open.

### Moment exclusive browser baseline

Moment ran seven serialized browser campaigns under the exclusive reference lock after Awash's separate native retry/archives were quiet. The source-bound reference began `2026-12-22T00:33:41.759Z` with station admission and reference pre-launch available memory 15,152,396 KiB. All seven campaign wrappers returned 0; final screen exit receipt at 00:56:41 UTC. All 48 digital candidate observations remained in the denominator; 44 strict short captures completed. All seven closed directories checksum archive verified. This full matrix is distinct from earlier #276 calibration and the separate current-build half-hour listening capture.


### Moment — reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 12.675 / 12.786 | 12.294 / 12.568 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 9.284 / 14.947 | 8.941 / 9.119 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 1 / 1 / 1 | 9.981 / 9.981 | 9.679 / 9.679 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 1 / 1 / 1 | 13.012 / 13.012 | 12.79 / 12.79 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 9.327 / 9.327 | 9.103 / 9.103 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 12.09 / 12.09 | 11.873 / 11.873 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 33.988 / 33.988 | 33.806 / 33.806 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 134.922 / 134.922 | 134.714 / 134.714 | 0 / 0 / 0 | 1 |
| 5 Mbps normal | 1 / 1 / 1 | 33.235 / 33.235 | 32.888 / 32.888 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 133.126 / 133.126 | 132.811 / 132.811 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 209 / 134 / 20 | 17.624 | 24 / 142.318 / 2056.1 | 82 / 238.269 / 7007.3 | 55.66 | 3069.461 / 3038.652 | 28.494 / 19.963 | 0 / 12268 / 0.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 81 / 238.269 / 6955.8 | 34.81 | 3176.383 / 2855.57 | 27.581 / 16.037 | 0 / 8929.9 / 0.2 |
| 25 Mbps cached | 183 / 108 / 105 | 0 | 24 / 142.318 / 2253 | 82 / 238.269 / 7291.4 | 52.35 | 3297.008 / 3021.859 | 29.271 / 19.979 | 0 / 9654 / 0.8 |
| 25 Mbps cache-prime cold | 209 / 134 / 20 | 17.584 | 24 / 142.318 / 2506.4 | 82 / 238.269 / 7774.4 | 56.76 | 3095.285 / 2711.578 | 29.057 / 16.375 | 0 / 12764.4 / 1 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 81 / 238.269 / 6989.5 | 32.64 | 3291.445 / 3073.363 | 26.608 / 21.624 | 0 / 9092.7 / 0.1 |
| 25 Mbps held index | 180 / 105 / 0 | 17.017 | 24 / 142.318 / 1993 | 82 / 238.269 / 6925.8 | 51.15 | 3015.219 / 2550.289 | 29.483 / 23.492 | 72.1 / 11773.3 / 1 |
| 5 Mbps held index | 180 / 105 / 0 | 17.017 | 24 / 142.318 / 1962.9 | 82 / 238.269 / 6852.5 | 86.59 | 3040.098 / 2719.883 | 21.692 / 19.196 | 76.6 / 33701.7 / 1 |
| 1 Mbps held index | 178 / 104 / 0 | 17.017 | 24 / 142.318 / 2017.1 | 82 / 238.269 / 7433.6 | 259.94 | 2990.891 / 2692.949 | 22.264 / 18.272 | 180.1 / 134504.6 / 1.1 |
| 5 Mbps normal | 209 / 134 / 26 | 17.017 | 24 / 142.318 / 1992.5 | 82 / 238.269 / 6904.1 | 94.84 | 3021.586 / 1639.602 | 20.915 / 14.404 | 0 / 32862 / 1 |
| 1 Mbps normal | 207 / 133 / 25 | 17.017 | 24 / 142.318 / 1979.7 | 82 / 238.269 / 7100.7 | 252.14 | 2989.867 / 1740.77 | 20.721 / 15.747 | 0 / 132784.4 / 0.9 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`moment-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 20 / 5724512 across 20 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`moment-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 2, 'completed': 18}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 23 / 23; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1408/1408, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`moment-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 26 / 23 / 24 / 0 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`moment-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 20 / 5682599 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`moment-cached`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 23; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`moment-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 5088268 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`moment-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 5088077 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`moment-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 23 / 23 / 0 / 5088248 across 1 network receipts. Capture missing / overlapping 5376/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`moment-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 26 / 5088037 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`moment-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 23 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 52 / 23 / 25 / 5088054 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The cold candidate min/max 11.924/12.901 seconds and warm 9.048/16.011 seconds missed their respective cold/warm targets on every reference start. Warm retained all 23 selected source URL buffers with no decode or transfer; 81 actual offline renders totaling 238.269 MiB and median 6955.8 ms remain, versus 82 renders and 7007.3 ms median cold. Warm readiness p95 9.119 seconds and candidate p95 14.947 seconds additionally show post-ready variability in the measured exclusive profile. The media-cached 9.981-second observation with zero media transfer and 82 renders substantiates preparation burden under a new browser context. The held 1 Mbps candidate was left-censored at 134.922 seconds (readiness 134.714), and the normal 1 Mbps candidate133.126 seconds (readiness132.811). Retain that censoring and low-speed screen differences when comparing future optimizations. The measured fallback renders are candidates for the subsequent shared prepared-asset architecture; score identity, hum source choices, scheduling and output fidelity remain constraints.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 1 / 0 | 16.805 | 15.066–15.104 | 10.362 | 63737 / 137900 / — | — / 2130485 / — | — |
| warm-replay | 1 / 0 / 1 / 0 | — | 14.3–14.328 | 1.455 | 130906 / 137914 / — | — / 1927072 / — | — |
| downloaded-cold | 1 / 0 / 1 / 0 | 13.285 | 13.569–13.603 | 1.32 | 147481 / 151130 / — | 98393 / 1955417 / — | 5074597 |
| downloaded-warm | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 5074597 |
| cached-media | 1 / 0 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 21, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure UI Stop failed: Timed out waiting for Ready to play.
  - Run connectivity {'airplane': '0', 'wifi': '2', 'mobileData': '0'}; verified pack None; failure None.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 76, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / —, 0 / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 38, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 5074597, 'revision': '65944bffafcf6fd7c7aa9558ff5f218506a9715bb1040139b136ae24c8d7e2df'}; failure None.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 5074597, 'revision': '65944bffafcf6fd7c7aa9558ff5f218506a9715bb1040139b136ae24c8d7e2df'}; failure None.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Run connectivity None; verified pack None; failure None.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default native journeys failed their complete playback/stop observation. Actual candidate PCM was present in the connected cold, connected replay and verified saved cold captures. Both prime captures must also be distinguished from the main replay attempt: connected warm prime candidate15.619–15.672 seconds with2.790 seconds sampled afterward, and saved warm prime candidate12.676–12.715 seconds with1.025 seconds afterward. The saved replay itself was not reached. The peak native PCM values were 0.00100708 connected cold, 0.00061035 connected warm, 0.00051880 saved cold, and 0.00012207 saved warm prime. Default cold candidate preceded UI readiness upper-bound observation (a poll-delimited interval), so these endpoints are retained separately. Cold UI Stop timed out; connected warm/saved cold CDP targets closed after candidates; saved warm prime target closed before main replay. Saved pack was verified at 5,074,597 bytes with all exact airplane/Wi-Fi/data flags. No native cached-media path was available under the intercepted no-store policy.

Repeated contemporaneous Android `am_low_memory` events at 00:58:46–56, 01:01:34, and 01:05:00–05 UTC, background process deaths and selected WebView renderer exits occurred during the measured journeys. Chromium renderer crash code -1 was logged at 00:58:57.669, 01:01:11.991, 01:01:34.638, 01:04:00.030 and 01:05:05.634 UTC. Sampled WebView proportional set sizes reached 2,130,485 KiB on connected cold, 1,927,072 KiB connected warm, 1,955,417 KiB saved cold within the actual 2560 MiB guest. These co-occurring observations motivate a bounded memory comparator, while lmkd tracepoint attachment failed and a renderer-specific LMK attribution remains unproven. The exact default fixture stopped and persistent AVD config SHA-256 matched at `2026-12-22T01:05:29.299Z`; six native and launch directories checksum archive verified, including native prime PCM and exact crash logs. The two independently approved comparison paths below use only a transient 4096 MiB guest launch with the same source APK, connected cold plus verified downloaded cold.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013808 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / journey observed / signal candidate / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 1 / 0 | 13.768 | 14.293–14.349 | 8.685 | 75677 / 142109 / 120860 | — / 2350161 / — | — |
| downloaded-cold | 1 / 1 / 1 / 0 | 11.886 | 12.29–12.361 | 8.722 | 153060 / 153743 / 131690 | 98602 / 2383013 / 2395654 | 5074597 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 64 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
  - Run connectivity {'airplane': '0', 'wifi': '1', 'mobileData': '0'}; verified pack None; failure None.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Run connectivity {'airplane': '1', 'wifi': '0', 'mobileData': '0'}; verified pack {'bytes': 5074597, 'revision': '65944bffafcf6fd7c7aa9558ff5f218506a9715bb1040139b136ae24c8d7e2df'}; failure None.

The independently authorized two-cold comparator used a transient 4096 MiB launch, recorded actual guest MemTotal 4,013,808 KiB and host admission 15,918,096 KiB. Both connected and verified saved cold journeys reached the candidate and finished the UI observation. Candidate brackets 14.293–14.349 and 12.290–12.361 seconds after Play, with more than 8.68 seconds sampled after each. The same 5,074,597-byte saved pack and exact airplane/Wi-Fi/data flags were verified. Initial attachment remained incomplete, saved cold had two timestamp discontinuities, and both missed the startup target. The boot low-memory event at 01:07:02.008, Chromium renderer crash code -1 at 01:07:52.501 during the connected journey's post-candidate lifecycle, and lmkd attach failure were retained. The repeated default in-journey low-memory pattern did not recur in these two observations; peak WebView PSS was 2,350,161 and 2,383,013 KiB. The two measured successful UI journeys in the larger guest are evidence of a memory-profile association and leave exact renderer-exit attribution, warm behavior, continuity and physical device acceptance unresolved. No larger guest was persisted. The exact dedicated fixture stopped and config SHA-256 matched at `2026-12-22T01:08:59.343Z`; all three comparator directories are checksum archived.

## Cohort engineering baseline and remaining acceptance evidence

All six stations have individual source/delivery inventory and 30-minute wall holds after first detected output. Final archive readback independently checked all 48 public metadata SHA receipts, six station/source/build proofs, six exact guarded snapshot counts, all six original/decompressed PCM SHA-256 chains (3,862,727,680 raw bytes; 3,524,022,149 compressed bytes), all 355 original-gain clip hashes and six closed-directory symlink destinations. The actual wall-hold sum is 10,803.949 seconds. `final-hold-audit/readback.json` preserves the exact per-station validation. The paired frame-coordinate flags prevent strict continuous capture acceptance. The original PCM and per-candidate/listening files remain available for comparison. Human listening is scoped to exact clips and route. The owner reported no listed artifacts in four specific excerpts for each of the six stations through Dell laptop speakers; these 24 exact favorable artifact-only receipts do not resolve quiet intent, complete capture or other unreviewed excerpts. Earlier #276 Moment listening and S22 preview observations do not attest to these recordings or the current APK. Physical device, route, screen-lock/background, interruption and cross-station acceptance remain open. Do not optimize until the full-catalog #285 gate.

| Station | Actual-output hold | 20 cold / 20 warm reference | Media-cached and 25/5/1 Mbps network screens | Installed native connected cold/replay + verified saved cold/replay | Remaining candidate disposition |
| --- | --- | --- | --- | --- | --- | --- |
| Awash | Captured; strict incomplete | Exclusive 20/20 measured | Exclusive complete | Three default native candidates; connected warm failed priming, separate retry candidate (strict incomplete) | 23 actual fallback renders, four exact artifact-only favorable clips; preparation and remaining full listening comparison; no wholly quiet active windows |
| Didgeridoobeats | Captured; strict incomplete | Paired 20/20 measured | Paired + post-peer screens complete | Four default paths failed before readiness; saved pack verified | 70 selected URLs, five actual renders, two nonzero quiet windows; four exact artifact-only favorable clips, source ended-buffer bookkeeping/lifecycle investigation remains open |
| Eyes Closed | Captured; strict incomplete | Paired 20/20 measured; exclusive five-pair measured | Post-peer cache/network screens complete | Four native candidates (saved replay 66s); strict incomplete | 52.465s first threshold after 5.399s readiness; stochastic source offset beyond decoded buffer risk and delayed piano entries, four exact artifact-only favorable clips; independent repeat and native saved delay measured; quiet disposition |
| Impact | Captured; strict incomplete | Paired 20/20 measured; exclusive five-pair measured | Paired complete | Four default UI journeys observed below threshold; both bounded cold repeats produced PCM candidates, strict incomplete | 52 active below-threshold groups, longest exactly zero 1.016s; reverse-piano authored timing plausible, four exact clips received favorable artifact-only listening; quiet intent, continuity and other clips remain open |
| Moment | Captured; strict incomplete | Exclusive 20/20 measured | Exclusive complete | Four default paths failed; three main candidates; two 4 GiB cold comparator journeys observed, strict incomplete | Prepared group absence, 82 actual renders, 12.988s first threshold and duplicate hum fallback source; four distinct current-hold favorable artifact-only clips; remaining listening; earlier calibration and larger-guest comparison separate |
| Neuroplasticity | Captured; strict incomplete | Paired 20/20 measured; exclusive five-pair measured | Paired complete | All four default candidate PCM observed; strict incomplete | 0.203s active nonzero quiet group, staggered fades/decay as source context; four exact artifact-only favorable clips, classify actual quiet interval |

All six short reference matrices and native condition campaigns have been attempted with actual source-bound outcomes, including failure and unavailable receipts. The compact final archive inventory `final-cohort-audit/readback.json` (SHA-256 `4518cae5108c72e891b4bdb803912de40b9d740ee2900f3df90eaa960ace41b0`) verified 104 existing closed archive pointers before adding its own 105th pointer, all 6 holds versus the previous independent full raw/clip SHA readback, exact source identities for the web/native campaigns, 74 indexed raw-source receipt entries, original/decompressed SHA assertions, compressed file sizes, recorded clip hashes and clip existence (538 indexed original-gain excerpts in total). Each closed archive operation separately performed original/destination SHA verification; the earlier sustained readback independently decompressed and SHA-verified the large originals. The compact final audit reconciled these receipts and deliberately did not repeat multi-GiB audio file reads during subsequent exclusive peer measurements. The script is retained alongside the final readback.

- Required web profiles: 240 reference cold/warm observations (120 each), plus 48 retained cache-prime/cache/network observations. All 288 observed digital candidate thresholds (240 strict short captures overall). Three separate five-pair exclusive raw comparators added 30 observations and 25 strict short captures; all 30 yielded candidates. The paired browser measurements include the independently recorded actual host overlap. No observation was discarded.
- Required native profiles: 24 connected/saved cold/replay attempts across the cohort, 15 UI journeys observed, 14 main candidate outputs, zero complete initial-attachment PCM, and six individually retained native cached-media unavailability receipts. Actual failed journeys can still contain PCM, as observed for Moment. Five bounded additional native diagnostics yielded five further main candidates and five observed journeys (Impact two extended cold, Awash one connected warm retry, Moment two larger-guest cold); all five remain strictly incomplete. The exact original timelines, priming, verified packs, guest memory, timestamps, failure states and restored fixture proofs remain available.
- Actual music hold and quality coverage: six separately timed holds totaling 10,803.949 wall seconds after detected output, all strict capture incomplete. The owner's 24 specifically indexed favorable listening receipts cover audible clicks/pops/distortion/abrupt changes through Dell laptop speakers. Other clip regions, source-event causality, silence intent, strict continuity and the true physical device/route/interruptions are outstanding. Reuse this exact baseline for the shared full-catalog classification; do not treat short or fixture observations as final playback acceptance.

All six engineering baseline matrices are documented; acceptance remains open for the stated strict and physical/listening gaps. The final catalog gate is #285.

Demanding candidates for later ranking include measured fallback work in Awash/Moment and the unusually slow threshold in Eyes Closed (startup miss sustained even after readiness). Impact's short exact-zero active spans and source timing need classification. No station has yet been accepted, no ranking has been frozen and no optimization, media publication or production changes have begun.
