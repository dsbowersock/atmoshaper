# #290 — Optional optimized station downloads

## Source and fixture scope

Application change `fe6f390d4f822b98d5bb4b505c4638fca0182a9c` adds an
opt-in, monotonically versioned station media reference, whole-pack validation,
conditional atomic replacement and an explicit native/Previous Tools update and
retry action. Existing production catalog entries have no activated successor.
The [implementation and handoff plan](../superpowers/plans/2026-12-22-music-offline-revisions.md)
describes the compatibility contract for the subsequent station-specific work.

The measured application tree reconciles #286 at
`560e0b67103bf190e58fd9ca6d52bfc048fc4252`. A separate fixture-only commit
`d17ed9babf2b5640c199c255b077176cf6aba21a` adds 12 lines in the Little Bells
hosted catalog entry to pin a local test revision. It is excluded from the
integration branch. Its clean-source Android assembly, offline package and
lint proof is SHA-256
`fafb0a659a1fb0618567aef351d43180a2fbaa3ae289bebed93d8c64a71ef2b0`
(APK). The previous verified application APK is the optimized #287 source
`808ec3c82443ab4284c94d9faceb82d0d0b826e8`, SHA-256
`25f1470281233144d790c8fe406edbae3cc217606172564e17907a6c183a26f6`.
Both are exact source-bound APKs using the same established preview signer and
package. The local fixture builds and installed executions do not authorize
media publication, public rollout or production changes.

The staged fixture reads the existing public Little Bells Opus media once. The
16 selected recordings total 1,201,099 bytes in each pack. All 16 exact sample
SHA-256 values match before and after, while their successor URLs and revision
proof change. The live generator and station identity remain the same. This
fixture tests release compatibility with actual music, with no new rendered or
compressed asset benefit asserted. The staged `fixture.json` SHA-256 is
`fa001edd82013b5bfa9cea6fa89ca1ca1107b53847a775319fb196a7409a30c0`.

| Identity | Value |
| --- | --- |
| Legacy v1 descriptor revision | `484ae43f68672c344cadd55195a7e1974e2382cdd672c87ccd79a46a14855964` |
| Successor legacy-compatible descriptor revision | `c6b56958b364d6d345962209c22b271ad536b937415ac9e9e0885f9f451b687b` |
| Successor immutable release proof | `efb9f1f97a52ed8c0145aae414dee90bfa7ab4cd4de676758a86c473bd625fba` |
| Staged successor index SHA-256 | `7ea3d90090a51cb50f79d4c8ce608bb83e6549fe0a14135e0ee4b5d6fde0b68c` |
| Staged successor manifest SHA-256 | `97f4760298a7236cb223e1212c68207c11ba88b5c95d987f201d7eef3199d750` |

The download document receives only the staged local responses through its
existing debug test seam. The installed app's actual verification, decode,
IndexedDB and playback paths execute. No synthetic media URL reaches the
provider. The v1 container and digest remain readable by the earlier APK,
while the new optimized proof binds the revision ordinal, immutable metadata
references and complete per-file checksums. Corrupted proof, mismatched
optimized summary and orphan metadata are rejected by new readers. A stale
update cannot overwrite a competing commit or resurrect an explicitly removed
pack. Both writes happen in the same strict transaction.

## Installed journey

The exact API36 synthetic emulator `emulator-5592` was admitted with both
native and reference measurement locks and its ownership marker. The main
journey ran from 10:52:13 to 10:58:36 UTC, with no concurrent benchmark.
`seed.json`, `exercise.json`, `rollback.json` and `cleanup.json` all report
`completed: true`.

- The #287 app first proved the selected Little Bells pack and summary absent,
  then explicitly downloaded and verified the legacy staged pack.
- In-place install of the fixture APK and airplane restart retained the exact
  legacy pack and offered the optional update. The actual old-pack Play also
  produced station PCM before any update.
- Force-stop during a held replacement transfer and cold airplane restart
  preserved the previous pack. Explicit Cancel left it verified and retryable.
- Altered staged manifest and altered sample payloads were separately rejected.
  The prior descriptor and every raw sample SHA-256 remained the same.
- A synthetic synchronous metadata quota failure rolled back the queued pack
  write. A cancellation triggered immediately after queuing the pack write
  rolled back both rows. The old pack remained verified in both cases.
- During a held update, the test explicitly removed its own incumbent row.
  The stale replacement could not recreate it. The fixture restored that exact
  owned prior record and the next explicit update succeeded.
- The successful retry committed the exact new descriptor, media revision and
  optimized proof. On a cold airplane restart, the app verified all sample
  hashes and played the new pack with no test fetch interception.
- Rollback to the exact #287 APK retained and verified the committed successor
  container. The earlier player produced actual saved-station PCM. The cleanup
  phase then removed only the checksum-matched fixture-created row and confirmed
  its pack and metadata were absent.

