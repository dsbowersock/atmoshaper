# Music performance baseline — drones, strings and cinematic beds A (#277)

[Issue #277](https://github.com/dsbowersock/atmoshaper/issues/277) covers seven
stations under the [music station performance plan](../superpowers/plans/2026-12-20-music-station-performance.md).
The unoptimized baseline uses the [web and signal harness](2026-12-20-music-performance-harness.md)
and [native measurement procedure](2026-12-20-music-performance-native.md).
Raw receipt files, metadata and original-gain listening excerpts reside in
`test-results/music-performance-275/277/` and are excluded from tracked source.
The cohort's prescribed attempted engineering matrix is complete, with the
strict capture, physical route and broader listening acceptance gaps recorded
in the final disposition below.

## Station identities and delivery

All seven entries are playable Generative.fm pieces with individual package
version `5.2.0`, web `/music`, Android Music connected Opus and verified Downloads
Opus paths. They are distinct from the web-only synthesized Drone. The runtime
inventory in `a-viable-system-hold/catalog.json` binds the actual stable IDs,
manifest URLs and eligible paths to the benchmark. Read-only existing public
metadata retrieval on December 21 returned HTTP 200 for all 56 documents (seven
stations, four formats, sample index and download manifest). `public-format-metadata/receipts.json`
retains URL, UTC request time, response status, byte count and SHA-256 for each
JSON response. Inspection compared the exact group and note-name sets in each
format. Every station has matching WAV, Opus, AAC and MP3 note coverage. None
of these seven stations currently publishes its authored rendered alternative
sample groups. The sizes below are declared encoded payload bytes, with actual
installed verification and transfer measurements separate.

| Stable station ID | Requested source sample groups (notes per group) | Published rendered notes | WAV / Opus / AAC / MP3 payload bytes |
| --- | --- | ---: | --- |
| `generative-fm-a-viable-system` | `vsco2-piano-mf` (23), `vsco2-contrabass-susvib` (13), `vsco2-violin-arcvib` (15) | 0 | 151,166,510 / 8,644,694 / 8,383,929 / 11,035,582 |
| `generative-fm-above-the-rain` | `sso-chorus-female` (5), `vsco2-trumpet-sus-mf` (10) | 0 | 30,331,352 / 2,435,019 / 2,079,917 / 2,739,700 |
| `generative-fm-apoapsis` | `vsco2-violins-susvib` (11), `vsco2-piano-mf` (23) | 0 | 113,399,940 / 5,626,766 / 5,775,962 / 7,592,114 |
| `generative-fm-bhairav` | `vsco2-piano-mf` (23), `vsco2-cellos-susvib-mp` (13) | 0 | 119,866,828 / 5,199,481 / 5,532,021 / 7,288,345 |
| `generative-fm-documentary-films` | `vsco2-trumpet-sus-mf` (10), `vsco2-trombone-sus-mf` (11), `vsco2-tuba-sus-mf` (9) | 0 | 74,039,432 / 5,708,409 / 5,131,192 / 6,748,004 |
| `generative-fm-drones` | `vsco2-trumpet-sus-f` (10), `vsco2-trumpet-sus-mf` (10) | 0 | 40,543,376 / 3,511,266 / 2,799,354 / 3,698,140 |
| `generative-fm-drones-2` | `vsco2-violins-susvib` (11) | 0 | 23,055,436 / 1,970,261 / 1,595,111 / 2,103,650 |

For the first five pieces, the inventory requests alternatives using the piece
ID plus `__` plus the exact source group (for example,
`a-viable-system__vsco2-piano-mf`). Actual format selection and decode/render
operations are recorded in each individual attempt. Drones and Drones II request
only the original source groups. Package source inspection in
`node_modules/@generative-music/piece-<piece-id>/dist/esm.js` establishes these
authored effects and scheduling characteristics, which guide interpretation of
timing and quiet/transient flags. Individual observations must still be checked.

- **A Viable System.** Three instrument samplers prerender every other target
  note with `Freeverb` room size 0.6 and one additional second of render length.
  The score schedules short randomized phrases with repeated periods of 10–20
  seconds, first note at +1 second, 2 seconds piano spacing and 8 seconds
  violin spacing. Contrabass phrases use one note. A runtime feedback delay of
  10–12 seconds contributes echoes and may sustain the phrase tail.
- **Above the Rain.** A 15-second reverb generates chorus buffers and C3/E3/G3
  trumpet sampler notes. Three chorus phrases start after one second at quarter
  speed, with linear four-second fades. Trumpet attacks are five seconds, with
  a 15% random trigger chance at +1–6 seconds. The next chorus is scheduled
  around the ending fade. Slow swells and quiet transitions are authored.
- **Apoapsis.** Separate reversed piano and violin samplers use 0.9 and 0.8
  Freeverb room sizes respectively (wet 0.5), one additional second render
  length and an eight-second linear violin fade out. Violins start with random
  15–30 second offsets and repeat on 60–180 second cycles. Piano's reversed
  attacks follow independent 30–60 second cycles aligned by their minimum
  interval, with a +1 second note schedule and live delay. Slow attacks and
  varying early texture are authored.
- **Bhairav.** Two samplers use a 15-second reverb at wet 0.6. Piano note
  selection follows the raga with a randomized 2–4 second initial schedule,
  plus one-second note scheduling. Four filtered cello drones use independent
  0–5 second initial offsets, +1 second attack scheduling, two-second attack
  curves and 5–15 second repeated intervals. Opening rests/swells and variation
  are part of the generator.
- **Documentary Films.** Three sampler fallback groups use generated 45-second
  reverb. Tuba drone begins at +1 second with a half-second attack and repeats
  every 2–5 seconds. Trumpet and trombone phrases use randomized 5–15 second
  note spacing, with a further 15–30 second trombone offset, filtered output
  and feedback delay. Sparse brass entrances are authored. The 45-second
  effect warrants measurement before prioritization.
- **Drones.** Two trumpet source buffer groups drive recurring pitches at
  −36 semitones, starting after one second with 40–60 second repetition. Auto
  Filter and LFO modulation shape the very low-frequency drone; its sustained
  character and slowly varying gain need to be preserved.
- **Drones II.** Source violin buffers provide five −36 semitone drones from
  the beginning (+1 second) with 40–60 second repeats. Reversed −24-semitone
  upper drones enter later, with the first at 15–30 seconds and subsequent
  staggered offsets (including a 60–120 second entry); each repeats on
  45–90 second intervals. The filter/LFO and reversed attacks are authored.

## Engineering reference and listening scope

DAKS Chromium 148.0.7778.96 in the 1440 × 900 headless viewport runs the
immutable local Browser QA build `B3hlpYW4BLc82tPPTT1b7` (source proof
`28077e97cb7dd1c299294fdd6d8f7ea91ad25866`) at port 3014. Reference startup
campaigns use controlled CDP 25 Mbps / 30 ms, 5 Mbps / 75 ms and 1 Mbps /
150 ms. Short campaigns use exclusive reference serialization, with two separately
approved guarded paired light web comparisons documented in this report.
Extended holds may overlap other cohort workloads and record that profile. First audible
measurement uses the actual digital destination signal threshold and reports
readiness independently. The capture path cannot certify physical output.
Known-sample calibration demonstrated paired coordinate flags in its own exact
source interval. Station-specific flagged gaps/overlaps remain recorded and
strict capture remains incomplete wherever the detector reports a discontinuity.

Listening receipts apply only to explicitly named excerpts, with clicks, pops,
distortion and abrupt changes scoped to the owner's response and Dell laptop
speakers. Physical current-build device and output route acceptance, long quiet
passage and continuity classification, and individual unreviewed excerpts
remain open until measured and reviewed. No publication or media changes are
performed.

## Individual station measurements

### A Viable System (`generative-fm-a-viable-system`)

The December 21 25 Mbps cold hold (`a-viable-system-hold/`) used a clean
runner `589b46c9`, the measured browser build, a fresh context and normal
page prewarm. Other cohort campaigns overlapped as captured in `profile.json`.
It recorded first candidate digital signal 50.928 seconds after Play,
playing readiness 49.725 seconds and piece activation 49.692 seconds. The
+1.203 second post-ready signal delay is consistent with the authored
initial note schedule. This is one substantial measured cold target miss.
The first-signal screen and distributions remain separate measurements.

The Opus path requested 51 unique sample URLs in five batches (maximum 12),
zero selected decoded-memory hits and did not use sample-payload prewarm.
The public source selection appeared in 81 network rows, 51 unique sample
URLs, 25 cache hits and 8,672,152 transferred bytes, including six rows
without a completion receipt. Page totals included 279 request intents,
162 media requests, 25 media cache hits, 22,649,399 total and 21,461,980
media transferred bytes; one request remained unfinished. 52 actual decode
operations allocated 242,076,704 decoded bytes (8,644,742 encoded bytes,
5,650.1 ms summed decode duration). 42 observed offline render operations
allocated 220,525,500 bytes across 31,914.7 ms summed render duration. This
runtime preparation despite a small encoded payload warrants repeat
cold/warm measurement and media-preparation prioritization. The sampled
RSS peak/retained values were 1,722,241,024/1,713,799,168 bytes, sampled JS
heap peak/retained 55,338,672/46,534,488 bytes, observed browser CPU
3,036.45 s and renderer task time 685.892 s over the campaign. These are
sampled allocations and process observations, not retained decoded-byte proof.

The post-onset scheduled observation lasted 1,800.176 seconds. Total measured
signal windows covered 1,853.054 seconds. The strict capture outcome was
`capture-incomplete` with 16.300 seconds of contiguous post-onset coverage
and paired 12,544 missing/overlapping render-coordinate frames. No detector
clipping, large-change candidates, browser errors or probe errors occurred.
The peak was 0.074276. All 505 below-threshold windows began before Play
(3), during the opening (500) or after Stop (2); no active post-onset quiet
window was observed. The longest opening quiet interval matches the delay
through activation, with a short post-readiness note entry. The strongest
within-window paired flag has 256 missing and 256 overlapping frames at
context frame 30,930,304 (adjacent sample delta 0.009940). It is retained as
an unclassified capture coordinate anomaly. The expected and available
raw snapshot bytes matched at 654,868,480. The final 655,585,280-byte stereo
Float32 file was losslessly compressed to 588,885,230 bytes with decompressed
SHA-256 equal to the original `8752636595c987e1a11da150e151af394ee69ab32aa08e759cc5ab22c2c4a9bc`.
The archive includes the index of 82 original-gain excerpts, 100 capture
coordinate events (93 grouped) and the opening below-threshold group. The
candidate and representative excerpts are separately indexed for listening. Shortlist
in `generative-fm-a-viable-system-01-cold-listening/`:

- `context-0-003-below-threshold-window-end.wav` (6.0 s, opening entry)
- `context-0-030-capture-discontinuity.wav` (6.102 s, largest paired coordinate flag)
- `context-0-080-representative-unflagged.wav`, `context-0-081-representative-unflagged.wav`,
  and `context-0-082-representative-unflagged.wav` (12, 12 and 11.276 s)

On December 21 UTC the owner reviewed the original-gain opening clip 003,
coordinate candidate 030 and representative clips 080 and 081 through the
reported Dell laptop speakers. The owner listened for clicks, pops, distortion
and abrupt changes and reported “No issues heard”. The scope is those four
excerpts. Clip 082, other unreviewed regions, quiet/silence disposition, strict
frame continuity and physical-device acceptance remain open.

Disposition is significant preparation/first-signal target miss, sustained wall
hold observed, and favorable scoped audible-artifact listening. Strict frame
continuity remains incomplete. 20 cold/20 warm, cached, controlled connection and native matrices
remain open, including installed pack integrity, quality and physical routes.

### Above the Rain (`generative-fm-above-the-rain`)

The December 21 25 Mbps cold hold (`above-the-rain-hold/`) used the clean
A Viable System checkpoint runner `abf1c4c3` and the verified common browser
build. Host MemAvailable at prelaunch was 12,714,576 KiB. #278 and #281
were conducting other baseline work. #279's Western Medicine reference
campaign additionally began at 05:43:44 UTC while this longer hold was active.
First candidate signal was 9.053 seconds, readiness 8.850 seconds and piece
activation 8.810 seconds after Play. The 0.203-second post-ready signal
interval is the observed digital threshold, with authored long fades
and variable instrument entry still relevant to perceived onset.

The Opus path requested 15 selected source URLs in two batches (maximum
12), zero decoded-memory hits and no sample-payload prewarm. CDP recorded
36 selected asset rows across 15 unique URLs, 18 cache hits and 2,442,760
selected transferred bytes; four selected rows lacked completion receipts.
Page totals were 196 request intents, 118 media, 18 cache hits, 16,395,556
total transferred and 15,211,317 media transferred bytes, with one unfinished
request. 16 actual decodes allocated 60,046,688 decoded bytes (2,435,067
encoded bytes, 2,389.3 ms summed time). 25 actual offline render operations
allocated 108,226,868 bytes in 4,890.4 ms summed render time. Sampled
browser RSS peak/retained 2,015,068,160/923,021,312 bytes, heap peak/retained
47,300,364/44,058,432 bytes, observed browser CPU 2,948.07 seconds and
renderer task 663.128 seconds over the run. The source fallback rendering
and measured startup target miss require comparable cold/warm measurements.

The wall hold lasted 1,800.169 seconds. Total observed signal windows
spanned 1,810.997 seconds with strict first contiguous coverage 7.445 seconds
and 5,504 paired missing/overlapping render frames. No clipping, large-change
or probe errors. Peak 0.036553. All 91 below-threshold windows were pre-Play
(2), opening (88) or post-Stop (1); there were zero active post-onset quiet
windows. The largest paired candidate has 256 missing and 256 overlapping
frames at context frame 65,859,200 with adjacent sample delta 0.000579.
Strict outcome `capture-incomplete` retained with expected and available
snapshot equal at 640,389,120 bytes. The final 641,105,920-byte stereo Float32
file was preserved as 589,260,655 compressed bytes, decompressed SHA-256
matching original `f8811c9e09e186c13151cfaffc9f191a7f24a5d5ccd9a0633cd499a3ec2e4cd5`.
42 original-gain clips include 43 coordinate events (42 groups) and one
opening below-threshold group.

**Observed generator/sample coverage defect.** The browser receipt contains
`Error: ToneAudioBuffers has no buffer named: F5` during the sustained run
(UTC profile start `05:25:30.948Z`, final resource sample `05:55:47.485Z`).
The existing harness page-error handler records the error string without an
individual timestamp. Its exact firing time and the associated voice output
remain unknown. All four verified public indexes listed precisely `C5`, `C6`, `D5`, `E5`,
and `G5` for `sso-chorus-female`; `F5` and `A5` are absent. The source WAV
manifest has `missingNotes: []`, which does not establish coverage of all
playback-time key requests. The pinned Above the Rain generator selects a
random note from `['A5', 'G5', 'F5', 'D5', 'E5']` for its middle chorus layer,
then requests `chorus.get(note)` directly. `createPrerenderableBuffers` in
`@generative-music/utilities/dist/esm.js` iterates `Object.keys` of the source
group and saves the result keyed by those same source keys. This path does
not fill missing exact notes. The actual F5 error and exact source/metadata
coverage corroborate the missing-key defect. The error can terminate that
layer's recursive play/schedule invocation; the actual onset and continuing
above-threshold output demonstrate that at least some output persisted, with
which layers/how much musical output survived still open. A bounded five-minute repeat after the seven initial holds should check
recurrence. The chorus source decode sizes uniquely match the five encoded
manifest size values in this run and imply 1.80–5.95-second buffers at
44.1 kHz stereo, with the prerender utility using zero additional length
and the generator at quarter speed. Its next-play expression has a
maximum approximately 22.30-second interval for those available notes.
A five-minute observation therefore allows many repeated middle-chorus
selections when the layer remains active. This is a duration rationale,
not a deterministic reproduction guarantee. Layer-specific tracing remains
necessary to establish the musical impact. Do not interpret the favorable detector flags as full generator fidelity.
Any future remedy requires review of exact intended chorus notes and source
provenance under the separate media authorization boundary. No changes made.

Original-gain listening shortlist under `generative-fm-above-the-rain-01-cold-listening/`:

- `context-0-001-merged-candidates.wav` (14.981 s, opening and coordinate candidate)
- `context-0-032-capture-discontinuity.wav` (6.102 s, largest paired coordinate flag)
- `context-0-040-representative-unflagged.wav`, `context-0-041-representative-unflagged.wav`,
  and `context-0-042-representative-unflagged.wav` (12 seconds each)

On December 21 UTC the owner listened through Dell laptop speakers to
the four named original-gain clips `context-0-001-merged-candidates.wav`,
`context-0-032-capture-discontinuity.wav`, `context-0-040-representative-unflagged.wav`
and `context-0-041-representative-unflagged.wav`. With listening directed
to clicks, pops, distortion and unusual abrupt changes, the response was
“No issues heard.” This records that specific audible-artifact check.
The intermittent missing-buffer failure, affected layer fidelity,
quiet/continuity classification, unreviewed candidates and physical
output remain open.

Disposition: startup miss and confirmed missing exact buffer failure,
sustained wall observation, incomplete strict frame coverage, ongoing
listening. Preserve remaining intact drone/chorus voice behavior, complete
20 cold/20 warm, media-cached, controlled connections and native journeys.

### Apoapsis (`generative-fm-apoapsis`)

The December 21 25 Mbps cold hold (`apoapsis-hold/`) used the clean
runner `ea1b27b7` and common browser build. #279's heavy Western Medicine
reference and #281's sustained work were overlapping. Prelaunch host
MemAvailable was 16,031,596 KiB. First threshold 30.919 seconds, readiness
29.612 seconds and activation 29.572 seconds after Play. The 1.307-second
post-readiness interval is consistent with the reversed piano entry,
which follows the earliest independent schedule at +1 second. The large
measured preparation delay remains a startup miss even with the authored
attack preserved.

The Opus path requested 34 unique source URLs in three batches (maximum
12), no decoded-memory hits, and no sample-payload prewarm. CDP recorded
64 selected sample rows, 34 distinct URLs, 25 cache hits and 5,644,675
selected transferred bytes, with six rows lacking a completion receipt.
Page totals were 248 request intents, 146 media, 25 media cache hits,
19,623,683 total transfer and 18,439,434 media transfer bytes, with one
unfinished request. Actual decode operations 35, 5,626,814 encoded and
166,546,680 decoded allocation bytes, 3,876.9 ms summed decode time. The
26 actual offline render operations allocated 131,846,300 bytes with
19,356.2 ms summed render duration. Sampled RSS peak/retained values were
1,510,498,304/1,489,027,072 bytes, sampled JS heap peak/retained
52,517,260/28,181,332 bytes, observed browser CPU 3,019.69 s and renderer
task 707.956 s over the run. Repeated cold/warm fallback render and cache
measurements remain required.

The wall-clock post-onset hold lasted 1,800.321 seconds. Total sampled
signal windows covered 1,834.768 seconds, with 12.561 seconds strict
contiguous post-onset coverage and 9,088 paired missing/overlapping
coordinate frames. Peak 0.067016, zero clipping/large-change candidates,
browser errors or probe errors. All 324 below-threshold windows were
pre-Play (19), opening (303) or post-Stop (2); no active post-onset quiet
window. The largest paired coordinate candidate has 128 missing and
128 overlapping frames at context frame 2,154,496, adjacent sample delta
0.000367. Strict continuity remains incomplete. Expected and available
raw snapshot bytes matched at 648,524,800. The full 649,205,760-byte stereo
Float32 raw file was preserved as 588,940,220 compressed bytes and
verified with decompressed SHA-256 equal to original
`ee029b7a01cf3682af73d8f484249672e9bce65c7210148a61f4fe6cb7bf2e74`.
The 54 original-gain clips cover 71 coordinate events (67 groups), the
opening quiet group and representative passages.

Listening candidates under `generative-fm-apoapsis-01-cold-listening/`:

- `context-0-003-below-threshold-window-end.wav` (6.0 s, opening)
- `context-0-004-capture-discontinuity.wav` (13.924 s, largest paired coordinate flag)
- `context-0-052-representative-unflagged.wav`, `context-0-053-representative-unflagged.wav`,
  and `context-0-054-representative-unflagged.wav` (12, 11.276, 12 s)

On December 21 UTC the owner listened through Dell laptop speakers to
`context-0-003-below-threshold-window-end.wav`,
`context-0-004-capture-discontinuity.wav`, `context-0-052-representative-unflagged.wav`
and `context-0-053-representative-unflagged.wav`. With listening directed
to clicks, pops, distortion and unusual abrupt changes, the response was
“No issues heard.” Remaining candidate, quiet/continuity and physical
output classification remains open.

Disposition is a significant cold preparation/startup miss, scheduled
sustained wall duration observed, strict frame continuity and human artifact
classification open. The full startup/cache/network and native matrices remain
pending. Preserve the authored reversed piano and slow violin swells.

### Bhairav (`generative-fm-bhairav`)

The December 21 25 Mbps cold hold (`bhairav-hold/`) ran on clean
runner `e9d7ce8d` and the shared verified build, overlapping #279 Western
Medicine reference and #281 sustained recordings. MemAvailable before
launch was 14,624,660 KiB. First candidate threshold 16.142 seconds,
readiness 13.365 seconds and activation 13.323 seconds. The 2.777-second
post-readiness onset interval is consistent with randomized opening raga or
cello scheduling and the two-second cello attack, with individual event
tracing still pending. Both readiness and first-signal goals miss in this run.

The Opus path requested 36 unique source URLs in three batches (maximum
12) with zero decoded-memory hits and no sample-payload prewarm. CDP
recorded 66 selected asset rows across 36 unique URLs, 27 cache hits,
5,217,516 completed transfer bytes, with six selected rows lacking a completion
receipt. Page totals 226 requests, 148 media, 27 media cache hits,
19,196,988 total and 18,012,743 media transfer bytes and one unfinished
request. 37 actual decode operations allocated 159,799,112 decoded bytes
(5,199,529 encoded, 4,493.2 ms summed); 31 offline render operations allocated
146,771,372 bytes and 8,218.5 ms cumulative render time. Sampled browser
RSS peak/retained 2,345,189,376/1,179,615,232 bytes and heap peak/retained
51,064,672/27,778,924 bytes. Observed browser CPU 2,998.93 s and renderer
task time 700.787 s. Actual preparation cost supports source-effect
profiling in the later optimization ranking; repeated reference and native
comparisons remain pending.

The scheduled post-onset wall observation lasted 1,800.793 seconds. Windows
covered 1,820.444 seconds, including strict contiguous post-onset coverage
36.001 seconds. Missing and overlapping coordinate counts 8,576 frames each.
Peak 0.058280, zero clipping, large-change, browser and probe errors. Quiet
windows 179 in total (18 pre-Play, 158 opening and 3 post-Stop), with zero
active post-onset quiet windows. The largest paired coordinate candidate has
128 missing and 128 overlapping frames at context frame 2,540,160,
adjacent-sample delta 0.000143. Strict continuity remains incomplete. The
expected and available raw snapshot equal 643,507,200 bytes. The complete
644,152,320-byte stereo Float32 raw file was losslessly preserved as
586,766,094 compressed bytes, with verified decompressed SHA-256 equal
original `cf8c8b22678bc31f94f039d8c5d7c9dde5d25e0560eab80def4c1b32735267e7`.
The 56 original-gain indexed clips represent 67 capture-coordinate events
(64 groups), the opening quiet group and unflagged music.

Listening candidates under `generative-fm-bhairav-01-cold-listening/`:

- `context-0-003-below-threshold-window-end.wav` (6 seconds, opening)
- `context-0-004-capture-discontinuity.wav` (6.102 seconds, largest paired coordinate candidate)
- `context-0-054-representative-unflagged.wav`, `context-0-055-representative-unflagged.wav`,
  and `context-0-056-representative-unflagged.wav` (12, 12, 10.768 seconds)

On December 21 UTC the owner listened through Dell laptop speakers to
`context-0-003-below-threshold-window-end.wav`,
`context-0-004-capture-discontinuity.wav`, `context-0-054-representative-unflagged.wav`
and `context-0-055-representative-unflagged.wav`. With listening directed
to clicks, pops, distortion and unusual abrupt changes, the response was
“No issues heard.” Remaining candidate, quiet/continuity and physical
output classification remains open.

Disposition is a cold startup/preparation miss and scheduled wall duration
observed with incomplete strict frame evidence. Preserve the raga variation,
cello drones and natural attack in optimization. Listening and the complete
startup/cache/network/native paths remain open.

### Documentary Films (`generative-fm-documentary-films`)

The December 21 25 Mbps cold hold (`documentary-films-hold/`) used clean
runner `4fe563eb` and the common verified build. Prelaunch MemAvailable
13,530,044 KiB; #279 Western Medicine browser/cache/screens initially
and later its default synthetic-emulator native campaign overlapped the
hold. #281 sustained Soundtrack and Spring Again recordings also overlapped.
During the Documentary Films startup MemAvailable dipped to 9,414,772 KiB
(07:03 UTC) and recovered to 14,565,336 KiB at 07:17 as preparation settled.
First threshold was 42.788 seconds, readiness 42.401 seconds and activation
42.336 seconds. The measured large activation interval accounts for nearly
all the startup miss.

The Opus path requested 30 unique source URLs in three batches (maximum
12), zero decoded-memory hits and no sample-payload prewarm. CDP recorded
60 selected asset rows, 30 distinct URLs, 25 cache hits and 5,725,099
completed transfer bytes, with five selected rows lacking a completion
receipt. Page totals were 220 requests, 142 media, 25 media cache hits,
19,727,682 total and 18,541,412 media transfer bytes, with one unfinished
request. 31 decodes allocated 148,076,232 decoded bytes (5,708,457 encoded,
3,203.7 ms summed decode time). 40 actual offline render operations allocated
478,157,484 bytes (33,732.5 ms cumulative rendering). Peak sampled browser
RSS was 5,554,835,456 bytes, post-Stop retained sampled RSS 1,316,421,632
bytes, JS heap peak/retained 48,347,400/43,642,052 bytes, observed browser
CPU 3,111.87 s and renderer task time 693.791 s. The authored generated
45-second reverberation, runtime allocation load and high sampled process
RSS warrant close review in the full-catalog ranking. Peak RSS may include
shared pages and host-wide headroom is affected by overlapping workloads.

The scheduled wall-clock post-onset hold lasted 1,800.156 seconds. Total
signal windows covered 1,846.552 seconds, strict contiguous post-onset 175.156
seconds, missing/overlap counts 3,456 each. Peak 0.062877, zero clipping,
large-change, browser or probe errors. All 442 below-threshold windows were
pre-Play (20), opening (420) or post-Stop (2); zero active post-onset quiet
windows despite the authored sparse brass passages. The largest paired
coordinate candidate is 256 missing and 256 overlapping frames at context
frame 27,697,152, adjacent sample delta 0.001510. The strict outcome remains
`capture-incomplete`. Expected/available raw snapshot matched 652,753,920
bytes. The full 653,363,200-byte stereo Float32 raw file was preserved
losslessly as 587,780,977 compressed bytes with decompressed SHA-256 equal
original `6f293f9464a43042fba25498a53e1f62821bae1fb96ebd35468e226a7f9b6b25`.
28 original-gain excerpts index all 26 capture-coordinate events/groups,
the opening quiet group and unflagged representative passages.

Listening candidates under `generative-fm-documentary-films-01-cold-listening/`:

- `context-0-003-below-threshold-window-end+capture-discontinuity.wav` (6.305 s, opening)
- `context-0-011-capture-discontinuity.wav` (9.759 s, largest paired coordinate candidate)
- `context-0-026-representative-unflagged.wav`, `context-0-027-representative-unflagged.wav`,
  and `context-0-028-representative-unflagged.wav` (12 s each)

On December 21 UTC the owner listened through Dell laptop speakers to
`context-0-003-below-threshold-window-end+capture-discontinuity.wav`,
`context-0-011-capture-discontinuity.wav`, `context-0-026-representative-unflagged.wav`
and `context-0-027-representative-unflagged.wav`. With listening directed
to clicks, pops, distortion and unusual abrupt changes, the response was
“No issues heard.” Remaining candidate, quiet/continuity and physical
output classification remains open.

Disposition is a material cold preparation and resource miss, suggested
high-demand stress-test candidate subject to catalog ranking, scheduled
wall duration observed with strict capture and listening classification open.
The 20 cold/20 warm/cache/network/native journeys remain pending. Preserve
brass phrasing, tuba drone and intended 45-second effect behavior.

### Drones (`generative-fm-drones`)

The December 21 25 Mbps cold hold (`drones-hold/`) used clean runner
`982e4dca` and the common verified build. Prelaunch MemAvailable was
14,834,968 KiB. #279 Yesterday reference was active at launch, followed
by its default native test (reported fixture admission 07:46:32 UTC) and
Western Medicine bounded 4 GiB comparator (stopped before 07:59:03).
#281 Spring Again and later Pulse-code Modulation sustained holds overlapped.
First candidate signal 3.105 seconds, readiness 2.032 seconds, activation
1.910 seconds after Play. The +1.073-second readiness-to-threshold interval
is consistent with the authored +1-second source playback. A single
scheduled hold slightly misses the three-second cold goal and requires the
full reference distribution for final interpretation.

The Opus path requested 20 unique source URLs in two batches (maximum
12), zero decoded-memory hits and no sample-payload prewarm. CDP
recorded 49 selected sample rows, 20 unique URLs, 26 cache hits and
3,522,066 selected transferred bytes, with six selected rows without a
completion receipt. Page totals were 209 requests, 131 media,
26 media cache hits, 17,521,453 total and 16,337,209 media transferred
bytes, with one unfinished request. Actual decode operations 21,
81,085,000 decoded allocation bytes, 3,511,314 encoded bytes and 2,245.6
ms summed decode time; zero offline renders. Sampled browser RSS
peak/retained 1,167,110,144/1,148,186,624 bytes, heap peak/retained
45,141,356/33,181,388 bytes. Observed browser CPU 3,066.65 s and renderer
task 656.165 s over the run. Existing source-buffer path appears a much
lighter preparation candidate than the rendered fallback paths, subject
to comparable startup/resource matrices and native journeys.

Scheduled wall-clock post-onset duration 1,800.919 seconds. Total observed
signal windows 1,807.441 seconds, strict contiguous post-onset 88.047 seconds,
paired missing and overlap counts 640 frames each. Peak 0.075940, zero clipping,
large-change candidates, browser and probe errors. Quiet windows 50 (18
pre-Play, 30 opening, 2 post-Stop), with no active post-onset quiet windows.
The largest paired candidate is 128 missing and 128 overlapping frames
at context frame 312,320 during the silent opening (peak/delta 0).
Active coordinate candidates remain open for separate listening.
The strict outcome is `capture-incomplete`. Expected and available raw
snapshot match at 638,812,160 bytes. The full 639,385,600-byte Float32
stereo raw file is losslessly preserved as 588,796,372 compressed bytes with
matching decompressed SHA-256 `1cb5592df836c0579042bb9e51f667bc5a26d9e95c3c853837f802b2d111bd00`.
Eight original-gain clips index six capture-coordinate events (five groups),
one opening quiet group and unflagged music.

Listening candidates under `generative-fm-drones-01-cold-listening/`:

- `context-0-001-below-threshold-window+capture-discontinuity.wav` (9.075 s, opening and largest paired coordinate candidate)
- `context-0-004-capture-discontinuity.wav` (6.203 s, grouped active-coordinate candidate)
- `context-0-006-representative-unflagged.wav`, `context-0-007-representative-unflagged.wav`,
  and `context-0-008-representative-unflagged.wav` (12 s each)

On December 21 UTC the owner listened through Dell laptop speakers to
`context-0-001-below-threshold-window+capture-discontinuity.wav`,
`context-0-004-capture-discontinuity.wav`, `context-0-007-representative-unflagged.wav`
and `context-0-008-representative-unflagged.wav`. With listening directed
to clicks, pops, distortion and unusual abrupt changes, the response was
“No issues heard.” Remaining candidate, quiet/continuity and physical
output classification remains open.

Disposition is the measured single cold threshold miss near three seconds,
zero actual offline rendering, sustained wall duration observed, strict
continuous capture and human listening still open. Complete the reference,
cache, network and native matrices before determining retention. Preserve
low-pitched drone modulation.

### Drones II (`generative-fm-drones-2`)

The December 21 25 Mbps cold hold (`drones-2-hold/`) used clean runner
`18d172ba` and the common browser build. Prelaunch host MemAvailable
16,520,672 KiB with #281 Pulse-code Modulation hold in progress and #279
fixture stopped before launch. #282's gamma-wave hold began at
08:14:08.661 UTC during this session; other serialized reference work also
occupied the shared host. First candidate threshold 2.435 seconds,
playing readiness 1.283 seconds and activation 1.244 seconds after Play.
The 1.152-second post-readiness interval corresponds plausibly to the
source-buffer +1-second entry. This hold is within three seconds and misses
the two-second cold goal. The 20/20 distributions remain necessary.

The Opus path requested 11 source URLs in one batch, zero decoded-memory
hits and no sample-payload prewarm. CDP recorded 28 selected asset rows,
11 distinct URLs, 11 cache hits, 1,976,200 selected transferred bytes and six
rows without a completion receipt. Page totals were 188 requests, 110 media,
11 media cache hits, 15,976,927 total and 14,791,527 media transfer bytes,
with one unfinished request. 12 decodes allocated 46,109,912 decoded bytes
(1,970,309 encoded bytes, 1,013.6 ms summed decode), zero actual offline
render operations. Peak/retained sampled RSS 1,091,170,304/844,746,752
bytes, sampled heap peak/retained 45,715,636/21,495,060 bytes. Observed
browser CPU 3,003.56 s and renderer task time 668.082 s over the campaign.
Source-only preparation is lighter in this single hold than the cohort's
multi-instrument fallback routes.

The scheduled post-onset hold lasted 1,800.128 seconds. Total observed
signal windows covered 1,804.495 seconds, strict first contiguous post-onset
350.884 seconds, paired missing/overlap counts 896 frames each. Peak
0.063297 with zero clipping/large-change candidates, browser or probe
errors. All 27 below-threshold windows were pre-Play (3), opening (22)
or after Stop (2); no active post-onset quiet windows. Largest paired
candidate at context frame 15,817,600 has 128 missing and 128 overlapping
frames, adjacent sample delta 0.002209. Strict outcome is `capture-incomplete`;
no unexplained artifact acceptance claimed. Expected and available raw
snapshot matched at 638,417,920 bytes. The full 639,098,880-byte stereo
Float32 final file is losslessly preserved as 587,872,432 compressed bytes,
matching original/decompressed SHA-256
`6752eb5187816813d663e83d2df7861fa6696eb3dd2afb7ec298d35c6fc930aa`.
11 original-gain clips index seven coordinate events/groups, opening quiet
and representative unflagged music.

Listening candidates under `generative-fm-drones-2-01-cold-listening/`:

- `context-0-001-below-threshold-window.wav` (8.335 s, opening)
- `context-0-002-capture-discontinuity.wav` (6.102 s, largest paired coordinate candidate)
- `context-0-009-representative-unflagged.wav`, `context-0-010-representative-unflagged.wav`,
  and `context-0-011-representative-unflagged.wav` (12 seconds each)

On December 21 UTC the owner listened through Dell laptop speakers to
`context-0-001-below-threshold-window.wav`, `context-0-002-capture-discontinuity.wav`,
`context-0-009-representative-unflagged.wav` and `context-0-010-representative-unflagged.wav`.
With listening directed to clicks, pops, distortion and unusual abrupt
changes, the response was “No issues heard.” Remaining candidate,
quiet/continuity and physical output classification remains open.
All seven stations now have favorable receipts for their specifically
selected opening/coordinate and representative clips.

Disposition is a measured light source-buffer preparation path, scheduled
wall duration observed with incomplete strict frame evidence, human
listening and full reference/cache/network/native matrices pending. Retain
its intended layered low-frequency/reversed drones and modulation.

## Above the Rain bounded five-minute diagnostic repeat

After all seven scheduled initial holds, the separately named
`above-the-rain-diagnostic-repeat/` campaign ran from 08:38:23.606 UTC
(profile start) through the last resource sample 08:43:32.628 UTC. The
runner `42ccca19` and application build identity were exact. The
#280 default emulator and #282 gamma hold overlapped, with prelaunch host
MemAvailable 11,828,744 KiB. The planned 300 seconds after onset could
not begin: the real Music UI received Play, entered `state:loading`
36.7 ms later, and entered `state:failed` 8,069.2 ms after Play. The
300,000 ms readiness wait timed out, `capture.outcome` was
`readiness-unobserved`, and both `firstSignalMs` and `readinessMs` were
null. Stop was observed at 300,411.2 ms after Play and `state:stopped`
followed. This is an observed initial playback failure, independent of
the initial sustained run's F5 page error. The repeat contains no page
errors or probe errors and the current harness's UI observation does
not include the caught application error detail. The missing chorus-key
source mismatch remains a supported candidate cause; whether it caused
this particular initial-play failure requires a trace.

Actual decodes completed (16 operations, 60,046,688 decoded allocation
bytes); 25 offline renders allocated 108,226,868 bytes over 5,243.4 ms
summed render time. No completed preparation event. CDP observed 39
selected existing Opus sample asset rows across 15 distinct URLs, 23
cache hits and 2,336,245 selected transferred bytes, with four selected
rows lacking completion receipt. The page recorded 199 requests, 121
media requests, 23 media hits, 16,290,580 total and 15,104,312 media
transfer bytes; one unfinished request. Sampled RSS peak/retained
2,017,869,824/891,543,552 bytes and JS heap peak/retained
29,634,424/20,467,444 bytes, observed browser CPU 503.95 seconds,
renderer task 118.148 seconds.

The 2,975 sampled signal windows covered 302.222 seconds and all had
zero peak and zero adjacent delta, with 1,152 paired missing/overlapping
coordinate frame counts and no clipping or large-change candidates. Expected
and available raw snapshot equal 108,236,800 bytes. An independent raw
readback of the final stereo Float32 file (`exact-zero-readback.json`)
checked all 27,095,040 float samples (13,547,520 stereo frames, 307.2 seconds).
Every float value was exactly zero, including all post-Play captured signal.
There were 4 quiet windows pre-Play, 79 during loading, 2,878 after the
observed failure and before Stop, and 14 starting after Stop. The final
108,380,160-byte raw file is stored losslessly as 3,415 compressed bytes,
with SHA-256 matching the verified decompressed original
`9e4f06cc8d2e79a58a4ce29bfa929d5506830e76fe089e4010de8d53e111f723`.
Eleven original-gain clips index nine separate coordinate candidates and
the quiet group beginning, middle and end. There is no captured musical
representative excerpt in this failed run. The exact-zero evidence and
observed failed player state establish technical failure of this Play attempt.
It did not produce the planned five-minute audible hold. Retain both the
first actual sustained recording with an uncaught F5 error and this
separate startup failure in the ranking. Missing-key recurrence and its
layer-specific impact remain unresolved until direct diagnostic trace and
controlled source correction are permitted after the baseline.

## Baseline checkpoint and remaining work

All seven initial scheduled wall-clock holds lasted at least 1,800 seconds
after observed first digital threshold, with verified raw preservation and
indexed clip receipts. All seven strict continuous-capture outcomes remain
incomplete because of paired render-coordinate flags. The separate Above the
Rain startup failure is retained in the attempted-run denominator. The
cohort is explicitly incomplete at its December 21 pause. Root coordinates
the next comparison slot and owns integration of the report. No generator,
runtime, media, device or production change was made.

| Station | 30-minute wall hold | 20 cold/20 warm reference, cached, 25/5/1 network screens | Native connected/cached/downloaded conditions | Listening and quality disposition |
| --- | --- | --- | --- | --- |
| A Viable System | Observed, strict capture incomplete | Pending all | Pending all | Four named owner excerpts favorable for audible artifacts; remaining flags, quiet and physical open |
| Above the Rain | Observed + separate failed initial-play repeat | Pending all | Pending all | Exact original F5 missing-buffer error and separate all-zero failed attempt; trace and listener classification open |
| Apoapsis | Observed, strict capture incomplete | Pending all | Pending all | Shortlist sent to root; listening and candidate disposition pending |
| Bhairav | Observed, strict capture incomplete | Pending all | Pending all | Shortlist sent to root; listening and candidate disposition pending |
| Documentary Films | Observed, strict capture incomplete | Pending all | Pending all | Major preparation/high-resource candidate; shortlist and classification open |
| Drones | Observed, strict capture incomplete | Pending all | Pending all | Source-only, shortlist and classification open |
| Drones II | Observed, strict capture incomplete | Pending all | Pending all | Source-only, shortlist and classification open |

Resume in the isolated #277 worktree with the same immutable app artifact.
Perform each station's 20 cold and 20 warm at modern 25 Mbps/30 ms,
media-cached startup, normal and deliberately held-index connection screens
at the approved 25/5/1 Mbps and corresponding latency settings. Preserve
all failed attempts, onset/readiness distinctions and exact sample format,
network/cache/decode/render/resource measurements. The ready-to-run local
`/tmp/music-277-web-short.sh` serializes the comparison against the other
cohorts; it has been syntax-checked and awaits actual campaign execution.
Run the same real Music and Downloads native paths on the guarded exact
synthetic API36 fixture (configured 2 GiB, actual default launch 2560 MiB),
record guest memory and build proof, readback verified connected and saved
cold/replay plus no-store cached-media availability, airplane-mode restart,
actual PCM candidate bracket and strict coverage, resource and process
failures. `/tmp/music-277-native.sh` is the prepared local unrun wrapper
for later explicit scheduling with both shared locks and host admission.
`/tmp/music-277-handoff.md` retains the detailed continuation checklist and
exact helpers for the resumed agent. Any unavailable or failed condition
stays in its denominator. No changed App/score or media work until the
full catalog is measured and ranked.

All current-source physical output route, lifecycle/interruption, older
Android and iPhone Safari, and selected demanding concurrent workloads
remain pending as required. The existing installed older S22 observations
cannot certify the current build. The owner's focused Dell speaker
listening receipts remain limited to named artifact excerpts. Preserve
remaining quiet/continuity and candidate dispositions open until actual
listener and device evidence supports acceptance.

## Resumed serialized startup and installed-player measurements

The December 21 continuation uses the same clean-source immutable browser/APK
artifacts. The isolated #277 branch merged the current integration tip before
new measurements. Short reference/native blocks are serialized with the shared
locks. Independent extended holds by other cohorts may overlap, as recorded
in each profile. The earlier checkpoint table is a historical pause receipt;
these subsequent measurements update its pending engineering coverage.

### A Viable System — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 43.096 / 47.601 | 41.901 / 46.399 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 37.362 / 43.042 | 36.172 / 41.847 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 38.155 / 38.326 | 36.941 / 37.119 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 42.282 / 42.582 | 41.073 / 41.388 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 37.287 / 37.555 | 36.102 / 36.355 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 0 / 1 | 42.704 / 42.704 | 41.536 / 41.536 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 64.952 / 64.952 | 63.751 / 63.751 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 178.917 / 178.917 | 177.731 / 177.731 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 0 / 1 | 66.04 / 66.04 | 64.835 / 64.835 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 178.25 / 178.25 | 177.035 / 177.035 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 276 / 162 / 21 | 20.997 | 52 / 230.862 / 5408.8 | 42 / 210.31 / 27123.2 | 126.8 | 1562.406 / 1540.965 | 30.447 / 22.336 | 0 / 41869.8 / 3.7 |
| 25 Mbps warm | 41 / 1 / 1 | 0 | 0 / — / — | 40 / 210.309 / 26849.4 | 101.69 | 1980.094 / 1952.41 | 39.74 / 31.519 | 0 / 36158.8 / 1.9 |
| 25 Mbps cached | 234 / 120 / 117 | 0 | 52 / 230.862 / 5557.9 | 42 / 210.31 / 26957.1 | 113.13 | 2676.562 / 1719.84 | 31.54 / 19.848 | 0 / 36910.8 / 3.5 |
| 25 Mbps cache-prime cold | 276 / 162 / 21 | 20.989 | 52 / 230.862 / 4852.9 | 42 / 210.31 / 26431 | 126.96 | 1554.742 / 1502.41 | 29.585 / 19.817 | 0 / 41042.4 / 3.5 |
| 25 Mbps cache-prime warm | 41 / 1 / 1 | 0 | 0 / — / — | 40 / 210.309 / 26934.8 | 101.32 | 1958.562 / 1958.562 | 39.272 / 34.067 | 0 / 36086 / 1.9 |
| 25 Mbps held index | 246 / 132 / 0 | 20.468 | 52 / 230.862 / 4945.8 | 42 / 210.31 / 26705.7 | 127.45 | 1552.93 / 1545.223 | 30.313 / 23.658 | 103.1 / 41401.1 / 3.7 |
| 5 Mbps held index | 246 / 132 / 0 | 20.467 | 52 / 230.862 / 4948.8 | 42 / 210.31 / 26674.6 | 163.31 | 1555.496 / 1476.895 | 32.095 / 20.936 | 91.1 / 63627.9 / 3.3 |
| 1 Mbps held index | 246 / 132 / 0 | 20.468 | 52 / 230.862 / 5568.3 | 42 / 210.31 / 27273.3 | 348.06 | 1542.973 / 1525.727 | 29.735 / 24.955 | 180 / 177514.6 / 4.8 |
| 5 Mbps normal | 276 / 162 / 27 | 20.468 | 52 / 230.862 / 5306.5 | 42 / 210.31 / 26742.1 | 166.28 | 1557.75 / 1534.277 | 31.525 / 24.887 | 0 / 64805.7 / 3.3 |
| 1 Mbps normal | 276 / 162 / 25 | 20.468 | 52 / 230.862 / 5240.1 | 42 / 210.31 / 26692.8 | 346.06 | 1561.891 / 1520.262 | 31.815 / 21.45 | 0 / 177002.7 / 3.4 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`a-viable-system-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 81 / 51 / 21 / 9226944 across 20 network receipts. Capture missing / overlapping 1408/1408, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`a-viable-system-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 2, 'completed': 18}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 51 / 51; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 2816/2816, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`a-viable-system-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 39 / 24 / 37 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`a-viable-system-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 81 / 51 / 21 / 9218590 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`a-viable-system-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 51 / 51; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`a-viable-system-unprepared-25`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 51 / 51 / 0 / 8672126 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`a-viable-system-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 51 / 51 / 0 / 8671830 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`a-viable-system-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 51 / 51 / 0 / 8671787 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`a-viable-system-normal-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 81 / 51 / 27 / 8671947 across 1 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`a-viable-system-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 51 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 81 / 51 / 25 / 8671834 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.

All 20 cold and 20 warm onsets were observed, with 18 strict completed
captures per condition and zero startup target hits. Every cold attempt
performed 52 decodes (242,076,704 decoded allocation bytes) and 42 renders
(220,525,500 bytes). Every warm attempt had 51 decoded-memory hits and zero
new decodes but repeated 40 offline renders (220,524,984 bytes). The warm
median summed render time was 26,849.4 ms. The two cached starts had zero
selected encoded transfer bytes while the runtime repeated 52 decode and 42
render operations each, reaching first signal at 38.155 and 38.326 seconds.
These measured repeated upstream effects are the main preparation ranking
candidate, even with the authored approximately one-second first note offset
preserved. The held-index screens produced 42.704, 64.952, and 178.917-second
onsets on 25, 5 and 1 Mbps, with normal five and one Mbps 66.040 and 178.250
seconds. The explicitly extended 300-second startup timeout allowed the full
constraint measurement. The 40-reference-attempt campaign completed before
the local orchestration wrapper encountered an unexpected EOF due to a
concurrent edit to later station timeout options. The reference and summary
were retained intact; a syntax-checked resumed wrapper skipped that finished
reference and ran all cache/network screens. Both original and resumed wrapper
logs are retained, with no repeated or missing reference attempt. #282's final
Zed hold overlapped part of the reference; #284 Skyline overlapped the later
cache/screens.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 59800 / 131370 / — | — / 493218 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 147878 / 151415 / — | 100060 / 488584 / — | 8644694 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 8644694 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 112 / —, — / 32 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

Default guest MemTotal was 2,531,832 KiB, actual launch 2560 MiB from the
2 GiB persistent configuration. The verified clean APK digest and fixture
marker were checked before measurement, prelaunch host memory exceeded
10 GiB, and persistent AVD config digest matched after exact fixture shutdown
at 12:56 UTC. The same 8,644,694-byte Opus download was verified in both saved
conditions, airplane indicator 1, Wi-Fi 0 and mobile data 0. All four paths
failed before observed playing readiness and first digital signal. Both
requested replay conditions failed during their recorded warm primers, so
no actual same-document replay timing was established. Cached-media remains
unavailable by documented Java no-store interception.

The scoped MediaSession log events independently provide these actual
BUFFERING-to-ERROR transition times. The renderer crash tuples and logs
are preserved in `a-viable-system-native-launch-receipts/` and each native
condition's own receipt directory.

| Attempt | First BUFFERING UTC | ERROR UTC | Interval (s) | Observed PCM frame count / max sampled peak | App peak PSS / WebView peak PSS (KiB) |
| --- | --- | --- | ---: | --- | --- |
| Connected cold | 12:46:36.522 | 12:47:36.525 | 60.003 | 1,581,977 / 0.000061035 | 131,370 / 493,218 |
| Connected replay primer | 12:49:26.085 | 12:50:26.091 | 60.006 | 1,585,384 / 0.000061035 | 153,816 / 461,345 |
| Verified saved cold | 12:52:37.774 | 12:53:37.778 | 60.004 | 1,585,410 / 0.000061035 | 151,415 / 488,584 |
| Verified saved replay primer | 12:54:29.296 | 12:55:29.299 | 60.003 | 1,585,394 / 0.000061035 | 151,512 / 512,431 |

All four MediaSession ERROR intervals agree closely with the existing
`NativeAudioService.kt` `STARTUP_TIMEOUT_MILLIS = 60_000L`. Connected cold
and replay primer logs show Chromium reported renderer crashes at
12:47:36.530 (PID 3584) and 12:50:26.104 (PID 6001), after the respective
ERROR event. Corresponding ActivityManager kills were marked `isolated not
needed`. The captured scoped log stream contains no explicitly attributed
LMKD/low-memory renderer kill for these four attempts. The underlying
preparation stall cause remains open; these observations support a startup
watchdog consistency finding. The native WebAudio probes reported zero peak,
with 58/59/59/59 probe observations. The emulated PCM peaks remained below
0.0001 and all four captures lacked detected signal and complete coverage.
Four losslessly preserved WAVs and 12 indexed original-gain silence/coordinate
clips remain available for exact examination. No audible playback certification.
A separately bounded 4 GiB ephemeral comparator was authorized to assess
changed guest headroom after the next cohort's station block, retaining the
same immutable APK, watchdog, actual default failures and persistent fixture
config restoration. This is a comparison of profiles, with the cause unresolved.

#### A Viable System — bounded 4 GiB synthetic comparator

After #282's station block, the approved 13:25–13:32 UTC comparison ran
three native conditions using an ephemeral `-memory 4096` launch override.
Guest MemTotal was 4,013,824 KiB, with the original app APK, watchdog and
fixture identity unchanged. Host preflight exceeded the admission threshold,
and the exact fixture was stopped by 13:32:37 UTC. The persistent config
digest matched before and after launch, with its original `hw.ramSize = 2G`
readback. The overlapping #284 hold and subsequent heavy start coordination
were recorded. This bounded comparison tests whether the larger guest profile
restores the failed default paths.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013824 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 76519 / 142628 / — | — / 495115 / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 140250 / 140872 / — | 101563 / 497566 / — | 8644694 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 8644694 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / —, — / 68 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / —, 0 / 108 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.

The larger profile still failed to observe readiness or first PCM signal in
all three requested conditions. Saved cold and saved replay primer verified
the same 8,644,694-byte pack and airplane/Wi-Fi/mobile indicators 1/0/0.
Actual MediaSession transition and PCM receipts follow.

| Attempt | First BUFFERING UTC | ERROR UTC | Interval (s) | Observed PCM frame count / peak | App peak PSS / WebView peak PSS (KiB) |
| --- | --- | --- | ---: | --- | --- |
| Connected cold | 13:25:58.662 | 13:26:58.665 | 60.003 | 1,581,987 / 0.000061035 | 142,628 / 495,115 |
| Verified saved cold | 13:29:09.201 | 13:30:09.203 | 60.002 | 1,585,815 / 0.000061035 | 140,872 / 497,566 |
| Verified saved replay primer | 13:31:00.441 | 13:32:00.446 | 60.005 | 1,585,739 / 0.000061035 | 139,449 / 498,632 |

All three have observed 60-second ERROR timing consistent with the unchanged
service watchdog. Connected cold Chromium logged renderer PID 3613 crash at
13:26:58.677, after its ERROR. No explicit attributed LMKD renderer kill
was captured. All three have zero browser-probe peak and PCM below signal
threshold. Three partial PCM WAVs and their indexed clips were retained.
Higher guest memory did not restore the measured paths, including the saved
pack. This reinforces the reproducible native stall/watchdog disposition
while leaving the underlying rendering/delivery cause open. A Viable System now
has its complete attempted engineering web/default-native matrix plus bounded
profile comparison; current-source physical and complete audio-quality evidence
remain open. The measured repeated 220 MB browser render allocation and severe
cold/warm startup misses support high preparation priority in #285.

### Above the Rain — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 11 / 11 | 8.135 / 8.48 | 7.029 / 7.25 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 8 / 9 | 6.329 / 6.536 | 5.04 / 5.254 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 1 / 1 | 7.029 / 7.029 | 5.737 / 5.737 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 7.821 / 8.308 | 6.518 / 7.023 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 1 / 1 | 6.301 / 6.301 | 5.016 / 5.016 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 0 / 0 | — / — | — / — | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 15.959 / 15.959 | 15.733 / 15.733 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 0 / 0 | — / — | — / — | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 16.932 / 16.932 | 15.652 / 15.652 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 0 / 1 | 58.099 / 58.099 | 56.816 / 56.816 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 193 / 118 / 16 | 14.547 | 16 / 57.265 / 1083.7 | 25 / 103.213 / 4108.9 | 44.58 | 1862.113 / 1788.723 | 22.246 / 18.178 | 0 / 6985.3 / 10.2 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 24 / 103.213 / 4021.1 | 26.82 | 2757.52 / 1839.879 | 28.387 / 17.266 | 0 / 5022.2 / 6.4 |
| 25 Mbps cached | 175 / 100 / 97 | 0 | 16 / 57.265 / 1113.8 | 25 / 103.213 / 4099.2 | 42.6 | 2140.652 / 1080.098 | 22.078 / 13.66 | 0 / 5698.9 / 11.3 |
| 25 Mbps cache-prime cold | 193 / 118 / 16 | 14.542 | 16 / 57.265 / 953.5 | 25 / 103.213 / 3724.7 | 44.3 | 1854.516 / 1805.449 | 22.867 / 16.061 | 0 / 6485.1 / 8.8 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 24 / 103.213 / 3624.6 | 26.12 | 2747.301 / 892.945 | 25.829 / 13.495 | 0 / 5000.1 / 5.7 |
| 25 Mbps held index | 175 / 97 / 0 | 14.507 | 16 / 57.265 / 1118.9 | 25 / 103.213 / 4110.6 | 472.68 | 1813.516 / 908.25 | 23.039 / 13.234 | — / — / — |
| 5 Mbps held index | 172 / 97 / 0 | 14.506 | 16 / 57.265 / 1206.5 | 25 / 103.213 / 4137.4 | 59.95 | 1819.188 / 1801.336 | 21.496 / 13.621 | 61.7 / 15634.2 / 10.6 |
| 1 Mbps held index | 175 / 97 / 0 | 14.506 | 16 / 57.265 / 1173.4 | 25 / 103.213 / 4186 | 490.91 | 1774.387 / 916.949 | 20.811 / 13.28 | — / — / — |
| 5 Mbps normal | 193 / 118 / 18 | 14.506 | 16 / 57.265 / 1076.3 | 25 / 103.213 / 4160.4 | 64.24 | 1854.594 / 1700.922 | 19.753 / 13.653 | 0 / 15615.3 / 10.4 |
| 1 Mbps normal | 159 / 84 / 18 | 8.185 | 16 / 57.265 / 1102.9 | 25 / 103.213 / 4195.7 | 134.97 | 1787.535 / 1739.906 | 20.965 / 16.992 | 0 / 56775.5 / 14.5 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`above-the-rain-reference`). Formats {'None': 9, 'opus': 11}; outcomes {'failed': 9, 'completed': 11}; readiness and threshold evidence per table. Prewarm 11/20, held index release 0/20, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 15 / 16 / 2485011 across 20 network receipts. Capture missing / overlapping 4864/4992, clipping / abrupt windows 0/0.
  Recorded errors {'TimeoutError: page.waitForFunction: Timeout 120000ms exceeded.': 9, 'Error: ToneAudioBuffers has no buffer named: F5': 2}, probe errors {}, UI failed state after Play (ms) [6855.8, 7144.1, 7159.2, 6975.3, 6616.9, 7481.1, 6818.3, 6959.6, 7014.4].
- **25 Mbps warm** (`above-the-rain-reference`). Formats {'None': 11, 'opus': 9}; outcomes {'failed': 11, 'completed': 8, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 9/20, held index release 0/20, median runtime selected URL count / memory hits 15 / 15; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 11 network receipts. Capture missing / overlapping 2688/2688, clipping / abrupt windows 0/0.
  Recorded errors {'Error: Cold playback did not reach observed readiness and Stop; no established warm session.': 9, 'TimeoutError: page.waitForFunction: Timeout 120000ms exceeded.': 2}, probe errors {}, UI failed state after Play (ms) [5224.0, 5029.3].
- **25 Mbps cached** (`above-the-rain-cache`). Formats {'opus': 1, 'None': 1}; outcomes {'completed': 1, 'failed': 1}; readiness and threshold evidence per table. Prewarm 1/2, held index release 0/2, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 18 / 15 / 16 / 0 across 2 network receipts. Capture missing / overlapping 512/512, clipping / abrupt windows 0/0.
  Recorded errors {'TimeoutError: page.waitForFunction: Timeout 120000ms exceeded.': 1}, probe errors {}, UI failed state after Play (ms) [5612.5].
- **25 Mbps cache-prime cold** (`above-the-rain-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 15 / 16 / 2480274 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`above-the-rain-cache`). Formats {'None': 1, 'opus': 1}; outcomes {'failed': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 1/2, held index release 0/2, median runtime selected URL count / memory hits 15 / 15; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
  Recorded errors {'TimeoutError: page.waitForFunction: Timeout 120000ms exceeded.': 1}, probe errors {}, UI failed state after Play (ms) [4678.5].
- **25 Mbps held index** (`above-the-rain-unprepared-25`). Formats {'None': 1}; outcomes {'failed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits — / —; selected Opus CDP rows / unique / cache hits / transferred bytes median 15 / 15 / 0 / 2442731 across 1 network receipts. Capture missing / overlapping 1280/1280, clipping / abrupt windows 0/0.
  Recorded errors {'TimeoutError: page.waitForFunction: Timeout 300000ms exceeded.': 1}, probe errors {}, UI failed state after Play (ms) [7298.0].
- **5 Mbps held index** (`above-the-rain-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 15 / 15 / 0 / 2442783 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`above-the-rain-unprepared-1`). Formats {'None': 1}; outcomes {'failed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits — / —; selected Opus CDP rows / unique / cache hits / transferred bytes median 15 / 15 / 0 / 2442815 across 1 network receipts. Capture missing / overlapping 1408/1408, clipping / abrupt windows 0/0.
  Recorded errors {'TimeoutError: page.waitForFunction: Timeout 300000ms exceeded.': 1}, probe errors {}, UI failed state after Play (ms) [57511.2].
- **5 Mbps normal** (`above-the-rain-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 15 / 18 / 2442723 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
  Recorded errors {'Error: ToneAudioBuffers has no buffer named: F5': 1}, probe errors {}, UI failed state after Play (ms) [].
- **1 Mbps normal** (`above-the-rain-normal-1`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 15 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 15 / 18 / 2442775 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.

The 20 cold and 20 requested warm reference conditions demonstrate intermittent
startup loss as well as slow successful starts. Nine cold starts entered the
actual failed UI state at 6,616.9–7,481.1 ms after Play, with zero observed
window peak and no playing readiness/threshold before the 120-second timeout.
Eleven cold starts produced signal and completed the short hold. Nine warm
requests could not establish replay because their respective cold start failed.
Of the eleven dispatched actual warms, two independently entered failed state
at 5,029.3 and 5,224.0 ms, zero digital-window peak and no readiness/threshold.
Nine warm starts produced signal, eight strictly completed. All cold attempts
performed 16 decodes (60,046,688 decoded allocation bytes) and 25 renders
(108,226,868 bytes). All eleven actually dispatched warm attempts performed
zero decodes and 24 renders (108,226,864 bytes); the recorded successful warms
had all 15 sample-memory hits. A missing preparation summary on a failed
attempt leaves its format field null, while the selected public Opus URL
observations establish actual media used. Zero targets across the reference.

The uncaught `Error: ToneAudioBuffers has no buffer named: F5` repeated on
successful cold starts 09 and 16, independently corroborating the first
30-minute receipt. Those starts still reached observed readiness/signal and
completed their short strict hold. This establishes recurrence of the specific
missing-buffer error while other output remains active. Actual short-hold
success does not quantify affected voice loss. The startup failures report
only the caught failed UI state and subsequent harness timeout. Keep their
exact cause open, while the missing F5/A5 chorus keys remain a supported
candidate for both behaviors and a priority for later controlled tracing.
The earlier 300-second exact-zero startup failure remains separate evidence.
The 120-second modern reference bound captures actual failures without
reclassifying them as readiness or replacing requested attempt denominators.

Two cached-condition primes reached cold signal; the requested warm and
fresh runtime cache conditions each produced one successful start and one
observed failed state. Cached-media selected transfer was zero in both, with
actual 16 decodes and 25 renders repeated. Held-index 25 Mbps failed state
occurred at 7.298 seconds, continued to zero threshold through the 300-second
bound. Held 5 Mbps produced first signal at 15.959 seconds and normal 5 Mbps
at 16.932 seconds. Held 1 Mbps failed before readiness/signal and normal
1 Mbps produced a measured threshold at 58.099 seconds (strict capture
incomplete). Thus both playback failure and real delayed successful output
are retained across profiles. This supports variable generator/preparation
risk independent of a simple bandwidth threshold and preserves measured
constraint misses. #284 Stratospheric and Townsend holds overlapped the
serialized station block. The full reference includes 20 attempted cold and
20 requested warm, both actual cached conditions and all five connection
screens, preserving every unsuccessful attempt.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 12.422 | 15.411–15.458 | 8.717 | 63903 / 133976 / 129957 | — / 1076640 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 158772 / 162200 / — | 92460 / 1057234 / — | 2435019 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 2435019 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 136 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 5, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The default synthetic fixture used actual guest MemTotal 2,531,836 KiB and
2560 MiB launch from the persistent 2 GiB profile, with exact marker and APK
proof. The fixture was stopped by 14:29:59 UTC and persistent config hashes
matched. Connected cold reached actual partial onset candidate 15.411–15.458
seconds, after 12.422-second readiness upper bound. Eight seconds of
post-onset capture was observed (8.717 s), but late initial PCM attachment
left strict coverage incomplete. A representative original-gain connected
excerpt is `above-the-rain-native-fresh-cold/attempt-1-listening/context-0-004-representative-unflagged.wav`;
the actual emulated PCM peak was 0.000519 and physical listening remains open.
The native cached-media case records deliberate no-store unavailability.
Three other default paths failed before readiness or threshold, including both
warm primes, so a successful same-document replay remains unestablished.
Both downloaded paths verified the actual 2,435,019-byte pack and airplane,
Wi-Fi, mobile indicators 1/0/0.

| Attempt | First BUFFERING UTC | Result UTC | Interval (s) | Captured PCM frames / peak | App peak PSS / WebView peak PSS (KiB) |
| --- | --- | --- | ---: | --- | --- |
| Connected cold | 14:24:18.375 | PLAYING 14:24:30.792 | 12.417 | 1,115,289 / 0.000519 | 133,976 / 1,076,640 |
| Connected replay primer | 14:25:02.993 | ERROR 14:25:10.505 | 7.512 | 336,734 / 0.000061035 | 166,227 / 1,023,147 |
| Verified saved cold | 14:27:19.022 | ERROR 14:27:25.569 | 6.547 | 315,158 / 0.000061035 | 162,200 / 1,057,234 |
| Verified saved replay primer | 14:28:18.602 | ERROR 14:28:25.215 | 6.613 | 314,680 / 0.000061035 | 167,392 / 1,054,873 |

The native failed paths moved to ERROR within approximately seven seconds,
well before the existing 60-second start watchdog. The connected replay
primer Chromium renderer crash at 14:25:10.550 followed the early ERROR.
The connected cold successful output was stopped by the runner, with its
subsequent renderer termination captured at 14:24:44.942. Scoped logs record
no explicit attributed LMKD cause for these failures. The measured native
early failure and mixed browser results warrant subsequent generator error
tracing; the native receipts do not identify the caught exact sample-key
error. All three failed native captures remained below 0.0001 PCM threshold,
with zero WebAudio-probe peaks. Four actual PCM files and seven indexed
original-gain clips were preserved. One bounded default verified saved cold
retry is authorized after the next cohort's full station block to capture
whether the offline path can start under the same variable behavior. Original
failures remain in their denominators, and larger-guest testing has no
specific memory-pressure basis here. Current-source physical quality remains open.

#### Above the Rain — bounded verified saved cold retry

The separately authorized default-fixture retry after #282's Beneath Waves
block retained its own `above-the-rain-saved-retry-native-downloaded-cold/`
receipt. It used the unchanged approved APK and 2560 MiB runtime guest
(MemTotal 2,531,832 KiB), verified the same saved 2,435,019-byte pack
revision, restarted in airplane mode (airplane 1, Wi-Fi 0, mobile data 0),
and attempted actual saved cold playback. The prior failed attempt remains
preserved. This second saved cold run again failed before readiness or signal,
with `page.evaluate: Target page, context or browser has been closed`. Actual
MediaSession BUFFERING at 14:51:45.033 UTC changed to ERROR at 14:51:51.600 UTC,
6.567 seconds later. The 309,192 captured 48 kHz stereo PCM frames had
maximum observed sample peak 0.000061035, below the configured threshold;
WebAudio probes remained at zero. Missing initial PCM coverage, no signal and
short hold remain explicit. No packet gap candidate was observed in this
partial sample. App PSS pre/peak 141,010/143,662 KiB, WebView pre/peak
88,716/1,084,088 KiB, app/WebView peak sampled CPU 36%/100%. No attributed
LMKD renderer kill or uncaught exact generator detail in the captured scoped
logs. The actual early ERROR remains a separate finding from the prior
browser F5 error recurrence. The original-gain partial WAV and clip index
are preserved losslessly. The exact fixture stopped by 14:52:25 UTC and
persistent config digest matched. This bounded retry did not produce
observed offline playback. The same-profile saved-cold failure is reproducible
across two actual attempts and the saved replay primer also failed. Above the
Rain's attempted engineering baseline is now complete with these explicit
failure dispositions, pending current-source physical and musical-quality
evidence plus later causal trace and correction after the catalog ranking.

### Drones — guarded paired light reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 20 / 20 | 3.1 / 3.345 | 2.005 / 2.219 | 0 / 1 / 0 | 0 |
| 25 Mbps warm | 20 / 20 / 20 | 1.162 / 1.169 | 0.081 / 0.101 | 20 / 20 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 1.529 / 1.592 | 0.403 / 0.462 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 3.063 / 3.121 | 1.945 / 2.002 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 1 / 2 | 1.159 / 1.159 | 0.08 / 0.084 | 2 / 2 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 2.751 / 2.751 | 1.621 / 1.621 | 0 / 1 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 12.561 / 12.561 | 11.467 / 11.467 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 59.266 / 59.266 | 58.154 / 58.154 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 12.8 / 12.8 | 11.675 / 11.675 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 58.856 / 58.856 | 57.74 / 57.74 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 203 / 128 / 17 | 15.803 | 21 / 77.329 / 1793.6 | 0 / — / — | 34.12 | 1017 / 980.34 | 21.423 / 19.112 | 0 / 1917 / 34.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.51 | 991.223 / 982.098 | 22.683 / 20.714 | 0 / 2.9 / 19.6 |
| 25 Mbps cached | 172 / 97 / 96 | 0 | 21 / 77.329 / 1942.7 | 0 / — / — | 29.99 | 1241.035 / 1172.738 | 21.79 / 18.119 | 0 / 338.1 / 33.9 |
| 25 Mbps cache-prime cold | 203 / 128 / 19 | 15.7 | 21 / 77.329 / 1918.9 | 0 / — / — | 32.89 | 1017.703 / 965.281 | 21.24 / 16.394 | 0 / 1879.1 / 34.7 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.55 | 991.305 / 965.863 | 22.377 / 19.392 | 0 / 2.6 / 18.5 |
| 25 Mbps held index | 177 / 102 / 0 | 15.58 | 21 / 77.329 / 1550.2 | 0 / — / — | 30.22 | 948.059 / 908.602 | 23.126 / 19.623 | 85.3 / 1471.3 / 38.2 |
| 5 Mbps held index | 164 / 89 / 0 | 12.823 | 21 / 77.329 / 2194.8 | 0 / — / — | 46.72 | 921.91 / 921.91 | 21.83 / 18.953 | 90.4 / 11282.2 / 37.1 |
| 1 Mbps held index | 132 / 58 / 0 | 7.369 | 21 / 77.329 / 1415.3 | 0 / — / — | 119.02 | 899.406 / 886.566 | 21.062 / 14.716 | 170.6 / 57924.9 / 30.9 |
| 5 Mbps normal | 203 / 128 / 23 | 14.942 | 21 / 77.329 / 1652.6 | 0 / — / — | 54.83 | 983.332 / 983.332 | 20.077 / 17.326 | 0 / 11622.6 / 30.3 |
| 1 Mbps normal | 160 / 85 / 23 | 7.37 | 21 / 77.329 / 1558.7 | 0 / — / — | 132.96 | 891.656 / 891.656 | 19.153 / 13.794 | 0 / 57684.5 / 32 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`drones-reference`). Formats {'opus': 20}; outcomes {'completed': 20}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 46 / 20 / 17 / 3755575 across 20 network receipts. Capture missing / overlapping 1664/1664, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`drones-reference`). Formats {'opus': 20}; outcomes {'completed': 20}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 20 / 20; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 640/640, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`drones-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 15 / 12 / 15 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`drones-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 46 / 20 / 19 / 3647637 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`drones-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 20 / 20; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`drones-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 20 / 20 / 0 / 3522046 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`drones-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 20 / 20 / 0 / 3522021 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`drones-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 20 / 20 / 0 / 3522005 across 1 network receipts. Capture missing / overlapping 1280/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`drones-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 46 / 20 / 23 / 3522215 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`drones-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 20 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 46 / 20 / 23 / 3521795 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The 20 cold and 20 warm reference distributions above are from the explicitly
approved paired light web pilot `20261221T151105Z` with #282 Last Transit.
Neither station had concurrent third browser or emulator work. #284's final
sustained browser and subsequent full checksum/readback finished before both
participants acquired the shared reference lock. Both independently passed the
live 14 GiB paired memory gate as recorded in
`drones-shared-pilot-20261221T151105Z/`: Drones 15,612,124 KiB at
15:11:17.472 UTC and Last Transit 15,649,896 KiB at 15:11:17.342 UTC.
The paired wrapper is restricted to these two station identities and all other
ordinary reference and native campaigns retain exclusive locking.

Drones reference wall time was 503.898 seconds, with 503.414 seconds of
counterpart overlap, including 484.701 seconds of Last Transit reference and
18.713 seconds of Last Transit cached work. Actual shared work overlap was
81.201 of 81.929 s for Drones cache, 15.003 of 15.003 s for held 25 Mbps,
25.983 of 26.043 s for held 5 Mbps, and 61.865 of 80.286 s for held 1 Mbps.
Last Transit finished at 15:22:46.553 UTC; Drones' normal 5 and 1 Mbps
campaigns were run after that peer exited, as captured in the actual kickoff
profiles and overlap events. Drones completed at 15:25:00.193 UTC, with both
wrappers exit 0 and exclusive lock availability confirmed. Host telemetry
had 83 Drones and 69 Last Transit 10-second samples. Drones sampled minimum
/ maximum MemAvailable 13,736,372 / 16,675,192 KiB and aggregate CPU busy
p50 / max 21.713 / 26.495%, while its peer recorded 13,805,616 / 16,219,172
KiB and 22.612 / 26.882%. SwapFree reached zero in sampled host state. These
aggregate host counters include ordinary resident workloads and do not assign
all CPU to these browsers. Exact admission, per-campaign events, individual
resource receipts and cross-analysis are retained rather than assigning an
uncontrolled condition to the isolated reference. Shared headroom remained
sufficient for the actual two light campaigns and their observed outcomes.

All 40 requested Drones modern reference holds captured observed threshold
and strictly completed. Cold p95 3.345 seconds and warm p95 1.169 seconds
miss the respective targets; 1/20 cold reached within three seconds and none
of the warm onsets reached within one second. Warm readiness p95 was 100.5 ms,
consistent with ready output followed by the authored +1-second drone entry.
The actual cold preparation used 21 decodes (81,085,000 decoded allocation
bytes) and no offline renders. Warm used every one of 20 selected decoded
memory hits, zero new decode/render, and zero selected transfer. The two
fresh media-cached starts observed first signal 1.529/1.592 seconds with
zero selected transfer and renewed decode. Both held and normal connection
screens produced signal, with 25/5/1 held 2.751/12.561/59.266 s and normal
5/1 12.800/58.856 s. Because cold and warm onsets are close to the approved
target thresholds and the main distribution used paired workload, a separate
ordinary exclusive five-pair raw comparator is approved after #282's
exclusive Last Transit repeat and native block. Preserve both profiles and
avoid treating their separate denominators as a single homogeneous sample.

#### Drones — exclusive raw comparison

After both paired wrappers and #282's exclusive station/native block ended,
`drones-exclusive-repeat/` ran five cold and five warm starts with the ordinary
exclusive reference lock, the same 25 Mbps / 30 ms, 5-second post-onset hold,
300-second readiness and 90-second onset bounds, with raw capture enabled.
No other station browser or emulator was active. The 15:33–15:36 UTC run
retains its own denominator and the additional raw recorder work. All ten
actual onsets and strict short captures completed.

| Condition | Paired 20-attempt first signal p50 / p95 (s) | Exclusive five-attempt p50 / p95 (s) | Exclusive readiness p50 / p95 (s) | Exclusive target counts |
| --- | --- | --- | --- | --- |
| Cold | 3.100 / 3.345 | 3.056 / 3.783 | 1.931 / 2.647 | 0/5 within 2s, 0/5 within 3s |
| Warm | 1.162 / 1.169 | 1.162 / 1.170 | 0.075 / 0.080 | 0/5 within 1s |

For a five-value sample the reported nearest-rank p95 is its maximum.
Exclusive cold minimum 3.035 seconds and one 3.783-second start preserve
individual variability without the paired peer. Exclusive warm onset spans
1.159–1.170 seconds, with extremely similar distribution to paired warm.
All cold repeats perform 21 decodes and zero render, and all warm repeats
use zero decode/render. Both profiles retain the cold target miss and warm
miss consistent with the authored +1-second drone note entry. The comparison
does not establish an adverse performance class shift from the paired run.
Five final stereo Float32 contexts and both cold/warm snapshot indices were
verified losslessly, retaining 22 original-gain clips across all ten attempt
sources. The raw recordings remain available for later scoped listening.

Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 9.894 | 11.343–11.4 | 8.753 | 64870 / 135113 / 153290 | — / 208834 / — | — |
| warm-replay | 1 / 1 / 0 | 2.281 | 3.722–3.767 | 8.639 | 166871 / 166871 / 164773 | — / 220881 / — | — |
| downloaded-cold | 1 / 1 / 0 | 1.162 | 2.545–2.607 | 8.662 | 144877 / 148123 / 148974 | 89731 / 214694 / 215690 | 3511266 |
| downloaded-warm | 1 / 1 / 0 | 1.02 | 2.469–2.517 | 8.643 | 147884 / 148170 / 148292 | 221673 / 317269 / 316247 | 3511266 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 72 / 0, — / 40 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 52 / 0, — / 56 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

The exact default API36 synthetic fixture used MemTotal 2,531,836 KiB and
2560 MiB launch from its configured 2 GiB profile. All four actual conditions
observed candidate digital threshold with more than eight seconds of captured
post-onset audio. The connected cold upper candidate onset 11.400 seconds
and replay 3.767 seconds miss the respective modern goals. Verified saved
cold/replay reached candidate upper bounds 2.607/2.517 seconds. Both saved
paths retained the exact verified 3,511,266-byte pack with airplane indicator
1, Wi-Fi 0, mobile data 0. Since both replays recreated the service WebView,
no same-document cache evidence was established. All native attempts remain
incomplete from late initial attachment, with recorded packet discontinuities
where present. Native cached-media is unavailable by no-store interception.
Six actual native raw WAVs (including replay primers) and 13 indexed
original-gain clips are preserved. The dedicated fixture was stopped by
15:41:03 UTC, and persistent AVD config digest matched before and after.
The complete attempted web and native engineering matrix supports a lighter
preparation path and near-target startup behavior, with network delivery and
authored onset contributing to misses. Current-source physical listening,
complete continuity, and same-context native replay remain open.

### Drones II — guarded paired light reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 2.27 / 2.489 | 1.119 / 1.337 | 0 / 20 / 0 | 0 |
| 25 Mbps warm | 20 / 20 / 20 | 1.175 / 1.185 | 0.083 / 0.1 | 20 / 20 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 1.384 / 1.389 | 0.232 / 0.245 | 2 / 2 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 2.229 / 2.457 | 1.075 / 1.307 | 0 / 2 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 1.177 / 1.179 | 0.082 / 0.089 | 2 / 2 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 2.138 / 2.138 | 0.989 / 0.989 | 0 / 1 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 6.958 / 6.958 | 5.807 / 5.807 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 32.383 / 32.383 | 31.245 / 31.245 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 7.6 / 7.6 | 6.452 / 6.452 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 32.343 / 32.343 | 31.204 / 31.204 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 185 / 110 / 8 | 14.578 | 12 / 43.974 / 1116.2 | 0 / — / — | 31.89 | 969.617 / 935.605 | 21.185 / 18.962 | 0 / 1072.8 / 17.2 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 12.8 | 948.488 / 938.863 | 22.039 / 20.619 | 0 / 4 / 9.2 |
| 25 Mbps cached | 171 / 96 / 93 | 0 | 12 / 43.974 / 1261.1 | 0 / — / — | 27.56 | 1210.219 / 1103.426 | 20.849 / 18.242 | 0 / 187.6 / 17.2 |
| 25 Mbps cache-prime cold | 185 / 110 / 8 | 14.491 | 12 / 43.974 / 970.6 | 0 / — / — | 31.28 | 965.793 / 920.832 | 20.76 / 17.859 | 0 / 1029.4 / 17.6 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 0 / — / — | 13.01 | 947.246 / 921.496 | 21.443 / 20.669 | 0 / 3.7 / 9 |
| 25 Mbps held index | 168 / 93 / 0 | 14.106 | 12 / 43.974 / 978.1 | 0 / — / — | 29.64 | 918.871 / 868.992 | 22.99 / 17.24 | 104.6 / 831.6 / 23.2 |
| 5 Mbps held index | 143 / 68 / 0 | 9.672 | 12 / 43.974 / 972 | 0 / — / — | 36.76 | 877.695 / 862.75 | 21.764 / 16.907 | 288.4 / 5454.5 / 34.8 |
| 1 Mbps held index | 116 / 41 / 0 | 3.957 | 12 / 43.974 / 956.8 | 0 / — / — | 81.93 | 842.18 / 842.18 | 21.871 / 14.768 | 234.9 / 30938.1 / 18.1 |
| 5 Mbps normal | 166 / 91 / 14 | 10.394 | 12 / 43.974 / 855.3 | 0 / — / — | 43.76 | 900.938 / 900.938 | 22.172 / 21.538 | 0 / 6403.3 / 19.2 |
| 1 Mbps normal | 133 / 58 / 12 | 4.332 | 12 / 43.974 / 938.5 | 0 / — / — | 88.92 | 848.723 / 848.723 | 20.728 / 12.591 | 0 / 31159.5 / 18.4 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`drones-2-reference`). Formats {'opus': 20}; outcomes {'capture-incomplete': 2, 'completed': 18}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 8 / 2470934 across 20 network receipts. Capture missing / overlapping 1408/1408, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`drones-2-reference`). Formats {'opus': 20}; outcomes {'completed': 20}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 11 / 11; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1536/1536, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`drones-2-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 14 / 11 / 12 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`drones-2-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 8 / 2379532 across 2 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`drones-2-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 11 / 11; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`drones-2-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 1976238 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`drones-2-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 1976182 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`drones-2-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 11 / 11 / 0 / 1976164 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`drones-2-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 14 / 1976134 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`drones-2-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 11 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 28 / 11 / 12 / 1976013 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

