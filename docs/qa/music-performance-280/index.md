# Piano, bells and mallets A baseline (#280)

This cohort comprises nine playable stations, each measured independently through the existing Music entry point and the supported installed Android connected and verified saved paths. The approved [performance plan](../../superpowers/plans/2026-12-20-music-station-performance.md), [web collection method](../2026-12-20-music-performance-harness.md) and [native collection method](../2026-12-20-music-performance-native.md) define the startup and quality gates. This is a real-media baseline of the unoptimized runtime. Evidence is local under `test-results/music-performance-275/280/` (ignored). The catalog inventory is `inventory/catalog.json`.

The desktop reference is DAKS Intel Core i5-14500, 20 logical CPUs, approximately 30.5 GiB host memory, Linux 7.0.0-48-generic, Chromium 148.0.7778.96, headless 1440 × 900. The loopback preview at port 3014 serves browser QA build `B3hlpYW4BLc82tPPTT1b7`, clean source `28077e97cb7dd1c299294fdd6d8f7ea91ad25866`. The host carries resident processes and parallel cohort work. The reference profiles are configured CDP 25 Mbps / 30 ms, 5 Mbps / 75 ms and 1 Mbps / 150 ms. Shared-host measurements cannot establish isolated host performance. Exact receipts specify workloads, timing and capture coverage.

## Station identity and delivery

Each pinned individual generator is version `5.2.0` (collection `5.2.2`). The supported web path is `/music`, with Opus, AAC, MP3 and WAV sample-index and download-manifest coverage advertised by the catalog. All nine support native Music connected Opus and Downloads verified Opus. Actual selected format and transfer are measured separately. Instrument alternatives are listed in runtime preference order. Hosted groups follow the deployed catalog's source-index rollout and explicit hosted rendered entries.

| Stable station ID | Requested sample groups | Catalog preferred hosted groups | Generator scheduling or effects relevant to baseline listening |
| --- | --- | --- | --- |
| [`generative-fm-agua-ravine`](agua-ravine.md) | `agua-ravine__vsco2-piano-mf` / `vsco2-piano-mf`, `agua-ravine__vcsl-vibraphone-soft-mallets-mp` / `vcsl-vibraphone-soft-mallets-mp` | Both source groups | Piano phrases may contain varying numbers of notes, repeated after 3–8 seconds; vibraphone pairs after 20–60 seconds before the next attack. The prerender paths use 15-second and 30-second reverbs. |
| [`generative-fm-buttafingers`](buttafingers.md) | `vcsl-wine-glasses-slow`, `buttafingers__vcsl-claves` / `vcsl-claves` | Both source groups | Swelling wine-glass tones (3-second attack/release), pitch shading, bouncing clave strikes and feedback delay. |
| [`generative-fm-expand-collapse`](expand-collapse.md) | `expand-collapse__vsco2-piano-mf` / `vsco2-piano-mf` | Source piano | Prerender reverb, reversed piano buffers, forward/reverse buffer source scheduling and feedback delay. |
| [`generative-fm-little-bells`](little-bells.md) | `little-bells__vsco2-glock` / `vsco2-glock` | Rendered glockenspiel | Probabilistic chord notes, a repeated interval and 8-second feedback delay; quiet gaps may be authored. |
| [`generative-fm-no-refrain`](no-refrain.md) | `no-refrain__vsco2-piano-mf` / `vsco2-piano-mf` | Rendered piano | Prerender 5-second reverb and scheduled multi-part piano phrases. |
| [`generative-fm-oxalis-1`](oxalis-1.md) | `oxalis-1__vsco2-piano-mf` / `vsco2-piano-mf`, `oxalis-1__vsco2-glock` / `vsco2-glock` | Both source groups | Shared Oxalis generator, fixed five notes, one initial piano attack and per-note random schedules with occasional glock attacks. |
| [`generative-fm-pinwheels`](pinwheels.md) | `vsco2-piano-mf` | Source piano | Direct sampler; accelerating and decelerating note trains with random initial 2–5-second delay and one-second note offset. |
| [`generative-fm-remembering`](remembering.md) | `remembering__vsco2-piano-mf` / `vsco2-piano-mf` | Source piano | Prerenderable piano with randomized repeating phrases and variable note spacing. |
| [`generative-fm-return-to-form`](return-to-form.md) | `return-to-form__vsco2-piano-mf` / `vsco2-piano-mf` | Source piano | Prerenderable piano, repeated timed patterns and feedback delay. |

