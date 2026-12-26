# Music station performance #295, ranks 20–27

Status: cohort engineering and measurements in progress. The [frozen ranking](music-performance-285-ranking.json) assigns these eight stable IDs. The original baseline, measured against `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`, remains immutable. This report records current-source diagnosis separately from staged-media and final acceptance evidence. The [cohort plan](../superpowers/plans/2026-12-22-music-ranks20-27.md) specifies the local preparation and source-compatible test seams.

## December 26 web pilot and renderer diagnostics

The pilot used source `b2969ca4`, runner `c02d0f1c` and one cold/warm
pair per route at 25 Mbps with five-second holds. Staged interception
bypassed provider throughput and disabled HTTP cache.

| Station and route | Cold result | Warm result |
| --- | --- | --- |
| Didgeridoobeats staged | 83 deliveries, signal at 2.723 s, strict complete | Signal at 2.394 s, strict incomplete at 3.143 s |
| Didgeridoobeats ordinary | Nine sample requests failed with `net::ERR_INSUFFICIENT_RESOURCES`. Readiness timed out after 180 s. | No established session |
| Buttafingers staged | 21 deliveries, signal at 1.591 s, strict complete | Signal at 1.314 s, strict complete |
| Buttafingers ordinary | Carousel failed to settle with no geometry samples before Play | No established session |

The staged Buttafingers reference `ref01` stopped with exit 130
during the planned 20-pair run. The three recorded cold attempts
failed on slide settlement, carousel readiness and a target crash
during a click. All three warm records lacked an established session.
The browser closed before the next context opened. The status file
contains only its header and the block has no completed readback.

All four `trace01` reports identify Buttafingers. The launcher formed
the output directory from the requested station before its fixture
checks reused the shell variable `piece`. The loop left it set to
`buttafingers`, so even the two directories labeled `didgeridoobeats`
record Buttafingers. The observer only clicked Play for Didgeridoobeats.
These four diagnostics recorded no playback.

| Chromium | Both Buttafingers diagnostics |
| --- | --- |
| 148.0.7778.96 | Renderer crashed during carousel navigation with target error 133 before any media requests. |
| 159.0.8154.6 | Selection succeeded. Both snapshots showed zero delivered and decoded samples and playback off. |

The observed difference leaves the crash cause open. The planned
reference and ordinary delivery failures still need follow-up.

The corrected launcher kept the requested station read-only and used
a separate fixture loop variable. Both `trace02` reports identify
Didgeridoobeats. Chromium 148 crashed during carousel navigation with
target error 133 and zero media requests. Chromium 159 recorded HTTP
200 for the index and 82 sample requests. After Play, the toolbar
reported `playing` with 118 delivery events and 71 decode records.
This diagnostic collected no PCM or first-signal measurement.
Audibility and strict capture remain open.

Evidence is under `test-results/music-performance-275/295/` with
directory prefix `web-b2969ca4f693-c02d0f1c39f5-`. The pilot's
`SHA256SUMS` included a stale hash of itself. The separate
`/tmp/music-295-pilot01-verified.sha256` matched all 67 payloads
and the final manifest. All 25 `ref01` files and all 56 files listed
in the four renderer manifests matched their recorded hashes. Both
`trace02` manifests also verified.

| Directory suffix | SHA-256 of manifest or report |
| --- | --- |
| `initial-pilot01/SHA256SUMS` | `c2407ac323b1be9df2daa75ee61c3923f4591edb6aa16ee35446620258e244b1` |
| `reference-buttafingers-staged-ref01/SHA256SUMS` | `7acffb4aad3afa9add947c9439e8c29ecf3a236d294c33a269a4b949a1c58733` |
| `renderer-148-buttafingers-trace01/diagnostic.json` | `241a06e1b48c35160bf3045d9da559f93ca39fdabf952d3c93db2d7644cd6d77` |
| `renderer-148-didgeridoobeats-trace01/diagnostic.json` | `12799fe0d81305ac89ec9f54199ea6eea38d7ced6f4e3a79a4a687c43c87d903` |
| `renderer-159-buttafingers-trace01/diagnostic.json` | `ef4d93e01e7c823ef758d34ebb814b9089805fe678110d1cc60ea13988bfae5f` |
| `renderer-159-didgeridoobeats-trace01/diagnostic.json` | `5d4f37fa8215c3401a131794b0403e8246cbb62d61eddc29a673104341a205eb` |
| `renderer-148-didgeridoobeats-trace02/diagnostic.json` | `33323a99d260e0775c54307f433eeb2c7848b496ff308c7d0c31751acb18e0ac` |
| `renderer-159-didgeridoobeats-trace02/diagnostic.json` | `08ebef7a19d8e48c60438a6755b403a11db37ce2d033b2e22bbd98234bbcecfd` |

## December 26 alternate station witness