#### Drones II — controlled paired workload

The separately approved second light-only web pilot `20261221T154430Z`
paired Drones II with #284 Otherness after all catalog sustained capture
and heavy archive readback finished. The new scope-restricted wrapper
`drones-2-shared-pilot-20261221T154430Z/paired-pilot-wrapper.sh` had SHA-256
`909a82f48166c7d62fb21c56b77f8d80f45640f1edc3c92f4dfa51d8a938ee25`.
Its shell syntax and isolated dual-participant mock tests verified all seven
campaign invocations and the refusal path below 14 GiB. Both live shared
reference lock admissions passed the dual memory guard. Drones II reported
16,112,428 KiB at 15:44:45.785 UTC, Otherness 16,109,424 KiB at 15:44:45.563.
No other browser campaign or emulator was active. The exact ordinary host
state and counterpart campaign state were recorded for every launch.

Drones II's reference wrapper interval was 488.726 seconds, including
487.633 seconds overlapping Otherness reference. Otherness recorded
563.432 seconds, of which 487.633 overlapped Drones II reference and 75.725
overlapped Drones II cache. Recorded Drones II overlap aggregate / campaign
wall seconds were cache 79.171/79.233, held25 15.525/15.525, held5
20.421/20.421, held1 53.612/53.728, normal5 24.038/24.099, normal1
57.789/57.789. Drones II fully exited at 15:57:05.396 and Otherness at
16:01:05.747 UTC. The overlap analysis preserves per-campaign timestamp
intersections and uses their union for aggregate overlap because recorded
host wall-clock adjustment can briefly produce overlapping timestamps
around sequential transitions. No UTC adjustment is applied to the
browser's own monotonic onset measurements.