These scheduling observations identify possible sources of intentional musical pauses and transients. Specific captured events remain open until assessed against listening and the corresponding source/control context.

## Public metadata coverage

On December 20, 2026, all 36 sample indexes and 36 corresponding manifests returned successful public GET responses and parsed. For each station, the same group/note counts were present across WAV, Opus, AAC and MP3. Raw public metadata, checksum and payload byte receipts are under `public-format-metadata/`; format availability and manifest sizes are distinct from the bytes observed during playback or installed-pack verification. The WAV manifest explicitly identifies the rendered asset entries.

| Station | Actual groups and note/file count | WAV rendered asset entries | WAV payload bytes | Opus payload bytes | AAC payload bytes | MP3 payload bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `generative-fm-agua-ravine` | `vsco2-piano-mf` (23), `vcsl-vibraphone-soft-mallets-mp` (11) | 0 | 107,865,404 | 4,788,720 | 5,362,069 | 7,089,308 |
| `generative-fm-buttafingers` | `vcsl-wine-glasses-slow` (4), `vcsl-claves` (6) | 0 | 19,737,146 | 1,242,463 | 931,918 | 1,238,848 |
| `generative-fm-expand-collapse` | `vsco2-piano-mf` (23) | 0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| `generative-fm-little-bells` | `vsco2-glock` (6), `little-bells__vsco2-glock` (10) | 10 | 19,417,432 | 1,201,099 | 1,081,638 | 1,778,694 |
| `generative-fm-no-refrain` | `vsco2-piano-mf` (23), `no-refrain__vsco2-piano-mf` (12) | 12 | 127,063,228 | 6,018,061 | 6,727,990 | 8,832,660 |
| `generative-fm-oxalis-1` | `vsco2-piano-mf` (23), `vsco2-glock` (6) | 0 | 96,720,688 | 4,100,439 | 4,566,000 | 6,072,614 |
| `generative-fm-pinwheels` | `vsco2-piano-mf` (23) | 0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| `generative-fm-remembering` | `vsco2-piano-mf` (23) | 0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |
| `generative-fm-return-to-form` | `vsco2-piano-mf` (23) | 0 | 90,344,504 | 3,656,505 | 4,180,851 | 5,488,464 |

These metadata receipts confirm source-only delivery for Agua Ravine, Buttafingers, Expand/Collapse, Oxalis 1, Pinwheels, Remembering and Return to Form. Little Bells and No Refrain also have their exact rendered groups and original source groups. The matching piano-group payload sizes for four stations establish equivalent manifest size, with sample byte identity and reuse remaining separate investigation items.

## Known-sample capture calibration

The December 21 sustained known-PCM control in [the harness QA receipt](../2026-12-20-music-performance-harness.md) (`test-results/music-performance-275/276/sustained-control/known-pcm-control.json`) matched 5,289,327 consecutive observed source frames exactly with zero mismatches or sample error despite 256 paired missing/overlap detector frames inside the active range. A tail of 2,673 source frames was unobserved. This reproduces a potential render-coordinate reporting error even during exact observed signal capture. The cohort preserves the strict harness incomplete-continuity outcomes and separately tracks listening and suspicious raw boundaries, because the known control cannot certify each station recording.

## Acceptance coverage

Owner listening, physical-device compatibility (Moto X Pure Edition, Galaxy Note 8, modern Samsung and iPhone Safari), physical audio-route changes/interruption, 90-minute demanding-station concurrent stress and optimized comparisons remain open. Digital browser or synthetic-emulator captures are engineering evidence for the named tested paths. Each station receipt will list its actual achieved coverage and unresolved flags independently.

## Resume checkpoint, December 21