The reviewed guard at `a97861bb` permits one sealed Didgeridoobeats
or Buttafingers fixture per alternate Chromium diagnostic. It requires
the clean runner, exact ordinary build from `b2969ca4`, headless
prepared cold playback, 25 Mbps and 30 seconds of raw witness capture.
The general alternate shell still requires dual witnesses. These
diagnostics are excluded from acceptance and performance comparisons.

The Chromium 159 Didgeridoobeats launch with runner `bbe37356` exited
1 before preview verification. Its workspace run produced no playback
receipt. All 16 files in
`test-results/music-performance-275/295/web-b2969ca4f693-bbe3735677f9-witness-159-didgeridoobeats-staged-v1/`
matched `SHA256SUMS` with SHA-256
`012a66f5d5cfdee0be668d8b36851b118c4e2d47ccb03dd68543a8d1e3119ec0`.

The prepared `output/music-performance-275-295-shell-tools-v1/launch-v2.sh`
checks port availability and ext4 temporary storage and retains startup
logs in fresh output directories. Its SHA-256 is
`980ba4870272099963e22ee7cd18efa34286a676f0bb5f29b9d675f382320add`.
Automatic approval review rejected the launch outside the preparation
scope. Both sequential captures received separate authorization for V2.

## December 26 Chromium 159 listening and percussion timing

The approved V2 staged cold captures each had 30 continuous witnessed
seconds after signal. Legacy coverage stopped at 15.769 s for
Didgeridoobeats and reached 30.089 s for Buttafingers. Didgeridoobeats
packet 229 covered all 4,480 frames despite the legacy coordinate
flag in the middle excerpt.

The owner listened to the opening, middle and boundary excerpts at
original gain on the Dell laptop speakers at volume 25. Buttafingers
sounded fine. The owner heard no clicks, distortion or sudden breaks
in Didgeridoobeats and disliked the uneven drum pace and rhythm.

The first 30 seconds of the #283 original and #295 staged recordings
both show a repeating motif with uneven spacing. Matched snare landmarks
gave mean 32-step periods of 4.151 and 3.436 seconds, respectively.
The first matched kick followed the reference snare by 260–341 ms
in the original and 536–548 ms in the staged recording. The score
draws one tempo per section and randomizes hits and sounds. The two
recordings used different samples, patterns and Chromium versions.
Original render continuity is uncertain. These file-relative
measurements leave the cause of timing variation open.

A matched comparison needs identical draws, browser, device, rate and
workload across original, current ordinary and staged delivery. Record
callback and requested and resolved start times against PCM before
considering any musical change.

The owner receipts under `test-results/music-performance-275/295/`
and the timing report have these SHA-256 values.

| Evidence | SHA-256 |
| --- | --- |
| `owner-2026-12-26-didgeridoobeats-witness-159.json` | `dcf0b5fd2307b17b701e8e082ff0a5a95f8685de9474d8429eee982f18f3e31a` |
| `owner-2026-12-26-buttafingers-witness-159.json` | `60cb84aea5dbefab6ac361230f73c84948d7d441b4f64db0ae448d738ac7f8a8` |
| `output/music-performance-275-295-percussion-timing.md` | `f97e095a2ebf12f9ebf804e763119871b0e0de6493965961acd1e890d174fe9a` |

## Frozen comparison

Nearest-rank observed p95 first threshold and readiness in seconds. The native default column counts original observed UI journeys / main digital threshold candidates; no initial native catch of those conditions was strictly complete. Each original station hold exceeded 1,800 wall seconds, but strict legacy frame continuity remained incomplete.

| Rank | Stable ID | Cold onset / ready | Warm onset / ready | Median warm render s / MiB | Native observed / threshold |
|---:|---|---:|---:|---:|---:|
| 20 | `generative-fm-didgeridoobeats` | 6.496 / 4.120 | 4.889 / 2.516 | 1.693 / 13.4 | 0/4 / 0/4 |
| 21 | `generative-fm-buttafingers` | 4.425 / 3.171 | 3.219 / 1.827 | .427 / 2.2 | 0/4 / 0/4 |
| 22 | `generative-fm-eyes-closed` | 70.780 / 6.309 | 64.826 / .092 | 0 / 0 | 4/4 / 4/4 |
| 23 | `generative-fm-lullaby` | 38.628 / 37.510 | 32.020 / 30.926 | 26.617 / 282.4 | 3/4 / 3/4 |
| 24 | `generative-fm-ritual` | 20.010 / 18.751 | 18.394 / 17.122 | 14.060 / 266.4 | 4/4 / 4/4 |
| 25 | `generative-fm-little-bells` | 8.265 / .779 | 22.933 / .096 | 0 / 0 | 4/4 / 4/4 |
| 26 | `generative-fm-homage` | 19.410 / 18.272 | 16.348 / 15.196 | 13.809 / 99.7 | 4/4 / 4/4 |
| 27 | `generative-fm-skyline` | 16.642 / 15.839 | 14.804 / 13.984 | 12.235 / 127.3 | 4/4 / 4/4 |

