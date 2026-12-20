# Music performance measurement harness

Ticket [#276](https://github.com/dsbowersock/atmoshaper/issues/276) establishes the collection method for the [approved music performance plan](../superpowers/plans/2026-12-20-music-station-performance.md). It uses the existing `/music` user journey and the [installed Android Music and Downloads journey](2026-12-20-music-performance-native.md). The harness lives under `scripts/music-performance/` and uses real station media without publishing or changing media. Results are local engineering evidence until the individual station and physical listening gates are met.

## Browser reference procedure

Prepare the isolated Browser QA artifact using the repository scripts. Its provider environment is inert. Start the preview on port 3000; if occupied, use an available loopback port and record the alternate port. The measurement command accepts only a loopback preview origin.

```sh
npm run prisma:generate
npm run build:browser-qa
npm run start:browser-qa -- --port 3000
```

In another shell generate the inventory from the real catalog, then run the independent signal calibration.

```sh
npm run music:performance:web -- --inventory --output test-results/music-inventory
npm run music:performance:calibrate -- test-results/music-calibration
npm run test:music-performance
npm run lint:music-performance
```

The inventory lists stable id, title, category, individual pinned generator version, source type, web route, native eligibility, native delivery paths, requested instrument groups, and public sample-index and download-manifest format paths. At the approved baseline it contains 58 web entries and 57 native entries. The synthesized `mlab-proof-drone` is the sole web-only station. The npm commands accept a fresh local evidence directory per run. The catalog is emitted with every browser campaign.

The modern automated reference uses desktop Chromium with a 1440 × 900 viewport and a fresh anonymous browser context per attempt. The profile records the browser version, OS release, processor model, CPU count, host memory, source revision, local Next build id, origin, network settings, and whether Chromium was headed. Record overlapping processes and workloads with `--host-workload`. Use `--headed` for an available local display. Exact tested physical device, OS, browser and output route belong in the station report. Desktop Chromium cannot substitute for iPhone Safari, Moto X, Galaxy Note 8, S22/S24, installed Android or actual headphones/speakers. Record unavailable devices explicitly.

The CDP network profiles apply configured download/upload limits and delay to the browser session, including local route requests. They do not measure ISP throughput or physical RTT.

| Profile | Download and upload | Configured latency |
| --- | ---: | ---: |
| Modern reliable | 25 Mbps | 30 ms |
| Moderate | 5 Mbps | 75 ms |
| Constrained | 1 Mbps | 150 ms |

Run at least twenty independent cold and twenty warm starts per station. The default includes the cached-media start as well. Specify one or more `--station` values to assign a cohort. Omitting station arguments runs the full catalog. The minimum hold defaults to five seconds after readiness. The independent first-signal observation continues up to 45 seconds after readiness when necessary; increase `--first-signal-wait` for a station with longer authored opening rests. Results without a detected threshold remain observations with a bounded duration and unavailable first-signal value. They are included in the attempted-start denominator. Record longer listening analysis before classifying a musical rest or technical failure.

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

The worklet measures every sample in approximately 100 ms windows, with per-context render frame positions, count, sum of squares, peak, largest adjacent difference per channel, full-scale sample count and above-threshold frames. The detector marks zero-threshold windows, `abs(sample) >= 1` clipping candidates and adjacent differences of at least `0.25` as review candidates. Separate contexts and missing render frames remain distinguishable. These thresholds screen for suspicious events; they do not prove a pop, distortion or interruption. A quiet instrumental recording may naturally cross the threshold slowly. A short loud attack may have a large sample difference by design. Long silence can be composition, deliberate Stop, a station handoff, interruption, capture suspension or a defect.

For a 30-minute station hold, or a demanding 90-minute run, enable raw stereo PCM recording. Keep generated evidence outside tracked source and reserve at least 635 MB per 30 minutes at 44.1 kHz stereo Float32 (plus logs). The window/frame offsets and context sample rate allow extraction of unmodified source intervals. Each file is interleaved Float32 little-endian with two channels; do not assume 44.1 kHz when the capture record names another sample rate. Record monitor errors, missing frames, initial attachment and incomplete intervals. Browser suspension or physical/OS underruns can evade a destination signal tap and require physical evidence.

```sh
npm run music:performance:web -- --station generative-fm-little-bells \
  --attempts 1 --condition cold --seconds 1800 --raw \
  --output test-results/little-bells-session
```

The browser CDP network side records request intents, response and completion times, media/cache/service-worker indications, content type, status and transferred encoded bytes. Media counts are page-level and may include opportunistic prewarm for other stations; the runtime startup event gives selected-station group requests, batch counts, cache hits, chosen format, preparation wait, Tone start, piece activation and scheduling. The real WebAudio decode observer records each native decode's encoded bytes, duration and decoded float allocation bytes. OfflineAudioContext render timings and byte counts expose browser-time instrument rendering work. Overlapping phase durations are not additives. A zero-time `prepareWaitMs` describes completed prewarm, not zero module/index work. Cached-media and warm measurements keep the actual request and buffer-cache observations.

CDP `Performance.getMetrics` samples renderer heap and task-time counters. Browser-level `SystemInfo.getProcessInfo` samples process CPU counters and Linux procfs RSS. Retained values are sampled after Stop and its cleanup delay, not forced GC or true decoded sample retention. Observed process CPU seconds cover recorded PID intervals; processes appearing/disappearing between snapshots cannot be accounted for exactly. RSS may double-count shared pages, and peak memory is a sampled peak. The raw receipts retain process counters so later station comparisons use identical semantics. The observer and encoder impose measurement cost; keep the same capture configuration in comparable baseline and candidate runs. Avoid unrelated host work during official reference runs. The Android method records native resources separately.

## Concurrent use and switching

The app owns one global player. Concurrency uses the actual mixer with a station foundation and White noise as two layers, followed by the Music visualizer with moving In Transition background and Clock enabled. Four `--switches` exercise alternating Next and Previous station actions without Stop/restart and record before/after player identities and the full output waveform. A workload run is separate from the ordinary cold/warm reference. For a demanding 90-minute run use `--seconds 5400` and retain waveform plus visibility and layer receipts.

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

Baseline runtime source `0a9c9915` (the approved specification-only commit `1db51ec5` does not change runtime). Browser QA build `XXlLwGlPoU44af_sdI2ug`, DAKS desktop Chromium headless, local server on port 3014 because port 3000 hosted a separate preview. Evidence path `test-results/music-performance-275/276/` in the shared checkout. Full benchmark receipts include raw run metadata. Some demonstration runs overlap the sustained recording and native build/emulator work and therefore do not certify an otherwise idle reference host.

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

The `concurrent-r1` run recorded four real switches between Drone and 420hz Gamma Waves for Big Brain, then played an actual two-layer mixer (Drone and White noise) with animated In Transition and a visible Clock. It recorded 72.533 seconds of output with zero missing render frames, zero clipping and zero large-change candidates, and 64 below-threshold windows retained for listener review. Listening previews from the actual PCM use unnormalized 16-bit WAV copies while the original Float32 evidence is retained. The clips include cold Drone onset, Little Bells onset following an opening rest, and Moment onset; individual listener and physical-device outcomes remain separate evidence.
