# #289 Android station handoff and playback controls

## Engineering scope and source identity

This work follows the reviewed #287 native preparation path and the #289
handoff acceptance criteria. The archived comparator is the clean #287 APK
from source `808ec3c82443ab4284c94d9faceb82d0d0b826e8`, SHA-256
`25f1470281233144d790c8fe406edbae3cc217606172564e17907a6c183a26f6`.
Readback found no native or shared runtime application source changes between
that revision and the #287 integration baseline. The final measured combined
APK includes independently integrated #286 and #290 at source
`55d4b2b3aa9c6613226be53a9a6b8f0dab6084e7`, SHA-256
`1eb2963723ed6bc988eb923a2adf73f0f806c01e2fd8169c9a41ecef338d24b8`.
Its clean source-bound build proof records assembly and lint success.

The foreground service remains the single Android focus/notification/audio
owner. Current playback and pending station revisions are separate. Pending
preparation has an indeterminate indicator or a reported generator percentage,
explicit cancellation bound to its request revision, and retry preserving
saved-only intent. The service does not publish a replacement identity until
the document confirms that the authorized candidate has scheduled and begun
its gain ramp. Same-incumbent and authorized-target reselections wait for
an outstanding acknowledgment so the latest intent survives either commit
or cancellation. Obsolete document and request messages cannot acquire
transport ownership.

