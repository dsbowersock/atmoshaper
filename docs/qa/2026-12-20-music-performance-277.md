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