## Pinned score regressions, December 22

Actual Chromium fixtures exercised both installed ESM and CommonJS package distributions using the normal wrapped `piece` activation, real Tone objects and controlled synthetic decoded samples. These are deterministic source regressions, separate from actual station media and listening.

- **Didgeridoobeats.** The ESM pre-correction fixture selected recording ordinal one for the first of two live sound sources, ended that source, and then stopped the score. The old callback removed the second voice and Stop targeted `[0]`, the already ended first source. The correction retires by its existing computed live-source index `i`. The same test passes with both first ordinals one and two in both distributions; Stop targets surviving source `[1]` in every case. Musical random selection, scheduling and envelopes are unchanged. Evidence `295/didgeridoo-ownership-red.log` and `295/score-regression-green.log`. The earlier sandbox launch failure and overly broad native sample probe are retained separately.
- **Eyes Closed.** The score directly accesses glissando ordinal zero, so the playback index and prewarm now select only that one ordered recording alongside all piano notes. The saved index and original source pack still hold every ordinal. The sample-index regression was RED with all three synthetic glissandi retained, then GREEN (ten focused sample-index tests). Actual package activation requests only `gliss-first`, both complete fixture piano notes and no unused glissando. At fixed RNG 0.1 the opening offset `.120s` starts the native buffer and recurrence/piano delays are `+62`, `+36`, `+36`; at RNG 0.9 the offset `87.480s` exceeds the known two-second fixture and no corresponding native sample starts. The existing piano and glissando successor delays `+84`, `+84`, `+110` remain unchanged. Both distributions agree. The real original first glissando replacement is the Spanish Guitars recording `dan-tranh-gliss-ps-spanish-guitars-signaturesounds-org-01.wav`, with frozen WAV size 6,308,586 bytes and a 25-entry source array. Its actual decoded duration and score onset remain to be measured before determining a musical disposition.
- **Lullaby.** Actual package activation on provider-like raw decoded AudioBuffers records `reverse=true` as an ordinary property on the first explosion source. However the first asymmetric synthetic frame pair `.10000000149`, `.01999999955` enters the real Tone offline renderer in that same forward order, as does the second pair `.03999999911`, `.02999999933`, consistently in both distributions. Thus the historical raw-provider rendering does not reverse the recording despite the assignment in the piece. The local preparation recipe preserves the actual forward PCM direction; it does not introduce the intended reversal as an unapproved musical change. Existing private mutable-source handling remains in place. The pinned score obtains both bird and explosion buffers only by ordinal zero and uses these same selected buffers for recurrence. The playback-only projection now selects ordinal zero for their source and compatible prepared group names, preserving complete saved-pack/manifest arrays. The focused projection test was RED with all fixture ordinals retained, then GREEN with eleven sample-index tests. Actual ESM/CommonJS provider, selected source and recurrence verification remain pending.

## Frozen source and sidecar descriptor checks

The shared recipe builder accepted all six intended local preparation candidates with the exact original WAV index and all three retained sidecar manifests. Every direct source role matches the original WAV object's `sourceObjectKey` in the corresponding Opus, AAC and MP3 manifest. These are metadata closure checks, not yet claims of render or decoded equivalence. All outputs remain local, and generated assets will be compared against actual pinned Tone rendering.

| Station | New rendered roles | Direct roles in each sidecar | Original WAV index SHA-256 |
|---|---:|---:|---|
| Didgeridoobeats | 3 | 67 | `919427fd03ac9df1838bce59cb1d5efc0d5f6f163567ef513e6f8a70efea6490` |
| Buttafingers | 6 | 4 | `d1054bb2309a16b99dba4a0f9c6793cfa8e9492d83378b9dfc3c2b3ea1f804d8` |
| Lullaby | 9 | 23 | `a4242f26641d01fb22d01bc7b919e5d4a7de6624269351381378408de71fd1d3` |
| Ritual | 16 | 0 | `4ae1991f7edd00447e14749af3ce76fcc0e4be684d07238d36e7731b6057d3f9` |
| Homage | 2 | 23 | `c2faf27f017856a0d54e8065ea95792d87beea29a3d892e3bbb96723b72bab25` |
| Skyline | 6 | 0 | `143e93824f82cfdac362443f4de79cbbe60704a6007b8e0b09e779d927e6c47f` |

Skyline explicitly retains hats source ordinal 8, kick 0 and snare 10 as ordinal zero of their respective rendered one-entry arrays. All three shifted violin keys remain present. Ritual prepares eight groups with distinct exact effect configurations. Little Bells retains its existing validated glock preparation. Eyes Closed requires no prerendered instruments.

## Current-source native worklet diagnosis

