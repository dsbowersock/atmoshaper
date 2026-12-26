# Music performance measurement harness

Ticket [#276](https://github.com/dsbowersock/atmoshaper/issues/276) establishes the collection method for the [approved music performance plan](../superpowers/plans/2026-12-20-music-station-performance.md). It uses the existing `/music` user journey and the [installed Android Music and Downloads journey](2026-12-20-music-performance-native.md). The harness lives under `scripts/music-performance/` and uses real station media without publishing or changing media. Results are local engineering evidence until the individual station and physical listening gates are met.

## Browser reference procedure

Prepare the isolated Browser QA artifact using the repository scripts. Its provider environment is inert. Start the preview on port 3000; if occupied, use an available loopback port and record the alternate port. The measurement command accepts only a loopback preview origin.

```sh
npm run prisma:generate
npm run music:performance:build
npm run start:browser-qa -- --port 3000
```

In another shell generate the inventory from the real catalog, then run the independent signal calibration.

```sh
npm run music:performance:web -- --inventory --output test-results/music-inventory
npm run music:performance:calibrate -- test-results/music-calibration
npm run test:music-performance
npm run lint:music-performance
```

The build wrapper uses Browser QA and writes the clean Git source revision and generated Next build id to its local build-proof receipt. A parallel `npm run music:performance:native-build` wrapper invokes the ordinary Android preview build, verifies the APK bytes against the ordinary assembly/lint proof, and writes `output/android/music-performance-build-proof.json` with clean-source provenance and the original proof digest. Pass this separate proof to the Android runner using `--proof`; the ordinary release build proof remains intact. Each measured Music response must identify the same build id as the local artifact. Older builds without this proof can supply verified served build identity, with source revision left unproven by the harness. The runner revision is recorded separately; it can differ from the served application build.

The inventory lists stable id, title, category, individual pinned generator version, source type, web route, native eligibility, native delivery paths, requested instrument groups, and public sample-index and download-manifest format paths. At the approved baseline it contains 58 web entries and 57 native entries. The synthesized `mlab-proof-drone` is the sole web-only station. The npm commands accept a fresh local evidence directory per run. The catalog is emitted with every browser campaign.

The modern automated reference uses desktop Chromium with a 1440 × 900 viewport and a fresh anonymous browser context per attempt. The profile records the browser version, OS release, processor model, CPU count, host memory, source revision, local Next build id, origin, network settings, and whether Chromium was headed. Record overlapping processes and workloads with `--host-workload`. Use `--headed` for an available local display. Exact tested physical device, OS, browser and output route belong in the station report. Desktop Chromium cannot substitute for iPhone Safari, Moto X, Galaxy Note 8, S22/S24, installed Android or actual headphones/speakers. Record unavailable devices explicitly.

The CDP network profiles apply configured download/upload limits and delay to the browser session, including local route requests. They do not measure ISP throughput or physical RTT.

| Profile | Download and upload | Configured latency |
| --- | ---: | ---: |
| Modern reliable | 25 Mbps | 30 ms |
| Moderate | 5 Mbps | 75 ms |
| Constrained | 1 Mbps | 150 ms |

Run at least twenty independent cold and twenty warm starts per station. The default includes the cached-media start as well. Specify one or more `--station` values to assign a cohort. Omitting station arguments runs the full catalog. The full hold defaults to five seconds after the first observed digital threshold crossing. A separate onset observation continues up to 45 seconds after readiness; increase `--first-signal-wait` for a station with longer authored opening rests. The hold is complete only when the actual rendered frames cover the requested interval continuously and the measured wall-clock interval is at least the requested duration. A no-signal, readiness-unobserved, input-unobserved or incomplete-capture outcome retains the independent observations and does not count as a completed capture. Results without a detected threshold remain observations with a bounded duration and unavailable first-signal value. They are included in the attempted-start denominator. Record longer listening analysis before classifying a musical rest or technical failure. Setup and readiness timeouts default to 180 and 120 seconds respectively; set `--setup-timeout` and `--startup-timeout` as needed for a slower device or connection and retain the exact profile.

```sh
npm run music:performance:web -- --station generative-fm-moment \
  --attempts 20 --seconds 5 --condition all --bandwidth 25 \
  --host-workload 'Dedicated benchmark host' --output test-results/moment-reference
```

Each cold attempt opens a fresh browser context and follows normal Music carousel selection with three seconds allowed for normal prewarm. Warm uses the same page, actual Stop, a cleanup interval and toolbar Play. Media-cached closes the first page and opens a new page in the same browser context, preserving HTTP cache but allocating a fresh JavaScript runtime and audio context. Confirm actual cache hits, sample memory hits and transfer receipts; a proposed cache-condition label alone cannot establish reuse. The `--condition cold-warm` campaign measures only cold and warm. `--condition cold` runs only fresh starts; use it for extended audio and workload captures.

Deliberately unprepared starts hold the selected station's real metadata/index request until the trusted Play input. The browser still navigates through Music and fetches the actual index and audio. Module prewarming may happen; the reported index release and `usedPrewarm` field establish whether the chosen station preparation was complete. Route interception disables the browser's normal HTTP cache, so use this condition only on a separate cold run.

```sh
npm run music:performance:web -- --station generative-fm-little-bells \
  --attempts 1 --seconds 8 --condition cold --unprepared --bandwidth 5 \
  --output test-results/little-bells-unprepared
```

## Audio and resource evidence

The observer attaches a silent parallel AudioWorklet monitor to the actual WebAudio destination fed by the station graph. It preserves the production audio connection and does not replace decoders, sample data or the generator. A trusted Play event starts the wall-clock observation. The runtime's existing startup event identifies scheduling/readiness; a separate observed Playing state is also retained. Drone has no sample-backed preparation event. Media element carriers, the Playing label and source creation are not evidence of musical signal. A crossing of the calibrated digital threshold of `0.0001` (−80 dBFS) is a **first detected signal**, an approximation of first audible music pending listener classification. Browser `getOutputTimestamp` maps the audio-render frame to the estimated output clock where available. The fallback context-time estimate is labeled. Initial capture delay and a left-censored first window are reported; first signal before monitor attachment cannot be recovered. Renderer-side signal is upstream of the physical transducer.

A fresh campaign directory is created atomically and an existing directory is refused. The worklet measures every sample in approximately 100 ms windows, with per-context render frame positions, count, sum of squares, peak, largest adjacent difference per channel, full-scale sample count and above-threshold frames. The detector marks zero-threshold windows, `abs(sample) >= 1` clipping candidates and adjacent differences of at least `0.25` as review candidates. Separate contexts, missing render frames and overlapping render timestamps remain distinguishable, including discontinuities within a reporting window. A completed hold rejects either direction of timestamp discontinuity. These thresholds screen for suspicious events; they do not prove a pop, distortion or interruption. A quiet instrumental recording may naturally cross the threshold slowly. A short loud attack may have a large sample difference by design. Long silence can be composition, deliberate Stop, a station handoff, interruption, capture suspension or a defect.

For a 30-minute station hold, or a demanding 90-minute run, enable raw stereo PCM recording. Keep generated evidence outside tracked source and reserve at least 635 MB per 30 minutes at 44.1 kHz stereo Float32 (plus logs). The window/frame offsets and context sample rate allow extraction of unmodified source intervals. PCM append order and byte length are checked, pending writes are flushed with the corresponding frame snapshot, and the raw file must contain at least the recorded number of bytes. Each file is interleaved Float32 little-endian with two channels; do not assume 44.1 kHz when the capture record names another sample rate. Record monitor errors, missing frames, initial attachment and incomplete intervals. Browser suspension or physical/OS underruns can evade a destination signal tap and require physical evidence.

```sh
npm run music:performance:web -- --station generative-fm-little-bells \
  --attempts 1 --condition cold --seconds 1800 --raw \
  --output test-results/little-bells-session
```

The browser CDP network side records request intents, response and completion times, media/cache/service-worker indications, content type, status and transferred encoded bytes. Media counts are page-level and may include opportunistic prewarm for other stations; the runtime startup event gives selected-station group requests, batch counts, cache hits, chosen format, preparation wait, Tone start, piece activation and scheduling. The real WebAudio decode observer records each native decode's encoded bytes, duration and decoded float allocation bytes. OfflineAudioContext render timings and byte counts expose browser-time instrument rendering work. Overlapping phase durations are not additives. A zero-time `prepareWaitMs` describes completed prewarm, not zero module/index work. Cached-media and warm measurements keep the actual request and buffer-cache observations.

CDP `Performance.getMetrics` samples renderer heap and task-time counters. Browser-level `SystemInfo.getProcessInfo` samples process CPU counters and Linux procfs RSS. Retained values are sampled after Stop and its cleanup delay, not forced GC or true decoded sample retention. Observed process CPU seconds cover recorded PID intervals; processes appearing/disappearing between snapshots cannot be accounted for exactly. RSS may double-count shared pages, and peak memory is a sampled peak. The raw receipts retain process counters so later station comparisons use identical semantics. The observer and encoder impose measurement cost; keep the same capture configuration in comparable baseline and candidate runs. Avoid unrelated host work during official reference runs. The Android method records native resources separately.

## Concurrent use and switching

The app owns one global player. Concurrency uses the actual mixer with a station foundation and White noise as two layers, followed by the Music visualizer with moving In Transition background and Clock enabled. Four `--switches` exercise alternating Next and Previous station actions without Stop/restart and record before/after player identities and the full output waveform. A workload run is separate from the ordinary cold/warm reference. It first retains a three-second station-only post-onset interval, then performs the requested switches and full configured hold of the visible mixer/visualizer workload. Both signal holds must complete to report successful capture. For a demanding 90-minute run use `--seconds 5400` and retain waveform plus visibility and layer receipts.

```sh
npm run music:performance:web -- --station mlab-proof-drone \
  --attempts 1 --condition cold --seconds 45 --switches 4 --concurrent --raw \
  --output test-results/drone-concurrent
```

The actual browser and native UI journeys belong in the performance campaign. For repeatable failure and lifecycle ordering, reuse the existing synthetic tests in `tests/browser/music-media-session.spec.ts`, `tests/browser/music-synthetic-media-fixture.mjs`, `tests/offline-station-transport.test.mjs`, and `tests/native-station-sample-source.test.mjs`. Those cases do not certify real-media latency or fidelity.

## Per-station report and disposition

Record these fields for each baseline and optimized candidate and retain the raw artifacts under a run-specific directory.

| Evidence | Fields |
| --- | --- |
| Identity | Stable station id, source/build revision, generator package version, supported paths, actual format, sample groups, hosted rendered asset identity, native eligibility, saved pack verified bytes. |
| Startup | Device and OS/browser/app, exact Play input and readiness, first detected signal and capture coverage, cold/cache/warm/download conditions, normal vs held preparation, phase times and outcome, attempt/success counts and nearest-rank p50/p95 with unavailable observations. |
| Resources | Requests and transferred bytes, cache hits, decoded and rendered allocation bytes and times, measured CPU, sampled peak and retained memory, workload and exact duration/configuration. |
| Quality | Raw PCM and per-window metrics, flag locations and context, capture continuity, listener disposition per flag, authored opening rest evidence, representative unflagged listening, physical route/device and listener receipt. |
| Lifecycle | Player and station identity, repeated switching, loading/failure/retry, cancellation/supersession, Stop, volume/pause, background/lock/interruption handling, verified download restart/airplane-mode, repo regression test receipt. |
| Disposition | Accepted, defect, or measured compatibility limitation, the exact run and evidence, expected next action and remaining station/device gates. |

Never infer musical silence or defects from detector flags alone. For each suspicious window extract a few seconds before and after from the corresponding raw PCM. Listen at its original gain on a known working route and inspect the waveform and authored note/effect scheduling around that interval. Document the run, context frame/time, player or control action, listener observation and one of intended musical event, playback defect or unexplained/open. Also review representative unflagged passages. Keep unexplained audio artifacts open until human and platform acceptance; startup targets require the actual distribution and physical/listening evidence where applicable.

## Representative demonstration

Baseline runtime built in the worktree starting at `0a9c9915`; the later specification-only commits did not change application runtime. Browser QA build `XXlLwGlPoU44af_sdI2ug` was generated before the clean-source proof wrapper landed. The known local build sequence is recorded here, and a later check confirmed the served Music HTML contained the same build id. The earlier individual receipts cannot independently prove the exact served artifact identity. DAKS desktop Chromium headless, local server on port 3014 because port 3000 hosted a separate preview. Evidence path `test-results/music-performance-275/276/` in the shared checkout. Full benchmark receipts include raw run metadata. Some demonstration runs overlap the sustained recording and native build/emulator work and therefore do not certify an otherwise idle reference host.

Independent secure-loopback Chromium calibration recorded 4.165 seconds of actual signal, zero missing render frames, quiet 0.01-peak sine and silence, and one clipping candidate plus one large-change candidate for deliberately injected opposite full-scale samples. The direct detector tests also passed independent silent, quiet and damaged controls. The calibration page does not use station media and is not included in startup results.

| Station and condition | First digital signal | Playing readiness | Evidence folder |
| --- | ---: | ---: | --- |
| Drone cold | 0.166 s | 0.226 s | `drone-smoke` |
| Drone warm | 0.142 s | 0.075 s | `drone-smoke` |
| Drone media-cached | 0.212 s | 0.112 s | `drone-smoke` |
| Moment cold | 15.211 s | 15.016 s | `moment-smoke` |
| Moment warm | 11.105 s | 10.901 s | `moment-smoke` |
| Moment media-cached | 10.864 s | 10.674 s | `moment-smoke` |
| Little Bells deliberately unprepared, 5 Mbps | 7.767 s | 2.922 s | `unprepared-5mbps` |

Drone uses no sample index; the runtime reload condition demonstrates fresh JS context only. Moment cold used a completed metadata prewarm, selected Opus, had 23 unique sample URLs, 24 observed decodes totaling 149,231,096 float allocation bytes and real offline rendering work. Readiness remained slow on replay despite provider cache reuse. Little Bells held one real index request until Play and reported `usedPrewarm:false`. Initial setup attempt `little-bells-30min` ended before Play at a carousel timeout; the retry used the established carousel setup helper. A separate short-horizon `reference-20x20` trial was stopped after observing sparse Little Bells openings without a detected threshold in its original five-second hold. Those receipts remain available; no signal by that early boundary is insufficient to classify the opening. The harness now observes an independent extended first-signal deadline.

The `concurrent-r1` run recorded four real switches between Drone and 420hz Gamma Waves for Big Brain, then played an actual two-layer mixer (Drone and White noise) with animated In Transition and a visible Clock. It recorded 72.533 seconds of output with zero missing render frames, zero clipping and zero large-change candidates, and 64 below-threshold windows retained for listener review. Listening previews from the actual PCM use unnormalized 16-bit WAV copies while the original Float32 evidence is retained. On December 20 the owner listened to the exact excerpts `drone-first-signal.wav` (raw offset 0.000 s, duration 13.070 s, first threshold at 1.070 s), and `little-bells-first-signal.wav` (raw offset 13.317 s, duration 14.000 s, first threshold at clip 2.000 s). The owner said “They sound good”. The owner then listened to `moment-first-signal.wav` (raw offset 17.858 s, duration 16.000 s, first threshold at clip 2.000 s) and said “sounds good.” These excerpts are derived from the corresponding browser trial recordings with no gain normalization. The owner receipt covers those excerpts; longer playback, flagged intervals, device-route listening and station-wide dispositions remain open.

The `drone-20x20` campaign ran twenty fresh cold and twenty same-context warm starts at the configured 25 Mbps/30 ms profile, after the emulator stopped and while the Little Bells sustained recording remained active. All 40 attempts observed digital signal and readiness. Cold first-signal p50/p95 was 166.808/174.191 ms, with 20/20 within three seconds; readiness p50/p95 was 211.5/253.9 ms. Warm first-signal p50/p95 was 147.264/154.063 ms, with 20/20 within one second; readiness p50/p95 was 80.1/97.7 ms. There were zero capture gaps, probe errors, clipping-candidate or large-change windows across these receipts. Reanalysis of the prior harness version confirmed a minimum 2.369 seconds of actual post-onset wall interval across all 40 measured holds. The host-workload annotation prevents these demonstration readings from being treated as an isolated reference. The later corrected harness establishes independent build identity and exact post-onset capture completion before declaring new runs completed.

The corrected `corrected-drone-smoke` campaign exercised all three real Play conditions against served Next build `XXlLwGlPoU44af_sdI2ug`. The exact local build id was matched on each Music response and the source proof was unavailable for this earlier artifact. First digital signal cold/warm/media-cache was 165.364/143.351/200.630 ms. Each completed the requested two-second post-onset hold, with 2.044/2.076/2.042 contiguous captured seconds respectively, exact recorded raw byte lengths (1,971,200 and 3,548,160 cumulative bytes in the shared cold/warm capture; 1,469,440 bytes in the separate media-cache capture), and no probe errors. These runs overlapped the sustained Little Bells capture.

### Little Bells scheduled 30-minute demonstration

The actual `little-bells-30min-r2` run ended at 21:08:57 UTC on December 20. The earlier harness held this station for 1800.204 seconds from Playing readiness through Stop, including its generated opening rest. First detected digital signal was 10.352 seconds after Play and Playing readiness was 2.027 seconds; thus the post-onset interval through Stop was 1791.879 seconds. The corrected harness now requires its full requested interval after onset. This earlier run establishes the representative scheduled session and real-media capture method, with full post-onset and continuity acceptance outstanding.

The capture contains 1804.597 audio-render seconds in 17,764 windows. Peak was 0.054617, maximum adjacent delta 0.045855, and there were zero clipping or large-change candidate windows. The original summary recorded 128 missing render frames. On review, the timestamp edge at frames 24,700,032 → 24,699,904 overlapped by 128 frames (about 2.902 ms) and the edge at 24,704,384 → 24,704,512 skipped by the same number, around Play-relative 555.103–555.208 seconds. Neighboring window peaks were 0.00902, 0.00772 and 0.00638. This paired frame timestamp irregularity leaves the capture continuity open; it does not identify an audible playback defect. Both frame directions and possible discontinuities inside a worklet reporting window are counted by the targeted continuity correction. The original receipt and raw bytes are preserved unchanged.

There were 147 below-threshold windows in eleven intervals, including an 11.175-second initial opening interval that started before Play. The later ten intervals are represented in seven review WAVs with context/Play/raw offsets in `listening-clips/little-bells-30min/index.json`. Clips are 16-bit derivatives at original signal gain. The last low-signal interval starts about 0.976 seconds after the actual Stop and is a fade/termination candidate. The seventh clip retains that control boundary. The sixth retains the timestamp irregularity for review; its missing original frame information cannot be recovered from the appended recording. On December 20 the owner reviewed all seven indexed WAV excerpts (parts 01–07) and reported “I don't hear any problems.” The quiet passages and Stop transition had no reported audible defect in the reviewed excerpts. The capture-frame overlap/gap remains an unresolved coverage limitation because the missing frame content is unavailable; the observation does not establish a complete, uninterrupted 30-minute capture.

The Float32 PCM file contains 638,489,600 bytes, SHA-256 `a23d791aa3ce38bfcef9f08cd7a921e1c75383d6b18618aec7f323a6a46af4f4`. The actual chosen Opus preparation reported ten unique sample URLs requested in one batch, 1993.2 ms piece activation and 4.2 ms scheduling. The browser observer recorded eleven decodes totaling 26,081,624 allocated float bytes and zero instrument offline-render operations. There were 186 page request intents and 14,741,265 transferred bytes; 108 media requests accounted for 13,554,405 transferred bytes, with ten observed media-cache hits and one unfinished request. The 1792 resource snapshots recorded peak sampled renderer JS heap of 44,578,592 bytes, retained sampled renderer JS heap of 30,384,684 bytes after cleanup, and renderer task duration of 633.062 seconds. Reanalysis of the retained browser-process snapshots gives 1,096,724,480 bytes peak and 1,076,801,536 bytes retained sampled aggregate RSS, and 2890.32 CPU seconds across observed browser PID intervals. These values include measurement overhead; the concurrent host workloads and RSS sampling limitations are recorded. The sustained run overlapped separate harness/emulator work documented in the individual receipts and does not establish an isolated-host reference.

Two Codex review axes on `6d52d25c` identified four standards findings and three specification findings with overlap. Grouped corrections in `22eaea4e` established capture completion, build/source proof, per-attempt evidence and atomic output ownership. The correction reviewer identified the remaining recreated-service warm comparison issue, fixed in `827710c4`; exact delta re-review passed. The targeted continuity accounting correction in `40203070` received a separate passing Codex review of `827710c4..40203070`, with independent focused harness and lint passes.

### Clean build provenance and constrained connection screen

Both named measurement build wrappers succeeded with a clean source worktree at `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The Browser QA artifact has Next build id `B3hlpYW4BLc82tPPTT1b7`. The separate native proof binds the same ordinary assembled and linted debug APK SHA-256 `533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`; this is byte-identical to the earlier verified installed emulator artifact. The browser, native ordinary and native measurement proof receipts are preserved under `clean-build-proofs/`. Their respective SHA-256 values are `25b092e409b0d66e1c2245411d261af6c80b69e1733b0d94e0d7316388916bc2`, `25103d4a48fdbda01f8631971e05408e2d7168c0993e66401d8da9c09964436e` and `a29dbd461df96e31a7028ef80a2a7a948b5e1832ca33b0cac5e2ade86f636bac`. The ordinary Android build and preview signing procedure were retained.

The `little-bells-1mbps` isolated browser screen on the clean-source build completed a requested five-second post-onset hold. The actual served Music HTML build id and source proof matched. The configured connection was 1 Mbps download/upload and 150 ms latency. Playing readiness was 15.648 seconds after Play, first digital signal was 37.186 seconds after Play, and the interval between readiness and first threshold was 21.538 seconds. This is a measured startup target miss; classification of the opening sequence remains open. The report has no left-censored or preexisting signal, no probe errors, 5.068 seconds of contiguous captured post-onset coverage and 5.220 seconds of observed wall hold. Total output capture was 45.511 seconds with zero missing/overlapping frames, clipping or large-change candidates. The raw receipt has exactly 17,167,360 bytes, with peak 0.040454. The Opus runtime requested ten unique sample URLs in one batch, and piece activation took 15.618 seconds. The page recorded 140 request intents and 6,123,040 transferred completed bytes, including 65 media requests and 4,944,813 media bytes; nine requests were unfinished in this receipt. Peak/retained sampled renderer heap was 24,050,952/18,214,780 bytes, peak/retained sampled aggregate browser RSS 1,012,572,160/983,736,320 bytes, observed browser PID CPU 93.84 seconds and renderer TaskDuration 18.447 seconds. The emulator and earlier sustained browser were stopped for this screen. The runner recorded its separate uncommitted calibration-only delta, while the application proof remained bound to the clean 28077e97 build.

The continuity-aware calibration first detected 512 missing render frames in the monitor's initial window before the deliberately scheduled control. That receipt remains in `calibration-continuity/`. The scheduled-control calibration now requires independent complete frame coverage across the selected silence, sine, deliberate damage and returning silence interval, retaining timestamp excursions between the boundary rows. Quiet and silence checks use that actual control interval. Production holds retain the strict continuity rule. The final `calibration-final-scoped/` run captured 4.165 seconds overall and 3.352 seconds of known control coverage completely, with zero missing/overlapping frames and one correctly detected clipping candidate and one abrupt-change candidate. The targeted correction passes the independent regression covering a timestamp excursion occurring between control rows.

The independent Codex review of `40203070..28077e97` passed the native resource/timing and build-proof wrapper corrections with focused tests, lint and diff checks. The subsequent calibration delta review identified the need to retain excursions and scope quiet/silence checks to the scheduled control. The final targeted correction passed focused local tests and actual calibration. The unchanged application build and measured audio receipts are retained separately.

### Physical and listening availability

The owner accepted the three initial onset excerpts and reported no audible problems across the seven indexed sustained Little Bells review excerpts. The owner subsequently confirmed the recorded excerpt listening route was the Dell laptop speakers; the S22 installed-preview listening session remains separate. The original capture discontinuity remains a coverage limitation. The Galaxy S22 was connected for read-only availability on Android 16/WebView 159 with its earlier installed 0.5.4 Stage 1 development preview. An initial resource window contained no app process. The owner subsequently opened Music, played Little Bells and Moment on the existing preview, and reported “Done. I didn't hear any problems, all sounded good.” Read-only sampling from 21:56:40–21:59:43 UTC collected 34 app process observations (PSS first/peak/last 161,214/243,660/188,332 KiB, peak sampled CPU 72%, native foreground audio service observed in 29 samples). The installed APK SHA-256 was `50f59221d356841d4079244b7f5b0c73cc9fc487c12420273115a01801b4e590`, an earlier Stage 1 development preview. The session provides physical listening and app-resource evidence for that artifact, without per-station latency measurements or current-source physical acceptance. Older Android devices and iPhone Safari were not available for measurement during the representative campaign. Full-catalog isolated reference starts, 30-minute station-specific recordings, demanding concurrent 90-minute tests, physical audio-route/interruption testing and human artifact disposition follow the approved station baseline and acceptance tickets.


### December 21 sustained known-sample calibration

Real 30-minute station captures repeatedly showed paired render-frame coordinate
flags without corresponding high adjacent-sample differences. A separate synthetic
AudioBuffer control investigated the detector while other baseline holds were active
and the reference lock excluded another short reference run. Chromium 148.0.7778.96
used the guarded browser probe, a 44.1 kHz stereo Float32 recording, and one mono
120-second buffer started 0.25 seconds after AudioContext resume. Its 5,292,000
known sample values came from the deterministic integer sequence below. The mono
value is repeated into both recorded channels.

```js
let seed = 0x12345678
for (let frame = 0; frame < samples.length; frame += 1) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  samples[frame] = ((seed >>> 16) + 1) / 4194304
}
```

This deliberately identifiable low-amplitude signal was only a calibration source.
Locate the first nonzero stereo frame in the captured stream, then compare every
subsequent observed active stereo frame in order against the deterministic input
sequence, checking both channels with a `1e-7` tolerance. The 120.177778-second
capture recorded 5,299,840 frames in all. Starting at raw frame 10,513, all
5,289,327 consecutive observed source frames matched exactly (zero mismatches,
maximum error zero). The final 2,673 source frames were outside the observed
capture and remain incomplete. The active-frame windows nevertheless contained
256 detector-reported missing frames and 256 overlapping frames, with zero
between-window mismatches. Across all capture windows, including the initial
monitor period, the detector reported 768 missing and 256 overlapping frames.
There were no probe errors.

The exact known-sample sequence establishes that a paired render-coordinate
discontinuity can be a timestamp measurement discrepancy even when consecutive
observed PCM samples remain intact. It does not establish that every real
station recording is continuous or recover the unobserved tail. Maintain the
strict completed-capture predicate, preserve each station's raw boundary
measurements and listener disposition, and keep unresolved or unpaired candidates
open. Use this known control when interpreting paired timestamp events alongside
actual station waveforms, source schedule and physical/listener evidence.

Receipt `276/sustained-control/known-pcm-control.json` SHA-256
`2854922629be453a379bc0f576460ece9b6e76a60925c5c690c876f103c04d71`; recorded
Float32 source SHA-256
`39e796595aec1fa2fc9345bbadef3d0519e546f8c593f4a919653ad37c7111e9` and
measurement source `control-source.mjs` SHA-256
`9c555848a9d91c2cef691b2d01981404ad61c6750f954968a8f6487b6dfe4b81` are retained
with the generated audit evidence until catalog acceptance and owner-requested
cleanup. The browser probe source for this control is the document-continuity
correction `968eb3b7`.

### Opt-in rendered-frame coverage witness for sustained web holds

The sustained known-sample result above demonstrated a concrete Chromium
`currentFrame` measurement discrepancy while every observed source sample
remained exact. The original strict coordinate-based `capture`,
`workloadCapture`, aggregate frame flags and overall `outcome` remain in the
receipt and retain the existing predicate. Earlier station recordings keep
those original dispositions. The additional witness is prospective and requires
its own measured calibration before use in catalog acceptance.

The optional raw probe installs two mono looping counters, at the actual
AudioContext sample rate, with coprime periods of 65,521 and 65,519 frames and
exact binary-fraction values `(index + 1) / 65,536`. Their common scheduled
start is retained in the context receipt. The sources connect only to the
second input of the silent monitor through a stereo merger. The actual
station PCM remains the first stereo input, and the worklet explicitly writes
zero to every output channel when the witness is enabled. The recorded PCM
therefore contains station samples only. Approximately 512 KiB of marker
buffers and per-frame counter checks add render work; keep this opt-in mode
out of the standard startup reference distribution.

The worklet checks both counters, including wrap and continuity across
reporting windows. It records the first valid marker offset, any uncovered
pre-start frames, invalid marker frames and missing or malformed station
input. If the station input is initially inactive, the marker phase is tracked
without assigning raw offsets to absent station frames. A later absent input
is a fault. It emits independent packet ordinals and cumulative PCM offsets. The
host validates the packet metadata and ordering against the existing guarded
raw recording binding, then counts only successful appends. Capture proof
requires the actual raw prefix associated with the received packets. The
artifact can contain later packets appended after the snapshot; these do not
extend the accepted interval. The report checks a real threshold-bearing
packet, a fully witnessed requested raw-frame interval, independent wall time
from the anchor packet's arrival, and noninterrupted context state. If the
marker starts after the observed threshold, `excludedAfterSignalFrames`
explicitly records the uncovered onset prefix and the full requested duration
begins at the first valid marker. A packet arriving after the observation
ended cannot satisfy the hold. Both counter periods must remain unambiguous
within the measured context lifetime.

The separate `witnessedCapture` and, for the concurrent workload,
`witnessedWorkloadCapture` results use `witnessed-contiguous` or
`witness-incomplete` with a reason and raw-frame interval. The witness can
establish consecutive rendered frames delivered to the digital probe even
when the coordinate flags occur. It does not identify why the coordinates
changed or establish that station source audio has no dropouts, silence,
clipping or other defects. Actual captured PCM, analyzer candidates, listening
and the physical route remain required. The overall receipt outcome stays
bound to the existing strict coordinate predicate.

Before a witnessed station campaign, run the dedicated real-browser known
PCM calibration on the same browser/host in an exclusive measurement slot.
Use a new evidence directory. The shorter run exercises several wraps of both
counters; the 120-second run also revisits the duration of the earlier
sustained control.

```sh
npm run music:performance:calibrate-witness -- --seconds 8 --output test-results/music-performance-275/witness-calibration-short
npm run music:performance:calibrate-witness -- --seconds 120 --output test-results/music-performance-275/witness-calibration-sustained
```

The control uses the same deterministic low-amplitude sample sequence as the
earlier known-sample calibration. Fresh browser runs with the marker disabled
and enabled must both capture every expected stereo source frame exactly,
including clean silence before and after the source, with matching active PCM
hashes. The receipt retains strict coordinate flags, witness outcome, original
raw bytes, packet rows, sample comparison and sampled browser process CPU/RSS
and renderer heap/task time. Compare the on/off resource observations and
record any material marker overhead or scheduling changes; the fixture does
not define an application performance target. A separate actual control
breaks only the marker-to-monitor connection during playback. Its main PCM
must still match exactly while witnessed coverage fails. Deterministic tests
also exercise skipped and repeated marker frames and packets, marker reset,
wrap, malformed input, incomplete files, late anchor coverage, interrupted
contexts, and timestamp excursions independent of raw frame order.

After successful calibration, example collection using a verified clean-source
browser build and its existing loopback Music preview is:

```sh
npm run music:performance:web -- --origin http://127.0.0.1:3000 --station mlab-proof-drone --attempts 1 --condition cold --seconds 1800 --raw --capture-witness --output test-results/music-performance-275/drone-witness-30m
npm run music:performance:web -- --origin http://127.0.0.1:3000 --station mlab-proof-drone --attempts 1 --condition cold --seconds 5400 --raw --capture-witness --concurrent --output test-results/music-performance-275/drone-witness-concurrent-90m
```

Use the actual verified local preview origin and build proof directory for
the isolated campaign. The additional mode requires one cold raw attempt per
station, supports the existing concurrent workload, and requires the clean
source build proof. The ordinary default probe does not instantiate marker
sources or emit witness metadata. Actual calibration is recorded below.
See the [December 26 Little Bells concurrent smoke](#december-26-little-bells-concurrent-smoke)
for the first dual-stream diagnostic and its remaining verification gaps.

#### December 22 actual capture witness calibration

The clean witness source `b8f8825cff2693787218b1fc91a244727c09edaa`
ran both documented commands on DAKS, Chromium 148.0.7778.96 and Node
24.22.3, under the exclusive reference lock from 14:43:45 UTC to the
validated completion at 14:49:05 UTC. Both commands exited successfully.
The six raw receipts, their signal rows and resource samples, execution
logs and source provenance are retained under
`test-results/music-performance-275/witness/`. All 21 files in the
retained `SHA256SUMS` manifest verified, with manifest SHA-256
`d0df82216a5ec46b1906e8ccf7021d8c46c7aacb057d99a61c66a8a1b60dfbf3`.

| Control | Exact source frames (stereo, 44.1 kHz) | Raw bytes | Coordinate missing/overlap | Original strict post-onset seconds | Witness outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| 8 s marker disabled | 352,800 | 3,333,120 | 256/256 | 3.165, incomplete | Disabled |
| 8 s marker enabled | 352,800 | 3,333,120 | 640/128 | 6.935, incomplete | Contiguous 8 s |
| 8 s marker disconnected | 352,800 | 3,333,120 | 512/0 | 8.053, complete | Incomplete, packet 19 |
| 120 s marker disabled | 5,292,000 | 42,864,640 | 256/256 | 79.965, incomplete | Disabled |
| 120 s marker enabled | 5,292,000 | 42,864,640 | 384/384 | 3.673, incomplete | Contiguous 120 s |
| 120 s campaign negative control (8 s) | 352,800 | 3,333,120 | 128/128 | 8.041, complete | Incomplete, packet 19 |

All six actual captures matched every expected source sample, had zero
unexpected nonzero frames outside the source and had exact raw lengths
and zero probe errors. Both 120-second active source hashes were
`e2a2d9ea5a7870cf138879be990345bc3d5dd0c065f13a018f2a9b14ed2d0dce`.
Their complete padded raw files also matched byte for byte (SHA-256
`7eebe0d7a20473c6dd2aad2481bea65b1cd65b3dd44380f8dfbdb1c70c2403dd`).
The four 8-second active source hashes were identical
(`041e1cd42e9ae90ac317da7c676da7989321d4405a8599fdb8bbdfc2f7dfb62b`).
The two positive witness runs had zero excluded post-onset frames and
93 and 1,196 ordered, committed packets respectively. The two real marker
disconnections were executed and each returned
`marker-or-signal-input-discontinuity` although the source PCM remained
exact. This verifies the intended separation between capture-coordinate
anomalies and witnessed raw source continuity on the deterministic control.

For the 120-second disabled/enabled runs, measured observed browser CPU
was 17.28/16.97 seconds, renderer task duration 8.09/7.97 seconds, sampled
peak aggregate browser RSS 490.45/492.92 MB, and sampled peak JS heap
9.41/8.11 MB. The short pair observed CPU 1.96/1.93 seconds and sampled
peak aggregate browser RSS 457.35/456.86 MB. This single synthetic pair
per duration indicates no material resource increase in these controls.
The 120-second enabled run's peak aggregate RSS was about 2.47 MB higher.
The sample does not establish a general performance distribution or
station workload behavior. Actual fixture audio was deterministic calibration
PCM rather than musical material. No station acceptance, human listening,
physical playback route test, or historical strict-outcome reclassification
is inferred from this result.

## December 26 combined Android fixture build

The separate debug fixture `9b5eb509ac83f27976e685df64b5228ceb1da79d`
on `b2969ca4` passed native lint, assembly and clean-source proof. The
192,447,415-byte APK has SHA-256
`1b15366edb06bca7f3ac5c8bd7cadd7d3594b4cc756354b21ded7270806c0487`.
Independent readback verified 810 URL entries and all 744 unique bodies
(131,290,195 bytes) across 33 selected seals. The ordinary APK retained
SHA-256 `33e2a409395c1615d1ade821d038d2e5619798162cced8f67c31d1826b7a4e3f`
and excluded fixture assets. The receipt
`299/combined-build-b2969ca4f693-fixture/packaged-asset-independent-readback.json`
has SHA-256 `9e582f6bc856e5e349829092ce928505acbb1c620612bf2b9be49021a4363f3b`.
This verifies packaging. Installed playback and #299 workload acceptance
remain open.

## December 26 Little Bells concurrent smoke

The retained files are under
`test-results/music-performance-275/299/combined-build-b2969ca4f693-ordinary/`.
Runner `eb633224` encountered renderer crash 133 after the Clock click
in pinned Chromium 148. Alternate Chromium 159 reached both playing
layers but recorded only one UI sample and no Clock change. Runner
`cc288a75` corrected the White noise identifier to `noise:white`.
The worker then ended without a final report. The interrupted manifest
records 11,504,640 aggregate and 7,383,040 station bytes. All eight
listed files verified against
`little-bells-renderer-diagnostic-alternate-clock-cc288a75c5cf-interrupted.json`
with SHA-256
`7fd37be65c75dab93701bc77c3b5c57065750b02d87c7856da4e893ebfb5312c`.
That partial recording establishes no validated hold.

The 70-second smoke used runner `d8a095c1` and alternate Chromium 159.
The directory `little-bells-dual-witness-smoke-alternate-d8a095c1795e/`
contains `generative-fm-little-bells-01-cold.json` with SHA-256
`68856dac53fee893544b9ce5809eb41aef3dcfa7ec9c512387316d6db49f5298`.
The concurrent observer recorded 71 UI samples, one Clock change and
no reported loss of the playing layers. The latest sample showed the
visualizer, visible Clock and moving gradient.

The legacy outcome was `workload-capture-incomplete`. Timestamp coverage
ended at 18.996825 seconds of 70.454 observed. The common interval had
four aggregate and five station timestamp flags. The first aggregate
flag reported 128 missing and 128 overlapping frames in one window.
These coordinates require listening and artifact classification.

Both marker streams reported continuous waveform coverage across the
common 3,087,000 frames at 44.1 kHz, with zero excluded frames after
signal. The saved raw ranges below use inclusive starts and exclusive ends.

| Stream | Common raw frames | Peak | Clipped samples | Total bytes | Reported bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Aggregate | 586,880–3,673,880 | .036314 | 0 | 30,248,960 | 30,141,440 |
| Station | 110,208–3,197,208 | .040228 | 0 | 26,199,040 | 26,199,040 |

The aggregate signal sidecar starts at packet 33, file frame 147,840.
It omits the initial 33 packets of the 841 reported. The station ledger
contains all 731 packets from zero. The aggregate file also contains
107,520 bytes beyond the reported prefix. Both defects lie outside the
common interval. The available ledgers and raw files support the common
waveform observation, but complete recording verification remains open.

Independent readback verified the raw hashes, common ranges, extra tail
and all 12 WAV hashes and exact PCM slices in the adjacent
`little-bells-dual-witness-smoke-alternate-d8a095c1795e-listening/index.json`.
Its SHA-256 is
`4b87edfab48e907555e8c296c853f08ab99c452a3cec0a50e9c2f13a63569dda`.
Six original-gain pairs cover representative, quiet, flagged and late
peak intervals. The owner reviewed the first flagged pair and quiet station clip.

Reviewed local correction `156b9256` passed 36 focused tests. It seals
PCM writes, checks exact file sizes and packet counts, saves both full
ledgers from packet zero and reports a separate concurrent run disposition
alongside the legacy result. Workload acceptance and physical playback remain open.

### Corrected Little Bells smoke

The `156b9256` runner on `b2969ca4` in Chromium 159.0.8154.6 recorded
70 seconds of common witnessed coverage at 44.1 kHz. Strict workload
capture stopped at 57.6 seconds and remained incomplete. Readback verified
all 1,579 packets and both complete PCM hashes. The aggregate ledger held
847 packets and 30,356,480 bytes. The station ledger held 732 packets and
26,234,880 bytes.

Under the same ordinary build directory, the
`little-bells-dual-witness-smoke-alternate-156b92565618/` report
`generative-fm-little-bells-01-cold.json` has SHA-256
`395a35453e1ef66bed0c9d5fda1533727fa7c6f48be2585f291c298fe22099fc`.
The adjacent `little-bells-dual-witness-smoke-alternate-156b92565618-readback.json`
has SHA-256
`71f986f4779d1088db58fc5daabd5b5d5f6c708dbe48d358e456a8a1eb8ed2d8`.

For the earlier `d8a095c1` smoke, the owner answered “No” to hearing
clicks, sudden breaks or distortion in the first flagged mix and station
pair and the quiet station clip on the Dell laptop 25 built-in speakers.
Fade assessment and overall quality remain open.
The receipt `test-results/music-performance-275/299/owner-2026-12-26-little-bells-mix-first-flag.json`
has SHA-256
`f2ce3ca94743213b5d4a43693b7e4e9486ef6b0ea293475ed6701b375278a702`.

On the same speakers, the owner reported “No issues heard” for clicks or
unexpected breaks in the original-gain mix and isolated station pairs
for flags 3 and 4. Both listening receipts cover only `d8a095c1` excerpts.
The four later WAV hashes matched the receipt
`test-results/music-performance-275/299/owner-2026-12-26-little-bells-mix-later-flags.json`
with SHA-256
`a2e1e7d1af6b9154c984dfc4b8333dd910435d127c677d5f99a4bf1cfa25b9e6`.

### Single-station witness sealing

Independent Codex review covered the three QA files in
`156b9256..c02d0f1c`. All 54 focused tests passed. The runner now seals
the aggregate stream before awaiting pending writes for single-station
captures and preserves the packet-zero ledger including pre-Play frames.
The regression exercises both aggregate-only and dual witnesses, including
late packets and a rejected write. The [Stratospheric hold](2026-12-22-music-performance-292-priority-stations.md#december-26-stratospheric-hold-start)
verified 1,800 seconds of witnessed PCM. Legacy capture remained incomplete.

### Runner startup cleanup

CodeRabbit 6511585614 identified a browser leak on early setup failures.
Local correction `483a642a` puts profile writes and CDP setup inside the
cleanup scope. The runner closes an acquired browser and finalizes the
trace while preserving the original run error if cleanup also fails.
Independent Codex review cleared the change. Lint and 43 focused tests passed.
