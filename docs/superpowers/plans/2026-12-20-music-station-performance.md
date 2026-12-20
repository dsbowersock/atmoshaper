# Music station performance and playback quality

Status: Product design agreed through all 30 decisions on December 20, 2026. Baseline measurement and implementation remain pending.

## Goal and approved scope

Deliver prompt, dependable playback of the full music catalog. Review each station individually, including those that already perform well. Preserve its live generative composition, musical character, intentional pauses and natural instrument attacks.

The catalog has 57 Generative.fm stations (Observable Streams and 56 packaged pieces) and the web-only, locally synthesized Drone. The approved full-catalog review covers all 58 web entries and the 57 supported native Android stations. Generate the audit inventory from `getPlayableAtmosphereStations` and identify native eligibility through `hasNativeStationPlayer` so the scope follows the actual product catalog.

Cover online web playback, native Android connected playback and downloaded stations. Verify sustained audio under realistic concurrent use of Clock backgrounds, the visualizer and the Atmosphere mixer.

Measure the interval from the user's Play action to the first audible music, and measure station readiness independently so intentional musical pauses are represented accurately. When switching stations, keep the current station playing until its replacement is ready, then crossfade smoothly to the new station.

## Performance and quality standards

- Target first audible music within 2 seconds on a modern device with a reliable connection, with at least 95% of cold starts within 3 seconds. Record intentional opening pauses separately. Target previously prepared station playback within 1 second.
- Include the Moto X Pure Edition, Galaxy Note 8, S24 Ultra, desktop browsers and iPhone Safari where available. Test native Android on supported OS versions and web playback on the older devices where the website runs.
- Test every station for at least 30 minutes. Run selected demanding stations for at least 90 minutes under realistic concurrent workload.
- Require automated audio analysis and human listening for unintended pops, clicks, clipping, distortion and interruptions. Preserve intended transients and musical silence.
- Compare controlled 25 Mbps, 5 Mbps and 1 Mbps connections with realistic latency. On constrained hardware or connections, stable, artifact-free playback takes priority over the startup target.
- Apply the same cold and warm startup goals to downloaded stations, including after restarting native Android in airplane mode. Retain compatibility with existing downloads and their integrity checks.
- Record before-and-after startup across fresh loads, browser or media-cache loads, same-session replays and verified downloaded playback. Measure CPU, memory, network requests and delivered/downloaded size for each station.
- Classify every detected audio discontinuity as an intended musical event or a playback defect. Acceptance requires zero unexplained audible artifacts over the defined tests.
- Verify screen locking, supported background playback, incoming calls, Bluetooth routing, headphone disconnection and network changes. Confirm appropriate recovery according to the platform's audio interruption behavior.

## Approved optimization direction

See [Station preparation and continuous handoff](../../decisions/0007-music-station-preparation-and-handoff.md) for the architecture decision and trade-offs.

- Prepare expensive instrument effects in advance and deliver compatible optimized samples while generating the composition live. Compare the changed instruments against the existing musical sound and verify actual playback before acceptance.
- Intelligently prepare likely station selections, reuse loaded samples and limit memory consumption according to device capabilities. Respect bandwidth constraints and data-saving preferences.
- Reuse shared audio samples when recordings and processing are identical. Evaluate audio format, compression settings and sample size individually, with listening comparisons before accepting changes.
- If the requested replacement station fails to load, keep current music playing and provide a retry option.
- On devices that cannot sustain overlapping station output smoothly, fade the current station out and immediately fade the ready replacement in.
- The most recent station selection wins. Cancel obsolete preparation wherever practical. Volume, mute, pause and stop apply smooth gain ramps while keeping controls responsive.
- During preparation, retain the current station's player identity and show the pending station and its loading progress with a cancel action. Optimized saved packs are optional updates and keep the previous verified download playable until the replacement has been fully verified and committed.
- Document performance and compatibility for each station and provide customer-facing guidance for reproducible device limitations.

## Existing evidence and investigation candidates