The original Didgeridoobeats baseline contains explicit Chromium console CSP errors refusing `blob:` worklet script loading under the native shell's `script-src 'self'`, followed by worklet AbortErrors, before the observed renderer closure. Freeverb uses the pinned Tone 14.9.17 FeedbackCombFilter AudioWorklet. This worklet registration path is a demonstrated preparation failure, independent of any inference about total renderer memory or the eventual renderer loss. The native `worker-src blob:` allowance does not authorize these script fetches; the actual error names `script-src`.

The updated source-bound pre-worklet Android preview `3cc1f23f4fff97109e742f065b77738e0de9ec0d` (APK SHA-256 `57813248d2d33ebc789c1795c9fbff5468149e4785f0973672c59cd4bb2e58e3`, assemble and lint passed, clean source) includes the reviewed same-station source mode corrections and the Didgeridoobeats ownership fix. It intentionally retains original Tone Blob loading for the diagnostic. The guarded synthetic Android fixture ran the existing ordinary connected player paths (configured 25 Mbps / 40 ms). Didgeridoobeats dispatched Play at 15:13:36.374 UTC. At 15:13:39.457 and .511 the current CSP again refused Blob worklet scripts, immediately followed by repeated worklet AbortErrors. The renderer reported crash code `-1` at 15:14:35.952, about 59.6 seconds after Play. No readiness or digital threshold was observed. The stream captured 1,585,310 frames, strict completeness failed, sampled WebView peak PSS was 177,455 KiB, and the failed journey closed the document and force-stopped during cleanup. This repeats the preparation barrier on current source without proving the proximate cause of the code `-1` event.

Buttafingers dispatched Play at 15:16:23.140 UTC on that same APK. CSP refused the Blob scripts at 15:16:24.747 and .801 with repeated worklet AbortErrors. Renderer code `-1` followed at 15:17:22.753, about 59.613 seconds after Play. No readiness or threshold occurred. The capture retained 1,585,659 frames and the initial-coverage, timestamp, no-signal and short-hold flags, with sampled WebView peak PSS 169,230 KiB. The document closed and cleanup force-stopped the fixture app. Both current-source RED measurements therefore independently reproduce the Freeverb registration barrier. The ordinary #291 preview APK was restored successfully, the guarded fixture stopped at 15:18:58 UTC, its persistent config SHA matched and both measurement locks were released. The exact independent receipt hashes are:

- `295/native-diagnostic/baseline/didgeridoobeats-fresh-cold/attempt-1.json` SHA-256 `b5b72f526db843deb3f6b8935388265567f3737aa53d4cee7d6c869a066d3cd2`.
- `295/native-diagnostic/baseline/buttafingers-fresh-cold/attempt-1.json` SHA-256 `d2006dafa40d76966677d1945a39c9960cddc27b5f9efac0294f430491b592fa`.
- `295/native-diagnostic/baseline/renderer-events.log` SHA-256 `6737133658c3cf67a262f9b27d13cd56c5d908f53dc1609c616a19d8e1b9c2d1`.

The proposed narrow native correction generates the actual pinned Tone processor registry into a signed-preview-owned same-origin script, includes its content SHA in the existing offline bundle inventory, supplies that exact path at native build time, and admits only that exact bundled path on the service WebView. It keeps the existing CSP and standard web Tone behavior. The known-waveform packaged browser check and installed current-source positive measurements remain required before acceptance.

The first candidate source `48536839fbc2f56dc16dbaa11462d2186eb37aa0` built an Android APK with clean source, lint and assembly (SHA-256 `66f23761b0d15746db13746f9a77ef46f3aee30d9062f009a6f6fefbcb905bb6`). Its 4,770-byte packaged `native-tone-worklet.js` SHA-256 `4939172be4159059b4b929c8194c21237f57d99616357aeefc7e47bb0f323ce8` matched the offline bundle proof, with exactly the two pinned Tone processor registrations. The unchanged HTML `script-src 'self'` was read back. The first Chromium fixture's synthetic appassets route served the HTML and main player JS but never received a worklet module request. The page reported an AbortError when the worklet attempted its unrouteable origin fetch. The test now uses a real loopback secure context serving the exact packaged HTML, CSP and allowed same-origin JS filenames with `text/javascript`, with explicit synthetic public-media responses. It proved direct worklet PCM exactly: the comb impulse nonzero values were samples `(6001,.5)`, `(12002,.25)`, `(18003,.125)` and the BitCrusher result was `(0,.5)`, `(1,-.5)`, with all other samples zero.

The first synthetic player media fixture was WAV, which the actual OggS validator correctly rejected before decode. Replacing it with locally generated 150 Hz, three-second Opus/Ogg fixture bytes (6,434 bytes, SHA-256 `3d89714641189041bc57ec89f53b80400b8d3ab9fddffbbb948bd28c42213dcc`) proved one actual sample fetch, hash and decode, but revealed the remaining pinned wrapper issue. `AudioWorklet.addModule` received a `blob:` URL even though the Tone code had compiled the fixed same-origin path. The standardized-audio-context 25.3.77 `createAddAudioWorkletModule` implementation fetches the given module, injects cross-browser adjustments, then constructs a Blob of the wrapped source. This repeats the CSP blocker in the real packaged player. No installed candidate journey was attempted on this still-blocked variant.