Drones II retained 74 host samples with sampled memory range
13,977,312–16,112,848 KiB, SwapFree minimum 23,276 KiB, and aggregate CPU busy
p50/max 21.995/26.902%. Otherness retained 98 host samples with sampled
memory range 13,983,968–16,601,676 KiB, SwapFree minimum 18,660 KiB, and
aggregate CPU busy p50/max 20.865/26.843%. CPU busy excludes idle and I/O
wait and includes resident host workloads. Both wrappers exited zero;
per-attempt capture-incomplete records remain intact. The shared lock,
admissions, peer events, 10-second host sampling, exact overlap analysis,
and source of the scoped wrapper are in the archived pilot directory.

Both 20-attempt conditions observed candidate signal. Cold p95 2.489 seconds
meets the three-second ceiling but none reached two seconds, and warm p95
1.185 seconds misses the one-second target. Warm readiness p95 was
99.6 ms, with onset consistent with the authored first drone entry after
one second. The 20 cold starts each allocated 46,109,912 decoded bytes
across 12 decodes with zero offline rendering. Warm preparation hit 11/11
decoded sample URLs in memory, with zero new decode/render and zero selected
media transfer. Both media-cached fresh starts renewed decode with zero
selected media transfer and first signal 1.384/1.389 seconds. All five
held and normal network screens observed signal and strictly completed.
Near-target cold and warm timing warrants the approved separate exclusive
five-pair raw comparator after Otherness's native station block. Preserve
separate distributions and individual capture coordinates.