- The web delivery pipeline already supports compressed Opus, AAC and MP3 indexes with WAV fallback, targeted prewarm, bounded sample request batches, decoded buffer reuse and a 1.2-second station handoff fade. The existing handoff begins fading the current station before the next is ready. See [Audio runtime](../../wiki/atmosphere-audio.md#generativefm-adapter-runtime).
- Historical desktop Chromium measurements reported cold/warm scheduling times of 1.106 s/19.6 ms for Observable Streams, 296 ms/14.4 ms for Little Bells, and 14.424 s/15.386 s for Moment. Moment was slow during activation even when every requested source buffer was cached. These are historical measurements of readiness, not first audible sound. See [August startup evidence](../qa/2026-08-14-atmosphere-startup-responsiveness.md).
- Installed package source inspection shows 37 of 57 pieces import prerendering utilities. Moment and Awash request rendered or source instrument keys and use browser-time effects rendering when rendered keys are absent. Six stations already have hosted rendered instrument keys. Measure actual rendering cost and verify fidelity before preparing new optimized media.
- The web decoded-buffer cache retains buffers by audio context without an explicit byte budget. The native player uses its own service-owned WebView, verified download storage and a separate fetch/decode path. Inspect cumulative memory use, request scheduling, cancellation, repeated loading and playback pressure in both environments.
- Abrupt gain updates, source boundaries, note scheduling, clipping, codec boundaries and audio underruns are candidates for artifact investigation. A source-level risk does not establish an audible defect. Existing tests establish lifecycle and output activity, and sustained signal capture and listening are needed for quality acceptance.

## Audit and measurement procedure

Use a reproducible catalog-driven harness exercising the actual `/music` user journey and the installed Android station player. Capture the catalog and source revision, playback entry point, device and OS/browser or app version, sample format, connection setup, cache condition, station identity, elapsed time and outcome for each run. Keep physical listening and instrumented evidence attributable to the corresponding run.

For startup, measure from the accepted Play input to first audible musical output and to readiness. Capture the time spent on module loading, index and manifest resolution, media fetching or local reads, decoding, instrument rendering, graph construction and scheduling as the runtime permits. Use real audio samples for performance and listening measurements. Synthetic fixtures remain useful for repeatable ordering and failure tests. Calibrate signal detection against silence and quiet station output, retain raw time to first sound and annotate intended opening rests when interpreting the target.

Use these startup conditions for the reference runs:

| Condition | Setup |
| --- | --- |
| Fresh cold | New app/browser session without retained station media or decoded samples. Measure normal page prewarm and a separate deliberately unprepared start. |
| Cached media | Previously fetched media, after runtime restart with no retained decoded buffers. |
| Warm replay | Stop and replay in the same audio context or service session with normal cache reuse. |
| Downloaded cold/warm | Verified saved pack, including app restart in airplane mode, then replay in the same session. |

Use at least 20 cold and 20 warm attempts per station on the modern reference profile for the initial percentile comparison. Record the distribution and success rate, and repeat readings near a target or with unexpected variability. Establish the comparable cached-media and downloaded baselines, and screen other device/network profiles across the catalog before extending measurements for problem cases. Record bandwidth, latency, cache and workload conditions exactly. Report a latency miss as a miss, including on a slower device where stable playback is the higher priority.

During each station's minimum 30-minute playback, capture output signal continuously when the platform permits and evaluate peaks, clipping, abrupt sample differences, unexpected dropouts, scheduling irregularities and resource growth. Calibrate detection with known clean and deliberately defective signals. Listen to the approved musical material and flagged regions. Use reproducible random sequences or equivalent controlled comparisons where the generator permits them. Extend demanding stations to at least 90 minutes under concurrent Clock, visualizer and mixer activity. Include repeated switching to detect accumulated memory or audio graph retention.

Use installed physical devices for audible and interruption acceptance where available, including output-route changes. Browser emulation, synthetic tests and Android emulator runs supply additional reproducible engineering evidence. Record unavailable device scenarios as open acceptance items.

Each station's evidence must contain:

| Item | Evidence |
| --- | --- |
| Identity and delivery | Stable station id, playable platform paths, pinned generator version, requested instrument/sample groups, rendered assets and supported formats. |
| Startup | Baseline and optimized first-audible, readiness and phase durations by cache, device and connection condition, including failures. |
| Resources | CPU, peak and retained memory, network request counts, actual transferred bytes, decoded sample size and saved-pack size where applicable. |
| Audio | Duration and workloads, flagged event times and dispositions, listening outcome and comparison with the prior musical behavior. |
| Lifecycle | Station replacement, failure and retry, cancel/supersede, transport controls, interruption and offline recovery outcomes. |
| Disposition | Passed, outstanding defect or measured compatibility limitation, with evidence and the next action. |

## Implementation sequence and ownership

### 1. Establish the full baseline

Inventory the catalog and generator package inputs from `lib/atmosphere/stations.js`, `generative-fm-catalog.js` and `generative-fm-piece-loader.js` and native eligibility from `lib/native-station-catalog.js`. Inspect sample coverage and package scheduling, envelopes, looping, reversal and prerendering. Rank startup, resource and quality findings from actual measurements. Use the historical Moment and Awash findings to guide early investigation, and Observable Streams and Little Bells as examples of existing rendered-asset paths. Review the additional synthesized Drone in the web path.

### 2. Improve shared preparation and delivery

Review and tune the web provider in `lib/atmosphere/generative-fm-provider.js`, `generative-fm-runtime.ts` and the native sample path in `lib/native-station-sample-source.js`, `lib/offline-media.js` and `native/web/offline-audio-runtime.ts`. Measure request batching, native read/decode serialization, buffer reuse and contention before changing them. Coordinate in-flight preparation so active audio remains stable, prioritize deliberate selections, and cancel or retire obsolete work safely. Set measured, device-appropriate cache limits and release unused buffers, while retaining buffers that are still in use. Keep opportunistic prewarm within the connection and data-saving policy.

### 3. Improve shared playback continuity

Review `components/providers/music-provider.tsx`, `lib/atmosphere/runtime-controller.js`, `generative-fm-transport-owner.js`, `generative-fm-runtime.ts`, the native service/player, and `lib/offline-station-transport.js`. Separate preparation from audible publication and cleanup, with the current station retaining ownership through pending loading. Verify candidate scheduling succeeds before committing the transition. Scope schedules, audio nodes and disposals so one retiring or failed graph cannot cancel the current station or a newer handoff. Use gain automation for starts, stops, user adjustments and transition fades, keeping mixer, Media Session and Android audio-focus state coherent.

Test A playing while B prepares, B failure, B cancelled, B then C selected rapidly, Stop while preparation is pending, and Stop during a fade. Explicit Stop must retire active and pending audio. On success, commit the newest ready station and fade/dispose the incumbent safely. The player reports the actual audible station and separately presents the pending request until transition. Preserve background and interruption behavior and the current platform's control ownership.

### 4. Optimize stations in measured priority groups

Use the existing render-plan and encoding/media staging workflows (`lib/atmosphere/generative-fm-render-plan.js`, `scripts/atmosphere-generative-render-plan.mjs` and the audio-format pilot) as the starting point. For each candidate, trace exact package note coverage, effect settings and render options; reproduce compatible rendered assets with source provenance and checksums. Compare unoptimized and prepared outputs for musical fidelity and startup benefit. Evaluate encoding sizes, decode costs, timbre, transient behavior, silence and loop boundaries on supported formats. Deduplicate only byte-identical assets or demonstrably identical source-and-processing outputs. Preserve station-specific instrument groups and retain compatible fallback coverage.

Prepare immutable, versioned media updates so existing downloads and current published references continue working. Validate optional download updates, interrupted and failed writes, previous pack readback, successful replacement and offline restart. Keep existing verified packs available until atomic replacement succeeds. Verify the published metadata/asset relationship and retain rollback identifiers before any separately approved media publication.

### 5. Regressions and catalog acceptance

Extend the existing provider, runtime, media-delivery, native-source, transport and browser music tests using their established fixtures and entry points. Include focused regression cases for every confirmed defect. Run `npm run test:generative-media-delivery`, relevant native and lifecycle tests, typecheck and lint, then the full relevant web and Android CI checks. Keep deterministic defect regression tests in routine CI. Run the full-catalog real-media, physical listening and long-duration measurement campaign as recorded acceptance evidence, with targeted repeat runs after changes.

Complete each group with its before-and-after station evidence and balanced source review under [the repository review rules](../../wiki/code-review.md). Keep results for stations that require no code or media change. Complete the project once every catalog entry has a reviewed disposition, the approved quality standards have been met on supported paths or specific verified device limitations are documented, and the optimized startup targets and remaining gaps are reported. Supply customer-facing compatibility guidance supported by actual device evidence.

## Publication boundary

The agreed design covers audit and implementation planning. Media/provider changes, production deployments and release operations require the project's separate authorization. Complete both Codex and CodeRabbit review coverage and relevant CI before merging application changes.

## Implementation tickets

The owner approved the 24-ticket breakdown in [issue #275](https://github.com/dsbowersock/atmoshaper/issues/275). All 24 are published sub-issues labeled `ready-for-agent`, and all 39 native blocking edges have been verified. Rank-based station assignments are frozen by the catalog baseline ticket before optimization begins.

| Sequence | Issue | Work | Blocked by |
| ---: | --- | --- | --- |
| 1 | [#276](https://github.com/dsbowersock/atmoshaper/issues/276) | Establish the music performance testing harness | None |
| 2 | [#278](https://github.com/dsbowersock/atmoshaper/issues/278) | Audit treatment-room starters | #276 |
| 3 | [#280](https://github.com/dsbowersock/atmoshaper/issues/280) | Audit piano, bells and mallets — A | #276 |
| 4 | [#279](https://github.com/dsbowersock/atmoshaper/issues/279) | Audit piano, bells and mallets — B | #276 |
| 5 | [#277](https://github.com/dsbowersock/atmoshaper/issues/277) | Audit drones, strings and cinematic beds — A | #276 |
| 6 | [#281](https://github.com/dsbowersock/atmoshaper/issues/281) | Audit drones, strings and cinematic beds — B | #276 |
| 7 | [#282](https://github.com/dsbowersock/atmoshaper/issues/282) | Audit nature and field textures | #276 |
| 8 | [#283](https://github.com/dsbowersock/atmoshaper/issues/283) | Audit rhythm and experimental stations — A | #276 |
| 9 | [#284](https://github.com/dsbowersock/atmoshaper/issues/284) | Audit rhythm and experimental stations — B | #276 |
| 10 | [#285](https://github.com/dsbowersock/atmoshaper/issues/285) | Consolidate catalog findings and rank optimization priorities | #278, #280, #279, #277, #281, #282, #283, #284 |
| 11 | [#286](https://github.com/dsbowersock/atmoshaper/issues/286) | Optimize web sample delivery and caching | #285 |
| 12 | [#287](https://github.com/dsbowersock/atmoshaper/issues/287) | Optimize Android connected and offline preparation | #285 |
| 13 | [#288](https://github.com/dsbowersock/atmoshaper/issues/288) | Smooth web playback controls and station handoffs | #286 |
| 14 | [#289](https://github.com/dsbowersock/atmoshaper/issues/289) | Smooth Android playback controls and station handoffs | #287 |
| 15 | [#290](https://github.com/dsbowersock/atmoshaper/issues/290) | Support optional optimized station download updates | #287 |
| 16 | [#291](https://github.com/dsbowersock/atmoshaper/issues/291) | Optimize priority stations 1–3 | #288, #289, #290 |
| 17 | [#292](https://github.com/dsbowersock/atmoshaper/issues/292) | Optimize priority stations 4–11 | #291 |
| 18 | [#294](https://github.com/dsbowersock/atmoshaper/issues/294) | Optimize priority stations 12–19 | #291 |
| 19 | [#295](https://github.com/dsbowersock/atmoshaper/issues/295) | Optimize priority stations 20–27 | #291 |
| 20 | [#293](https://github.com/dsbowersock/atmoshaper/issues/293) | Optimize priority stations 28–35 | #291 |
| 21 | [#296](https://github.com/dsbowersock/atmoshaper/issues/296) | Optimize priority stations 36–43 | #291 |
| 22 | [#298](https://github.com/dsbowersock/atmoshaper/issues/298) | Optimize priority stations 44–51 | #291 |
| 23 | [#297](https://github.com/dsbowersock/atmoshaper/issues/297) | Optimize priority stations 52–58 | #291 |
| 24 | [#299](https://github.com/dsbowersock/atmoshaper/issues/299) | Verify full-catalog playback and device compatibility | #291, #292, #294, #295, #293, #296, #298, #297 |