The subsequent pinned dependency correction is limited to the native build's exact `native-tone-worklet.js` URL. It pre-applies the standardized wrapper's Chromium empty-input normalization to the immutable generated processor source. The registry is checked for the exact two original processor names and absence of `postMessage` (the pinned implementations receive messages but do not post or transfer process buffers), so the Firefox transfer shim is not required. The prebuilt module includes a fixed registration sentinel. Its fixed native load branch directly registers the module in the underlying browser AudioWorklet, also registers the existing backup OfflineAudioContext for real-time contexts, and constructs the sentinel to verify registration before resolution. It keeps the original ongoing/resolved request maps and ordinary web/other URL wrapper paths, and fails closed if native worklets are absent. The lightweight pinned factory test was RED on the original extra Blob behavior, then GREEN for native/backup registration, an offline context, concurrent exact-URL deduplication, unavailable native worklet rejection, ordinary web and other URL fallback, empty-input normalization and sentinel behavior (five tests). Actual rebuilt packaged/native positive proof remains required.

### Second candidate worklet registration proof

The exact clean `ad8afe1dea50f12098f21e1c818200726b597bd2` preview APK SHA-256 `b5914e02f38403b1935a9d8631acff5f045b3dea4e7270ef73185e3713533cca` assembled, passed Android lint and the preview verification. The 5,167-byte same-origin worklet SHA-256 `2e35f4667bf5049671e931d6bab701184593b7cf38e47dab5b20b5abeece07f6` matches its offline bundle proof. The actual packaged Chromium HTML retained `script-src 'self'`. The known processor test reproduced both exact pinned waveform vectors from the first candidate and both unconnected output channels contained zero nonzero frames. The real synthetic source-only Didgeridoobeats player completed piece activation in 827.7ms, reported readiness at 916ms from the preparation start, reported committed status, and crossed the output probe threshold. Exactly three distinct worklet contexts each registered the fixed same-origin URL once. The unknown worklet request was denied with HTTP 404 and its browser registration rejected. No foreign requests occurred. The browser test correctly remained RED because a separate generated sample cache save returned an unhandled `Unsupported generated sample cache entry.` rejection. All assertions preceding that final page-error check passed. See `295/worklet-browser-v2-proof.log`.

The same v2 APK was installed on the guarded disposable API36 fixture and exercised through normal connected-source fresh-cold UI journeys, separately from the deterministic Chromium fixture:

| Station | Observed readiness upper bound | Digital first threshold interval | Captured frames | Strict discontinuity flags |
|---|---:|---:|---:|---|
| Didgeridoobeats | 5.280s | 7.948–8.012s | 767,033 | Initial coverage missing |
| Buttafingers | 2.998s | 8.266–8.314s | 797,589 | Initial coverage missing, timestamp discontinuity |

Both actual UI observations completed without a journey failure, CSP refusal, worklet AbortError or renderer loss during observed playback, but each emitted one unsupported generated sample cache promise rejection. Chromium recorded post-Stop renderer exits with crash code `-1` at 15:49:46.305 UTC (1.033s after the final Didgeridoo packet) and 15:50:22.226 UTC (0.972s after the final Buttafingers packet). Android ActivityManager then logged `isolated not needed` for their respective processes. The sampled WebView peak PSS was 217,388 and 218,536 KiB respectively. The distinct audio-capture and generated-save failures remain open. The ordinary #291 APK was restored successfully at 15:50:28 UTC with unchanged persistent AVD config. Receipts:

- `295/native-diagnostic/candidate/didgeridoobeats-fresh-cold/attempt-1.json` SHA-256 `e035ac2d19700bddfc21696713406d239e421ab6aabadf236a5bda0608443df9`.
- `295/native-diagnostic/candidate/buttafingers-fresh-cold/attempt-1.json` SHA-256 `95d9d4cd2b58a72a87d9308a4943c9f04c3fee91e51858a85d3287b7621416e7`.
- `295/native-diagnostic/candidate/renderer-events.log` SHA-256 `3ea4d2d91157f193c2c242d99b55cd8a19b2486955a196eefa4f2eab53fc0d3c`.