#### Drones II — exclusive raw comparison

After both paired wrappers and Otherness's installed fixture stopped,
`drones-2-exclusive-repeat/` began at 16:08:02 UTC with prelaunch
MemAvailable 17,062,000 KiB. It used the ordinary exclusive reference
lock, same 25 Mbps/30 ms, five-second post-onset hold, 300-second readiness
and 90-second onset bounds, and five independent cold/warm pairs with raw
PCM enabled. Otherness closed native evidence processing may overlap
as recorded in the profile; no other station browser or fixture was active.

| Condition | Paired 20-attempt first signal p50 / p95 (s) | Exclusive five-attempt p50 / p95 (s) | Exclusive readiness p50 / p95 (s) | Exclusive target counts |
| --- | --- | --- | --- | --- |
| Cold | 2.270 / 2.489 | 2.238 / 2.525 | 1.089 / 1.371 | 0/5 within 2s, 5/5 within 3s |
| Warm | 1.175 / 1.185 | 1.174 / 1.176 | 0.078 / 0.080 | 0/5 within 1s |

Nearest-rank p95 is the maximum of five samples. All ten actual onsets
were observed with no browser/probe errors. Three of five cold and
all five warm strict captures completed. The two incomplete cold
holds had 1.395 and 0.570 seconds of contiguous post-onset capture
despite recorded PCM byte count matching expected emission. The
remaining strict coverage and candidate coordinates are preserved in
individual receipts. Both cold and warm remain in the same timing
classes as the paired profile. No paired-workload adverse class change
was established by these actual observed comparison samples.