The bounded second journey used the identical immutable stage and candidate
APK without rebuilding. Runner-only revision
`f4dd2c082d05b2a914f04ae90ccc3cb77c802890` adds phases that bracket a known
failed update with actual saved playback. The earlier pack was seeded again
only after verifying the row was absent. Altered staged sample bytes were
rejected. The candidate reverified the whole old pack after airplane restart,
then the native harness measured actual old-pack PCM before the explicit
successful retry committed and reverified the successor offline. The second
session's `seed`, `failure-only`, `commit-only` and `cleanup` receipts all
completed. This directly establishes playback after a rejected replacement.

Both sessions restored the exact baseline fixture APK SHA-256
`533c3616f019cb300cd63e3c3bf631320b6b314809694ca12a7f32d48b6c5926`,
original radio settings and identical AVD configuration, stopped the selected
emulator and released both locks. Each records `journey_exit=0` and
`restoration_status=0`; final cleanup ended 11:02:33 UTC. No physical device
was modified or exercised. This series did not reproduce the archived #287
missing saved selection before mixer startup. The prior missing-selection
and separate fixture package-persistence observations retain their unclassified
disposition, with no inferred cause from these successful restarts.

## Actual saved music observations

Every row used the existing native Play measurement harness, including a cold
app restart with verified airplane/Wi-Fi/mobile-data settings and the expected
saved revision. The PCM is Android emulator output, signed 16-bit stereo at
48 kHz. These are individual engineering observations, not percentile or
latency acceptance measurements.

| Journey | Ready upper bound (ms) | First output candidate (ms, bracket) | Captured frames | Seconds after first candidate | Timestamp gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier app, legacy pack | 543 | 2,485–2,549 | 514,104 | 8.594 | 0 |
| Updated app, same legacy pack | 617 | 2,678–2,750 | 526,584 | 8.645 | 5 |
| Updated app after rejected update, legacy pack | 663 | 2,598–2,658 | 523,290 | 8.693 | 0 |
| Updated app, committed successor | 456 | 2,541–2,609 | 524,935 | 8.612 | 4 |
| Earlier app rolled back, committed successor | 578 | 2,464–2,528 | 519,948 | 8.693 | 2 |

All five UI journeys observed readiness, actual attributable music signal and
no pre-Play signal contamination. All have incomplete initial PCM attachment;
three also have capture timestamp discontinuities. The harness accordingly
reports PCM coverage incomplete and a nonzero wrapper exit on each measured
run, despite successful observations. Preserve these limitations and the
actual audio files. The byte-identical successor does not establish a startup
improvement, sustained continuity, or new media fidelity acceptance.

## Evidence and review

Evidence root `/home/derrick/atmoshaper/test-results/music-performance-275/290/`
contains the original fixture APK and proof, exact test-only Git diff, old and
new reference hashes, local staged files, main and bounded runner scripts,
installed and native attempt receipts, audio source WAV files, packet timing,
restoration receipts and original-gain listening excerpts. The bounded evidence
subdirectory points to the same immutable staged bytes/APK, as recorded in
`fixture-link-references.txt`. The independent manifest `evidence.sha256`
(SHA-256 `e7d0ef96dbc37c15718581563d4a688b2cf6afeb567e2597b4faabb05d57a8d9`)
contains 129 files and 85,737,252 bytes and passed SHA-256 readback.

`listening/index.json` (SHA-256
`9f82988d17dcf340af584967016a0e7cd7a2754421011e6872e71e2fc2f281f3`)
indexes five exact-frame, original-gain WAV excerpts with checksums,
source receipts and coverage limitations. Their normalized peak ranges from
0.000519 to 0.000671 with zero clipped excerpt samples. The separately indexed
five +48 dB listening aids, nearest S16 rounding, have zero clipped samples
and maximum normalized peak 0.168640. Their index SHA-256 is
`5adced10f0b8a361ec23022bdd859ae270979acabd59325808537d758d0d7c4c`.
These amplified listening aids do not replace authoritative original-gain PCM.
The excerpt index source is retained under `listening-index-source.py`.

Full application typecheck, the source-bound Android build and Android lint,
targeted ESLint, diff and syntax checks, the native-download behavior suite
(8 cases), offline-media and native-website-contract npm suites, direct native
sample source and station catalog checks passed. The grouped #287 review
correction preserves fail-fast independent download metadata failure/retry,
with a red-to-green held-sibling test. The existing shared playback admission
all-settled regression continues to pass. Independent source review, required
CodeRabbit coverage and integration QA are coordinated by the parent campaign.

## December 26 owner listening

The owner heard no issues in the five fixed +48 dB Little Bells listening
aids on the Dell laptop 25 built-in speakers. These cover the prior app,
the candidate with the old pack, the old pack after a rejected update, the
committed successor and the earlier reader after rollback. The receipt
`290/owner-2026-12-26-little-bells-native-downloads.json` (SHA-256
`2f9e43a905a24a21d4598d7253e534bcf3c81ee3187be7febc8efbe6783ae129`)
matches the derived index and all ten original and amplified WAV hashes.
The listening result covers the amplified excerpts only. Original-gain
audibility, incomplete capture, physical-device acceptance and publication
authorization remain open.