The pinned utilities return `ToneAudioBuffer` from `Tone.Offline` and call `sampleLibrary.save` without awaiting it. The pinned web library flattens generated array/named collection keys into individual provider entries. The native adapter originally accepted only raw `AudioBuffer`. The narrow correction accepts a pinned `ToneAudioBuffer` by extracting its actual native data via `.get()` and then verifies the result is `AudioBuffer`, rejects invalid current entries, and ignores late saves when a graph is canceled or retired. Generated PCM remains exclusively in the existing graph's decoded map (cleared on release) and does not enter the reusable verified source PCM cache or any persistent storage. Focused regression RED reproduced the exact unsupported entry exception and GREEN verifies both forms, raw result identity, invalid active rejection and stale valid/invalid entries ignored after retirement across existing fresh source verification and replacement paths. Targeted lint passed. See `295/native-generated-cache-red-detailed.log` and `295/native-generated-cache-green.log`. The v3 rebuilt and packaged/player recheck follows separately.

### Third candidate verified correction

The exact `c7476cd5dfa2fca603b85ff4fc88c63502a29d9e` preview APK SHA-256 `b06d7ea655704cf05401c73278c65b9542b63dd862db11d7db7afaefe3f753c0` built with clean source, Android assembly, lint and preview verification. The actual packaged browser test passed every condition, including exact pinned comb and BitCrusher PCM vectors, two-channel silent unconnected output, normal source-only Didgeridoobeats readiness, commit and audible probe, the same-origin module's single registration per context, MIME, unknown module denial, and zero page errors. The ordinary website's real pinned Freeverb fixture (with no native module build define) registered two Blob URLs and produced peak `.09426899254322052`, demonstrating the existing web behavior remains operational. Evidence `295/native-worklet-v3-build.log`, `295/worklet-browser-v3-proof.log`, and `295/worklet-ordinary-web-proof.log`.

The exact v3 APK then repeated both fresh-cold real native UI journeys at 25Mbps / 40ms on the guarded disposable API36 fixture:

| Station | Observed readiness upper bound | Digital first threshold interval | Captured frames | Peak sampled WebView PSS |
|---|---:|---:|---:|---:|
| Didgeridoobeats | 4.913s | 7.623–7.671s | 749,031 | 213,471 KiB |
| Buttafingers | 3.234s | 9.693–9.751s | 864,458 | 195,858 KiB |

Both journeys completed and used the normal UI Stop without failure. No renderer loss occurred during observed playback. The retained renderer log contains no CSP refusal, worklet AbortError or unsupported generated sample cache rejection. It does record two post-Stop Chromium renderer exit messages with crash code `-1`: at 15:53:47.174 UTC, 1.185s after the last Didgeridoobeats packet at 15:53:45.989, and at 15:54:24.625 UTC, 1.112s after the last Buttafingers packet at 15:54:23.513. Android ActivityManager immediately logged `isolated not needed` for the corresponding renderer processes. Strict legacy capture completeness remains flagged for initial attachment coverage on Didgeridoobeats and initial coverage/timestamp discontinuity on Buttafingers. These results prove normal native worklet preparation, source-only digital output and generated cache handling, with remaining audio-continuity acceptance recorded separately. The ordinary #291 preview APK restored successfully, persistent AVD config remained identical, both measurement locks were released and the fixture was quiet at `15:54:31Z`.

- `295/native-diagnostic/candidate-v3/didgeridoobeats-fresh-cold/attempt-1.json` SHA-256 `6975b33720c64c5506deb6aa4a3ebaf8943fad84fdd1438c840880faee87768b`.
- `295/native-diagnostic/candidate-v3/buttafingers-fresh-cold/attempt-1.json` SHA-256 `14bda7f4daeeecbf36f4d39046bb69e263fe97a3f6c0660b446b78d4ed481210`.
- `295/native-diagnostic/candidate-v3/renderer-events.log` SHA-256 `b14a1ff256765e39b4acc5f202d9fc25ff7995e1448d20b1c233579cf94cf01c`.

## Actual score and local stage proof, 16:17–16:29 UTC

These controls and stages use the clean cohort source `69b1636224ac671ea9aa7af5758984f915f51a27`, containing the reviewed global integration `91a147f7` and the cohort-specific changes. The shared worklet correction is independently documented in [Native source-only AudioWorklet evidence](2026-12-22-native-tone-worklet-source-only.md). Full normal web trial campaigns, actual native connected/saved-compatible prepared journeys, and 30-minute/owner listening acceptance remain pending.

### Eyes Closed authenticated source control

The exact recorded current first substitute is 6,308,586 bytes, SHA-256 `4a01daf355e36fd9d7c070aaccad1622c1734d782a05a61839124e585607680f`, from the frozen Spanish Guitars source (WAV index SHA `54271a8f8fc6888b593efe54f9a59da6c1fd8f675c7678249970dd288c9e6943`). Actual Chromium decodes it to 32.855986 seconds stereo at 44.1 kHz. The authorized independent original upstream WAV from commit `cb27695e499c6028bcbedf82f2e5808f5fdd08fa` is the original one-element `dan-tranh-gliss-ps` collection (Git blob `d50b4597a6ca47757ce9e5e0a33291a82a026bac`, SHA-256 `32ff178a12b0d4d127f90ff17ad732ff6cb7682572221dab79ac8cb984a29b0b`, 21,216,382 bytes), 240.548050 seconds mono. Its attribution provenance is retained in the exact upstream source manifest and download receipt; individual recording attribution remains subject to the source's available records.