Issue [#280](https://github.com/dsbowersock/atmoshaper/issues/280) remains open at this checkpoint. All nine stations have individual catalog/format receipts and scheduled 30-minute wall-clock output captures. Pinwheels also has a separate same-build repeat reproducing the sustained zero-output failure. The raw recording and frame-coordinate receipts remain indexed and preserved. Each sustained run retains the strict incomplete-continuity outcome where paired frame-coordinate anomalies occur. The known-sample calibration supports a capture-coordinate limitation without resolving station-specific physical output coverage.

The modern reference requirement is 20 cold and 20 warm attempts per station, followed by media-cached, held-index 25/5/1 Mbps and normal-prewarm 5/1 Mbps screens (normal-prewarm 25 Mbps is the modern reference). Native paths are connected fresh cold/Stop-Play warm and verified downloaded cold/replay in airplane mode. The synthetic guest baseline uses the configured 2G AVD with actual runtime 2560 MiB unless the separate authorized 4 GiB profile was launched. Existing receipts and failures remain valid observations of their named profile.

| Station report | Web startup conditions | Native actual playback conditions | Listening and unresolved measurement items |
| --- | --- | --- | --- |
| Agua Ravine | All 20/20 and cache/network screens measured; target misses. | Constrained guest fresh-cold and saved cold/warm primer renderer kills; larger guest connected fresh and saved cold/replay output observed with incomplete PCM coverage. **Pending** connected warm replay for both profiles (same-service reuse unestablished), physical/native fully covered startup. | Four named current excerpt observations, Dell laptop speakers. Remaining candidates, physical continuity and selected 90-minute concurrent stress open. |
| Buttafingers | All 20/20 and cache/network screens measured; target misses. | All four actual attempts repeated on constrained and four-GiB guests; both connected/saved warm priming blocked. No readiness or first PCM signal. Verified saved pack and unresolved renderer/service closure are recorded. | Three named current excerpt observations, Dell laptop speakers; remaining candidates and physical continuity/renderer cause open. |
| Expand/Collapse | All 20/20 and cache/network screens measured; target misses. | All four default native paths observed PCM; incomplete capture, recreated warm context, verified saved pack. | Four named current excerpt observations, Dell laptop speakers; remaining candidates and physical continuity open. |
| Little Bells | All 20/20 and cache/network screens measured; cold/warm first-signal misses despite fast readiness. | All four default native paths observed output, incomplete PCM; both warm service documents recreated; verified saved pack. Separate #276 smoke is historical. | Three named current-exact-source clips and separate seven historical #276 clips, Dell laptop speakers. Remaining candidate/physical continuity and authored opening-rest classification open. |
| No Refrain | **Pending** modern 20/20 and full cache/network matrix. | **Pending** all four native paths. | Three named current excerpt observations, Dell laptop speakers; remaining candidates and physical continuity open. |
| Oxalis 1 | **Pending** modern 20/20 and full cache/network matrix. | **Pending** all four native paths. | Three named current excerpt observations, Dell laptop speakers; remaining candidates and physical continuity open. |
| Pinwheels | **Pending** modern 20/20 and full cache/network matrix. Independent 30m repeat confirms sustained zero output and invalid-note error. | **Pending** all four native paths. | Owner reviewed five original-run clips specifically for pops/clicks, Dell laptop speakers. Silence assessment and repeat listening open. Reproduced zero-output playback failure requires later ranked causal reproduction and correction. |
| Remembering | **Pending** modern 20/20 and full cache/network matrix. | **Pending** all four native paths. | Four named current excerpt observations, Dell laptop speakers. Remaining candidates and physical continuity open. |
| Return to Form | **Pending** modern 20/20 and full cache/network matrix. | **Pending** all four native paths. | Four named current excerpt observations, Dell laptop speakers. Remaining candidates and physical continuity open. |

The named native 25 Mbps profiles use emulator console shaping. Additional constrained native screen measurements and actual older/newer-device web/native acceptance, iPhone Safari, lock/background/route/interruption and sustained concurrent workload testing remain open. The existing app/player and runtime behavior remain the subject of the baseline. Catalog ranking precedes optimization. Candidate priorities include Pinwheels' reproduced long zero-output failure, Buttafingers' repeated native renderer closure, Agua Ravine's source-only expensive piano/vibraphone preparation and guest-memory failure, Expand/Collapse's repeated prerender and reverse-buffer work, and the measured source-only preparation burden of Oxalis 1, Remembering and Return to Form. No code or media optimization has been made in this cohort.

Use the same built Browser QA artifact and proven APK where available, with the existing npm measurement scripts and exact fresh evidence directories. Per-station short reference campaigns acquire `/tmp/atmoshaper-music-reference.lock`; native campaigns acquire `/tmp/atmoshaper-music-native.lock` then the reference lock, verify the disposable AVD/marker/installed APK and release both on guarded shutdown. Record actual host workload and guest memory. New source/profile receipts should identify the exact differences if artifacts or settings change. Retain every attempt denominator, partial PCM receipt and unknown measurement. Closed evidence lives under `test-results/music-performance-275/280/`, with archived directories resolving to the owner-approved dedicated NAS evidence location. Preserve logs and public metadata through the same local receipt path.
