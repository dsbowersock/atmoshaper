# Music performance baseline — nature and field textures (#282)

[Issue #282](https://github.com/dsbowersock/atmoshaper/issues/282) establishes the unoptimized seven-station baseline under [#275](https://github.com/dsbowersock/atmoshaper/issues/275). See the [web](2026-12-20-music-performance-harness.md) and [native](2026-12-20-music-performance-native.md) measurement procedures. Original measurements and lossless PCM evidence are retained under `test-results/music-performance-275/282/` (closed directories archived to the authorized audit NAS).

## Inventory and authored behavior

The executable catalog identifies these seven Generative.fm entries as pinned at generator version `5.2.0`. All are playable in the web `/music` journey and supported by the installed Android connected Music and verified downloaded Opus paths. A December 21 public read-only retrieval obtained all 56 sample indexes and manifests successfully. Across WAV, Opus, AAC and MP3, pitched instruments have the same named notes and recording identities. Unpitched arrays have the same ordered sample identities (compared after removing format-specific filename suffixes). The exact metadata, HTTP receipts, URLs and SHA-256 values are preserved under `public-format-metadata/` and verified in the NAS archive. Manifest payload bytes are recorded separately from measured transfers and actual verified native download sizes.

| Stable station id | Published source or rendered groups and counts (requested rendered alternatives where absent) | WAV / Opus / AAC / MP3 manifest payload bytes |
| --- | --- | ---: |
| `generative-fm-420hz-gamma-waves-for-big-brain` | `waves` (7), `vsco2-piano-mf` (23), `sso-chorus-male` (4) | 320,152,338 / 9,975,400 / 11,908,568 / 15,409,527 |
| `generative-fm-animalia-chordata` | `whales` (16) (`animalia-chordata__whales-dryer`, `animalia-chordata__whales-wetter`) | 1,876,706 / 100,550 / 148,672 / 188,184 |
| `generative-fm-beneath-waves` | `sso-chorus-female` (5), `sso-cor-anglais` (9) (`beneath-waves__` variants of both) | 22,444,748 / 1,952,760 / 1,538,751 / 2,023,275 |
| `generative-fm-last-transit` | `idling-truck` (1) (`last-transit__idling-truck`) | 7,403,634 / 423,399 / 472,565 / 617,966 |
| `generative-fm-lullaby` | `vsco2-piano-mf` (23), `birds` (1), `explosion` (8) (`lullaby__birds`, `lullaby__explosion`) | 206,023,260 / 9,500,004 / 11,158,223 / 14,603,133 |
| `generative-fm-meditation` | `kasper-singing-bowls` (61) | 49,824,988 / 3,203,592 / 3,492,679 / 4,596,471 |
| `generative-fm-zed` | `zed__pad` (8), `zed__noise` (11), both published requested rendered groups | 112,848,810 / 7,463,229 / 7,818,541 / 10,256,980 |

The inventory is based on the source-bound runtime catalog, the four format metadata documents per station and actual installed package source at `@generative-music/piece-*/dist/esm.js`. Zed's groups are published under the requested prerender names even though the WAV manifest's `renderedAssets` array is empty. No other cohort station has a published requested prerender group. Source inspection gives plausible intended timing and dynamics but cannot classify arbitrary unrecorded or unlistened audio events:

- **420hz Gamma Waves for Big Brain** requests a field recording, pitched piano and male chorus. The wave layer starts at +1 second, plays at half speed with 5-second fades and schedules an overlapping successor relative to the buffer duration. Four pitch-shifted chorus chord stacks play repeated notes with stochastic gaps. Slow LFOs modulate the piano, stereo width and crossfade between the wave and filtered drone layers. Chord changes crossfade over 10–20 seconds and use local clock minutes to vary piano-note probability and local hour to choose piano octave. These authored fades, modulation and changing tonal balance matter when comparing recordings. The large source manifest motivates measuring decode rather than assuming offline rendering.
- **Animalia Chordata** requests separate dryer and wetter whale groups. With both absent, it copies and reverses the first source buffer and appends it to the source array, then applies generated 30-second reverb with wet levels 0.5 and 0.9. A random playback rate 0.1–0.3 and 5-second fades create slow textures; the first pair starts at +1 second with a source offset of 3 seconds. A modulated crossfade and feedback delay are intentional. The source array has 16 entries, so the two fallback render passes warrant actual preparation measurement despite the small encoded manifest. Selection code computes `Math.round(rng() * 0.5)`; this source behavior alone does not show an audible failure.
- **Beneath Waves** renders reverb (15 seconds) for chorus C5/C6 and cor anglais F3/F4 when the prepared groups are absent. All four required source notes appear in every index. It starts both chorus buffers at +1 second with playback rate 0.15 and 4-second fades, and schedules independently recurring layers. Stereo sine sub-bass starts at +1/+1.5 seconds and repeats every 8 seconds, with feedback delay and LFO. The cor anglais first entry is randomly delayed up to 60 seconds. These staggered entrances and slow fades are intentional.
- **Last Transit** falls back to rendering its single idling-truck buffer through 5-second reverb, 0.5 wet, with the original buffer duration. The playback graph starts the buffer immediately, modulates its playback rate between 0.05 and 0.25 by a slow LFO, and schedules subsequent buffers from the maximum-rate duration. Slow spectral variation and overlapping motor textures are authored. Its actual startup and output require measurement.
- **Lullaby** builds two pitch-shifted pianos and uses 15-second reverb for birds and explosions. It plays irregular piano statements starting around one second, slow bird snippets at 0.1–0.2 speed with 3-second fades, and a reverse explosion at 0.05–0.15 speed passed through a low-pass filter and gain 0.05. The explosion repeats every 60–160 seconds. Short sharp musical attacks, quiet field textures and very slow altered source events require listening in context. Source decoding and reverb cost will be measured separately.
- **Meditation** loads the 61 singing-bowl notes, creates a sampler and sends it through 20-second feedback delay. Both low and upper note streams have a first attack at +1 second. Later low notes recur after 45–50 seconds and higher notes after 75–80 seconds, with occasional additional notes after a randomized delay. Long decay tails and sparse episodes are intentional, but they do not by themselves establish the absence of an output dropout.
- **Zed** requests published pad and noise groups. The alternate runtime path can generate pad-note buffers and a noise buffer if those groups are unavailable. The schedule uses the first noise buffer on loop, modulated noise volume and filter LFOs, and three-note pad chords with 5-second attack and 12-second release. The pad notes begin within a randomized 1-second interval, with subsequent chord intervals around 8–14 seconds. Noise texture, slowly shifting filters and sustained pad overlap are documented composition choices. The measured runtime will establish whether the delivered assets avoid actual prerendering.

## Profile and interpretation

The web profile uses the real instrumented Chromium 148.0.7778.96 Music journey, 1440 × 900, DAKS Linux i5-14500/20 logical CPUs/32,779,522,048 bytes, loopback served build `B3hlpYW4BLc82tPPTT1b7` (clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`). The actual runner hash and workload are recorded in each profile. Holds are 25 Mbps/30 ms configured CDP latency with concurrent baseline workloads documented per run, using stereo Float32 destination captures. First signal is a threshold crossing. Actual physical listening and exhaustive event classifications require further evidence. The independent known-sample control establishes paired coordinate flags can occur even when the known waveform matches exactly. It cannot establish completeness of an actual station capture. Strict frame coverage remains independent of the listener excerpts and candidate flags.

Current-source physical device/route/lifecycle acceptance is open. Previous S22 evidence applies to its earlier installed preview. Owner laptop listening is scoped to named original-gain excerpts and reported pops, clicks, distortion and abrupt changes. No application or media optimization or publication is part of the baseline campaign.

For the installed baseline, a retained browser media-cache condition is unavailable. At proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, `NativeAudioEngine.kt` routes intercepted media GETs to `MainActivity.download`, which returns `Cache-Control: no-store`. `scripts/music-performance/native.mjs` handles `cached-media` by recording that explicit limitation and returning without a playback attempt. The media-cached measurement is therefore provided on web for each station. The installed engineering matrix contains actual connected cold/replay and verified downloaded cold/replay attempts, with session recreation and capture limitations retained individually. No native cache playback observation is counted for this runtime.

## Per-station sustained results

### 420hz Gamma Waves for Big Brain (`generative-fm-420hz-gamma-waves-for-big-brain`)

Campaign `420hz-gamma-waves-for-big-brain-hold`, profile start `2026-12-21T08:14:08.661Z`, runner `7bf8d713`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #277 Drones II extended hold and #280 serialized Little Bells reference; simultaneous extended station hold, ordinary resident processes; admission MemAvailable approximately 15 GiB. No native emulator at launch.

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 7.488 / 6.241 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.704 / 1810.083 / 18.529 s |
| Missing / overlapping frame coordinates | 1,536 / 1,536 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 34 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 6.176 / 0.037 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 64 / 34 / 21 / 12,322,418 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 222 / 145 / 21 / 26,301,251 / 25,114,984 / 1 |
| Decode count / decoded allocation bytes / summed time | 35 / 338,920,456 / 6.865 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 3224.200 / 687.611 s |
| Peak / retained sampled browser-process RSS bytes | 1,355,612,160 / 1,212,923,904 |
| Peak / retained sampled JS heap bytes | 51,842,588 / 41,884,424 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,708,160 / 639,708,160 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 640,317,440 bytes. Original SHA-256 `286bb88494697c3a6e402ae557860ec7300b544cd8fd7902ff5e5405675115b4`; decompressed SHA-256 `286bb88494697c3a6e402ae557860ec7300b544cd8fd7902ff5e5405675115b4`. Index covers 16 unnormalized excerpts and candidate events {'below-threshold-window': 74, 'capture-discontinuity': 12}.

Below-threshold window starts by phase: pre-Play 2, opening 73, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-420hz-gamma-waves-for-big-brain-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 13.43 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-014-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-015-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-016-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt, December 21, 2026, approximately 17:11 UTC. The owner reported “No issues heard” for the four exact original-gain clips `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav`, `context-0-014-representative-unflagged.wav` and `context-0-015-representative-unflagged.wav` on the Dell laptop speaker route. The requested scope was audible clicks, pops, distortion and unusual abrupt changes. The selected receipt covers those four clips, with their recorded WAV checksums reverified. `context-0-016-representative-unflagged.wav`, quiet/silence disposition and other candidate contexts remain unreviewed. Strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open.

### Animalia Chordata (`generative-fm-animalia-chordata`)

Campaign `animalia-chordata-hold`, profile start `2026-12-21T08:45:39.290Z`, runner `e57f62dc`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #280 serialized No Refrain browser reference, #277 closing/archive after bounded Above the Rain diagnostic; ordinary resident processes and prospective #283 extended hold; MemAvailable 16,321,700 KiB immediately before admission, no native emulator at launch.

| 25 Mbps normal cold initial onset observation (scheduled 30-minute hold did not begin) | Observed |
| --- | --- |
| Outcome | `no-signal` |
| First detected signal / readiness | — / 15.254 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 0.000 / 139.276 / 0.000 s |
| Missing / overlapping frame coordinates | 640 / 640 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 16 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 15.218 / 0.011 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 47 / 16 / 25 / 106,242 / 4 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 204 / 129 / 25 / 14,056,440 / 12,874,213 / 1 |
| Decode count / decoded allocation bytes / summed time | 17 / 3,746,928 / 0.086 s |
| Offline render count / render allocation bytes / summed time | 103 / 727,837,604 / 7.365 s |
| Observed browser CPU / renderer task seconds | 246.650 / 58.930 s |
| Peak / retained sampled browser-process RSS bytes | 8,152,002,560 / 853,790,720 |
| Peak / retained sampled JS heap bytes | 30,842,908 / 25,157,908 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 50,319,360 / 50,319,360 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 50,355,200 bytes. Original SHA-256 `1f439dcd797cd6d532209a521222ef537e48b9772f347ad6e79ec279ba91e943`; decompressed SHA-256 `1f439dcd797cd6d532209a521222ef537e48b9772f347ad6e79ec279ba91e943`. Index covers 6 unnormalized excerpts and candidate events {'below-threshold-window': 1342, 'capture-discontinuity': 5}.

All 1,371 measured windows were exactly zero (maximum peak and sum of squares both zero). The Play-to-observation-end interval was 136.050 s, including 120.796 s following observed readiness. There was no post-onset interval. The first-signal deadline ended this attempt, so it does not satisfy the scheduled half-hour hold. Paired flags still prevent strict frame coverage. The candidate is output loss, independent of the timestamp discrepancy.

Original-gain zero-output evidence (no audible music present; not a quality listening pass) (in `generative-fm-animalia-chordata-01-cold-listening/`):
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)

The original-gain clips are exact silence evidence, and musical artifact listening is unavailable for this attempt. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

The fetched Opus first whale asset `whales-underwater-one-shots.opus.ogg` is 5,062 encoded bytes and matches a unique actual decode row of 195,952 allocated Float32 bytes, two channels. At the measured 44,100 Hz, that duration is approximately 0.555 s. All 16 actual non-control whale decodes are 170,720–294,016 bytes (about 0.484–0.833 s); the 8-byte probe control is distinct. The 103 observed OfflineAudioContext render operations include generated reverb impulses and are not 103 independent source sounds. The installed array fallback uses original source duration plus an optional additional length (default zero); both Animalia passes omit this option. The generator selects `Math.round(rng() * 0.5)` and calls `source.start('+1', 3, buf.duration / playbackRate - 3)`. The source offset (three seconds) exceeds the observed first sample's duration; the authored recurrence subtracts 15–30 seconds from the slow-motion duration. These source facts support a timing/asset compatibility hypothesis for the observed exact silence, with causal instrumentation or controlled correction still required. A separate extended onset observation will preserve this first failed attempt and test the station for at least 1,800 seconds after readiness, with a full half-hour after any detected onset. No runtime or media change is authorized before the catalog baseline/ranking.

#### Animalia Chordata — extended no-signal repeat

Campaign `animalia-chordata-extended-no-signal-hold`, profile start `2026-12-21T08:49:46.663Z`, runner `09ba6a4a`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; separate extended no-signal repeat after original readiness/no-output result; #283 Impact hold stabilized, #280 serialized No Refrain browser reference, no native emulator at admission; MemAvailable 15653628 KiB

| 25 Mbps normal cold extended onset observation (1,800-second deadline after readiness) | Observed |
| --- | --- |
| Outcome | `no-signal` |
| First detected signal / readiness | — / 16.058 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 0.000 / 1818.108 / 0.000 s |
| Missing / overlapping frame coordinates | 8,448 / 8,448 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 16 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 16.019 / 0.012 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 35 / 16 / 19 / 87,277 / 3 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 195 / 117 / 19 / 14,039,546 / 12,855,299 / 1 |
| Decode count / decoded allocation bytes / summed time | 17 / 3,746,928 / 0.167 s |
| Offline render count / render allocation bytes / summed time | 103 / 727,837,604 / 8.545 s |
| Observed browser CPU / renderer task seconds | 2963.860 / 710.054 s |
| Peak / retained sampled browser-process RSS bytes | 8,114,569,216 / 869,355,520 |
| Peak / retained sampled JS heap bytes | 44,740,964 / 22,501,132 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 643,148,800 / 643,148,800 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 643,829,760 bytes. Original SHA-256 `c99396b0ba5d877fb33bf79c89650312ed097bfaafa71e70660ebbf97dd26480`; decompressed SHA-256 `c99396b0ba5d877fb33bf79c89650312ed097bfaafa71e70660ebbf97dd26480`. Index covers 55 unnormalized excerpts and candidate events {'below-threshold-window': 17882, 'capture-discontinuity': 66}.

The observation ended 1,816.2425 seconds after Play, 1,800.1843 seconds after observed readiness. All 17,897 measured signal windows had exact peak and sum of squares zero. The decompressed 643,829,760-byte PCM SHA-256 also equals the independently computed SHA-256 of 643,829,760 zero bytes. This independently verifies the entire recorded byte stream was zero. The first-signal latency is unavailable and no post-onset interval exists. The completed half-hour observation establishes reproducible output failure in this exact measured environment across the initial and repeat attempts. The paired coordinate flags still leave strict coverage incomplete; they cannot explain the exact recorded zero waveform.

Original-gain zero-output clips (in `generative-fm-animalia-chordata-01-cold-listening/`):
- `context-0-001-below-threshold-window-begin.wav` (start of zero stream)
- `context-0-028-below-threshold-window-middle.wav` (middle of zero stream)
- `context-0-055-below-threshold-window-end.wav` (end of zero stream)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)

These clips document exact zero output. Audible-artifact listening cannot pass for a silent station. Strict frame continuity, exhaustive audible-event disposition, installed connected/downloaded journeys and reference startup/network matrices remain open.

The concurrent workload receipt records the root notification of homelab Docker archive exports and completed Clock evidence copies at approximately 08:58 UTC, involving disk/network I/O. The precise earlier start was not measured. The maintenance end was subsequently confirmed at 09:31:24 UTC for heavy I/O and 09:33:15 UTC for final lightweight checks (after this capture). The duplicate failure preceded the notification. No maintenance causation is established.

### Beneath Waves (`generative-fm-beneath-waves`)

Campaign `beneath-waves-hold`, profile start `2026-12-21T09:21:29.190Z`, runner `8b8eede2`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #283 Neuroplasticity sustained hold stabilized, #280 serialized Oxalis 1 reference, no native emulator observed at admission; background homelab disk/network maintenance reported at08:58 UTC with stop unknown; MemAvailable 14904500 KiB

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 5.703 / 4.374 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.740 / 1809.778 / 17.955 s |
| Missing / overlapping frame coordinates | 4,480 / 4,480 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 14 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 4.309 / 0.019 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 37 / 14 / 18 / 1,959,657 / 4 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 197 / 119 / 18 / 15,934,774 / 14,754,529 / 1 |
| Decode count / decoded allocation bytes / summed time | 15 / 44,272,488 / 1.066 s |
| Offline render count / render allocation bytes / summed time | 13 / 50,894,724 / 2.032 s |
| Observed browser CPU / renderer task seconds | 2999.310 / 676.418 s |
| Peak / retained sampled browser-process RSS bytes | 1,497,763,840 / 1,078,059,008 |
| Peak / retained sampled JS heap bytes | 48,866,500 / 25,961,048 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,779,840 / 639,779,840 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 640,496,640 bytes. Original SHA-256 `fde934fe578cf9ab605afd6b7efb71b3909a28935eab715eac31a947906b7f10`; decompressed SHA-256 `fde934fe578cf9ab605afd6b7efb71b3909a28935eab715eac31a947906b7f10`. Index covers 35 unnormalized excerpts and candidate events {'below-threshold-window': 56, 'capture-discontinuity': 34}.

Below-threshold window starts by phase: pre-Play 18, opening 55, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-beneath-waves-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 11.68 s)
- `context-0-014-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-033-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-034-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-035-representative-unflagged.wav` (representative music, 7.11 s)

Owner listening receipt, December 21, 2026, approximately 17:14 UTC. The owner reported “No issues heard” for four exact original-gain clips `context-0-001-below-threshold-window.wav`, `context-0-014-capture-discontinuity.wav`, `context-0-033-representative-unflagged.wav` and `context-0-034-representative-unflagged.wav` on the Dell laptop speaker route. The requested scope was audible clicks, pops, distortion and unusual abrupt changes. All four indexed clip checksums were reverified. `context-0-035-representative-unflagged.wav`, quiet/silence disposition and other candidate contexts remain unreviewed. Strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open.

The concurrent workload note records #280 Oxalis 1 synthetic native activity observed at 09:34 UTC (host MemAvailable 10,645,648 KiB). Playback was active and nonzero at the sampled checkpoint; workload effects were not isolated. Root later confirmed heavy maintenance I/O ended 09:31:24 UTC and final lightweight checks ended 09:33:15 UTC, during this hold. The original immutable profile retains the information known at launch.

### Last Transit (`generative-fm-last-transit`)

Campaign `last-transit-hold`, profile start `2026-12-21T09:52:53.662Z`, runner `43f63a8b`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #283 Didgeridoobeats sustained hold stabilized, #280 Pinwheels browser reference screens at admission; background homelab disk/network maintenance reported 08:58 UTC, stop time unreported; no native emulator observed at launch; MemAvailable 15710348 KiB

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 2.500 / 2.335 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.978 / 1805.410 / 302.051 s |
| Missing / overlapping frame coordinates | 1,536 / 1,536 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 1 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 1 / 0.000 / 0.000 / 2.295 / 0.012 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 4 / 1 / 2 / 424,205 / 2 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 164 / 86 / 2 / 14,382,379 / 13,197,538 / 1 |
| Decode count / decoded allocation bytes / summed time | 2 / 13,603,816 / 0.185 s |
| Offline render count / render allocation bytes / summed time | 4 / 17,138,860 / 1.135 s |
| Observed browser CPU / renderer task seconds | 2961.770 / 687.662 s |
| Peak / retained sampled browser-process RSS bytes | 1,072,005,120 / 842,342,400 |
| Peak / retained sampled JS heap bytes | 43,046,844 / 34,775,048 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 638,561,280 / 638,561,280 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 639,134,720 bytes. Original SHA-256 `2307c87f63b5b734981b94907b743fcb6e03c988ad0cba8d69c81b89e4c35ebd`; decompressed SHA-256 `2307c87f63b5b734981b94907b743fcb6e03c988ad0cba8d69c81b89e4c35ebd`. Index covers 16 unnormalized excerpts and candidate events {'below-threshold-window': 24, 'capture-discontinuity': 12}.

Below-threshold window starts by phase: pre-Play 3, opening 23, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-last-transit-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 8.43 s)
- `context-0-002-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-014-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-015-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-016-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt, December 21, 2026, approximately 17:14 UTC. The owner reported “No issues heard” for four exact original-gain clips `context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav`, `context-0-014-representative-unflagged.wav` and `context-0-015-representative-unflagged.wav` on the Dell laptop speaker route. The requested scope was audible clicks, pops, distortion and unusual abrupt changes. All four indexed clip checksums were reverified. `context-0-016-representative-unflagged.wav`, quiet/silence disposition and other candidate contexts remain unreviewed. Strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open.

Concurrent #280 activity transitioned to the Remembering reference by 10:06 UTC, when active raw playback remained nonzero and host MemAvailable was 14,690,140 KiB. Exact transition/impact not isolated. Root subsequently confirmed the background storage maintenance had completed before this hold (heavy I/O ended 09:31:24 UTC, final lightweight checks ended 09:33:15 UTC). The original profile records the earlier unknown stop time and remains unchanged.

### Lullaby (`generative-fm-lullaby`)

Campaign `lullaby-hold`, profile start `2026-12-21T10:34:47.493Z`, runner `5742c210`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #283 Eyes Closed sustained hold stabilized; #280 Remembering guarded native confirmed stopped and locks released before admission, prospective Return to Form serialized browser reference; maintenance ended before launch; MemAvailable 16148416 KiB

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 41.616 / 40.514 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.010 / 1843.403 / 140.387 s |
| Missing / overlapping frame coordinates | 2,560 / 2,560 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 32 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 3 / 0.000 / 0.000 / 40.443 / 0.043 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 62 / 32 / 25 / 9,521,347 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 222 / 144 / 25 / 23,474,888 / 22,290,045 / 1 |
| Decode count / decoded allocation bytes / summed time | 33 / 321,184,544 / 4.736 s |
| Offline render count / render allocation bytes / summed time | 28 / 296,067,260 / 30.848 s |
| Observed browser CPU / renderer task seconds | 3266.900 / 717.405 s |
| Peak / retained sampled browser-process RSS bytes | 2,316,132,352 / 1,636,937,728 |
| Peak / retained sampled JS heap bytes | 51,562,312 / 38,079,092 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 652,216,320 / 652,216,320 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 652,825,600 bytes. Original SHA-256 `bcaf090677132d48859826e0c2f33f922235c2a2c4133d36780a89f6b07058f3`; decompressed SHA-256 `bcaf090677132d48859826e0c2f33f922235c2a2c4133d36780a89f6b07058f3`. Index covers 23 unnormalized excerpts and candidate events {'below-threshold-window': 410, 'capture-discontinuity': 21}.

Below-threshold window starts by phase: pre-Play 2, opening 409, active post-onset 0, post-Stop 2.
No entirely below-threshold windows began during the measured active post-onset interval. The threshold criterion does not certify individual physical output continuity.

Original-gain listening shortlist (in `generative-fm-lullaby-01-cold-listening/`):
- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (opening music, 11.89 s)
- `context-0-021-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-022-representative-unflagged.wav` (representative music, 4.06 s)
- `context-0-023-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt, December 21, 2026, approximately 17:23 UTC. The owner reported “No issues heard” for 4 exact original-gain clips `context-0-003-below-threshold-window-end+capture-discontinuity.wav`, `context-0-021-representative-unflagged.wav`, `context-0-022-representative-unflagged.wav` and `context-0-023-representative-unflagged.wav` on the Dell laptop speaker route. The requested scope was audible clicks, pops, distortion and unusual abrupt changes. All 4 indexed clip checksums were reverified. Other candidate contexts, quiet/silence disposition, strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open.

The workload note records #280 Return to Form reference activity by 10:41 UTC and #283 Awash preparation from about 10:51:30 UTC, with nonzero output confirmed after that preparation. No impact isolated.

### Meditation (`generative-fm-meditation`)

Campaign `meditation-hold`, profile start `2026-12-21T11:06:34.817Z`, runner `1682074b`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #283 Awash sustained actual output stable, #280 Return to Form final web screening completed or closing, native fixture deliberately deferred until this station signal stabilized; maintenance ended before launch; MemAvailable 16400496 KiB

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 4.164 / 3.033 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.217 / 1806.222 / 19.049 s |
| Missing / overlapping frame coordinates | 6,656 / 6,656 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 61 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 6 / 0.000 / 0.000 / 2.997 / 0.009 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 94 / 61 / 29 / 3,227,958 / 5 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 254 / 176 / 29 / 17,188,290 / 16,001,467 / 1 |
| Decode count / decoded allocation bytes / summed time | 62 / 99,644,616 / 1.624 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 2921.440 / 652.668 s |
| Peak / retained sampled browser-process RSS bytes | 1,166,262,272 / 1,151,508,480 |
| Peak / retained sampled JS heap bytes | 44,209,516 / 36,752,076 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,027,200 / 639,027,200 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 639,600,640 bytes. Original SHA-256 `d3665a9b01866b51c0967b0466c4f0ef6a03fe6f376ca9d3bd69c0b936ec0341`; decompressed SHA-256 `d3665a9b01866b51c0967b0466c4f0ef6a03fe6f376ca9d3bd69c0b936ec0341`. Index covers 146 unnormalized excerpts and candidate events {'below-threshold-window': 1703, 'capture-discontinuity': 52}.

Below-threshold window starts by phase: pre-Play 2, opening 40, active post-onset 1662, post-Stop 6.
209 active quiet groups; longest 6.603 s at 26.566 s after threshold, peak 9.9290446e-05, RMS 1.0882909e-05. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-meditation-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 14.69 s)
- `context-0-004-below-threshold-window.wav` (longest active quiet passage, 12.60 s)
- `context-0-003-below-threshold-window+capture-discontinuity.wav` (largest coordinate candidate, 14.53 s)
- `context-0-144-representative-unflagged.wav` (representative music, 4.47 s)
- `context-0-145-representative-unflagged.wav` (representative music, 7.82 s)
- `context-0-146-representative-unflagged.wav` (representative music, 12.00 s)

Owner listening receipt, December 21, 2026, approximately 17:23 UTC. The owner reported “No issues heard” for 5 exact original-gain clips `context-0-001-below-threshold-window.wav`, `context-0-004-below-threshold-window.wav`, `context-0-003-below-threshold-window+capture-discontinuity.wav`, `context-0-144-representative-unflagged.wav` and `context-0-145-representative-unflagged.wav` on the Dell laptop speaker route. The requested scope was audible clicks, pops, distortion and unusual abrupt changes. All 5 indexed clip checksums were reverified. Other candidate contexts, quiet/silence disposition, strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open. The owner was explicitly asked to review audible artifacts separately from the quiet-duration interpretation; the four measured exact-zero groups and their source-based hypothesis remain subject to independent classification.

The 209 active below-threshold groups span 168.838 s in aggregate. Each group includes nonzero PCM and the lowest group peak was 6.9361668e-05. Within those groups, 72 individual analysis windows were exact zero, comprising four repeated runs (2.337 s at 17.627, 37.639 and 57.652 s after first signal, plus 0.305 s at 79.697 s), totaling 7.314 s. The recurrence aligns approximately with the authored 20-second feedback delay and the 45–50/75–80-second sparse note streams. This supports a composition-rest/tail hypothesis; exact cause and listening disposition remain open. The raw offsets and run timings are retained in active-exact-zero-groups.json. The first exact zero run and largest coordinate candidate are in context-0-003-below-threshold-window+capture-discontinuity.wav. The longest below-threshold group in context-0-004-below-threshold-window.wav remained nonzero.

Concurrent work includes #280 Return native admission 11:07:25.770, after confirmed Meditation signal, and shutdown config receipt 11:17:28.322; #283 Awash to Moment transition around 11:22; #280 Agua Ravine and then Remembering guarded 4GiB comparisons active at the 11:25 and 11:29 checkpoints. Exact profiles, host memory observations and source details are in workload-notes.md. No performance effect isolated.

### Zed (`generative-fm-zed`)

Campaign `zed-hold`, profile start `2026-12-21T11:38:31.206Z`, runner `8a22f995`, served build `B3hlpYW4BLc82tPPTT1b7`, proven source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Workload: DAKS shared baseline host; #283 Moment sustained actual output stable; #280 Remembering 4GiB fixture stopped and locks released11:37:41 as confirmed by agent; next Return to Form 4GiB deferred until Zed actual onset stabilized; maintenance completed before launch; MemAvailable 16068528 KiB

| 25 Mbps normal cold scheduled 30-minute hold | Observed |
| --- | --- |
| Outcome | `capture-incomplete` |
| First detected signal / readiness | 5.079 / 4.536 s |
| Scheduled wall hold / total measured signal / initial strict contiguous coverage | 1800.505 / 1808.863 / 42.339 s |
| Missing / overlapping frame coordinates | 3,328 / 3,328 |
| Clipping / abrupt-change windows | 0 / 0 |
| Sample format / unique requested / memory hits | opus / 19 / 0 |
| Sample prewarm use / batch count / preparation wait / Tone start / activation / schedule | True / 2 / 0.000 / 0.000 / 4.477 / 0.019 s |
| Selected-station media rows / unique URLs / cache-hit rows / completed bytes / unfinished | 44 / 19 / 21 / 7,478,028 / 6 |
| Page requests / audio requests / media cache-hit rows / transferred bytes / audio bytes / unfinished | 204 / 126 / 21 / 21,431,544 / 20,246,703 / 1 |
| Decode count / decoded allocation bytes / summed time | 20 / 225,692,312 / 3.482 s |
| Offline render count / render allocation bytes / summed time | 0 / 0 / 0.000 s |
| Observed browser CPU / renderer task seconds | 3032.290 / 666.307 s |
| Peak / retained sampled browser-process RSS bytes | 1,330,556,928 / 1,324,843,008 |
| Peak / retained sampled JS heap bytes | 46,590,692 / 23,978,180 |
| Browser / probe errors | 0 / 0 |

Guarded PCM snapshot context 0 expected / available 639,313,920 / 639,313,920 bytes.
Final lossless context 0: 44,100 Hz, 2 channels, 640,030,720 bytes. Original SHA-256 `8b292b23344084684785e1d6a05fc26440756e18084b1b04bcef63beb3351811`; decompressed SHA-256 `8b292b23344084684785e1d6a05fc26440756e18084b1b04bcef63beb3351811`. Index covers 34 unnormalized excerpts and candidate events {'below-threshold-window': 115, 'capture-discontinuity': 27}.

Below-threshold window starts by phase: pre-Play 16, opening 49, active post-onset 65, post-Stop 2.
8 active quiet groups; longest 2.235 s at 664.358 s after threshold, peak 8.5477848e-05, RMS 1.0486851e-05. The complete analysis and interval entries are in `hold-analysis.json`. Musical and technical dispositions remain open.

Original-gain listening shortlist (in `generative-fm-zed-01-cold-listening/`):
- `context-0-001-below-threshold-window.wav` (opening music, 11.06 s)
- `context-0-013-below-threshold-window.wav` (longest active quiet passage, 8.23 s)
- `context-0-003-capture-discontinuity.wav` (largest coordinate candidate, 6.10 s)
- `context-0-032-representative-unflagged.wav` (representative music, 10.26 s)
- `context-0-033-representative-unflagged.wav` (representative music, 12.00 s)
- `context-0-034-representative-unflagged.wav` (representative music, 10.77 s)

Owner listening receipt, December 21, 2026, approximately 17:25 UTC. The owner reported “No issues heard” for four exact original-gain clips `context-0-001-below-threshold-window.wav`, `context-0-013-below-threshold-window.wav`, `context-0-003-capture-discontinuity.wav` and `context-0-032-representative-unflagged.wav` on the Dell laptop speaker route. Requested scope was audible clicks, pops, distortion and unusual abrupt changes. All four indexed WAV hashes were reverified. Other representative and candidate contexts, quiet/silence disposition, strict frame continuity, native listening and current-source physical route/lifecycle acceptance remain open.

The eight wholly below-threshold active interval groups totaled 6.603 s. No active analysis window was exact zero and all eight groups contained nonzero PCM (minimum group peak 7.2191629e-05). The authored lowpass pad/noise and LFO envelopes make these low-level candidates plausible musical dynamics; audible disposition remains pending. The actual published rendered names `zed__pad` and `zed__noise` avoided all observed offline renders in this hold, with decode and transfer cost still present.

The workload note records Return to Form 4GiB fixture admission 11:39:20.393 and config-after 11:49:16.957, plus A Viable System shared reference resumption at 11:55. Output stabilized before native admission and remained nonzero at sampled checkpoints; overlap effects were not isolated.

## Sustained campaign checkpoint, 12:09 UTC December 21

All seven cohort stations received a full-duration engineering observation. Six actual audible-output threshold crossings were followed by observed wall holds at least 1,800 seconds, and Animalia Chordata reproduced complete zero output over a separate 1,800.1843-second post-readiness observation. The first shorter Animalia failure is also retained. None of the eight captures has strict continuous-frame certification because paired render-coordinate flags remain present. The raw files were losslessly compressed only after decompression SHA-256 verification, and each closed directory was archived to NAS only after source and destination file checksum comparison. The eight local held campaign paths are verified NAS symlinks. The independent checkpoint rechecked exact served-source/build bindings, guarded snapshot byte equality, stored raw and decompression receipt SHA equality, receipt hashes and all 331 indexed WAV checksums, with summary evidence at `test-results/music-performance-275/282/hold-checkpoint-verified.json`.

| Station | Sustained measured disposition | Still required |
| --- | --- | --- |
| 420hz Gamma Waves for Big Brain | 1,800.704 s observed after threshold. 35 decodes / 338,920,456 allocation bytes, zero offline render. Scoped owner listening pending. | 20 cold + 20 warm, media cache, held 25/5/1 and normal 5/1 Mbps, native connected/downloaded cold/replay, physical and quality acceptance. |
| Animalia Chordata | Initial 120.796 s no-signal after readiness; repeat 1,800.184 s after readiness, recorded stream of zero-valued PCM. Source offset/duration hypothesis remains unproven causally. High preparation/peak RSS and reproducible no output merit ranking and a demanding test after correction. | Full 20+20 and cache/network screens retaining legitimate failed outcomes; guarded native connected/downloaded attempts, readiness and PCM outcomes. No actual musical clips for audible-artifact acceptance until defect correction. |
| Beneath Waves | 1,800.740 s observed after threshold. 13 renders / 50,894,724 allocation bytes. No wholly quiet active post-onset windows. Scoped owner listening pending. | 20+20, media cache, held 25/5/1 and normal 5/1, native connected/downloaded cold/replay, physical and quality acceptance. |
| Last Transit | 1,800.978 s observed after threshold. 4 renders / 17,138,860 allocation bytes. No wholly quiet active post-onset windows. Scoped owner listening pending. | Same startup, cache/network, native and physical/quality coverage. |
| Lullaby | 1,800.010 s observed after threshold. 41.616 s digital onset / 40.514 s readiness, 28 renders / 296,067,260 allocation bytes and 321,184,544 decoded bytes. High-cost preparation warrants comparative ranking and demanding workload investigation. Scoped owner listening pending. | Same startup, cache/network, native and physical/quality coverage. |
| Meditation | 1,800.217 s observed after threshold. 209 quiet groups, four exact-zero window runs approximately aligned with 20-second delay. Source-supported musical-rest hypothesis, listening and causal classification pending. | Same startup, cache/network, native and physical/quality coverage. |
| Zed | 1,800.505 s observed after threshold. Published rendered groups, 20 decode calls / 225,692,312 allocation bytes and zero offline renders. 8 active nonzero low-amplitude groups. Scoped owner listening pending. | Same startup, cache/network, native and physical/quality coverage. |

All six audible stations require scoped original-gain laptop listener receipts and unresolved candidate classification; Animalia silence files are defect evidence. All seven need current-source physical-device, interruption/output-route and lifecycle testing or explicit unavailable/supported limitations, along with strict PCM timeline disposition. The reference and native attempts are sequenced by the shared measurement locks with #277 and other eligible cohorts. These initial station observations do not freeze catalog ranking or authorize runtime/media optimization. #282 engineering baseline has outstanding comparative startup and native matrices, so it remains incomplete at this checkpoint.


### 420hz Gamma Waves for Big Brain — short web comparisons (`generative-fm-420hz-gamma-waves-for-big-brain`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`420hz-gamma-waves-for-big-brain-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 20 / 20 | 7.585 / 14.971 | 6.313 / 6.482 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 20 / 20 | 1.288 / 8.786 | 0.083 / 0.093 | 16 / 16 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 2.371 / 2.371 | 1.189 / 1.189 | 0 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 1 / 1 | 15.04 / 15.04 | 6.41 / 6.41 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 1 / 1 | 8.791 / 8.791 | 0.08 / 0.08 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 35.932 / 35.932 | 34.685 / 34.685 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 182.178 / 182.178 | 173.564 / 173.564 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 8.457 / 8.457 | 7.324 / 7.324 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 36.198 / 36.198 | 34.945 / 34.945 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 175.079 / 175.079 | 173.902 / 173.902 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 219 / 145 / 21 | 23.995 | 35 / 323.22 / 5975 | 0 / — / — | 41.68 | 1300.266 / 1288.059 | 25.653 / 21.3 | 0 / 6236.9 / 43.6 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.44 | 1334.035 / 1330.895 | 28.094 / 22.133 | 0 / 16.8 / 23.4 |
| 25 Mbps cached | 182 / 108 / 105 | 0 | 35 / 323.22 / 6120.5 | 0 / — / — | 26.67 | 1922.863 / 1501.414 | 22.001 / 16.431 | 0 / 1122.1 / 41.3 |
| 25 Mbps cache-prime cold | 219 / 145 / 21 | 23.991 | 35 / 323.22 / 6147.9 | 0 / — / — | 54.32 | 1310.504 / 1301.543 | 27.513 / 16.682 | 0 / 6332.6 / 42.3 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 27.3 | 1337.105 / 1333.082 | 30.953 / 19.921 | 0 / 16.4 / 21.3 |
| 5 Mbps normal | 219 / 145 / 27 | 21.735 | 35 / 323.22 / 5958.9 | 0 / — / — | 91.03 | 1280.922 / 1280.922 | 21.662 / 14.851 | 0 / 34611.4 / 44.5 |
| 1 Mbps normal | 219 / 145 / 24 | 21.735 | 35 / 323.22 / 6062.3 | 0 / — / — | 327.63 | 1296.129 / 1270.246 | 20.291 / 15.348 | 0 / 173495 / 43.4 |
| 25 Mbps held index | 189 / 115 / 0 | 21.735 | 35 / 323.22 / 6212.2 | 0 / — / — | 43.02 | 1262.727 / 1256.895 | 25.785 / 15.816 | 81.4 / 7134 / 42.8 |
| 5 Mbps held index | 189 / 115 / 0 | 21.735 | 35 / 323.22 / 5823.8 | 0 / — / — | 89.27 | 1240.473 / 1236.504 | 21.077 / 15.058 | 113 / 34760.7 / 44 |
| 1 Mbps held index | 189 / 115 / 0 | 21.735 | 35 / 323.22 / 5713.1 | 0 / — / — | 312.15 | 1255.418 / 1234.816 | 20.47 / 14.876 | 192.1 / 173638.9 / 44.8 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 2816/2816, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 34 / 34. Missing/overlapping frames 1152/1280, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 34. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 34 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.

Every cold reference attempt recorded 35 decodes totaling 338,920,456 allocated bytes and zero offline rendering. Every warm had 34/34 decoded sample memory hits, zero decodes and zero renders. A selected-asset summary from actual network receipts retains separate page-level and station-specific transfers. Cold median 64 selected rows across 34 URLs, 21 HTTP cache rows, 12,367,558 completed transfer bytes and six unfinished rows; warm no selected network rows. The fresh media-cache replay had 27 observed rows across 24 selected URLs, 25 cache-hit rows and zero selected transfer, while 34 requested sample URLs were decoded. The five narrow connection screens all produced real onset, with held-index 25/5/1 at 8.457/36.198/175.079 s and normal 5/1 at 35.932/182.178 s. Unprepared screens confirm actual held Play release. All attempts were strictly complete for their short observed post-onset interval, even though retained whole-capture coordinate flags include an unmatched 128-frame warm overlap.

The reference startup distribution was bimodal. Cold attempts 5, 10 and 14 had first signal 14.971/14.921/15.348 s, readiness 6.243/6.295/6.617 s; warm attempts 2, 14, 17 and 19 had first signal 8.798/8.786/8.678/8.677 s after readiness 85.1/82.8/89.0/82.3 ms with complete sample memory hits. Typical post-readiness time was about 1.2 s, while those candidates were about 8.6–8.8 s. The distinct five-pair bounded raw comparison `420hz-gamma-waves-for-big-brain-variable-repeat` ran immediately afterward within the same host clock period, not merged into the reference percentiles. All ten observed onsets completed. Pair 3 reproduced the longer cold/warm threshold: 14.806/8.975 s, readiness 6.183/0.085 s. In the complete windows from readiness until 102ms before first threshold, the repeat pair's cold had 84 windows with 10 exact-zero windows, max peak 8.4411353e-05 and RMS 9.6184743e-06. Warm had 86 windows with 10 exact-zero windows, max peak 9.4196956e-05 and RMS 9.1742901e-06. These measured pre-threshold waveform portions include nonzero low-level PCM and initial zero windows rather than a full exact-zero post-ready interval. The source's delayed first source attacks, wave fade and slow crossfades remain plausible factors; detailed causal attribution requires controlled evidence. Raw cold and warm receipts use one context file per pair, with the original snapshot byte counts retained, and both clip indexes were generated before removing the duplicate verified raw source. The shared final pair 3 raw SHA-256 `20734245a0750cd82ea33485fbb9c1b478a58b88eef03d680a254e530824e046` and original-gain clips remain archived. Listening and classification remain pending.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 13.882 | 17.492–17.541 | 8.639 | 59820 / 136906 / 147336 | — / 525570 / — | — |
| warm-replay | 1 / 1 / 0 | 3.837 | 8.799–8.841 | 8.647 | 152317 / 157708 / 149922 | — / 531920 / — | — |
| downloaded-cold | 1 / 1 / 0 | 2.874 | 5.865–5.911 | 8.701 | 153405 / 156767 / 135667 | 102464 / 481328 / 490641 | 9975400 |
| downloaded-warm | 1 / 1 / 0 | 2.868 | 5.868–5.911 | 8.652 | 124276 / 131606 / 128290 | 513354 / 919569 / 922021 | 9975400 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 56 / 0, — / 76 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 44 / 0, — / 96 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

The default fixture actually measured MemTotal 2,531,840 KiB with launch RAM 2560 MiB. Guarded admission 13:20:55 UTC with 16,253,484 KiB available on the host. The verified saved Opus pack for both airplane-mode attempts was 9,975,400 bytes (revision `3b57233955670b1dd5d943e2aa6fd5cef8f7e5067a28ad99f93f0be17be566a7`), with airplane 1/Wi-Fi 0/mobile data 0. All four attempted conditions produced observed candidate output and UI Stop. The aggregate startup distribution intentionally omits complete onset values because initial attachment was late, even where candidates exist. Connected condition preparation remained at configured 25 Mbps/40 ms. Three recorded Chromium renderer crash lines and process deaths followed the corresponding `STOPPED` transitions by 6, 24 and 8 ms (fresh cold, warm prime, warm replay), with no explicit isolated renderer LMK in the scoped log. They do not establish an active playback dropout. Both warm conditions recreated the WebView and cannot establish same-context warm reuse. Stored evidence includes all six prime/actual compressed WAV originals with SHA readback, 12 original-gain clips, and the exact profile/guest/resource/candidate metadata. Their listener scope remains open; for example the downloaded cold representative clip `420hz-gamma-waves-for-big-brain-native-downloaded-cold/attempt-1-listening/context-0-002-representative-unflagged.wav` has original PCM peak 0.00036621 (very low level), so a gain-adjusted diagnostic or physical playback would be needed for reliable artifact listening. The fixture stopped and persistent config hash matched before and after at 13:25:09 UTC. This station's web and synthetic native engineering observations are available; quality, physical-device and complete onset/continuity certification remain open.

### Beneath Waves — short web comparisons (`generative-fm-beneath-waves`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`beneath-waves-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 15 / 20 | 4.968 / 5.374 | 3.645 / 3.997 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 19 / 20 | 3.444 / 3.546 | 2.055 / 2.177 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 3.871 / 3.871 | 2.501 / 2.501 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 1 / 1 | 5 / 5 | 3.565 / 3.565 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 1 / 1 | 3.558 / 3.558 | 2.2 / 2.2 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 13.773 / 13.773 | 12.404 / 12.404 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 54.962 / 54.962 | 53.604 / 53.604 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 4.707 / 4.707 | 3.39 / 3.39 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 0 / 1 | 13.11 / 13.11 | 11.794 / 11.794 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 54.753 / 54.753 | 53.425 / 53.425 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 191 / 116 / 15 | 14.103 | 15 / 42.222 / 874.8 | 13 / 48.537 / 1605.2 | 37.45 | 1407.668 / 1361.691 | 21.94 / 18.938 | 0 / 3567.3 / 18.4 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 12 / 48.537 / 1556.6 | 17.1 | 1817.09 / 1390.656 | 28.689 / 22.268 | 0 / 2033.8 / 10.2 |
| 25 Mbps cached | 174 / 99 / 97 | 0 | 15 / 42.222 / 902.1 | 13 / 48.537 / 1729.3 | 36.27 | 1839.855 / 1551.184 | 22.489 / 22.384 | 0 / 2458 / 17.8 |
| 25 Mbps cache-prime cold | 194 / 119 / 21 | 13.996 | 15 / 42.222 / 885 | 13 / 48.537 / 1628.9 | 38.28 | 1396.09 / 1355.348 | 22.086 / 20.845 | 0 / 3519.1 / 19.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 12 / 48.537 / 1727.7 | 18.53 | 1811.914 / 1804.426 | 27.745 / 27.745 | 0 / 2176 / 11 |
| 5 Mbps normal | 191 / 116 / 17 | 14.071 | 15 / 42.222 / 840.7 | 13 / 48.537 / 1822 | 59.06 | 1361.75 / 1361.75 | 20.927 / 16.56 | 0 / 12349.4 / 26.3 |
| 1 Mbps normal | 155 / 81 / 15 | 7.749 | 15 / 42.222 / 742.9 | 13 / 48.537 / 1519.4 | 126.58 | 1285.227 / 1263.855 | 19.387 / 15.784 | 0 / 53557.7 / 19.3 |
| 25 Mbps held index | 171 / 96 / 0 | 14.071 | 15 / 42.222 / 853.6 | 13 / 48.537 / 1689.7 | 35.74 | 1365.242 / 1325.371 | 23.786 / 17.99 | 70.4 / 3277.1 / 17.9 |
| 5 Mbps held index | 171 / 96 / 0 | 13.433 | 15 / 42.222 / 860.2 | 13 / 48.537 / 1799.1 | 50.81 | 1319.395 / 1294.77 | 22.028 / 20.128 | 89.6 / 11658.3 / 19.2 |
| 1 Mbps held index | 131 / 56 / 0 | 6.711 | 15 / 42.222 / 831.5 | 13 / 48.537 / 1602.4 | 119.89 | 1283.391 / 1281.051 | 21.796 / 16.183 | 199.6 / 53176.4 / 18.5 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 2176/2176, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 14 / 14. Missing/overlapping frames 5376/5376, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 14 / 14. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 14 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.

Every cold reference decoded 15 buffers (44,272,488 bytes) and rendered 13 offline contexts allocating 50,894,724 bytes; every warm had 14/14 memory hits and no new decodes, but rendered 12 contexts allocating 50,894,720 bytes. Summed render duration medians 1.616/1.559 s (cold/warm) substantiate preparation work recurring on warm playback despite source reuse. The reference cold selected median 34 rows, 14 unique URLs, 15 cache-hit rows, 1,994,453 completed transfer bytes and four unfinished rows. Warm selected network rows zero. Fresh media cache selected 17 rows/14 URLs/16 cache-hit rows and zero selected transfer, yet the station still performed decoding and rendering. Held 25/5/1 startup thresholds 4.707/13.110/54.753 s and normal 5/1 thresholds 13.773/54.962 s; held 5 Mbps retained an incomplete capture with actual signal. All reference outcomes detected signal; no browser or probe errors. The startup misses were consistently beyond the targets, without problematic onset variation requiring additional bounded timing repeat. The recurring warm fallback and fixed render allocation are supported comparative findings.

The scratch wrapper was edited while its original process was still running, which caused a shell EOF after all original reference, cache and held-index receipts had completed and before normal 5/1 launch. Its updated syntax was independently checked and only the unstarted normal 5/1 conditions were executed in new directories under the same exclusive lock, with explicit restored profile and original receipts preserved. No harness/application changes or repeated original attempt. #284 Stream of Consciousness heavy preparation started 14:37:11 UTC, actual nonzero output established by 14:38:57; the overlap and host admission observations are recorded in the reference's workload note. The cause/effect of overlap was not isolated.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 8.243 | 12.414–12.463 | 8.729 | 62279 / 134581 / 147182 | — / 625908 / — | — |
| warm-replay | 1 / 1 / 0 | 3.426 | 7.369–7.418 | 8.627 | 151839 / 157614 / 151882 | — / 636203 / — | — |
| downloaded-cold | 1 / 1 / 0 | 3.256 | 7.524–7.569 | 8.658 | 156217 / 159184 / 136722 | 89463 / 584846 / 596838 | 1952760 |
| downloaded-warm | 1 / 1 / 0 | 3.062 | 7.006–7.051 | 8.637 | 137157 / 143778 / 142022 | 597702 / 628505 / 619074 | 1952760 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 116 / 0, — / 96 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, — / 88 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Beneath Waves actual MemTotal 2,531,836 KiB and launch RAM 2560 MiB. Admission at 14:46:19 UTC after Stream output stabilized, host prelaunch MemAvailable 15,067,472 KiB. Both saved attempts verified 1,952,760-byte package revision `da9869140008d7b6056919de41971a4a6a32be0fd57b1bd6efce0d2fe0d62359`, airplane 1/Wi-Fi 0/mobile data 0. All four trials observed candidate PCM with incomplete initial and packet coverage. Both connected and downloaded warm sessions recreated the WebView. Recorded renderer crashes occurred 10/38/3 ms after STOP (fresh/prime/replay), not before observed Stop. No captured explicit isolated-renderer LMK event. Six actual/primer native PCM originals were losslessly compressed after checksum readback, with 11 indexed original-gain clips. The representative downloaded cold clip `beneath-waves-native-downloaded-cold/attempt-1-listening/context-0-002-representative-unflagged.wav` has original PCM peak 0.00039673; gain-adjusted diagnostic or physical route may be needed for useful audible artifact testing. The fixture stopped with config SHA unchanged and verified against the restored file at 14:50:31 UTC, host14.94 GiB available. All web and native engineering paths are measured, with strict onset/continuity and listener/physical acceptance still open.

### Last Transit — short web comparisons (`generative-fm-last-transit`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`last-transit-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 18 / 20 | 2.159 / 2.475 | 2.005 / 2.315 | 1 / 20 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 15 / 20 | 1.392 / 1.456 | 1.23 / 1.298 | 20 / 20 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 1.659 / 1.659 | 1.497 / 1.497 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 1 / 1 | 1.994 / 1.994 | 1.835 / 1.835 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 0 / 1 | 1.341 / 1.341 | 1.182 / 1.182 | 1 / 1 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 7.018 / 7.018 | 6.855 / 6.855 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 31.761 / 31.761 | 31.635 / 31.635 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 2.218 / 2.218 | 2.058 / 2.058 | 0 / 1 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 2.753 / 2.753 | 2.587 / 2.587 | 0 / 1 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 27.53 / 27.53 | 27.368 / 27.368 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 161 / 86 / 0 | 12.966 | 2 / 12.974 / 162.9 | 4 / 16.345 / 916.8 | 31.02 | 977.816 / 934.867 | 21.774 / 19.854 | 0 / 1954.1 / 12.8 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 3 / 16.345 / 918.3 | 13.32 | 999.246 / 952.219 | 21.848 / 19.417 | 0 / 1210.4 / 8.2 |
| 25 Mbps cached | 159 / 84 / 83 | 0 | 2 / 12.974 / 171.5 | 4 / 16.345 / 954 | 30.41 | 1235.516 / 1120.184 | 21.345 / 19.551 | 0 / 1450.2 / 13 |
| 25 Mbps cache-prime cold | 161 / 86 / 0 | 12.954 | 2 / 12.974 / 155.8 | 4 / 16.345 / 919.3 | 29.49 | 967.551 / 890.555 | 22.173 / 15.486 | 0 / 1799 / 12 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 3 / 16.345 / 887.1 | 14.16 | 957.766 / 942.52 | 21.792 / 20.543 | 0 / 1161.9 / 8.2 |
| 5 Mbps normal | 158 / 83 / 2 | 11.269 | 2 / 12.974 / 167.4 | 4 / 16.345 / 924.8 | 46.76 | 943.012 / 907.547 | 21.31 / 20.008 | 0 / 6817.9 / 11.9 |
| 1 Mbps normal | 118 / 43 / 2 | 4.376 | 2 / 12.974 / 158 | 4 / 16.345 / 888.1 | 88.78 | 883.316 / 861.395 | 19.473 / 14.405 | 0 / 31566.1 / 12.9 |
| 25 Mbps held index | 158 / 83 / 0 | 12.586 | 2 / 12.974 / 200.7 | 4 / 16.345 / 1163.1 | 29.06 | 938.535 / 904.246 | 23.018 / 20.663 | 91.6 / 1927 / 13.8 |
| 5 Mbps held index | 124 / 49 / 0 | 6.265 | 2 / 12.974 / 190.4 | 4 / 16.345 / 997.8 | 31.98 | 904.25 / 829.449 | 22.559 / 18.463 | 122.1 / 2427.4 / 11.9 |
| 1 Mbps held index | 109 / 34 / 0 | 3.929 | 2 / 12.974 / 151 | 4 / 16.345 / 888.7 | 72.54 | 870.891 / 802.031 | 21.398 / 16.929 | 140.7 / 27187.1 / 13.1 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 1536/1536, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 1 / 1. Missing/overlapping frames 2432/2432, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.4 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 1 / 1. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 1 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.

#### Controlled paired reference and separate exclusive comparator

The Last Transit primary 20+20 matrix was explicitly approved as a controlled paired light web pilot with #277 Drones. The shared reference lock admitted only these two named stations and excluded all emulator/exclusive campaigns. All sustained holds had closed and #284 confirmed final indexing/compression/NAS readback complete at ~15:10:45 UTC. Pilot ID `20261221T151105Z`, prelaunch dual live guard >=14 GiB; actual paired admission #282 15,649,896 KiB and #277 15,612,124 KiB. Last Transit reference wall 484.701 s entirely overlapped Drones reference. The cache overlapped Drones reference/cache for 40.704/40.767 s; held 25/5/1 overlapped peers for 14.826/16.174/48.451 out of 14.826/16.174/48.561 s; normal 5/1 for 24.655/57.955 out of 24.712/57.955 s. Exact per-campaign intersections, events and host telemetry retained at `last-transit-shared-pilot-20261221T151105Z/paired-overlap-analysis.json` and accompanying source records. Our 69 host samples gave min/max available 13,805,616/16,219,172 KiB (paired admission guard passed; under-load dip retained), median 15,337,332 KiB, swapFree minimum zero; aggregate host CPU busy p50/max 22.612/26.882%. Last Transit wrapper exit 0 at 15:22:46.557 UTC, Drones wrapper exit 0 at 15:25:00.193. No native or other short station campaign overlapped. Per-campaign profile preserves actual workload rather than claiming isolated reference.

All paired 20+20 actual onset observations were retained. Each cold had two decodes allocating 13,603,816 bytes, four offline renders 17,138,860 bytes; every warm used 1/1 memory sample URLs and no new decode but three offline renders 17,138,856 bytes. Summed render median cold/warm 0.921/0.920 s. Selected media cold median 4 rows/1 URL, zero HTTP cache-hit rows, 823,941 completed transfer bytes and two unfinished rows; warm zero selected network rows. Media-cached observed two selected HTTP cache rows/one unique URL with zero selected transfer but renewed decode/render work. Held 25/5/1 screens 2.218/2.753/27.530 s, normal 5/1 screens 7.018/31.761 s; all produced onset. Only one paired cold met 2s, all 20 met 3s, all warm missed 1s. The cache-prime warm retained incomplete short coverage.

The paired cold timing approached the point target and all warm starts slightly missed their target, so a separate exclusive five-pair raw comparison `last-transit-exclusive-repeat` immediately followed both shared wrapper exits and free-lock readback at 15:25:07 UTC. No other measured browser or emulator campaign ran. All ten attempts produced signal with complete requested short capture; cold p50/p95 2.135/2.182 s (2/5 within 2s, 5/5 within 3s), warm 1.237/1.280 s (0/5 within 1s, 5/5 within 3s). Readiness p95 2.019/1.120 s. Decode/render counts and bytes matched paired attempts exactly; median summed render times 0.821/0.779 s. The exclusive five-pair sample was modestly lower than the paired 20+20 timing, but comparison sample sizes and independently generated musical states differ. Preserve both independent distributions and observed host workloads. This is a bounded coexistence check, not an isolated 20+20 replacement or a causal attribution of timing differences.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 3.402 | 3.803–3.848 | 8.726 | 65962 / 136067 / 150308 | — / 200702 / — | — |
| warm-replay | 1 / 1 / 0 | 1.758 | 2.258–2.317 | 8.696 | 167848 / 167848 / 165420 | — / 201203 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.605 | 2.063–2.11 | 8.698 | 145422 / 147977 / 148369 | 83545 / 207235 / 207855 | 423399 |
| downloaded-warm | 1 / 1 / 0 | 1.589 | 2.049–2.118 | 8.687 | 148103 / 148471 / 148593 | 206936 / 243904 / 242837 | 423399 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / 0, — / 32 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 52 / 0, — / 20 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 80 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 7, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 36 / 0, 0 / 68 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Last Transit actual MemTotal 2,531,836 KiB and launch RAM 2560 MiB. Guarded admission recorded 15,430,308 KiB host available at 15:29 UTC; no concurrent browser or emulator measurement. Both saved trials verified the 423,399-byte pack revision `4dc07c4b5c18214720d4409c27ab458aebab706c249fb6681f32420e4a47bc6b`, airplane 1/Wi-Fi 0/mobile data 0. All four trials captured candidate PCM; fresh had no packet gaps but the initial attachment still missed coverage. Both warm sessions recreated the service WebView. Recorded renderer crash lines were 9/8/8 ms after foreground service STOP (fresh/prime/replay); no captured explicit isolated-renderer LMK event or crash during the requested active observation. Six raw native streams including primers were independently compressed and checksum read back with 12 original-gain indexed excerpts. The downloaded-cold representative `last-transit-native-downloaded-cold/attempt-1-listening/context-0-002-representative-unflagged.wav` has original PCM peak 0.00064087; native route listening is pending. The exact synthetic fixture exited, both locks were independently free, and restored persistent configuration hash verified unchanged at 15:33:26 UTC. All short web and native engineering paths are measured, with strict onset and continuity, owner artifact review and physical acceptance open.

### Meditation — short web comparisons (`generative-fm-meditation`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`meditation-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 17 / 20 | 3.264 / 3.652 | 2.124 / 2.512 | 0 / 1 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 14 / 20 | 1.156 / 1.16 | 0.082 / 0.086 | 20 / 20 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 1.613 / 1.613 | 0.483 / 0.483 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 0 / 1 | 3.234 / 3.234 | 2.098 / 2.098 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 1 / 1 | 1.167 / 1.167 | 0.095 / 0.095 | 1 / 1 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 11.562 / 11.562 | 10.423 / 10.423 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 53.042 / 53.042 | 51.903 / 51.903 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 3.346 / 3.346 | 2.205 / 2.205 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 0 / 1 | 12.114 / 12.114 | 10.976 / 10.976 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 54.259 / 54.259 | 53.127 / 53.127 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 251 / 176 / 30 | 15.205 | 62 / 95.029 / 2337.7 | 0 / — / — | 32.7 | 1008.477 / 973.031 | 21.061 / 17.586 | 0 / 2092.3 / 7.5 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.74 | 994.914 / 972.285 | 21.636 / 19.108 | 0 / 3.1 / 3.5 |
| 25 Mbps cached | 184 / 109 / 106 | 0 | 62 / 95.029 / 2692.2 | 0 / — / — | 29.28 | 1351.59 / 1179.043 | 20.598 / 18.975 | 0 / 441.5 / 14.2 |
| 25 Mbps cache-prime cold | 248 / 173 / 27 | 15.237 | 62 / 95.029 / 2059.3 | 0 / — / — | 33.75 | 1011.461 / 995.902 | 20.723 / 16.891 | 0 / 2066.8 / 6.4 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.78 | 1003.359 / 984.863 | 21.841 / 16.764 | 0 / 6.2 / 7.2 |
| 5 Mbps normal | 242 / 167 / 27 | 13.198 | 62 / 95.029 / 1961 | 0 / — / — | 50.86 | 955.887 / 955.887 | 22.118 / 18.281 | 0 / 10391.8 / 6.4 |
| 1 Mbps normal | 205 / 130 / 26 | 7.05 | 62 / 95.029 / 2076.4 | 0 / — / — | 124.2 | 906.258 / 898.93 | 18.447 / 13.445 | 0 / 51869.8 / 7.6 |
| 25 Mbps held index | 218 / 143 / 0 | 15.26 | 62 / 95.029 / 2441.7 | 0 / — / — | 32.35 | 970.211 / 923.699 | 20.894 / 16.481 | 90 / 2082.8 / 7.5 |
| 5 Mbps held index | 205 / 130 / 0 | 12.502 | 62 / 95.029 / 2415.1 | 0 / — / — | 44.24 | 946.152 / 946.152 | 21.46 / 19.238 | 75.2 / 10867.8 / 7.2 |
| 1 Mbps held index | 175 / 100 / 0 | 6.925 | 62 / 95.029 / 1741.2 | 0 / — / — | 120.78 | 900.586 / 883.004 | 20.615 / 14.063 | 216.3 / 52876.6 / 7.3 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 1152/1152, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 61 / 61. Missing/overlapping frames 3200/3072, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 61 / 61. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 61 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.

Meditation and Impact (#283) participated in the approved light web-only shared-lock pilot `20261221T161500Z`. Both live admission guards passed: 15,770,932 and 15,767,368 KiB at 16:15:00.707 and 16:15:00.999 UTC. The complete paired telemetry and intersections are in `meditation-shared-pilot-20261221T161500Z/paired-overlap-analysis.json`. Of the 504.057 s Meditation reference, 503.604 s overlapped Impact reference. Host 78 samples showed minimum/median/maximum available 13,677,924/14,266,188/15,735,796 KiB (under-load headroom dip retained), minimum swapFree 45,224 KiB, and aggregate CPU busy p50/max 21.614/29.800 percent. Both wrappers exited 0, Meditation 16:27:54.654 and Impact 16:28:26.117 UTC. Exact UTC event-time adjustments and overlap intervals are retained; no third measured browser or emulator ran.

All paired 20+20 actual threshold observations succeeded, while nine short captures were incomplete. Every cold decoded 62 buffers totaling 99,644,616 allocated bytes and 3,203,640 encoded bytes, with zero offline render, summed decode median 2.338 s. Every warm reused 61/61 memory sample URLs with zero decode/render. Selected cold median was 95.5 request rows/61 unique URLs, 31 cache-hit rows, 3,174,975.5 completed transfer bytes and six unfinished rows; warm had no selected network rows. Media-cached selected 27 rows/24 unique URLs, 25 cache hits with zero selected transfer; all 61 sample URLs still decoded. Held 25/5/1 screens 3.346/12.114/54.259 s, normal 5/1 screens 11.562/53.042 s. Cached point 1.613 s. Only one paired cold met 3 s, zero met 2 s, all warm missed 1 s. A separate five-pair exclusive raw comparator addresses the near-goal timing under a different measured host workload.

The exclusive five-pair raw comparison `meditation-exclusive-repeat` ran after both wrappers exited and the paired evidence archives closed. No other measured browser or emulator ran. All ten attempts produced signal and met complete requested short coverage. Cold p50/p95 3.341/3.392 s (0/5 within 2 s, 1/5 within 3 s), warm 1.155/1.158 s (0/5 within 1 s). Readiness p95 2.253/0.077 s. Decode/render counts and bytes matched all paired runs, cold summed decode median 2.380 s. Warm 61/61 URL-memory hits, zero decode/render. The exclusive timings remain near the paired observations and both distributions miss their target under measured conditions. Different sample sizes and stochastic compositions remain explicit. Ten raw indexes preserve independent captured short evidence and both distributions remain available.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 18.862 | 20.34–20.4 | 8.666 | 68211 / 136359 / 153518 | — / 232727 / — | — |
| warm-replay | 1 / 1 / 0 | 3.884 | 5.232–5.276 | 8.792 | 158797 / 159207 / 158600 | — / 238592 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.157 | 2.598–2.648 | 8.682 | 145576 / 147955 / 148587 | 89034 / 246500 / 247733 | 3203592 |
| downloaded-warm | 1 / 1 / 0 | 1.153 | 2.527–2.597 | 8.658 | 148797 / 149013 / 149117 | 235102 / 253549 / 252383 | 3203592 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 20 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 48 / 0, — / 56 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Meditation actual MemTotal 2,531,828 KiB and launch RAM 2560 MiB. Host prelaunch available 17,071,992 KiB at 16:32 UTC, no other measured browser or emulator campaign. Both saved conditions verified the 3,203,592-byte pack revision `7aaa3844cefafe82db3129c885ba2793dacb6f9c58612d06efbc458a2c89a3bf`, airplane 1/Wi-Fi 0/mobile data 0. All four paths observed candidate PCM with incomplete initial attachment; fresh had zero packet timing gaps, the other paths retained gaps and both warm conditions recreated the WebView. Three renderer crash lines occurred 11/10/6 ms after foreground service STOP (fresh/prime/replay), with no captured explicit active renderer LMK or crash line. Six raw native streams including primers independently compressed and read back with 18 original-gain excerpts. The saved cold representative `meditation-native-downloaded-cold/attempt-1-listening/context-0-003-representative-unflagged.wav` peak is 0.00073242; physical route or adjusted diagnostic listening remains open. Exact fixture stopped, both locks independently released and persistent configuration checksum verified unchanged 16:36:09 UTC. All short web/native engineering paths measured, with startup and continuity coverage limits, owner listening and physical acceptance open.

### Zed — short web comparisons (`generative-fm-zed`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`zed-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 20 / 20 | 4.521 / 5.37 | 4.069 / 5.15 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 11 / 20 | 0.399 / 0.861 | 0.08 / 0.096 | 20 / 20 / 19 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 1.426 / 1.426 | 0.795 / 0.795 | 1 / 1 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 1 / 1 | 3.94 / 3.94 | 3.52 / 3.52 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 0 / 1 | 0.259 / 0.259 | 0.076 / 0.076 | 1 / 1 / 1 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 26.83 / 26.83 | 26.337 / 26.337 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 134.787 / 134.787 | 134.48 / 134.48 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 1 / 1 | 5.553 / 5.553 | 4.865 / 4.865 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 26.793 / 26.793 | 26.422 / 26.422 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 135.681 / 135.681 | 134.691 / 134.691 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 201 / 126 / 16 | 20.766 | 20 / 215.237 / 4074.8 | 0 / — / — | 38.54 | 1142.57 / 1109.504 | 21.228 / 18.917 | 0 / 4020.2 / 22 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 11.99 | 1133.539 / 1124.402 | 22.261 / 19.041 | 0 / 4.8 / 11.4 |
| 25 Mbps cached | 172 / 97 / 94 | 0 | 20 / 215.237 / 4719.9 | 0 / — / — | 32.69 | 1377.742 / 1305.207 | 21.745 / 17.258 | 0 / 748.7 / 21.7 |
| 25 Mbps cache-prime cold | 201 / 126 / 16 | 20.757 | 20 / 215.237 / 3976.3 | 0 / — / — | 37.8 | 1164.566 / 1127.516 | 21.237 / 19.444 | 0 / 3470.3 / 22.9 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 10.81 | 1135.883 / 1127.848 | 22.029 / 21.655 | 0 / 6.9 / 11.7 |
| 5 Mbps normal | 201 / 126 / 22 | 19.309 | 20 / 215.237 / 4021.8 | 0 / — / — | 81.64 | 1144.023 / 1133.945 | 20.526 / 14.814 | 0 / 26289.7 / 23 |
| 1 Mbps normal | 195 / 120 / 22 | 17.247 | 20 / 215.237 / 3210.7 | 0 / — / — | 256.94 | 1075.977 / 1074.012 | 18.011 / 13.58 | 0 / 134435.7 / 19.6 |
| 25 Mbps held index | 176 / 101 / 0 | 19.309 | 20 / 215.237 / 4227.5 | 0 / — / — | 38.04 | 1070.414 / 1047.73 | 21.061 / 15.425 | 102.5 / 4697.8 / 34.8 |
| 5 Mbps held index | 176 / 101 / 0 | 19.309 | 20 / 215.237 / 3867.7 | 0 / — / — | 69.96 | 1073.594 / 1055.453 | 20.807 / 16.34 | 82.3 / 26285.8 / 23.1 |
| 1 Mbps held index | 170 / 95 / 0 | 17.247 | 20 / 215.237 / 3928.1 | 0 / — / — | 245.69 | 1047.77 / 1047.77 | 21.718 / 13.185 | 150.3 / 134489.4 / 22.6 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 512/512, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 19. Missing/overlapping frames 3200/3200, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 19. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 19 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.

Zed and Neuroplasticity (#283) participated in approved light web-only shared-lock pilot `20261221T173115Z`. Both live admission checks passed with 15,794,484/15,797,340 KiB at 17:31:39.702/.122 UTC. Prior Impact bounded fixture diagnostics and archive processing ended before admission. Complete telemetry and actual workload intersections are in `zed-shared-pilot-20261221T173115Z/paired-overlap-analysis.json`. Of 519.603 s Zed reference elapsed, 519.170 s overlapped Neuroplasticity reference. Host 99 samples showed available minimum/median/maximum 12,003,276/13,531,236/16,351,408 KiB, minimum swapFree zero, and host aggregate CPU busy p50/max 21.644/34.076 percent. The headroom dips after admission are retained. Both wrappers exited 0 at Zed 17:48:03.298, Neuroplasticity 17:46:09.809 UTC. No other measured browser or emulator ran; exact subsecond UTC adjustments and campaign intersection intervals are retained.

All 40 actual threshold observations succeeded, 20/20 cold and 11/20 warm complete short captures. Cold range 3.835–5.801 s and warm 0.237–1.003 s, 19/20 warm at or under 1 s, all cold exceeded 3 s. Every cold decoded 20 buffers allocating 225,692,312 bytes and encoded 7,463,277 bytes, median summed decode 4.075 s, zero offline renders. Every warm reused 19/19 sample URLs with no new decode/render. Selected cold median 44 rows/19 URLs, 16 cache-hit rows, 9,006,874.5 completed transfer bytes and six unfinished rows. Warm no selected network rows. Media-cached selected 15 rows/9 URLs, 13 cache-hit rows, zero selected transfer, all 19 sample URLs decoded. Held 25/5/1 screens 5.553/26.793/135.681 s and normal 5/1 screens 26.830/134.787 s. Published prepared pad/noise group path avoided offline renders in all observed starts. Cache point 1.426 s. The warm point target had one slight miss and cold varied over ~2 seconds, warranting the separately scheduled exclusive five-pair raw comparator.

The separate five-pair exclusive comparison `zed-exclusive-repeat` ran after both wrappers exited and archives/telemetry readback were quiet. No other measured browser or emulator ran. All ten threshold observations completed requested short capture, cold p50/p95 4.401/4.511 s (0/5 at or under 3 s) and warm 0.507/0.831 s (5/5 at or under 1 s). Readiness p95 4.131/0.077 s. Cold decoded the same 20 buffers totaling 225,692,312 allocated bytes, with summed median decode 3.092 s versus paired 4.075 s. Every warm reused 19/19 memory sample URLs, no new decode or render, and all cold had zero renders. Both independent distributions show a cold target miss; warm had 19/20 paired and all five exclusive at or under 1 s. The bounded exclusive results give a narrower cold timing range but cannot attribute the difference to concurrency given sample-size, stochastic attack and host variations. Ten original-gain raw indexes and independent distribution receipts are preserved.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 9.618 | 10.187–10.268 | 8.926 | 69599 / 137632 / 141417 | — / 364264 / — | — |
| warm-replay | 1 / 1 / 0 | 3.231 | 4.207–4.249 | 8.709 | 145153 / 148933 / 149288 | — / 389197 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.931 | 2.51–2.564 | 8.649 | 144228 / 147872 / 148221 | 96049 / 371256 / 371913 | 7463229 |
| downloaded-warm | 1 / 1 / 0 | 1.934 | 2.802–2.845 | 8.676 | 147544 / 147647 / 126611 | 371311 / 597629 / 596687 | 7463229 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / 0, — / 44 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 52 / 0, — / 88 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 1, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Zed actual MemTotal 2,531,836 KiB and launch RAM 2560 MiB. Host prelaunch available 15,992,392 KiB at 17:51 UTC; no other measured browser or emulator campaign. Both saved routes verified 7,463,229-byte package revision `9d5392f92769f7af7c93f3a5ef277fba69587d37a10acf5c20546b4311502450`, airplane 1/Wi-Fi 0/mobile data 0. Connected fresh recorded Wi-Fi state `2` at setup snapshot (with actual connected playback observation), warm Wi-Fi 1. All four paths observed candidate digital onset, with initial coverage missing in all and packet-gap coordinates in warm/saved trials. Both warm paths recreated the WebView. Three renderer crash lines occurred 7/36/3 ms after foreground service STOP (fresh/prime/replay); no captured explicit active renderer LMK or crash line. Six native actual/primer originals losslessly compressed and checksum reverified, 12 indexed original-gain clips. The downloaded cold representative `zed-native-downloaded-cold/attempt-1-listening/context-0-002-representative-unflagged.wav` original PCM peak 0.00085449; physical route or adjusted diagnostic listening remains pending. Fixture stopped, both locks independently acquired/released and persistent configuration checksum unchanged at 17:55:39 UTC. All short web and native engineering paths measured, with strict onset/continuity, full artifact/quiet classification, native and physical listening acceptance open.

### Animalia Chordata — short web comparisons (`generative-fm-animalia-chordata`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`animalia-chordata-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 0 / 0 | — / — | 12.577 / 12.832 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 0 / 0 | — / — | 12.264 / 12.83 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 0 / 0 | — / — | 12.372 / 12.372 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 0 / 0 | — / — | 12.697 / 12.697 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 0 / 0 | — / — | 11.918 / 11.918 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 0 / 0 | — / — | 13.223 / 13.223 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 0 / 0 | — / — | 14.849 / 14.849 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 0 / 0 | — / — | 12.775 / 12.775 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 0 / 0 | — / — | 12.87 / 12.87 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 0 / 0 | — / — | 14.864 / 14.864 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 192 / 117 / 19 | 12.26 | 17 / 3.573 / 71.6 | 103 / 694.12 / 6054.8 | 92.32 | 7766.656 / 931.27 | 29.778 / 14.232 | 0 / 12546.7 / 8.6 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 102 / 694.12 / 6095.1 | 78.96 | 7725.902 / 1725.98 | 27.116 / 18.775 | 0 / 12248.1 / 5.2 |
| 25 Mbps cached | 176 / 101 / 99 | 0 | 17 / 3.573 / 72.1 | 103 / 694.12 / 5825.6 | 185.23 | 8220.906 / 1147.242 | 29.404 / 14.026 | 0 / 12340.6 / 8.4 |
| 25 Mbps cache-prime cold | 192 / 117 / 19 | 12.26 | 17 / 3.573 / 69.7 | 103 / 694.12 / 6096.3 | 188.4 | 7771.578 / 921.734 | 29.442 / 13.933 | 0 / 12659.6 / 8.5 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 102 / 694.12 / 5941.3 | 171.09 | 7725.766 / 954.496 | 27.119 / 21.706 | 0 / 11902.4 / 5.2 |
| 5 Mbps normal | 195 / 120 / 19 | 12.277 | 17 / 3.573 / 64.4 | 103 / 694.12 / 6206 | 193.08 | 7741.039 / 932.371 | 29.068 / 13.383 | 0 / 13192.5 / 8.6 |
| 1 Mbps normal | 195 / 120 / 16 | 12.277 | 17 / 3.573 / 67.1 | 103 / 694.12 / 5880.2 | 201.54 | 7705.242 / 973.629 | 26.259 / 25.331 | 0 / 14818.3 / 8.8 |
| 25 Mbps held index | 173 / 98 / 0 | 12.278 | 17 / 3.573 / 383.4 | 103 / 694.12 / 5934.6 | 176.81 | 8086.527 / 900.676 | 32.984 / 14.025 | 88.2 / 12654.9 / 9.1 |
| 5 Mbps held index | 173 / 98 / 0 | 12.277 | 17 / 3.573 / 89.7 | 103 / 694.12 / 6201.5 | 188.21 | 8067.047 / 926.527 | 32.248 / 14.667 | 79.6 / 12759.7 / 8.7 |
| 1 Mbps held index | 173 / 98 / 0 | 12.278 | 17 / 3.573 / 71.2 | 103 / 694.12 / 5841.9 | 199.7 | 7833.484 / 970.32 | 29.42 / 19.333 | 136.9 / 14695.7 / 9.2 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 3584/3584, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 16. Missing/overlapping frames 4736/4736, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 640/640, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 1.7 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 384/384, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 16. Missing/overlapping frames 384/384, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 384/384, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 256/256, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 512/512, clipping/large-change windows 0/0.

Animalia exclusive short campaign admitted December 21 19:30:34.468 UTC at 15,941,596 KiB host available after all other measured campaigns and #277 final archive closed. The reference alone used the approved bounded 30-second first-signal observation after readiness because two independent prior observations measured zero-output for 120.796 and 1,800.184 post-ready seconds. All other short screens retain the standard 90-second cutoff. All seven campaign wrappers exited 0 and the full wrapper closed 20:17:26.319 UTC. `animalia-chordata-exclusive-telemetry/` retains exact admission, timestamped boundaries, 10-second host samples and aggregate readback. Across 281 samples, available minimum/median/maximum 7,104,228/10,503,824/16,649,404 KiB, swapFree minimum zero, aggregate host CPU busy median/max 11.725/20.982 percent. No concurrent browser/emulator playback ran. The host headroom dip is measured coexistence evidence under exclusive station load; the causal source of silence remains unresolved.

All 20 cold and 20 warm starts were actually attempted and reached UI readiness and subsequent Stop, all `no-signal` with exact measured digital peak zero in their captured windows. Cold post-ready observations 30.235–30.759 s, warm 30.285–30.793 s. Every cold requested 17 decodes allocating 3,746,928 bytes (100,598 encoded) and 103 offline renders allocating 727,837,604 bytes, median summed render 6.055 s. Every warm made zero new decodes but 102 renders allocating 727,837,600 bytes, median summed render 6.095 s. Cold peak sampled aggregate browser RSS ranged 8,108,863,488–8,509,882,368 bytes, warm maximum 8,166,494,208 bytes. Cold selected median 35 request rows/16 actual unique source URLs, 19 cache-hit rows, 87,391 completed transfer bytes, three unfinished rows; warm no selected network rows. Probe reports 32 requested URLs and 16 warm memory-hit URLs per median. Media-cached had 19 selected rows/16 URLs, 18 cache-hit rows and zero selected transfer, yet still decoded/rendered and produced no threshold. All five normal/held network screens plus cache-prime and media-cached (eight further attempts) reached readiness and observed 90.707–91.145 s after readiness with exact measured peak zero. Total 48/48 attempted short paths `no-signal`, zero observed startup thresholds, zero clipped samples and no recorded browser/probe errors. Their actual capture window coordinates retained paired discontinuity flags, no strict continuous capture. Independent sustained raw zero-valued PCM readback remains separate. These bounded start results establish a reproducible failure under the recorded conditions, without extrapolating the thirty-second reference to an unlimited future session. Source offset/duration hypothesis from the sustained section remains unproven causally.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | 13.068–13.11 | 1.974 | 61308 / 134945 / — | — / 2149445 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | 6.236–6.275 | 1.066 | 148906 / 152303 / — | 85596 / 2043789 / — | 100550 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 100550 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 112 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 82, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / —, 0 / 108 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 29, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

Default fixture actual MemTotal 2,531,824 KiB and launch RAM 2560 MiB, admission host available 14,879,912 KiB at 20:18 UTC. Both saved paths verified 100,550-byte pack revision `d0d89f2f6575f7cb11689254d32089711da1956f255508708968e00a6905e9c3` and airplane 1/Wi-Fi 0/mobile data 0. All four requested paths failed before station readiness, including both warm primers (no established replay). The explicit guest lowmemorykiller records attributed isolated renderer deaths to memory/swap pressure, with matched same-PID crash lines during preparation. Fresh PID3594 killed20:19:33.645, crash20:19:33.894; connected warm prime PID6021 killed20:21:31.832, crash20:21:32.061; saved cold PID8515 killed20:23:50.385, crash20:23:50.576; saved warm prime PID10476 killed20:24:48.900, crash20:24:49.133 UTC. Guest reason low swap/thrashing or breached watermark, oom_score_adj 1. This evidence attributes the renderer exits to guest memory pressure in the measured paths.

Each of the four actual cold/priming raw system audio streams had peak 0.0001220703 (four int16 counts), absent station-ready state and all available station probes peak zero with stationId null. Candidate threshold brackets fresh13.068–13.110 s, connected prime7.685–7.715, saved cold6.236–6.275, saved prime6.218–6.256; observed post-candidate capture1.974/1.523/1.066/1.686 s. Packet coordinate gap counts82/46/29/61. These tiny system PCM events have no proven station attribution or established playable warm contexts. Four actual independent raw streams were losslessly compressed/read back with ten indexed excerpts, retained as failed-attempt evidence; owner musical artifact disposition is unavailable. Fixture fully exited and persistent configuration SHA restored unchanged at 20:25:11.803 UTC, both locks independently free at 20:25:18. The approved bounded transient 4GiB comparison covers connected cold and verified saved cold with the same watchdog and independent preserved results, to investigate guest memory pressure separately from the previously reproduced web silence.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, guest MemTotal 4,013,808 KiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 75735 / 141024 / — | — / 3587211 / — | — |
| downloaded-cold | 1 / 0 / 0 | — | 11.225–11.271 | 1.703 | 147101 / 149741 / — | 86079 / 4224784 / — | 100550 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / —, 0 / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 79, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.

The approved transient 4096 MiB comparison used actual guest MemTotal 4,013,808 KiB, admission host available 16,907,036 KiB at 20:26 UTC and the same native watchdog. Only connected and verified saved cold were requested. Saved verified unchanged 100,550-byte pack revision `d0d89f2f6575f7cb11689254d32089711da1956f255508708968e00a6905e9c3`, airplane 1/Wi-Fi 0/mobile data 0. Both paths failed before readiness with target-page closure, neither recorded a station probe signal or station ID. Connected cold recorded 511,347 PCM frames at 48 kHz, peak two int16 counts (0.0000610352), no threshold and zero packet-gap coordinates. Saved cold 600,319 frames, peak four counts (0.0001220703), candidate11.225–11.271 s with 1.703 s after candidate and 79 packet timing flags; no station attribution. Sampled WebView peak PSS 3,587,211/4,224,784 KiB, respectively.

The live event stream closed early. Supplemental guarded read-only guest logcat readback `animalia-chordata-4g-native-scoped-readback/animalia-chordata-4g-native-scoped-kill-readback.log` recovered explicit fresh isolated-renderer PID3560 lowmemorykiller event 20:27:01.941 UTC, oom_score_adj1, freed 2,170,952 KiB RSS and 2,703,360 KiB swap, reason guest swap 0 KiB/thrashing300 percent. The sampled WebView PID in the actual connected receipt matched 3560. Saved sample PID6484 and target-page closure are recorded, but the second readback raced the fixture shutdown and was canceled with no records, so saved kill causation remains unproven. Two lossless raw streams and five original-gain excerpts indexed and checksum read back. The exact fixture stopped, persistent config SHA unchanged at 20:29:44.819 and both locks independently free20:30:07 UTC. The larger transient profile did not demonstrate station playback; it also reproduced explicit guest pressure termination in connected preparation, independently of the reproducible web zero-output defect. No replay expansion or physical route acceptance was inferred.

### Lullaby — short web comparisons (`generative-fm-lullaby`)

Startup results use nearest-rank p50/p95 in seconds over available digital threshold observations. The attempted-start denominator and completed contiguous capture count remain explicit. Results including an incomplete capture preserve candidate onset with continuous playback certification remaining dependent on complete capture. The exact data and profile for each row are in the named local campaign directory.

| Campaign (`lullaby-` prefix) | Attempts / completed / onset observed | First digital threshold p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold (`reference`) | 20 / 20 / 20 | 37.472 / 38.628 | 36.385 / 37.51 | 0 / 0 / 0 | 0 |
| 25 Mbps warm (`reference`) | 20 / 19 / 20 | 31.821 / 32.02 | 30.71 / 30.926 | 0 / 0 / 0 | 0 |
| 25 Mbps cached (`cached`) | 1 / 1 / 1 | 33.334 / 33.334 | 32.233 / 32.233 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold (`cached`) | 1 / 1 / 1 | 37.343 / 37.343 | 36.232 / 36.232 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm (`cached`) | 1 / 1 / 1 | 31.77 / 31.77 | 30.683 / 30.683 | 0 / 0 / 0 | 0 |
| 5 Mbps normal (`normal-5`) | 1 / 1 / 1 | 65.216 / 65.216 | 64.143 / 64.143 | 0 / 0 / 0 | 0 |
| 1 Mbps normal (`normal-1`) | 1 / 1 / 1 | 208.589 / 208.589 | 207.494 / 207.494 | 0 / 0 / 0 | 0 |
| 25 Mbps held index (`unprepared-25`) | 1 / 0 / 1 | 39.31 / 39.31 | 38.208 / 38.208 | 0 / 0 / 0 | 0 |
| 5 Mbps held index (`unprepared-5`) | 1 / 1 / 1 | 68.474 / 68.474 | 67.363 / 67.363 | 0 / 0 / 0 | 0 |
| 1 Mbps held index (`unprepared-1`) | 1 / 1 / 1 | 211.45 / 211.45 | 210.339 / 210.339 | 0 / 0 / 0 | 0 |

Median browser measurements (MiB = bytes / 1,048,576, times in ms except CPU seconds). Requests and transfers are page-level, including opportunistic prewarm. Phase times can overlap. A dash indicates an unavailable measurement.

| Campaign | Page requests / media requests / cache hits | Media transferred MiB | Decode count / MiB / ms | Offline render count / MiB / ms | CPU s | RSS peak / retained MiB | JS heap peak / retained MiB | Preparation wait / activation / schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 219 / 144 / 21 | 21.794 | 33 / 306.305 / 4236.9 | 28 / 282.352 / 26537.4 | 114.32 | 2428.086 / 1970.465 | 20.926 / 15.518 | 0 / 36337.2 / 16.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 27 / 282.352 / 26616.8 | 87.36 | 2607.312 / 2098.969 | 18.752 / 16.594 | 0 / 30689.5 / 12 |
| 25 Mbps cached | 184 / 109 / 107 | 0 | 33 / 306.305 / 4576.3 | 28 / 282.352 / 26574.9 | 105.89 | 3641.895 / 2529.262 | 20.153 / 16.442 | 0 / 32192.2 / 16.8 |
| 25 Mbps cache-prime cold | 219 / 144 / 21 | 21.8 | 33 / 306.305 / 4272 | 28 / 282.352 / 26656.7 | 115.66 | 2430.352 / 1988.301 | 19.663 / 15.282 | 0 / 36193.4 / 16.6 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 27 / 282.352 / 26603.6 | 86.95 | 2521.391 / 2113.09 | 19.064 / 15.802 | 0 / 30662.3 / 12.4 |
| 5 Mbps normal | 219 / 144 / 27 | 21.257 | 33 / 306.305 / 4221.6 | 28 / 282.352 / 26513.1 | 163.32 | 2387.742 / 1936.242 | 19.635 / 15.034 | 0 / 64104.1 / 17.2 |
| 1 Mbps normal | 219 / 144 / 27 | 21.257 | 33 / 306.305 / 4410.9 | 28 / 282.352 / 26777.2 | 403.55 | 2399.035 / 1962.332 | 19.631 / 15.262 | 0 / 207440.1 / 16.7 |
| 25 Mbps held index | 189 / 114 / 0 | 21.257 | 33 / 306.305 / 4034.9 | 28 / 282.352 / 26486.7 | 119.04 | 2438.809 / 1971.516 | 21.825 / 17.609 | 99.3 / 38069.5 / 16.3 |
| 5 Mbps held index | 189 / 114 / 0 | 21.257 | 33 / 306.305 / 4246.9 | 28 / 282.352 / 26483.1 | 163.47 | 2336.305 / 2036.09 | 20.606 / 15.054 | 60.8 / 67259.9 / 17.8 |
| 1 Mbps held index | 187 / 113 / 0 | 21.257 | 33 / 306.305 / 3954.3 | 28 / 282.352 / 26398.7 | 392.74 | 2411.426 / 1960.953 | 21.706 / 18.143 | 203.2 / 210094.7 / 16.8 |

Preparation and capture diagnostics.

- 25 Mbps cold. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 1280/1280, clipping/large-change windows 0/0.
- 25 Mbps warm. Formats opus (20), used prewarm 20/20, held-index release 0/20 (median 0 held requests), median Tone start 0.1 ms. Selected sample URL requests/decoded-memory hits 32 / 32. Missing/overlapping frames 2176/2176, clipping/large-change windows 0/0.
- 25 Mbps cached. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime cold. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps cache-prime warm. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0 ms. Selected sample URL requests/decoded-memory hits 32 / 32. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 5 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.3 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 1 Mbps normal. Formats opus (1), used prewarm 1/1, held-index release 0/1 (median 0 held requests), median Tone start 0.4 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.
- 25 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 5 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 128/128, clipping/large-change windows 0/0.
- 1 Mbps held index. Formats opus (1), used prewarm 0/1, held-index release 1/1 (median 1 held requests), median Tone start 0.2 ms. Selected sample URL requests/decoded-memory hits 32 / 0. Missing/overlapping frames 0/0, clipping/large-change windows 0/0.

Lullaby exclusive full short campaign admitted 20:31:37.998 UTC December 21 at 16,854,980 KiB host available, after Animalia default and bounded larger-fixture evidence archives closed. All campaigns used standard 90-second first-signal and 360-second readiness/setup cutoffs. The wrapper exited 0 at 21:15:14.866 UTC. `lullaby-exclusive-telemetry/` retains exact campaign boundaries and actual 10-second host samples. Across 262 samples, available minimum/median/maximum 12,265,900/14,581,964/16,852,432 KiB, swapFree minimum zero, aggregate host CPU busy median/max 14.505/18.150 percent. No other measured browser or emulator campaign ran.

All 48 web attempts produced actual threshold observations (46 strict short completed, two capture-incomplete). Reference all 20 cold and 19/20 warm strict complete. Cold range 36.651–38.659 s, warm 31.692–32.024 s, all misses startup targets and consistent high preparation. Every cold decoded 33 buffers allocating 321,184,544 bytes (9,500,052 encoded), 28 offline renders allocating 296,067,260 bytes. Median summed render 26.537 s, decode 4.237 s; cold aggregate peak RSS max2,668,085,248 bytes. Every warm reused 32/32 decoded memory URLs with zero new decodes, but repeated 27 offline renders totaling 296,067,256 bytes, median 26.617 s, aggregate peak RSS max2,984,914,944 bytes. Selected cold median 62 request rows/32 unique URLs, 21 cache-hit rows, 10,085,090.5 completed transfer bytes and six unfinished rows; warm no selected network rows. Media-cached selected 27 rows/24 URLs with 26 cache hits and zero selected transfer, yet decoded/rendered and took 33.334 s. Held 25/5/1 onset 39.310/68.474/211.450 s; normal 5/1 65.216/208.589 s. Both the warm and cache results preserve repeated expensive graph preparation despite media reuse. The 25 Mbps held and one warm captured threshold with incomplete short continuity. No browser/probe errors. Given large, consistent goal misses, the measured full distribution already characterizes the reference preparation cost without an additional near-target comparison.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 49.622 | 50.878–50.955 | 8.674 | 60711 / 128796 / 136266 | — / 1790068 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | 134466 / 141897 / 131222 | — / 1394915 / — | — |
| downloaded-cold | 1 / 1 / 0 | 36.823 | 38.013–38.058 | 8.671 | 154926 / 159252 / 88125 | 105752 / 1862220 / 1836931 | 9500004 |
| downloaded-warm | 1 / 1 / 0 | 37.509 | 38.664–38.725 | 8.67 | 118233 / 125717 / 112637 | 1355090 / 2021140 / 1239821 | 9500004 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 56 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 9, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 192 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Default actual MemTotal 2,531,828 KiB and launch RAM 2560 MiB, host prelaunch available16,148,488 KiB at 21:16 UTC with no concurrent measured browser or emulator. Both saved routes verified 9,500,004-byte pack revision `fab09fd05f0ab94734ace9382e062fd311f651cd30f6df85d4164b74959d5ccc`, airplane 1/Wi-Fi 0/mobile data 0. Connected fresh setup Wi-Fi snapshot 2, connected warm 1. Fresh and both verified saved conditions produced actual candidate station PCM, all initial attachment and packet coverage incomplete. The connected warm primer produced readiness39.381 s and candidate40.370–40.417 s, actual primer observation complete for its one-second hold. Requested connected replay then failed before readiness with page closure, probe peak zero and stationId null, system PCM peak 0.0000610352 (two int16 counts) and no observed threshold. The saved warm replay recreated the WebView. Scoped guarded readback `lullaby-native-scoped-readback/` completed logcat and filter successfully after each condition. Fresh and connected primer crash lines occurred 46 and 23 ms after foreground service STOP. Failed replay foreground STOP at21:20:08.033 preceded renderer crash by37 ms and subsequent `isolated not needed` kill. No explicit attributed active isolated-renderer LMK in these readbacks. The failed replay cause remains unresolved; consistent high preparation may be relevant but does not establish causation. Six independent primary/primer raw streams losslessly compressed/read back with 23 original-gain excerpts. The saved cold representative `lullaby-native-downloaded-cold/attempt-1-listening/context-0-004-representative-unflagged.wav` peak 0.00073242; native/physical listening open. Fixture exited and persistent config checksum unchanged at21:23:54.228 UTC, both locks independently free21:24:01. A single approved same-profile connected warm repeat will preserve the original failed attempt and investigate stability.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| warm-replay | 1 / 1 / 0 | 36.019 | 37.241–37.325 | 8.711 | 133087 / 139837 / 131218 | — / 1858398 / — | — |

Native measurement details.

- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, — / 104 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

Single bounded connected warm replay repeat `lullaby-retry-native-warm-replay` used the same default 2560 MiB guest launch, actual MemTotal2,531,840 KiB; host prelaunch available15,370,928 KiB at21:24 UTC after prior fixture/archive closed. The primer reached readiness37.257 s and candidate38.253–38.312 s, with 1.633 s post-candidate captured. The replay reached readiness36.019 s and candidate37.241–37.325 s with 8.711 s post-candidate. It recreated the service WebView and retained incomplete initial attachment plus six packet coordinate flags. Both actual observations completed their requested wall intervals; strict PCM start/continuity remains incomplete. The successful retry coexists with the original failed connected replay and establishes observed variability under the measured default profile, without proving the cause. The scoped readback finished successfully, renderer crash lines occurred21/36 ms after foreground STOP (primer/replay), no captured explicit active isolated-renderer LMK. Two independent actual raw streams compressed and checksum read back, eight indexed excerpts. Exact fixture stopped and persistent config checksum restored unchanged21:27:09.085 UTC, both locks independently free21:27:16. The requested same-profile repeat is complete.

## Final cohort measurement checkpoint, December 21, 2026, 21:29 UTC

The seven assigned baseline engineering measurement matrices are complete. Independent archived receipt readback `test-results/music-performance-275/282/final-cohort-audit/readback.json` (SHA-256 `d58c573abb3a05d4d1b35c1b200427d8563f70fc39bef38e354c0088ebe1c7ae`) verified 336 base web attempts, all 49 expected station/campaign directories, 40 separate bounded exclusive web comparator attempts, 28 requested native default paths, three bounded native comparison paths, eight sustained capture receipts and all 56 public format manifest/index files. It checked exact source/build/APK bindings, 530 original-gain clip checksums and 750 distinct stored file hashes. For archived audio it independently matched compressed digest and byte size to the recorded verified raw/decompressed SHA chain. The original decompression byte-equality checks remain in each index and the earlier hold checkpoint. The final readback finished and the NAS archive receipt itself was checksum verified. All original media and application/runtime source remained unchanged.

| Station | 48 base web attempts (strict completed / capture-incomplete / no signal) | 25 Mbps cold / warm first-threshold p95 seconds | Default native candidate observed / attempted / strict complete | Selected owner hold artifact receipt |
| --- | --- | --- | --- | --- |
| 420hz Gamma Waves for Big Brain | 48 / 0 / 0 | 14.971 / 8.786 | 4 / 4 / 0 | 4 clips, no issues heard |
| Animalia Chordata | 0 / 0 / 48 | Unavailable / unavailable | 0 / 4 / 0 | No musical output to assess |
| Beneath Waves | 41 / 7 / 0 | 5.374 / 3.546 | 4 / 4 / 0 | 4 clips, no issues heard |
| Last Transit | 40 / 8 / 0 | 2.475 / 1.456 paired | 4 / 4 / 0 | 4 clips, no issues heard |
| Lullaby | 46 / 2 / 0 | 38.628 / 32.020 | 3 / 4 / 0 | 4 clips, no issues heard |
| Meditation | 37 / 11 / 0 | 3.652 / 1.160 paired | 4 / 4 / 0 | 5 clips, no issues heard |
| Zed | 38 / 10 / 0 | 5.370 / 0.861 paired | 4 / 4 / 0 | 4 clips, no issues heard |
| Total | 250 / 38 / 48 | Station-level distributions above | 23 / 28 / 0 | 25 selected clips across six audible stations |

All six audible stations have full 1,800-second post-threshold wall observations with archived PCM, actual measured resource/transfer/decode/render and network comparators, and the owner's scoped listening for clicks, pops, distortion and unusual abrupt changes on Dell laptop speakers. All six extended station captures remain strict-frame incomplete. The favorable selected receipts do not resolve the broader candidate contexts, quiet-duration interpretation, native output route, calibrated PCM and current-source physical device/interruption/lifecycle acceptance. Meditation's periodic exact-zero PCM intervals remain measured candidates. Animalia has exact zero-valued raw PCM in its independent 1,800.184-second post-readiness observation and zero measured signal in all 48 short web conditions, with measured native preparation failure and explicit isolated-renderer guest-memory termination in its default and larger connected path. The larger saved path failed too, with its closure cause unresolved. Lullaby's original connected warm replay failed before readiness despite a successful primer; the one bounded same-default retry produced candidate output with incomplete strict capture. These separate observations preserve actual variability without claiming a corrected outcome. The three paired light stations retain separate exclusive five-pair distributions and exact workload overlap records. Three additional native requested conditions are outside the base denominator (Animalia two larger cold paths and Lullaby one same-profile warm retry), and no retained native media-cache condition is supported by this baseline runtime.

The exact final fixture stopped/config restored21:27:09.085 UTC, both measurement locks independently free21:29:27 UTC and heavy audit/archive activity quiet by21:29:35 UTC. Engineering measurement collection for this cohort has no missing planned short station matrix. The documented listening, continuous-frame, physical and causal defect gates remain open for the catalog-wide audit and later verified changes. No issue closure, media publication or production deployment is authorized by this receipt.