Both real package distributions used the original score activation, actual provider selection and fixed RNG. There was one identical authored `+1` glissando request at each RNG, with the original independent piano delays and recurrences. Actual native-buffer starts and eight-second original-gain source windows establish the defect:

| RNG | Authored source offset / duration (s) | Current start / peak / RMS | Authentic start / peak / RMS |
|---:|---:|---:|---:|
| .1 | .120 / 66 | 1 / .971899 / .142352 | 1 / .055086 / .014722 |
| .9 | 87.48 / 114 | 0 / 0 / 0 | 1 / .135594 / .037681 |
| .999 | 119.64036 / 119.94 | 0 / 0 / 0 | 1 / .153931 / .044750 |

The authentic source's 240.548-second span supports the authored offset and duration range. The current substitute can exclude the opening glissando entirely when the authored offset exceeds its 32.856-second duration. The authentic source has substantial original-gain and instrument/recording differences, which require owner review of actual score playback. Neither the authored timings nor any source gain was changed. In the authentic comparison, both the full-cardinality fixture and a one-element provider index selected the identical waveform, schedule and recurrence, without requesting unused glissandi. See `295/eyes-current-source-receipt.log` SHA-256 `645acd37dc61ecace56958233fa67dc1263197288625d609d0a5400af444cf41` and `295/eyes-authentic-score-control.log` SHA-256 `832e453d0fe03f8597ccfd8a85b768e9e81e04517a71071c96de0214cb36a42e`.

Both independently immutable local authentic candidates passed the ordinary verified optional-pack contract and sealed against the identical old pack, which remains unchanged at 9,801,110 bytes and 48 roles. The complete candidate retains all 25 glissando ordinals plus the 23 piano keys, changing only ordinal zero, and is 12,243,325 bytes (sealed fixture SHA `0212bef66f7edd80ffcba0f2a7c416859c69dcb6c225ef7199625805e5af3c57`). The 24-role upstream-cardinality candidate includes one authentic glissando and the exact same 23 piano keys, totaling 6,522,612 bytes (sealed SHA `bbad32e97a3b0644069ca36cec2b8096077071860dd00e91b8c998214130a25a`). The latter is the local primary for subsequent actual playback and verification. The full alternative is retained for direct metadata/cardinality comparison. Copies of the remaining original source roles retain exact WAV and existing per-format byte identity. Actual authentic WAV, Opus, AAC and MP3 each decode to 10,608,169 mono frames at 44.1 kHz, with zero clipped/nonfinite samples. WAV PCM is identical; aligned Opus correlation `.999139255`, RMS error `.001463315`, AAC `.999981032` / `.000220622`, MP3 `.999997689` / `.001764939`. Existing source URLs, saved packs and public media remain unchanged.

### Lullaby controlled projection

The pinned ESM and CJS playback fixture again confirmed the actual raw rendered explosion input uses forward PCM despite the package's raw `reverse` property. Both source and compatible prepared paths requested only the first bird, first explosion and the complete fixture piano, preserving the untouched original arrays. Source-only generated exactly `lullaby__birds/0` and `lullaby__explosion/0`; the prepared path generated no entries. Actual Tone starts and repetitions selected durations `[7,.5,7,.5]` in the synthetic controlled fixture, rate `.15` for bird at `+1`, offset `.5`, duration `40`, gain `.33`, and explosion rate `.1`. Both recurring delays remained `+8.5` and `+110`. See `295/lullaby-actual-projection.log` SHA-256 `a5b6d5f817e70a81b64c36cbafaa4f05afcf96d6ff64c576e8c24f945b7320e0`. The complete local prep candidate intentionally retains every legacy array role, so the optimization is playback-only.

### Six ordinary prepared candidates

Each stage rendered exact authored groups using actual pinned Tone and format-sidecar decodes, independently repeated one exact pinned utility role per rendered group and copied direct assets without changing bytes. Reverb repeat masters matched byte-for-byte. The two Freeverb controls were within previously calibrated independent numerical tolerance (Didgeridoobeats relative RMS error `4.68077e-6`, peak error `4.38653e-7`, correlation `.9999999999887903`; Buttafingers relative RMS `3.94417e-6`, peak error `8.4372e-8`, correlation `.9999999999921819`). All six ordinary candidates completed immutable stage and seal; they remain initial comparison controls if a later format-only candidate improves evidence.

