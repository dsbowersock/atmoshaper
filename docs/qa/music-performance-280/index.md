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
| `generative-fm-return-to-form` | `return-to-form__vsco2-piano-mf` / `vsco2-piano-mf` | Source piano | Prerenderable piano, repeated timed patterns and feedback delay. |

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
