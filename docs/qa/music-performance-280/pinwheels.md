# Pinwheels baseline (#280)

Station `generative-fm-pinwheels`, generator `5.2.0`. See the [cohort inventory](index.md) for delivery groups and configured format coverage. Exact ignored local receipts are in `test-results/music-performance-275/280/` under the campaign names below. All timings are digital destination threshold estimates and observed readiness. Human opening-rest and audio-quality classification is open unless recorded separately.

## Web startup observations

| Campaign and condition | Observed signal / attempts | Complete captures | First signal p50 / p95 (ms) | Ready p50 / p95 (ms) | Signal ≤2s / ≤3s / ≤1s | Left censored |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinwheels-hold` / cold | 1/1 | 0 | 6,495.96 / 6,495.96 | 2,300.00 / 2,300.00 | 0 / 0 / 0 | 0 |

Readiness and first signal describe separate observations. Percentiles use nearest rank over finite measurements while the attempt denominator includes all failures. Capture completeness has a separate count. All reference attempts are on the shared DAKS host.

## Web resource and preparation observations

The table reports p50 / p95 over available recordings. CPU seconds and peak/retained RSS refer to sampled browser processes; RSS may double-count shared pages. Decode/render bytes describe allocation work. Network includes page requests and possible opportunistic prewarm. `—` denotes unavailable evidence.

| Campaign / condition | Preparation wait / piece activation p50 (ms) | CPU seconds p50 / p95 | Peak / post-Stop RSS p50 (MiB) | Requests / media-cache hits p50 | Network / media transfer p50 (MiB) | Decode count / MiB / ms p50 | Render count / MiB / ms p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinwheels-hold` / cold | 0 / 2,270 | 2,918 / 2,918 | 1,196 / 1,191 | 212 / 25 | 16.83 / 15.70 | 24 / 114.86 / 2,769 | 0 / 0.00 / 0 |

- `pinwheels-hold` / cold. Actual format opus: 1; prewarm used 1/1 preparation records; index release by Play 0/1. Sample URL count/cache-hit count p50 23 / 0. Tone start/schedule p50 (ms) 0 / 1. Outcomes capture-incomplete: 1. Proven build `B3hlpYW4BLc82tPPTT1b7`, source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`.

## Thirty-minute digital hold and audio candidates

- `pinwheels-hold` / cold. Capture outcome `capture-incomplete`. Requested 1800 s; wall-clock after first signal 1,800.04 s; contiguous rendered coverage 6.33 s; all captured windows 1,809.98 s. Peak 0.06347, maximum adjacent sample difference 0.00656; 0 full-scale samples, 0 clipping windows, 0 large-change windows and 12790 below-threshold windows (includes controls and opening). Missing 6272 and overlapping 6272 render frames. Capture discontinuities are separate from audible playback defects; see the cohort known-sample calibration. Guarded recorder reported zero probe errors, expected and available snapshot bytes both 639,672,320, and final flushed raw bytes 640,353,280.
  - Indexed 37 original-gain excerpts in `generative-fm-pinwheels-01-cold-listening/index.json`, with 12,759 below-threshold windows and 51 frame-boundary candidates in the index, grouped into two quiet regions and 45 discontinuity groups. The original raw capture SHA-256 `345deee27e67ff28be5f979b92d769d15a749815e39b1ee261768fe284f634b6` matched decompressed readback `345deee27e67ff28be5f979b92d769d15a749815e39b1ee261768fe284f634b6`. Compressed file `generative-fm-pinwheels-01-context-0.f32le.zst`. Each event remains pending listener disposition. Owner shortlist: `context-0-036-representative-unflagged.wav` (early music), `context-0-037-representative-unflagged.wav` (last audible passage), `context-0-026-below-threshold-window-begin+capture-discontinuity.wav` (transition into silence), `context-0-029-below-threshold-window-middle.wav` and `context-0-035-below-threshold-window-end.wav` (middle/late silent passages).

## Sustained zero-output defect candidate

At 510.609855 seconds after the first detected signal, the digital destination output became continuously zero through the final Play-to-Stop interval. Window-start clock analysis counts 18 quiet windows before Play, 63 during opening, 12,695 after onset while Play was active, and 14 after Stop. All 12,695 consecutive active-tail windows (56,873,600 frames, 1,289.65 seconds of capture) have peak exactly zero and RMS zero. The last preceding above-threshold window contained 805 above-threshold frames, peak 0.00025519, raw file frame offset 23,018,240. The indexed active silence spans raw file time 522.057–1,811.673 seconds. The harness records only the initial trusted Play and Playing state followed by Stop at 1,813,893.10 ms; it records no user control changing the station before this Stop.

The same receipt's browser-error list reports `Error: No available buffers for note: NaN`. It preserves the error string; the harness did not timestamp individual page errors, so the exact error-to-silence ordering remains to be verified. This is a measured long zero-output/failure candidate while a live scheduled chain should continue, beyond the short authored pinwheel inter-note pauses. A separate 15–30 minute repeated hold on the exact current build/profile is required to assess recurrence.

Source hypothesis for the later ranked investigation: the installed generator `@generative-music/piece-pinwheels` version 5.2.0 declares a shared `OCTAVES=[3,4,5]` array. On the two-successor branch it shuffles `OCTAVES` and pops two entries to construct tonic names; installed `shuffle-array` version 1.0.1 uses the input array in-place with default options. Repeated successor branches can deplete the module-level octave array and eventually yield an undefined octave. This provides a concrete path to investigate alongside the observed invalid-note error and loss of output. The current measurements do not prove which branch produced the particular error. No generator or scheduling changes were applied.

## Installed Android connected and downloaded observations

Pending guarded API 36 emulator evidence. Native cached-media control is unavailable because intercepted media responses use `Cache-Control: no-store`. Physical devices remain open.

## Baseline disposition

Open; prioritize the actual sustained zero-output candidate and invalid-note browser error for catalog ranking and repeated observation. The direct source piano sampler avoids offline instrument rendering in this sample, while cold signal 6.496 s and readiness 2.300 s still miss the first-music goal. Continue modern cold/warm and media-cached measurements plus native paths. Preserve the authored accelerating/decelerating pinwheel timing; any later fix requires a bounded recurrence and musical-fidelity comparison. Pending human disposition of capture candidates and representative clips, remaining physical-device coverage, and selected demanding-station concurrent workload stress are recorded separately in the acceptance plan. The station runtime and media remain unmodified.