A candidate activates with zero output while its incumbent plays. On devices
admitted for concurrent scheduling, the candidate schedules successfully before
the old station fades out and gain crossfade begins. On the conservative
constrained profile (Android low-RAM or low-memory indication, total memory
under 3 GiB, or less than 256 MiB above Android's low-memory threshold), the
incumbent first ramps down over 200 ms, ends its owned transport scope and
schedule, and the ready candidate schedules and ramps in. The incumbent
fully deactivates immediately after successful replacement scheduling. Its
activated graph remains available through the synchronous scheduling attempt
for rollback. A late schedule failure can therefore cause a short fade down
and recovery; the incumbent schedule is restarted and its gain restored if
the package supports that recovery. Failed recovery is handled as a distinct
service failure. Both graph working sets can coexist during preparation, and
a package's already ringing voices may survive its end callback briefly until
full deactivation. Constrained acceptance supports the bounded scheduler/gain
handoff and observed retirement. Hidden node/voice processing and peak graph
memory on limited devices remain open compatibility questions.

Pinned v5.2.0 package source supports representative rollback by separating
schedule-end and activation-deactivate. Aisatsana's end releases piano notes
while deactivate disposes the piano (dist/esm.js lines 3106–3134,
SHA-256 `d452b33aaadcf740803a51805ae185a938d58d645de27663f89ecae5a53e0aa6`).
Little Bells creates a schedule-local delay that end disposes; deactivate
disposes the glockenspiel (lines 186–207, SHA-256
`5d1894c9c86b0d9ccf8699bb62e43ed2f576c9e67c69b0ff7ef57765c9356537`).
Observable Streams recreates delays and its subscription on schedule; end
disposes those devices, releases notes and unsubscribes, and deactivate
disposes instruments (lines 351–405, SHA-256
`ec3270b3428c7c4806f17abce86547c6c0459b2c903c2f94413518508d39b587`).
Utilities v5.2.0's wrapper permits rescheduling after end and rejects
scheduling after deactivation (lines 509–573, SHA-256
`a8026a41b9faca5b5049874c190c51ff2943922666f0dfaed55164a1dd38b824`).
The deterministic regression covers the failed-schedule rollback, cancellation
and Stop during the sequential window; a real forced late-schedule failure in
each pinned package remains unmeasured.

Play and station retirement ramp gain, Pause/Resume ramps the shared output
over 80 ms, and whole-service Stop revokes all ownership immediately while
allowing up to 250 ms for output retirement before closing the WebView.
Existing mixer layer volume behavior remains ramped by its adapter. Android's
output-becoming-noisy receiver requests an appropriate pause on that platform
event. No public station identifier, generator, provider media or saved-pack
format was changed.

The supported #287 review finding about physically unsettled obsolete reads
was addressed through station-scoped native HTTP cancellation. The service
document adds a validated local revision marker to station fetches; the
dedicated interceptor strips it to the original canonical media URL before
opening an upstream connection. The process shares two physical Java HTTP
permits across retiring and replacement service documents. A canceled read
holds its permit until setup failure or stream closure. Closing a candidate's
HTTP connections occurs on worker threads, and active response readers cancel
on their AbortSignal while awaiting actual cancellation settlement. The
existing #287 JavaScript compressed read/decode and cache budgets remain
in place. A browser decoder or underlying OS connection operation that
cannot settle immediately can keep its admission occupied until its actual
settlement; the service retains the bounded incumbent-aware request policy.

### Hosted review follow-up

Review 6460108696 identified a stale Retry command that could supersede a newer
selection. A Retry now matches the current failed station ID and request
revision before reaching Play, and preserves the failed request's saved-only
mode. Ordinary Play still takes the caller's station and mode. Request revisions
remain distinct across service recreation in the same process because the failed
pending record can outlive its original service. The focused Android regression
covers mismatched IDs, revisions, and nonfailed requests. The native command
sender also rejects already-stale Retry callbacks before requesting foreground
service startup, so a rejected launch cannot publish an obsolete station ID.
A focused test exercises that failure path and ordinary Play dispatch. Installed
verification of these corrections remains open.

The review also identified that the service document's `stationWork` waits for
an invalidated activation to settle and retire before admitting another candidate.
An upstream piece can still be performing an offline render after all source and
sample permits are free, and its activation promise does not expose a general
abort operation. Bypassing that wait would admit another potentially expensive
activation alongside the obsolete candidate and incumbent. The existing
deterministic held-activation regression intentionally requires serialization,
and the constrained installed run observed at most two activated graphs and one
active scheduler. The candidate admission rule remains in place. If a canceled
activation outlasts the next selection's 60-second startup watchdog while another layer
keeps the service document alive, the latest selection can fail without reaching
preparation. The next stress acceptance campaign (#299) must retain this as an
open latest-selection latency/cancellation case and distinguish time waiting for
retirement from actual preparation. A further improvement requires evidence for
a safe interruption boundary during third-party activation or admission of the
additional working set on the applicable device profile.

## Connected engineering observation

All installed runs were on the marker-bound synthetic API 36 emulator
`AtmoShaper_Music_Performance_API36` (5592), with both native and reference
measurement locks, the unchanged persistent 2G profile and actual guest memory
near 2.5 GiB. Wi-Fi and ordinary public catalog sources were used. Effective
native connection bandwidth remains unproven; the deliberate metadata hold
was a controlled debug-document gate, with no provider mutation.

The first archived baseline connected attempt failed before Play or PCM
capture. Its generated white-noise slider drag retained waveform peak
0.002920 instead of three consecutive exact-zero probes. This is a fixture
setup failure, with no playback defect disposition. The retained candidate
connected journey admitted a silent generated layer and captured 7,205,562
stereo 48-kHz S16 frames (150.116 s), 14,815 packets, two timestamp gaps,
zero partial packet bytes and no stream error. The gaps were near the
attempted display sleep/wake, after the last nonzero display-background probe
and before Pause; they remain candidate capture discontinuities.

The candidate completed the following actual installed phases with no
runner-reported journey failures.

| Observation | Isolated source and state evidence |
| --- | --- |
| Aisatsana incumbent, Little Bells metadata held | 11 probes all identified A; nonzero isolated A signal observed |
| B failed | 12 probes all identified A; nonzero isolated signal observed; pending failure/retry visible |
| B retry canceled | 11 probes all identified A; nonzero isolated signal observed |
| B actual metadata released then canceled | 11 probes all identified A; nonzero isolated signal observed; no live Java disconnect diagnostic was recorded |
| B superseded | 12 probes all identified A while held; Observable Streams alone became the latest scheduled station |
| Background | nonzero latest-station probe with launcher foreground |
| Pause/Resume | suspended context followed by resumed latest-station waveform |
| Stop with pending B | 13 post-ramp probes, null station and maximum mixer-output peak zero |
| Timed media-session Stop near sequential fade | guest commit observed 27.4 ms after invocation; host input dispatch/return 50.4 ms; service document subsequently closed |

Across 574 probes, the maximum observed scheduled station count was one and
the maximum observed station graph count was two. These interval probes and
the source's sequential scheduler boundary establish the observed policy;
they are not a hidden live-node or voice counter. The ready Observable
Streams candidate's connected preparation activated 209,012,096 bytes of
decoder PCM and used the bounded two sample pipelines; Aisatsana's connected
activation decoded 131,087,744 bytes. Their service preparation-to-scheduled
readiness measured 1,857.8 ms and 1,503.4 ms respectively, with Observable
Streams' preparation-to-authorization segment ending about 243 ms earlier.
The first measured threshold was a PCM signal candidate. The isolated source
analyser distinguishes current station signal from other output, while the
emulator records the combined digital output.

The timed Stop command has an observation bracket across two clocks, with
unmeasured transport latency. It cannot certify the exact audio-time point
of Stop within the 200 ms fade. Renderer termination code -1 was logged
near the closing command; similar code -1 receipts occurred on intentional
download-dialog/other renderer closures in both APK paths. This event remains
unclassified, and no unexplained-artifact or strict continuous playback pass
is claimed. The actual cancel after releasing metadata kept the incumbent
but did not log a live physical Java disconnect, so that event's physical
disconnect remains unobserved. The runtime and installed instrumentation
test separately establish the cancellation and process-level admission rules.

### Corrected baseline connected reference

The single fresh retry used the same archived APK and AVD, with runner-only
correction `3ede30d036805ec639c11d7b3797ed87de1dcc11`. It added a bounded
exact-minimum slider fallback and waited for the sleep state. The original
slider helper succeeded on this retry, so the fallback was unused. It
admitted three zero-waveform probes and completed 421 probes and 5,202,648
PCM frames (108.389 s), with 10,716 packets, zero reported timestamp gaps,
zero partial bytes and no stream error.

The ordinary connected selection of A and C reused the two verified packs
created by the intervening saved compatibility journey. The held Little
Bells B was still a network metadata request. The first candidate-connected
A and C were network preparations. This preserves a controlled comparative
hold/failure scenario and does not supply a matched network-startup delta.

During the archived held B, all 12 observed waveform probes had null station
identity and no threshold signal, and post-failure output remained null with
peak zero until A was explicitly restarted. The superseded B hold again had
12 null-station and no-signal probes. On the candidate, the corresponding
held, failure and superseded phases retained A with nonzero isolated signal.
The actual held PCM interval bounded by host receipt markers was 2.996 s for
the archived APK (peak 19 S16 initially, then approximately 2.5 s exact zero)
and 2.993 s for the candidate (peak 26 S16, threshold crossings in all 12
quarter-second regions). Post-failure PCM was 1.501 s of exact zeros in the
archived path; the candidate retained low-level nonzero signal across its
5.036 s interval (peak 8 S16, with some later regions below the threshold).
The clips use exact source frames; host receipt time is not an exact guest
audio event clock. The quiet portions still require musical listening and
classification. The archived retry also confirmed display sleep with
nonzero waveform probes, Resume and silent post-ramp Stop.

## Verified saved paths and compatibility

Both archived and candidate APKs exercised the ordinary Downloads selection,
post-force-stop airplane-mode playback, replacement, Stop, and pack readback.
The archived APK explicitly saved both packs before the candidate installation.
Airplane mode, Wi-Fi off and mobile data off were independently read back in
both journeys. No sample-fetch phases occurred. The 3,656,505-byte Aisatsana
and 11,237,510-byte Observable Streams packs preserved their exact revision and
byte-count metadata across the application upgrade and both playback sessions.

| Observation | Archived #287 | Combined candidate |
| --- | ---: | ---: |
| Aisatsana service preparation→scheduled | 589.3 ms | 634.2 ms |
| Observable Streams replacement service preparation→scheduled | 893.5 ms | 1,136.5 ms |
| Replacement accepted input→first observed waveform | 2,639 ms | 4,428 ms |
| PCM frames | 1,388,043 | 1,498,820 |
| Reported packet gaps | 6 | 4 |

The replacement retained the same service document in each journey. The
archived replacement showed three null-station probes before the seven
Observable Streams probes through first waveform observation. The candidate
showed four Aisatsana probes before the thirteen Observable Streams probes
through first isolated waveform observation, and a maximum active-scheduler
count of one. The candidate's approximately 243-ms additional service
readiness includes the approved constrained sequential transition. The later
first-waveform observation includes natural generative onset and observer
sampling and does not certify the first audible music. Both captures contain
packet gaps, so the saved engineering comparison does not establish strict
continuous physical audio acceptance.

## Synthetic display, call and focus

Initial candidate display-key press did not immediately confirm sleep.
A separate source-bound candidate capture subsequently confirmed
`mWakefulness=Asleep`, retained twelve running isolated nonzero Aisatsana
probes over about three seconds, and restored display wake.

The local emulator's incoming call command returned OK while its modem list
continued to report OK with no number. The candidate journey left the call
observation before a later synthetic telecom focus request occurred. Subsequent
readback proved the synthetic telecom service held a locked transient ringtone
focus request in MODE_RINGTONE with a started system ringtone. The three
following focus attempts (archived original and independent claimant, then
candidate original) failed before Playing and had threshold signal on frame
zero before Play. Those are contaminated setup observations, not evidence
about station interruption.

A marker-guarded GSM cancel did not clear ringing; a synthetic ENDCALL
input caused telecom to abandon focus at guest 11:24:18.216 and both actual and
requested audio mode became MODE_NORMAL, with no active telecom or ringtone
focus entry. The next candidate independent test was blocked before Play
because the display was asleep after End Call. A separate wake input restored
Awake. This fixture's call did cause system ringing, but the app was not
active through that event; no call interruption or recovery acceptance is
claimed. The synthetic audio shell help did not expose a supported wired
route simulation. Physical call, Bluetooth and headphone/route changes
remain open.

The bounded fresh retry then admitted exactly one independent-claimant
journey per APK with the display verified Awake, requested and actual audio
mode MODE_NORMAL, and no active telecom focus/ringtone stack entry before
launch. Both journeys reached initial Playing. However, both failed at
`NativeMusicJourneyTest.kt:94` while finding the external fixture's
`Claimant UID:` text after the helper launch. The helper Activity was
declared exported in the installed instrumentation APK, but the fixture
did not retain the actual launch response and could not verify its distinct
UID. No independent claimant focus request was observed. Both underlying
instrumentation logs explicitly reported one failure. Actual PCM frames
were 844,672 for the archived APK (six packet gaps) and 901,577 for the
candidate (three packet gaps), with threshold candidates after attachment
rather than frame zero; the whole-test captures lack precise Play and
focus event markers. These are working initial playback observations and
a claimant-launch fixture limitation, without a passing or failing
independent focus behavior comparison. Further physical and independent
claimant verification remains open; no additional fixture retry was
performed.

## Verification and evidence disposition

The final combined source passed Android lint and assembled both the preview
and instrumentation APK. The preceding combined source with unchanged
native-web/runtime logic passed 27 focused native contract/source tests,
offline-media, music-performance, both relevant lint scripts and TypeScript.
The final two-path Android correction was compiled and linted in the exact
measured APK, and its installed reselection test passed. The installed
NativeStationMediaRequestsTest passed both exact-marker/canonicalization
and cross-document physical-admission/disconnect regression cases.
NativeStationReselectionTest passed its deterministic current-request,
authorized-target, canceled/committed, no-incumbent and Stop/Pause cases.
The ordinary candidate NativeMusicJourneyTest run returned OK with both focus
tests assumption-gated off; idle native controls and catalog/search/credits
were active tests, with display wake overlapping this UI class.

The original synthetic fixture APK, radio values and persistent AVD config
were restored and verified after each measurement session. No physical
device, provider, production deployment or published media was modified.
Human listening acceptance of this source remains pending, along with
physical device/routes/calls, strict sustained continuity, under-pressure
voice/graph overlap, live transport disconnect observation and catalog-wide
acceptance. The owner did not supply listening feedback during these runs.

## Preparation cancellation and transition acknowledgment

The service presents a station as preparing, with revision-bound Cancel,
through sample loading and activation. A preparation Cancel reserves the
current request synchronously on the UI/service main thread before the
Android service command is dispatched. An intervening ready message cannot
authorize that request. Duplicate cancellation is disabled while the command
is queued, and a rejected dispatch releases the exact reservation. Once
the service authorizes the fade,
it presents the same request as “Switching to …” and closes preparation
cancellation before dispatching the authorization. The actual scheduled graph
still determines the incumbent identity through its correlated acknowledgment;
a sequential scheduling failure still restores the previous graph. Explicit
Stop continues to revoke both active and pending station ownership, and another
Play can supersede the transition through the existing newest-selection path.

This defines the visible transition boundary for the cancellation race identified
by CodeRabbit. An accepted preparation Cancel wins over a later ready message.
After authorization, a stale Cancel cannot clear the switching request while
the scheduling acknowledgment is in flight. Both control surfaces and the
service use the same revision and transition guard. The saved-only download
dialog exposes Stop during the transition, including while no output from the
replacement has been confirmed. The deterministic Android regressions cover
the preauthorization reservation, failed dispatch, stale Cancel against a
newer revision or an authorized transition, and saved-only Stop availability.
Installed execution and actual audio evidence of these corrections remain pending.

### Review 6465743973 interruption and transition Stop correction

The service can receive focus loss between the actual graph commit and its
acknowledgment. With confirmed incumbent or mixer output, an interruption now
requests cancellation of the authorized candidate and pauses the shared
transport while the candidate remains in Switching. A canceled or failed
acknowledgment produces the candidate's failed preparation and Retry. A commit
acknowledgment publishes the actual scheduled graph with the current paused or
interrupted status and clears only the pending row of that exact revision.
Subsequent station selections retain their own pending rows. Focus gain
continues to resume according to the existing transport intent. When no output
has been confirmed, interruption still closes the service and revokes the
unconfirmed document. Explicit Pause and Stop retain their normal behavior.

The download dialog labels its authorized transition action “Stop music” to
identify the station-wide intent while the incumbent may still play. Its
command includes the selected station and transition revision. UI dispatch
rejects conflicts with a newer pending row; the service validates the exact
revision even when a commit acknowledgment clears pending before Compose
redraws. A queued command can stop the same acknowledged active revision
while there is no newer pending or deferred selection. An obsolete transition
row cannot retire another station, and a stale command that starts an otherwise
idle service releases that instance without changing playback state. Ordinary
station Stop retains its existing command scope, and the mixer layer controls
retain their own sound IDs.

Focused Android regressions exercise the exact-revision commit acknowledgment,
interrupted transport state preservation, newer retry and pending rows, the
transition-specific Stop dispatch and stale delivery, and the existing
ordinary Stop dispatch. The actual service acknowledgment and command delivery
regression covers a visible Switching row whose pending state has already
cleared, stale revisions, superseding pending state and idle stale delivery.
The four-file native website contract suite passed.
The new Android instrumentation is scheduled for hosted and installed execution.
Actual focus loss during transition and physical listening remain open.

### Review 6466709462 station Stop and deferred selection follow-up

The saved Music dialog identifies both its ordinary station-wide action and
its authorized-transition action as “Stop music.” The ordinary action invokes
the existing global station Stop contract without passing a misleading row
identity. This preserves an intentional Stop of the incumbent and pending
replacement together, as required during a handoff. The Switching action
retains its exact transition revision. Both the native UI measurement and
saved handoff runners recognize this label and the former label on historical
installed comparators. They prefer the enabled, visible new label and only
apply this compatibility selection inside the Downloads music dialog.

A queued Switching Stop remains authoritative for the exact unresolved commit
if a direct Pause has already cleared the candidate and pending row. The
service checks the authorized revision before the acknowledged active revision,
and requires no newer pending, candidate or deferred selection before accepting
this no-row case. A Stop from another revision cannot retire that graph.

A focus interruption preserves the deferred Play until the actual authorized
graph acknowledges its outcome. If the exact station and saved-only mode
were fulfilled, the deferred choice is resolved without replay or a stale
Retry. If a different graph survived and the player is still paused or
interrupted, the newer selection becomes an explicit failed Retry with a fresh
request revision and its saved-only mode intact. A document loss with no
confirmed output likewise publishes that failed choice before revoking the
service document. If focus returned before the acknowledgment, the existing
reselection path can resolve the latest choice. Explicit user Pause and Stop
continue clearing unconfirmed deferred intent.

The focused instrumentation regressions deliver actual service commands and
seeded commit acknowledgments. They cover a queued Switching Stop after Pause,
rejection while a newer choice is deferred, actual committed or canceled
graph outcomes after transient focus loss, a matching saved-only commitment
without a stale Retry, and a terminal interruption with no confirmed output.
No foreground service, focus or audio engine is started by these deterministic
regressions. The four-file native website contract suite passed. Actual hosted
instrumentation and installed focus/transport acceptance remain pending.

### Missing commit acknowledgment

During preparation or after a reported station failure, the incumbent and
playing mixer layers continue. Once authorized, the replacement may already
have started its ramp. If no terminal reply arrives within ten seconds, the
service cannot establish which graph owns playback. It closes the shared
WebView, releases focus and deactivates the media session. The station and
all mixer layers show Failed. An unchanged pending selection retains its
revision and saved-only choice for manual Retry. A deferred Play receives
a fresh Retry revision. Pause can clear the pending row before expiry.
Restart mixer layers separately.

`NativeStationReselectionTest` captures the scheduled watchdog on a detached
service and runs it directly. The cases check the deadline, failure of shared
playback, Retry identity, rejection of a late commit, and preservation of
playback after a reported failure or successful commit. The earlier timer
leaves a newer authorized revision intact. Stop during Switching
leaves the service idle when the callback and reply arrive late.
No lost acknowledgment was observed in the measured journeys.

The approved private synthetic guest ran `103796b2`. All 15
`NativeStationReselectionTest` cases passed, including the four new
watchdog cases. Two earlier attempts stopped before emulator launch
because ADB could not reach its daemon and then rejected the named
listener. The loopback retry succeeded. The SHA-256 of
`289/watchdog-103796b2-loopback/result.txt` is
`1edbfa405fb8c6623d05fe650bbe36566d499aa414a69d6ded98169382f7301e`.
These detached service tests leave installed playback and focus open.

### Acknowledged loss of both station graphs

CodeRabbit review 6511923071 identified that a failed sequential switch
and failed incumbent restart could also stop unrelated mixer layers.
The runtime now retires both station handles before reporting that outcome.
A missing station key alone cannot establish safe retirement. Cleanup errors,
ambiguous ownership and missing acknowledgments still fail shared playback.

For a matching acknowledgment, the service releases those station media
requests, marks the incumbent Failed and keeps the exact saved-only or
connected Retry for the current candidate. A superseding Play retains its
own revision and preparation. Pause clears canceled intent, and interruption
preserves a deferred selection for Retry. With mixer layers remaining, the
service keeps their transport state and removes the retired station from
the media session. Without remaining work, it releases the service.

The focused Node fixtures passed for double scheduling failure, a cleanup
exception, continued mixer control and delayed acknowledgment during a newer
Play. Seven detached Android cases cover these ownership and transport
boundaries. Independent review cleared the seven-path range
`6625b343..8de1903f` for local integration. CodeRabbit 6511923071
covered the earlier 18 paths in `6d5773e8..95ada139`. The later
review below includes the correction.

At `8de1903f`, offline Gradle assembled the debug and Android test
APKs in 52 seconds with all 70 tasks executed. The fixture packaged
the station catalog for detached service tests. All 22
`NativeStationReselectionTest` methods matched the source by name and
each recorded one start and one success. The runner reported
`OK (22 tests)` in 2.116 seconds and exited zero. The private API 36
clone had loopback only. Both installed APKs matched their assemblies,
the embedded catalog matched its generated file and the seven original
fixture files matched their pre-run hashes. The emulator and its ADB
daemon stopped. This run exercised service state without audio. Audible
continuity, installed playback and acceptance remain open.

Evidence under `test-results/music-performance-275/289/ack-8de1903f/`
has these SHA-256 values.

| File | SHA-256 |
| --- | --- |
| `runner.sh` | `494adf18dbcae1862780d1594243107aaa872e14743a6aaf6263f801fb7b2869` |
| `result.txt` | `703ce90025b08975fbbebc2e9f287a66aefd3c88e25f739499166a2bf3fc5c26` |
| Station catalog | `f1e58fda2fb8ded4f770ef4931991b538d52ad92e8788f6223fd19db223e366b` |
| Debug APK | `0d9b9d354e8df969d12ea124f25452715f33609671bc319b4ebaaf0b20013dba` |
| Test APK | `ec149bac4fb2fb8096067e7b7f163a4ba6e4e7d4d2544940fef3328e5d2c7664` |

### HTTP admission after Stop

A canceled setup or read retains its permit until connection failure
or stream closure. This deliberate process-wide limit of two physical
reads can delay the next selection after Stop. Review found no verified
permit leak. Stronger tests need to hold both reads across Stop, measure
the wait for a new selection, then verify admission as each read settles
and full capacity after both releases.

### December 26 hosted review

CodeRabbit review 6512195815 covered 17 of 17 changed paths in
`95ada139..cd2ccc7b` on draft PR #300. Trusted coverage gate
51892793973 passed. The review left no inline comments.

The service deliberately shuts down shared playback when cleanup or
acknowledgment leaves graph ownership uncertain. That can interrupt
unrelated mixer layers and require separate restarts. Confirmed
retirement preserves those layers. Audible continuity and the
restart delay while HTTP permits remain occupied still need live checks.

## Local evidence

The two local evidence roots are
`/home/derrick/atmoshaper/test-results/music-performance-275/289/final-55d4b2b3/`
and
`/home/derrick/atmoshaper/test-results/music-performance-275/289/baseline-retry-3ede30d0/`.
They contain APK proofs, installed readback, raw WAV and packet receipts,
journey/source probe JSON, instrumentation output, synthetic call cleanup
receipts, the measurement wrapper scripts and restoration receipts. Both
sessions verified restoration status 0, original fixture APK SHA-256
`533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`,
unchanged radio and AVD config, and removal of the task instrumentation APK.
They ended at 11:27:19 and 11:31:37 UTC respectively.

| Evidence root | Manifest files and bytes | Manifest SHA-256 |
| --- | ---: | --- |
| Final candidate and first comparison | 142 / 197,870,751 | `c42ff0f03f49b5a8d5575125ced6a6c3ebaa50a62fbbfb4cb1f55d9279a5789b` |
| Fresh baseline and focus comparison | 73 / 116,915,070 | `6ebbd27e823ce4914d54dd6177349a1e7b4f7aafdc32a132a1e0fad4da1b47dd` |

Both `evidence.sha256` manifests passed full local SHA-256 readback.
The final-candidate listening index `listening/index.json` contains 18
original-gain excerpts, SHA-256
`90534a33c79c4d70d3303cc03c8f859f806b7f57da01ab0fcf9eab078c9456e2`.
The fresh-baseline index contains nine original-gain excerpts, SHA-256
`2aa4b82a5241e018aa4ab4cd0870cc56826a114fc41a9787cc9f843157f89e38`.
The indexes bind raw source hashes, exact source frame intervals and
excerpt hashes. Thirty derivative recordings in the first campaign and
nine in the second use separately labeled fixed +36 dB or +48 dB gain
where safe, with exact sample comparison and no clipping. The original
clip bytes were verified against the raw source frames. Ringtone-contaminated
and failed focus captures are not represented as music-listening excerpts.

The parent specification still requires full hosted Codex and CodeRabbit
coverage, integration review, further station characterization and
acceptance evidence.