| Station | Rendered roles / pinned repeats | Old pack / staged Opus bytes | Worst Opus / AAC / MP3 correlation |
|---|---:|---:|---:|
| Didgeridoobeats | 3 / 1 | 898,383 / 883,134 | .99614 / .99757 / .99884 |
| Buttafingers | 6 / 1 | 1,242,463 / 1,249,264 | .98203 / .98545 / .97325 |
| Lullaby | 9 / 2 | 9,500,004 / 9,636,504 | .97170 / .95098 / .98775 |
| Ritual | 16 / 8 | 2,676,920 / 2,058,476 | .98024 / .93610 / .98824 |
| Homage | 2 / 1 | 5,626,766 / 4,876,344 | .99786 / .99944 / .99981 |
| Skyline | 6 / 4 | 2,366,089 / 1,965,454 | .94253 / .82739 / .95030 |

Initial seal fixture SHAs (stage root `output/music-performance-275-295-stage`, each `<piece>-v1-sealed/fixture.json`):

- Didgeridoobeats `309676707ceca838b8ce261bf62ebee85b9a82168f815acca82dfc210e226f2e`.
- Buttafingers `78e54dc4632a413b40b42764ac85e52bc677d7a94dddff121f6d6f30ae55627d`.
- Lullaby `3494f63b4fb5d0323bae2969b60397f6209e84a06c2ce15b85fd56069586955e`.
- Ritual `bd52ef4540fb1bb8c66c1542e5f8392ebcec3e7e64bd05d4a76343da86dc8067`.
- Homage `396468799fc407e5b722adc0a046b797962a6d32d19658360a99d8acf49164be`.
- Skyline `142853ffc2de8486b7a261563cac6e24344d13ced17a95bda8868aa5f62a6198`.

### Percussion codec comparisons and selected local variants

Ritual's eight Darbuka 2–5 prepared hits had initial AAC96 correlation `.93610–.96828` and substantial localized transient deviations despite exact Float32 masters. Actual batch same-master AAC192 and AAC256 encodes and real Chromium decoded comparisons confirmed AAC192 improved every RMS error, with correlation `.97944–.99810`, precisely matching frame counts, zero nonfinite/at-or-above-one frames and zero lag. AAC256 was not consistently better. The local variant uses AAC192 for exactly these eight roles, adding 152,312 bytes in AAC only. Opus remains byte-identical to the original prepared masters' sidecars and the optimized Opus pack remains 2,058,476 bytes. The immutable comparison receipt SHA is `1685d460af083225f0d7ace1390d56cbc7e793efb0444de9222f933d59540a92`. The local primary sealed fixture `ritual-quality-codec-v1-sealed/fixture.json` SHA `67b89fe16174400297e9e25a6a080ca744049a8fc779c767ee003aca4a4d463e` retains unchanged prior/legacy files and master provenance.

Skyline's exact pinned kick Float32 master itself peaks at 1.166317 with seven float samples at or above one. Its later authored gain remains unchanged. The initial AAC96 snare decode peaked 1.727181 with 60 samples at or above one though the exact master peaks `.964967`. The flagged internal source-side float headroom and codec overshoot cannot establish final mixer clipping. Actual same-master Opus160/192 and AAC192/256 comparisons were made for the three exact prepared percussion masters. Selected local hats and snare Opus192 improve correlation `.94253→.98721` and `.97572→.99452` respectively, with zero at-or-above-one decoded samples. Kick Opus160 lowers peak error `.128635→.096247`, restores seven such samples (matching the master), and lowers decoded peak from 1.223486 to 1.178238, closer to the unchanged master. The selected AAC192 hats and kick improve correlation and RMS, while AAC256 snare improves correlation `.90674→.98413` and RMS error `.049791→.020372`. The AAC snare still has 55 at-or-above-one samples and peak 1.531254, so it requires actual mixer output and owner listening before accepting this codec. The selected AAC hats' RMS/correlation improve even though its peak error is higher than AAC96. No score gain or master normalization was introduced. The local primary is `skyline-quality-codec-v1-sealed/fixture.json` SHA `68c64fd7291943eb06ab9fb69d8228d1791cf182cefc293b1445252b5fe981c5`, six targeted sidecar substitutions, Opus pack 1,993,688 bytes (28,234 additional bytes versus initial prepared, still lower than ordinary), AAC +42,668 bytes. The comparison receipt SHA is `e98d4e6961796604959be21041a94a9e406f564a116f6482bbd98d7bbf4d139d`. Initial variants and all exact masters remain retained. No global codec change, public media publication or deployment is involved.

The reference measurement slot was released at `16:29:32Z`, with every prepared and codec fixture sealed successfully. Little Bells has no new media candidate and remains assigned the ordinary existing prepared playback path. The normal exact primary 20-cold/20-warm campaigns, targeted ordinary-cache/low-network and fallback comparisons, connected and verified saved native/optional-pack journeys, long recordings and owner acceptance are still required for the eight stations. Unresolved higher-AAC Skyline transient behavior and the musical nature of the Eyes authentic-source substitution remain explicit listening/measurement questions.
