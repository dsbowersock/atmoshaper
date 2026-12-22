# Optional optimized station downloads (#290)

The [performance specification](../specs/2026-12-20-music-station-performance.md) and [media preparation decision](../../decisions/0007-music-station-preparation-and-handoff.md) govern this implementation and the subsequent station-specific work.

## Compatible media reference

A future reviewed station-specific successor may set `optimizedOfflineMedia` in
its existing hosted piece catalog entry. Use a monotonically increasing positive
integer `revision` for that station and two references, `sampleIndex` and
`manifest`, each with its own immutable public URL and lowercase SHA-256 of the
exact JSON bytes. Keep the legacy index and manifest URLs available, and use the
same station ID, generator, sample groups and supported Opus format. Reuse
identical sample URLs where their contents are immutable. Each sample reachable
from the optimized index must have a unique manifest entry with `publicUrl`,
`sizeBytes` and the expected lowercase SHA-256. The app verifies the complete
index, manifest and sample bytes, and decodes every optimized sample during the
explicit transfer before committing the replacement. The bundled catalog contains
no activated successor until an authorized media candidate passes fidelity,
compatibility and publication review.

A saved pack retains the v1 container and legacy descriptor revision so the
previous Android reader can still verify its file lengths and SHA-256 hashes.
Optimized packs add `mediaRevision`, the two pinned metadata references in
`optimizedMedia`, and `optimizedRevision`, a digest over the complete new
release descriptor, including the sample index, the metadata references and
every sample checksum. The metadata row repeats the release ordinal and proof
digest. New readers verify these fields and reject a damaged or stripped proof.
The legacy and optimized digests are intentionally distinct. A catalog rollback
continues to play the saved pack using its self-contained sample index; an older
catalog ordinal does not offer a downgrading update.

## Download transaction and UI

1. Verify the incumbent pack (including any known sample decode failure) and
   compare its saved release ordinal with the bundled successor. Status never
   fetches media or writes storage. The native Downloads dialog preserves the
   existing saved-only Play action and shows an explicit update option only for
   a verified older pack. Ordinary Save and legacy repair use the legacy
   metadata, including on a catalog with a successor; repair of a damaged
   optimized pack can use its matching bundled release. Previous Tools uses the
   same conditional storage path. Pinned metadata and selected samples must use
   the native HTTP client's accepted JSON and Ogg URLs.
2. Download and verify the complete candidate alongside the incumbent. A
   failed metadata transfer aborts its sibling and releases the independent
   download dialog for retry. Playback's shared preparation gate still waits for
   both physical metadata reads to settle before releasing its admission.
   Noninterruptible decode retains one physical decoder admission until
   settlement while cancellation immediately releases the download caller.
3. Atomically compare the expected incumbent and publish the new pack and
   summary through one strict IndexedDB transaction. A stale update after a
   competing commit or removal fails without recreating the old selection. A
   new commit token identifies each publication, with a per-file checksum
   identity fallback for earlier readers writing legacy records. A
   cancellation or failed write aborts both rows and preserves the previous
   commit. A committed update stays durable if a late cancellation arrives.
4. Recheck the saved pack after the transaction and after an error. When it
   remains verified, keep Play available and show Retry update. Invalid saved
   bytes or inconsistent optimized metadata cannot silently select the online
   station. An explicit repair continues to use the existing download contract.

## Verification and fixture

Use the existing marker-bound API36 synthetic emulator and the measured native
playback runner. `npm run music:performance:download-update -- --mode stage
--fixture <new-local-directory>` stages exact public Little Bells Opus bytes,
the legacy index/manifest and a test-only versioned mapping of identical sample
bytes. Its `fixture.json` records all hashes and the successor catalog reference.
Add that reference to a separate fixture-only clean-source APK revision and
never merge it into the product catalog. The staging command reads published
public media and writes only the local fixture directory. The installed fixture
script serves only the stage bytes inside the download document, including
controlled failures, without making provider writes or requesting the staged
URLs from the network.

The fixture runner's `seed`, `exercise` and `rollback` phases require the exact
synthetic serial/AVD and ownership marker, installed APK digest and clean-source
build proof. The seed refuses a pre-existing row. It records ownership before
writing and validates every file digest. Exercise the earlier APK seed, in-place
candidate install, cold airplane restart, transfer interruption, explicit
cancel, altered metadata, altered sample, quota failure, transaction cancel,
concurrent removal and successful retry. Verify old and new pack revisions and
sample hashes. Roll back the earlier APK and read the successor container. Use
the existing native PCM runner for saved playback before, after and after
rollback. The cleanup phase requires the seed receipt and will only remove the
checksum-matched fixture-created row. Preserve the original APK, radio settings,
saved data outside the fixture row and AVD configuration. The runner attempts
debugger disconnect, force-stop, radio restoration and receipt persistence
independently, recording and propagating any cleanup failure.

This fixture changes URL identity and revision without changing the audio data.
It verifies revision/update compatibility and actual playback. The station
performance tickets own new audio production, listening comparisons and source-
verified startup/resource measurements. The parent campaign retains physical
acceptance, owner listening and hosted publication/review gates.