All five final stereo Float32 context files were losslessly compressed
and read back. The ten condition indices preserve 21 original-gain clips.
The two cold incomplete attempts remain separately classifiable from this
raw evidence.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 5.625 | 8.818–8.878 | 8.683 | 69305 / 135746 / 151246 | — / 169847 / — | — |
| warm-replay | 1 / 1 / 0 | 1.263 | 4.554–4.594 | 8.721 | 166751 / 166751 / 165374 | — / 171345 / — | — |
| downloaded-cold | 1 / 1 / 0 | 0.877 | 4.139–4.182 | 8.71 | 145074 / 147258 / 148134 | 87455 / 176621 / 173219 | 1970261 |
| downloaded-warm | 1 / 1 / 0 | 0.749 | 3.942–4.025 | 8.677 | 147978 / 148216 / 148420 | 173568 / 239531 / 238409 | 1970261 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 100 / 0, — / 24 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, — / 16 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 32 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 20 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four connected and verified-offline playback conditions observed candidate
digital output, each with more than eight captured seconds after candidate
onset. Connected cold/replay candidate upper bounds 8.878/4.594 seconds and
saved cold/replay 4.182/4.025 seconds remain slower than the web reference
and modern targets. The first matching offline pack contained exactly
1,970,261 bytes and matched the delivered Opus manifest. Both verified
saved paths used airplane 1, Wi-Fi 0, mobile data 0. Native strict initial
signal coverage and packet continuity remain incomplete. Service WebView
recreation prevents qualifying the replay attempts as same-document
decoded-memory reuse. The no-store cache condition is recorded unavailable.
Six actual native WAV sources (including replay primers) preserve ten
original-gain clips across their six recording indices. The dedicated fixture stopped and config-after
was recorded at 16:14:14.195 UTC with matching persistent AVD config hash.
All seven new repeat/native evidence directories are SHA-verified on the
authorized archive with their local evidence links preserved. Strict
sustained continuity, physical current-build output and listener quality
classification remain open.

