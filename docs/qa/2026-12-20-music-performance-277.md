# Music performance baseline — drones, strings and cinematic beds A (#277)

[Issue #277](https://github.com/dsbowersock/atmoshaper/issues/277) covers seven
stations under the [music station performance plan](../superpowers/plans/2026-12-20-music-station-performance.md).
The unoptimized baseline uses the [web and signal harness](2026-12-20-music-performance-harness.md)
and [native measurement procedure](2026-12-20-music-performance-native.md).
Raw receipt files, metadata and original-gain listening excerpts reside in
`test-results/music-performance-275/277/` and are excluded from tracked source.
The cohort's engineering and acceptance work is in progress.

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
150 ms. Short campaigns use exclusive reference serialization. Extended holds
may overlap other cohort workloads and record that profile. First audible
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