### Apoapsis — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 19 / 20 | 23.704 / 24.111 | 22.399 / 22.759 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 17 / 20 | 20.644 / 20.86 | 19.364 / 19.513 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 1 / 2 | 21.067 / 21.144 | 19.731 / 19.817 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 1 / 2 | 23.838 / 24.19 | 22.507 / 22.829 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 20.53 / 20.574 | 19.231 / 19.284 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 23.783 / 23.783 | 22.565 / 22.565 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 38.162 / 38.162 | 36.853 / 36.853 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 108.18 / 108.18 | 106.845 / 106.845 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 1 / 1 | 38.894 / 38.894 | 37.572 / 37.572 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 107.984 / 107.984 | 106.728 / 106.728 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 245 / 146 / 21 | 18.072 | 35 / 158.831 / 2792.6 | 26 / 125.738 / 14245.4 | 82.67 | 1353.066 / 1333.312 | 29.795 / 21.513 | 0 / 22367.5 / 5.2 |
| 25 Mbps warm | 25 / 1 / 1 | 0 | 0 / — / — | 24 / 125.738 / 14179.6 | 61.39 | 1542.512 / 1492.23 | 30.602 / 24.225 | 0 / 19351 / 3.4 |
| 25 Mbps cached | 208 / 109 / 107 | 0 | 35 / 158.831 / 3262 | 26 / 125.738 / 13979.1 | 74.69 | 2177.609 / 1411.062 | 29.608 / 17.196 | 0 / 19702.9 / 5.2 |
| 25 Mbps cache-prime cold | 245 / 146 / 21 | 18.082 | 35 / 158.831 / 2846.2 | 26 / 125.738 / 14136.8 | 81.77 | 1360.949 / 1331.066 | 29.584 / 17.281 | 0 / 22473 / 5.7 |
| 25 Mbps cache-prime warm | 25 / 1 / 1 | 0 | 0 / — / — | 24 / 125.738 / 14017 | 61.27 | 1526.133 / 1473.879 | 29.438 / 21.392 | 0 / 19218 / 2.8 |
| 25 Mbps held index | 215 / 116 / 0 | 17.585 | 35 / 158.831 / 2904.4 | 26 / 125.738 / 14031.1 | 79.39 | 1299.871 / 1234.871 | 29.706 / 17.636 | 61.6 / 22473.7 / 5.5 |
| 5 Mbps held index | 215 / 116 / 0 | 17.585 | 35 / 158.831 / 2848.9 | 26 / 125.738 / 14401.4 | 105.32 | 1303.555 / 1238.695 | 30.102 / 19.074 | 90.9 / 36732.4 / 5.3 |
| 1 Mbps held index | 188 / 90 / 0 | 13.61 | 35 / 158.831 / 2980.4 | 26 / 125.738 / 14377.3 | 224.79 | 1278.824 / 1226.105 | 29.106 / 18.416 | 173.3 / 106639.6 / 5.2 |
| 5 Mbps normal | 245 / 146 / 27 | 17.586 | 35 / 158.831 / 2806.7 | 26 / 125.738 / 14194.1 | 110.8 | 1338.102 / 1242.766 | 27.999 / 19.126 | 0 / 37540.4 / 5.4 |
| 1 Mbps normal | 224 / 126 / 25 | 13.873 | 35 / 158.831 / 2479.6 | 26 / 125.738 / 14268.9 | 230.95 | 1260.492 / 1221.758 | 23.258 / 19.025 | 0 / 106697.8 / 5 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`apoapsis-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6154654 across 20 network receipts. Capture missing / overlapping 896/896, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`apoapsis-reference`). Formats {'opus': 20}; outcomes {'completed': 17, 'capture-incomplete': 3}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 3456/3456, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`apoapsis-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`apoapsis-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 21 / 6164937 across 2 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`apoapsis-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 34 / 34; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 768/768, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`apoapsis-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644770 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`apoapsis-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644641 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`apoapsis-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 34 / 34 / 0 / 5644469 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`apoapsis-normal-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 27 / 5644737 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`apoapsis-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 34 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 64 / 34 / 25 / 5644774 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The exclusive short matrix ran after all sustained holds and the current
paired light batches closed, from December 21 16:44 through 17:16 UTC.
The profile records that closed #283 Impact receipt indexing may overlap
its admission, with no other active browser or emulator and 15,193,204
KiB available at actual prelaunch. Every requested modern attempt observed
digital threshold. Of 20 cold and 20 warm starts, 19 and 17 strictly
completed respectively. Cold p95 24.111 seconds and warm p95 20.860
seconds miss both targets. The warm memory-cache path avoided all new
decodes and selected transfers, yet repeated 24 fallback offline renders
allocating 131,845,784 bytes for each of 20 attempts. Every cold reference
attempt decoded 166,546,680 bytes across 35 operations and performed 26
fallback renders allocating 131,846,300 bytes. The repeated activation
cost accounts for most of both timings. Representative opening threshold
peaks reflect the quiet reversed piano onset. The long recording and its
scoped listener receipts retain the later musical texture.

Both independently observed fresh cached onsets were still above 21
seconds with zero selected media transfer, renewed decoding and rendering.
Controlled held and normal connection screens all strictly captured signal.
At 1 Mbps held/normal first thresholds were 108.180/107.984 seconds.
Repeated render work and delivery delay justify an expensive-preparation
ranking. These consistently distant target misses need no extra proximity
comparison following the full exclusive reference matrix.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 67899 / 137460 / — | — / 370353 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | —–— | — | 146310 / 151618 / — | 94523 / 372657 / — | 5626766 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 5626766 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 76 / —, — / 32 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / —, 0 / 96 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four default native route attempts failed without readiness or a
digital threshold. Connected and downloaded warm replay primers each
failed, so no actual warm replay could be established. The exact
MediaSession state transition and retained raw sources are below.
All measured peak sample magnitudes were at most two signed 16-bit PCM
steps (0.00006103515625), below the 0.0001 threshold. No 8-second post-onset
hold can be claimed.

| Attempt / actual raw source | First BUFFERING UTC | ERROR UTC | Elapsed (s) | Captured raw seconds | Packet gaps | Peak app / WebView PSS KiB |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Connected cold | 17:17:25.008 | 17:18:25.019 | 60.011 | 32.968 | 0 | 137460 / 370353 |
| Connected replay primer | 17:20:12.480 | 17:21:12.486 | 60.006 | 33.038 | 4 | 155011 / 359528 |
| Verified saved cold | 17:23:22.218 | 17:24:22.226 | 60.008 | 33.031 | 4 | 151618 / 372657 |
| Verified saved replay primer | 17:25:14.568 | 17:26:14.581 | 60.013 | 33.028 | 3 | 153136 / 372901 |

Both connected attempts explicitly logged renderer crashes (code −1), 28
and 7 ms after the corresponding ERROR state. The saved attempts both
reported page/context closure following the ERROR state. No new explicit
renderer crash was logged for these saved sessions. Connected renderer
process kills were logged as isolated process no longer needed, and the
subsequent application stops were recorded separately by the fixture.
The observed ~60-second transitions align with the existing native
preparation watchdog timing. The scoped records do not identify an LMKD
kill or a demonstrated low-memory cause for these sessions. The exact
verified saved package was 5,626,766 bytes for both attempted offline
journeys, with airplane mode 1, Wi-Fi 0, mobile data 0. This establishes
that successful installation of the authored source media alone did
not resolve the preparation failure.

The scoped raw failure captures preserve all four actual WAV sources and
12 original-gain quiet/failure excerpts. All 13 web/native matrix and
launch directories were archived with verified SHA-256 readback and
local evidence references. The exact guest was 2,531,832 KiB MemTotal
from the default 2560 MiB launch. Its persistent 2 GiB configuration
digest matched after fixture shutdown at 17:26:38.494 UTC. No additional
larger-RAM comparator is indicated by the observed station-specific
evidence. Existing catalog comparator results provide separate watchdog
context. The failure remains for subsequent approved causal analysis
and correction, and strict capture, same-context replay and current
physical output acceptance remain open.

### Bhairav — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 16 / 20 | 12.411 / 13.882 | 10.377 / 10.709 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 18 / 20 | 9.279 / 10.469 | 7.534 / 7.587 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 9.784 / 11.321 | 7.95 / 8.145 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 11.812 / 11.974 | 10.311 / 10.345 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 1 / 2 | 9.338 / 10.495 | 7.401 / 7.752 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 14.738 / 14.738 | 11.283 / 11.283 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 24.894 / 24.894 | 23.369 / 23.369 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 90.187 / 90.187 | 87.174 / 87.174 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 0 / 1 | 26.375 / 26.375 | 23.943 / 23.943 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 91.811 / 91.811 | 88.293 / 88.293 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 223 / 148 / 21 | 17.71 | 37 / 152.396 / 2805.5 | 31 / 139.972 / 6166.1 | 54.8 | 2217.969 / 2157.73 | 22.382 / 18.172 | 0 / 10340.1 / 7.9 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 30 / 139.972 / 6131.3 | 32.68 | 3042.367 / 2212.664 | 26.527 / 19.011 | 0 / 7519.4 / 4.6 |
| 25 Mbps cached | 184 / 109 / 107 | 0 | 37 / 152.396 / 2981.5 | 31 / 139.972 / 6089.4 | 50.67 | 2530.328 / 2272.551 | 21.892 / 17.601 | 0 / 7919.4 / 7.7 |
| 25 Mbps cache-prime cold | 223 / 148 / 21 | 17.631 | 37 / 152.396 / 2724.6 | 31 / 139.972 / 6007.1 | 50.72 | 2202.625 / 2150.488 | 22.153 / 15.77 | 0 / 10273.5 / 7.9 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 30 / 139.972 / 6077.4 | 31.3 | 3118.051 / 2128.746 | 26.6 / 14.765 | 0 / 7386.1 / 4.3 |
| 25 Mbps held index | 193 / 118 / 0 | 17.178 | 37 / 152.396 / 2817.4 | 31 / 139.972 / 6148.7 | 55.82 | 2179.77 / 1476.77 | 22.933 / 13.807 | 103.7 / 11147.6 / 7.4 |
| 5 Mbps held index | 193 / 118 / 0 | 17.179 | 37 / 152.396 / 2552.9 | 31 / 139.972 / 6071.3 | 78.18 | 2140.754 / 1709.438 | 21.023 / 16.401 | 67.3 / 23270.5 / 8 |
| 1 Mbps held index | 157 / 83 / 0 | 10.996 | 37 / 152.396 / 2638.8 | 31 / 139.972 / 6151.4 | 179.75 | 2128.57 / 2077.402 | 21.709 / 16.568 | 174.3 / 86966.1 / 7.8 |
| 5 Mbps normal | 223 / 148 / 27 | 17.178 | 37 / 152.396 / 3050.1 | 31 / 139.972 / 6142.7 | 85.18 | 2221.844 / 1854.68 | 21.188 / 16.161 | 0 / 23904 / 15.5 |
| 1 Mbps normal | 187 / 113 / 25 | 10.996 | 37 / 152.396 / 2458.2 | 31 / 139.972 / 6254.3 | 191.21 | 2156.32 / 1776.645 | 19.607 / 15.193 | 0 / 88257.4 / 7.8 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`bhairav-reference`). Formats {'opus': 20}; outcomes {'completed': 16, 'capture-incomplete': 4}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 66 / 36 / 21 / 5774495 across 20 network receipts. Capture missing / overlapping 2688/2688, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`bhairav-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 36 / 36; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 1024/1024, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`bhairav-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`bhairav-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 66 / 36 / 21 / 5691839 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`bhairav-cache`). Formats {'opus': 2}; outcomes {'capture-incomplete': 1, 'completed': 1}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 36 / 36; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`bhairav-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 36 / 0 / 5217610 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`bhairav-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 36 / 0 / 5217630 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`bhairav-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 36 / 36 / 0 / 5217491 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`bhairav-normal-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 66 / 36 / 27 / 5217262 across 1 network receipts. Capture missing / overlapping 256/256, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`bhairav-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 36 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 66 / 36 / 25 / 5217770 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The exclusive modern matrix began December 21 18:03:59 UTC after
Neuroplasticity's fixture and archive workload finished, with host
MemAvailable 16,869,436 KiB and no other station browser or emulator.
Every requested modern start observed signal, with 16/20 cold and
18/20 warm strict completed captures. Cold p95 13.882 seconds and warm
p95 10.469 seconds are substantial target misses. Playback readiness
p95 10.709/7.587 seconds is earlier than first digital onset, consistent
with the authored variable piano and cello openings. Every cold start
performed 37 decodes allocating 159,799,112 bytes and 31 offline renders
allocating 146,771,372 bytes. Each of the 20 warm starts avoided all new
source decodes while repeating 30 offline renders allocating 146,771,368
bytes. Both independently cached-media starts renewed decode and
render with zero selected transfer. The 25/5/1 Mbps held and 5/1 normal
connection starts all observed signal, with normal 5 Mbps strict
capture incomplete. The 1 Mbps held/normal onsets 90.187/91.811 seconds
preserve both delivery and preparation overhead on the existing route.
These substantial target misses and repeated render costs warrant the
later catalog ranking without an additional near-target comparator.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531836 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 21.872 | 25.708–25.772 | 8.656 | 72965 / 134177 / 133080 | — / 1390156 / — | — |
| warm-replay | 1 / 1 / 0 | 11.397 | 14.02–14.071 | 8.748 | 135485 / 142691 / 137944 | — / 1413284 / — | — |
| downloaded-cold | 1 / 1 / 0 | 10.272 | 13.776–13.847 | 8.684 | 156712 / 160800 / 115081 | 96973 / 1409195 / 1416132 | 5199481 |
| downloaded-warm | 1 / 1 / 0 | 10.416 | 14.159–14.217 | 8.698 | 119400 / 128015 / 106015 | 1408891 / 1643055 / 1641530 | 5199481 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 80 / 0, — / 100 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing'], failure —.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 4 / 48 / 0, — / 104 / —. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 100 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 4, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 24 / 0, 0 / 96 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 2, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

All four connected/verified saved installed paths observed candidate
digital output, with more than eight seconds captured after onset in
each. Connected cold/replay upper onset bounds were 25.772/14.071
seconds, saved cold/replay 13.847/14.217 seconds. All exceed the modern
targets, despite observed saved playback without connectivity.
The independently verified 5,199,481-byte Opus package matched the
manifest and both saved cases recorded airplane mode 1, Wi-Fi 0,
mobile data 0. The default fixture's actual guest MemTotal was
2,531,836 KiB. Its sampled WebView PSS peaks were 1,390,156–1,643,055
KiB across the four conditions, with retained saved replay sampled
PSS 1,641,530 KiB. This is observed resource pressure potential,
with physical device resource and endurance evaluation still open.
The measurement did not identify a playback failure in these four paths.

Neither replay established same-document cache reuse because the service
WebView was recreated, and all four strict native captures are incomplete
at initial attachment with recorded timestamp discontinuities where present.
Native cached-media remains unavailable because intercepted responses
use no-store. Six actual native WAV sources including replay primers
retain 24 indexed original-gain excerpts. All thirteen closed web/native
and fixture launch directories were SHA-verified at archive readback
with local evidence references. The exact dedicated fixture shut down
at 18:31:27.808 UTC and its persistent configured 2 GiB AVD hash
matched. The baseline supports substantial repeated fallback render
and delivery cost while preserving raga/cello musical identity.
Scoped owner listening is recorded in the individual hold section.
Strict sustained continuity, full listener candidate and current-source
physical output acceptance remain open.

### Documentary Films — serialized reference and network baselines

Startup values use nearest-rank p50/p95 of available observed digital thresholds, with every attempted start retained in the denominator. Readiness and threshold are separate; a capture-incomplete observation retains available candidate timing. The exact profile, build and per-attempt window receipts remain local under each named campaign.

| Campaign | Attempts / strict completed / onset observed | First signal p50 / p95 (s) | Readiness p50 / p95 (s) | Within 2s / 3s / 1s | Left-censored |
| --- | --- | --- | --- | --- | ---: |
| 25 Mbps cold | 20 / 18 / 20 | 34.122 / 34.538 | 33.617 / 34.011 | 0 / 0 / 0 | 0 |
| 25 Mbps warm | 20 / 19 / 20 | 31.634 / 31.876 | 30.467 / 30.712 | 0 / 0 / 0 | 0 |
| 25 Mbps cached | 2 / 2 / 2 | 31.27 / 31.771 | 30.944 / 31.407 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime cold | 2 / 2 / 2 | 33.877 / 34.058 | 33.555 / 33.705 | 0 / 0 / 0 | 0 |
| 25 Mbps cache-prime warm | 2 / 2 / 2 | 31.462 / 31.553 | 30.285 / 30.392 | 0 / 0 / 0 | 0 |
| 25 Mbps held index | 1 / 1 / 1 | 34.17 / 34.17 | 33.707 / 33.707 | 0 / 0 / 0 | 0 |
| 5 Mbps held index | 1 / 1 / 1 | 51.3 / 51.3 | 50.118 / 50.118 | 0 / 0 / 0 | 0 |
| 1 Mbps held index | 1 / 1 / 1 | 131.938 / 131.938 | 130.776 / 130.776 | 0 / 0 / 0 | 0 |
| 5 Mbps normal | 1 / 0 / 1 | 52.229 / 52.229 | 51.024 / 51.024 | 0 / 0 / 0 | 0 |
| 1 Mbps normal | 1 / 1 / 1 | 132.088 / 132.088 | 130.92 / 130.92 | 0 / 0 / 0 | 0 |

Median sampled resources (MiB = bytes / 1,048,576; durations ms except CPU seconds). Page request bytes include opportunistic prewarm; sample-selected request receipts separately identify existing media.

| Campaign | Page requests/media/hits | Media transfer MiB | Decode ops/MiB/ms | Render ops/MiB/ms | CPU s | RSS peak/retained MiB | JS heap peak/retained MiB | Prepare wait/activation/schedule ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 Mbps cold | 217 / 142 / 21 | 18.136 | 31 / 141.216 / 2391.9 | 40 / 456.007 / 25498.5 | 108.49 | 5191.172 / 5175.125 | 25.895 / 22.192 | 0 / 33576.2 / 18.5 |
| 25 Mbps warm | 1 / 1 / 1 | 0 | 0 / — / — | 39 / 456.007 / 25520.6 | 87.75 | 7540.621 / 5765.797 | 27.935 / 18.017 | 0 / 30443.1 / 14.6 |
| 25 Mbps cached | 184 / 109 / 107 | 0 | 31 / 141.216 / 2678.1 | 40 / 456.007 / 25485.8 | 98.8 | 5862.367 / 5451.422 | 26.165 / 14.809 | 0 / 30899.3 / 18.4 |
| 25 Mbps cache-prime cold | 217 / 142 / 21 | 18.066 | 31 / 141.216 / 2187.6 | 40 / 456.007 / 25414.6 | 105.07 | 5272.797 / 5219.828 | 26.33 / 24.77 | 0 / 33511.9 / 19.2 |
| 25 Mbps cache-prime warm | 1 / 1 / 1 | 0 | 0 / — / — | 39 / 456.007 / 25416.1 | 87.24 | 7517.133 / 5246.273 | 26.86 / 18.836 | 0 / 30259.7 / 14.1 |
| 25 Mbps held index | 187 / 112 / 0 | 17.683 | 31 / 141.216 / 2171.2 | 40 / 456.007 / 25299.1 | 103.77 | 5243.777 / 5161.496 | 24.19 / 15.275 | 76.2 / 33587.3 / 19.3 |
| 5 Mbps held index | 187 / 112 / 0 | 17.683 | 31 / 141.216 / 2694.9 | 40 / 456.007 / 25737.9 | 138.55 | 5250.562 / 5210.816 | 21.151 / 19.279 | 68.1 / 50002.2 / 20 |
| 1 Mbps held index | 182 / 108 / 0 | 16.365 | 31 / 141.216 / 2473.8 | 40 / 456.007 / 25536.7 | 269.56 | 5226.898 / 5220.148 | 20.467 / 17.304 | 139.7 / 130592.3 / 18.5 |
| 5 Mbps normal | 217 / 142 / 27 | 17.682 | 31 / 141.216 / 2224 | 40 / 456.007 / 25881.8 | 142.25 | 5283.266 / 5264.293 | 21.061 / 14.329 | 0 / 50980.7 / 18.6 |
| 1 Mbps normal | 217 / 142 / 24 | 17.044 | 31 / 141.216 / 2582.1 | 40 / 456.007 / 25620.3 | 275.44 | 5246.836 / 5229.5 | 20.594 / 19.536 | 0 / 130875.9 / 19.4 |

Selected sample and capture diagnostics.

- **25 Mbps cold** (`documentary-films-reference`). Formats {'opus': 20}; outcomes {'completed': 18, 'capture-incomplete': 2}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 60 / 30 / 21 / 6200744 across 20 network receipts. Capture missing / overlapping 2048/2048, clipping / abrupt windows 0/0.
- **25 Mbps warm** (`documentary-films-reference`). Formats {'opus': 20}; outcomes {'completed': 19, 'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 20/20, held index release 0/20, median runtime selected URL count / memory hits 30 / 30; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 20 network receipts. Capture missing / overlapping 3328/3328, clipping / abrupt windows 0/0.
- **25 Mbps cached** (`documentary-films-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 27 / 24 / 26 / 0 across 2 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime cold** (`documentary-films-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 60 / 30 / 21 / 6127183 across 2 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **25 Mbps cache-prime warm** (`documentary-films-cache`). Formats {'opus': 2}; outcomes {'completed': 2}; readiness and threshold evidence per table. Prewarm 2/2, held index release 0/2, median runtime selected URL count / memory hits 30 / 30; selected Opus CDP rows / unique / cache hits / transferred bytes median 0 / 0 / 0 / 0 across 2 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **25 Mbps held index** (`documentary-films-unprepared-25`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 30 / 30 / 0 / 5725085 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **5 Mbps held index** (`documentary-films-unprepared-5`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 30 / 30 / 0 / 5724879 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.
- **1 Mbps held index** (`documentary-films-unprepared-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 0/1, held index release 1/1, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 30 / 30 / 0 / 5725035 across 1 network receipts. Capture missing / overlapping 128/128, clipping / abrupt windows 0/0.
- **5 Mbps normal** (`documentary-films-normal-5`). Formats {'opus': 1}; outcomes {'capture-incomplete': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 60 / 30 / 27 / 5724987 across 1 network receipts. Capture missing / overlapping 384/384, clipping / abrupt windows 0/0.
- **1 Mbps normal** (`documentary-films-normal-1`). Formats {'opus': 1}; outcomes {'completed': 1}; readiness and threshold evidence per table. Prewarm 1/1, held index release 0/1, median runtime selected URL count / memory hits 30 / 0; selected Opus CDP rows / unique / cache hits / transferred bytes median 60 / 30 / 24 / 5725164 across 1 network receipts. Capture missing / overlapping 0/0, clipping / abrupt windows 0/0.

The exclusive December 21 short matrix began after Bhairav's fixture
and archive workload closed, with 15,987,664 KiB host MemAvailable
and no other benchmark browser or emulator. All 40 observed modern
startup attempts crossed the digital threshold; 18/20 cold and
19/20 warm strictly completed. Cold p95 34.538 seconds and warm
p95 31.876 seconds substantially miss the approved startup targets.
Every cold reference attempt performed 31 decodes allocating
148,076,232 bytes and 40 offline renders allocating 478,157,484
bytes. Every warm start avoided new source decodes and repeated
39 offline renders allocating 478,157,480 bytes. The two fresh
media-cache onsets were 31.270/31.771 seconds with zero selected media
transfer but renewed decode and render work. All controlled connection
screens observed signal, with normal 5 Mbps capture incomplete.
Held/normal 1 Mbps thresholds 131.938/132.088 seconds show large
delivery delay in addition to fallback activation cost.

Cold peak sampled browser RSS p95 was 5,504,860,160 bytes, warm p95
8,270,516,224 bytes and observed warm maximum 8,558,268,416 bytes.
RSS can include shared pages. Live host sampling during this exclusive
matrix recorded memory recovery between individual preparations.
After initial spot samples, the reference-lock-scoped ten-second
telemetry retained 231 samples from 18:36:13.444 through
19:14:37.553 UTC, minimum/maximum MemAvailable 6,796,476/16,179,064
KiB, and minimum SwapFree zero. Recorded memory-pressure stall
maxima were some/full avg10 both 1.62%, avg60 0.56/0.53%, avg300
0.13/0.12%. Pressure was transient with headroom recovery and no
other benchmark workload. The separate initial samples, ten-second
host counters, wrapper source and exact launch profiles reside in
`documentary-films-host-receipts/`. The measured allocation load,
long authored reverb fallback, repeat render and resource costs
make this a high-demand station for subsequent catalog ranking.


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, 2 GiB configured AVD, default emulator auto-increased launch RAM to 2560 MiB, MemTotal:        2531832 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 0 / 0 | — | —–— | — | 64631 / 138948 / 121750 | — / 1630881 / — | — |
| warm-replay | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |
| downloaded-cold | 1 / 0 / 0 | — | 19.326–19.381 | 2.469 | 148597 / 151925 / — | 96585 / 2665194 / — | 5708409 |
| downloaded-warm | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | 5708409 |
| cached-media | 1 / 0 / 0 | — | —–— | — | — / — / — | — / — / — | — |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 68 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 0, coverage reasons ['initial-coverage-missing', 'no-signal', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `warm-replay`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / —, 0 / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 10, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity', 'short-hold'], failure page.evaluate: Target page, context or browser has been closed.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Warm replay priming failed: page.evaluate: Target page, context or browser has been closed.
- `cached-media`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages — / — / —, — / — / —. PCM attachment covered —, service session reused —, packet timestamp discontinuities —, coverage reasons —, failure Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.
  - Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.

#### Documentary Films — native default memory pressure and failed preparation

All four requested default native paths failed before observed player
readiness. The two replay primers failed before actual replay, leaving
their requested attempts unestablished. All four actual raw sources
were captured with incomplete initial coverage. The connected cold
and saved replay primer never crossed threshold. The connected replay
primer and saved cold had only 17 and 15 above-threshold frames
respectively, peak four signed 16-bit steps (0.0001220703125), without
readiness or successful playback. Those two candidate brackets remain
evidence of the brief digital excursion, with no claim of musical
output. The default fresh-cold raw connectivity indicator was Wi-Fi 2,
airplane 0, mobile data 0, and connected primer Wi-Fi 1. Both verified
saved journeys recorded airplane 1, Wi-Fi 0, mobile data 0 with the
same independently verified 5,708,409-byte source pack.

| Actual native input | First BUFFERING UTC | Renderer death and ERROR chronology | Raw seconds / peak | Above-threshold frames / packet gaps | Peak sampled WebView PSS KiB |
| --- | --- | --- | --- | --- | ---: |
| Connected cold | 19:15:42.939 | Crash 19:16:11.580 (+28.641 s); no ERROR transition captured | 24.639 / 0.000061035 | 0 / 0 | 1630881 |
| Connected replay primer | 19:16:29.697 | LMK 19:16:54.537, crash +0.333 s, ERROR +0.367 s (+25.207 s from BUFFERING) | 24.775 / 0.000122070 | 17 / 13 | 2639888 |
| Verified saved cold | 19:19:05.982 | LMK 19:19:27.649, crash +0.074 s, ERROR +0.136 s (+21.803 s from BUFFERING) | 21.384 / 0.000122070 | 15 / 10 | 2665194 |
| Verified saved replay primer | 19:20:19.191 | LMK 19:20:32.284, crash +0.131 s, ERROR +0.147 s (+13.240 s from BUFFERING) | 12.961 / 0.000061035 | 0 / 2 | 1651590 |

The connected cold failure followed guest lowmemorykiller events
19:16:04–08 targeting unrelated background processes for low watermark
and low swap. The measured renderer crash followed this actual pressure
period, with no corresponding directly attributed renderer kill line
in its retained scope. The subsequent three renderer deaths have
explicit attributed guest lowmemorykiller receipts. Connected primer
PID 4829 was killed with oom_score_adj 1, freeing 1,153,280 KiB
RSS and 1,554,160 KiB swap with 84 KiB swap remaining versus a
189,884 KiB threshold and thrashing 304%. Verified saved cold
PID 7666 was killed with oom_score_adj 1, freeing 1,144,012 KiB
RSS and 1,570,432 KiB swap with 180 KiB remaining and thrashing
304%. Verified saved replay primer PID 9808 was killed with
oom_score_adj 1, freeing 1,446,364 KiB RSS and 561,996 KiB swap
when min watermark was breached and swap remained below threshold
(116,052/189,884 KiB). Exact app/resource and event receipts retain
the ordering. These are earlier than the app's 60-second preparation
watchdog and establish station-specific guest memory pressure and
three directly attributed renderer kills.

Four actual failed/default raw WAV sources retain 14 original-gain
indexed excerpts. Default fixture configured 2 GiB, automatically
launched 2560 MiB, actual MemTotal 2,531,832 KiB. It stopped at
19:20:56.235 UTC with matching persistent config digest and both
ordered locks released. This directly measured station-specific
pressure warranted the approved bounded larger memory comparison.

#### Documentary Films — bounded 4096 MiB guest comparator


Native API36 synthetic fixture (Android 16, WebView 133, `sdk_gphone64_x86_64`, transient -memory 4096 override, MemTotal:        4013808 kB, headless). The clean-source APK proof is from application revision `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. Connected playback uses configured emulator console 25 Mbps / 40 ms. Downloaded runs verify the pack, restart, airplane mode and disabled Wi-Fi and data. These short engineering attempts retain candidate brackets when complete output coverage is unavailable.

| Native condition | Attempt / observed / complete PCM | Ready upper bound (s) | Candidate onset bracket (s) | Post-onset captured seconds | App PSS pre / peak / retained KiB | WebView PSS pre / peak / retained KiB | Verified pack bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh-cold | 1 / 1 / 0 | 40.391 | 41.966–42.015 | 8.852 | 75573 / 142173 / 132715 | — / 4457668 / — | — |
| downloaded-cold | 1 / 1 / 0 | 37.242 | 38.918–38.961 | 8.679 | 152269 / 153832 / 82940 | 98197 / 4552602 / 4529010 | 5708409 |
| downloaded-warm | 1 / 1 / 0 | 43.063 | 44.116–44.258 | 8.769 | 65850 / 98505 / 85276 | 4530333 / 4594367 / 4435045 | 5708409 |

Native measurement details.

- `fresh-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 64 / 0, — / 104 / —. PCM attachment covered false, service session reused —, packet timestamp discontinuities 3, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-cold`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 28 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused —, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
- `downloaded-warm`. Startup distribution p50/p95 seconds —/—, attempts 1, signal count 0, complete 0.
  - App and WebView pre/peak/post CPU percentages 0 / 40 / 0, 0 / 104 / 0. PCM attachment covered false, service session reused false, packet timestamp discontinuities 6, coverage reasons ['initial-coverage-missing', 'timestamp-discontinuity'], failure —.
  - Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.

The approved comparator changed only the disposable fixture's ephemeral
launch RAM to 4096 MiB over the persistent 2 GiB configuration.
Live preflight MemAvailable was 16,176,864 KiB. Actual guest MemTotal
was 4,013,808 KiB, with the same clean-source APK, 25 Mbps/40 ms
connected profile and verified airplane-mode saved paths. Three
requested connected cold, verified saved cold and saved replay
conditions all observed candidate digital threshold and readiness.
The saved replay primer itself also observed candidate onset
38.816–38.882 seconds, with 1.763 captured seconds after onset
during its shorter prime. Actual onset upper bounds for the three
requested paths were 42.015/38.961/44.258 seconds, each recording
more than eight seconds after candidate threshold. All three
strict captures remained incomplete from initial attachment and
packet gaps. Saved replay recreated the service WebView. Both
verified saved conditions retained the same exact 5,708,409-byte
pack and airplane 1, Wi-Fi 0, mobile data 0.

The larger guest demonstrated a differential from the four failed
default journeys. It sustained candidate playback through the
requested short observation with no attributed renderer kill during
those holds. It did experience guest background process lowmemorykiller
events. Connected MediaSession reached PLAYING at 19:23:30.331,
STOPPED at 19:23:43.983, and renderer crash was logged at
19:23:44.058, 75 ms after STOPPED, after observed output. Retain
this as separate Stop/teardown evidence. Sampled WebView PSS peaks
were 4,457,668/4,552,602/4,594,367 KiB, with saved replay retained
sample 4,435,045 KiB. These sampled measures need device-specific
confirmation. Actual recorded PCM peaks for these three conditions
were only 0.000549/0.000580/0.000610; the low-level candidate
output and capture route require separate continuity and musical
fidelity evaluation. These results support guest memory pressure as
a materially relevant preparation failure in the default fixture.
They do not qualify native startup targets, musical fidelity,
full endurance or physical hardware acceptance.

Four actual larger guest WAV sources including the replay primer
retain 16 indexed original-gain excerpts. Fixture stopped at
19:27:45.101 UTC with unchanged persistent AVD SHA-256 and both
ordered locks released. All 18 new web/default/larger/native
host and launch evidence directories returned verified per-file
archive readback, with local paths preserved. The source/media
delivery, watchdog, app and production state are unchanged by
the measurement.


## Final cohort engineering disposition

The December 21 engineering baseline retains the exact immutable browser
build and installed APK throughout. The required seven 30-minute
post-threshold scheduled wall observations, 20 cold and 20 warm modern
reference attempts per station, media-cached starts and their prime
attempts, held 25/5/1 Mbps and normal 5/1 Mbps screens, supported native
connected and verified saved cold/replay attempts, and native cache
availability were measured and independently checked. All unsuccessful
attempts and lack of qualifying playback remain in the attempted
denominator. The controlled paired distributions and their isolated
five-pair raw comparisons remain separate populations.

| Station | Reference cold / warm p95 (s) | Observed cold / warm out of 20 each | Default native observed journeys out of 4 | Priority evidence |
| --- | --- | --- | ---: | --- |
| A Viable System | 47.601 / 43.042 | 20 / 20 | 0 | Repeated 220.525 MB fallback render allocation, watchdog-timed failure in default and 4096 MiB guest |
| Above the Rain | 8.480 / 6.536 (available onsets) | 11 / 9 | 1 | Intermittent missing exact-buffer exception and failed starts, including verified saved repeat. Layer fidelity and exact remediation open |
| Apoapsis | 24.111 / 20.860 | 20 / 20 | 0 | Repeated 131.846 MB fallback render allocation, four watchdog-timed native failures |
| Bhairav | 13.882 / 10.469 | 20 / 20 | 4 | Repeated 146.771 MB fallback render allocation, connected and saved PCM candidates with resource/coverage gaps |
| Documentary Films | 34.538 / 31.876 | 20 / 20 | 0 | Repeated 478.157 MB fallback render allocation, high browser RSS, default guest pressure and three attributed renderer LMK events, three candidate onsets with 4096 MiB |
| Drones | 3.345 / 1.169 | 20 / 20 | 4 | Source decode without offline render, paired and exclusive same timing classification |
| Drones II | 2.489 / 1.185 | 20 / 20 | 4 | Lighter source-only decode, paired and exclusive same near-target classification |

The 280 main reference attempts yielded 260 candidate onsets and 240
strict completed short captures. Cache campaigns retained 42 attempts
including their prime conditions, 40 observed onsets and 36 strict
completed captures. The 35 controlled connection screens observed 33
onsets and strictly completed 28 captures. The additional two
five-pair exclusive raw comparators observed all 20 onset attempts,
18 strictly completed; their separate denominators are preserved.
The default synthetic native matrix retained 28 journey attempts,
13 with candidate output and zero qualifying complete strict
captures. All seven native retained-media-cache availability records
report no-store interception. All seven verified downloaded stations
have actual installed pack byte and connectivity receipts, including
the failed startup conditions. The A Viable System 4096 MiB comparator
(three failed journeys), Above the Rain single saved retry (failed),
and Documentary Films 4096 MiB comparator (three candidate journeys,
strict incomplete) remain separately reported.

All seven scheduled sustained wall holds extended past 1,800 seconds
after observed first digital threshold. Their strict continuity remains
incomplete at the first reported coordinate discontinuity, even with
matching raw PCM emitted byte counts and lossless archive provenance.
The owner reviewed four specified opening, coordinate-candidate and
representative clips per station (28 selected passages total) through
Dell laptop speakers on December 21. Each scoped review reported
“No issues heard” for unintended clicks, pops, distortion or abrupt
changes. The individual exact clip names and limitations are recorded
above. The Above the Rain actual source exception and startup failures
remain objective failure evidence alongside favorable selected audible
artifact reviews.

Independent final verification at 19:29 UTC completed successfully.
`final-audit/music-277-audit-final.json` and its accompanying exact audit
script retain the seven station inventories, attempted denominators,
observed and strict outcome counts, 56 read-only public metadata response
status and original SHA-256 confirmations, archived local directory
pointers, original/compressed/decompressed provenance and clip checks for
70 raw receipt source indices and 453 original-gain excerpts. Shared
cold/warm raw context indices are counted as separate receipt sources
and have their matching archive hashes verified. All default and
approved comparator guest config-before/config-after hashes match.
The readback verified 115 archived directories before the final audit
directory itself was added and SHA-verified. The temporary evidence
location is the owner-authorized dedicated NAS subtree with local
references preserved for continued classification and final cleanup
when the parent specification's evidence use is complete.

The seven station engineering artifacts are ready for the parent
catalog ranking and independent review. Current-source physical
Android/iOS route measurements, demanding concurrent and lifecycle
conditions, full station-specific coordinate/quiet classifications,
native listening including low-level Documentary Films comparator
output, same-context native reuse, complete strict sustained continuity
and final musical fidelity acceptance remain open. The selected
owner listening receipts and installed synthetic candidate observations
have the exact scopes described above. The parent specification
retains separate media publication and production deployment
authorization. No implementation optimization was performed during
this baseline.
