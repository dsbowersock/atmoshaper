# Music performance #296 — ranks 36–43 candidate

Status on 2026-12-22: source investigation and local preparation recipes drafted. Actual local stage and pinned render measurements are recorded below; installed playback, listening, final source reviews, and acceptance remain pending. The baseline measurements below are from the frozen #285 ranking, and do not establish candidate performance.

| Rank | Station | Cold/warm onset p95 (ms) | Cold/warm ready p95 (ms) | Warm render median (ms/bytes) | Native journey with candidate / requested |
|---:|---|---:|---:|---:|---:|
|36|Impact|3556/1382|2270/126|0/0|0/4|
|37|aisatsana|2418/10577|1275/101|0/0|4/4|
|38|Yesterday|6222/5013|4550/3338|2454/65679344|4/4|
|39|Observable Streams|5046/2306|3402/122|0/0|2/4|
|40|Neuroplasticity|4131/5201|2709/89|0/0|4/4|
|41|Beneath Waves|5374/3546|3997/2177|1557/50894720|4/4|
|42|Nakaii|6958/1211|5856/88|0/0|4/4|
|43|Otherness|5992/1663|4360/90|0/0|4/4|

## Candidate recipes and investigation

- Yesterday's pinned package uses `createPrerenderableSampler`, selecting C3, E3, G3, B3 from the authored scale. Stage those four sax roles with `Reverb(20)` at wet .9 and original pitch/tail options. Retain the existing two-second linear attack, scheduling, feedback, and filter. The recipe supplies the full original source-note map to pinned sampled-note selection.
- Beneath Waves uses pinned `createPrerenderableBuffers` with an exact `keyFilter` for C5/C6 chorus and F3/F4 cor anglais. Both roles use generated `Reverb(15)` with default wet/tail. The shared staging recipe now supports an exact keyed subset in original source-key order. This keeps the exact buffer role distinct from nearest-note sampled rendering. The score retains chorus playback at .15 rate, four-second fades, subbass and delayed cor anglais. No prepared or persisted full source pack is rewritten during this investigation.
- Impact's reverse sampler utility builds each reversed `ToneAudioBuffer` from its original array using `fromArray()` before setting `.reverse`. No source mutation is established from this inspection. The four native default journeys did not record a threshold candidate. The extended original audit found very quiet onset candidates, which require native raw witness and stable output-route evidence. Compare actual runtime forward/reverse independence, opening/recurrence timing and original reference at unchanged gain. Avoid interpreting amplitude below the general threshold as a playback failure without source comparison.
- aisatsana's source-only score requests all 23 piano samples and includes authored timing humanization and rests. The warm p95 excursions were not reproduced in the original five-pair follow-up. Measure repeated warm selection, controlled score timing and decoded reuse without changing opening behavior.
- Observable Streams already has prepared piano, violin and cor anglais groups. Its two default native threshold candidates out of four journeys call for actual native connected and saved-output evidence, not inference from UI readiness. Preserve observable delay, conditional violin, preparation alternatives and old packs. Profile all selected group bytes and retained memory on cold, warm and cached paths.
- Neuroplasticity begins with slow guitar and five-second fades, with piano delayed. Probe actual quiet intervals and compare source envelopes. The original quiet candidate alone does not establish a dropout.
- Nakaii and Otherness source-only scores had zero measured warm renders. Retain Nakaii pitch shifts and Otherness stochastic note movement, and measure current ordinary-source cold delivery and reuse before choosing any additional changes.

## Observable Streams listening follow-up — December 26

The [#286 owner review](2026-12-22-music-performance-286-web-sample-delivery.md#owner-listening-update)
found the updated cold01 excerpt inaudible. In the separate original-gain
cold03 excerpt the owner heard instruments only near the end. Half-second
RMS ranged from −93.8 to −81.5 dBFS for the first five seconds and reached
−42.0 dBFS in the final half second. The owner could not judge quality.
Use matched seeds to trace the cor anglais, piano and violin against actual
output on cold and same-service warm starts. Compare the authored timing and
envelopes with each role's measured onset before considering any change.

## December 26 Observable Streams seed 8

The current-source cold diagnostic used ordinary Opus, 25 Mbps and
original gain. The first retry timed out at 360 seconds with 152,320
zero setup frames and no proven Play. V2 on pinned Chromium 148 crashed
253 ms after the Play click. The final event trace records 12 distinct
piano responses, a failed request followed by a successful retry and
seven blocked neighboring index requests. Its SHA-256 is
`24daa9bf09b0ccad333412711f2295314e270a315f0e694c64fb1e2546bf03d9`.
Neither attempt established a role comparison.

V3 on alternate Chromium 159.0.8154.6 served build `b2969ca4`. The
cold assertion required a sample and attack for every native start.
Independent readback matched 32 sampler starts to attacks and found
nine unclassified starts before the first sampler registration. It
verified the response and decoded PCM identities for all 30 roles.
The cold result remains failed. Strict capture covered 27.860 seconds
of 32.889 observed. The first flagged window at frame 1,606,528 reported
128 missing and 128 overlapping frames. Warm comparison did not run.

| Opening event | Seconds after Play | Evidence |
| --- | ---: | --- |
| Readiness | 2.299 | Runtime event |
| Cor anglais E4 | 3.463 | Scheduled start with nonzero pre-volume evidence |
| First digital threshold | 4.010 | Window peak .0001443 |
| Piano A3 | 13.883 | Scheduled start with nonzero pre-volume evidence |
| First window peaking at or above .005 | 13.889 | Peak .024698 |
| Violin B4 | 35.573 | Scheduled start outside the verified opening |

The opening supports a quiet interval before piano entry for this seed.
The .005 cutoff describes digital level. The separate cold03 owner
observation still needs its own matched comparison. Under
`test-results/music-performance-275/296/`, the independent
`observable-current-seed8-alternate-opening.json` SHA-256 is
`d60faad6ab8973411f3e164ca23588b612d6844bc00b8303946fc80e957f7d36`.
The retained raw SHA-256 is
`c6a838792af1ce1ca3fba22a65048df62d3fda7c856bf97d99d89b88e0f5ce26`.

V4 repeated the current seed 8 cold diagnostic on `b2969ca4`. All 32
sampler starts matched distinct attacks. The response and decoded PCM
digests for all 30 roles matched V3. The nine starts before the first
sampler registration comprised five browser compatibility checks, one
128-frame constant-one Tone CrossFade loop and three silent two-frame
WaveShaper loops.

Strict capture covered 2.048 of 32.818 observed seconds. Windows starting
at frames 468,608, 1,821,568 and 1,879,808 each reported 128 missing and
128 overlapping frames. The cold capture remained incomplete. The
independent receipt `observable-current-seed8-v4setup-independent.json`
has SHA-256
`13493a89e79167cbe7534ce05433e26bb8900c810ee0628f427f52c7df69c1b3`.

## December 26 Observable Streams V5 cold controls

Chromium 159.0.8154.6 ran four original-gain cold controls, pairing
current `b2969ca4` with prior `595ca88c` for seeds 8 and 7. All 30 rendered
assets and decoded PCM digests matched. Seed 8 matched 99 draws and the
first 32 attacks. The prior capture included one additional attack. Seed 7
matched 108 draws and all 33 attacks.

| Seed | Build | Peak in first 5.5 s | First strong window after Play | Strict hold | Marker coverage |
| --- | --- | ---: | ---: | ---: | ---: |
| 8 | Current | .000416 | 13.845 s | 32.016 s, complete | 32 s |
| 8 | Prior | .000420 | 14.271 s | 32.025 s, complete | 32 s |
| 7 | Current | .030081 | 4.720 s | 28.040 s, incomplete | 32 s |
| 7 | Prior | .029315 | 5.335 s | .411 s, incomplete | 32 s |

Both builds showed the quiet seed 8 opening and the stronger seed 7
opening. All four marker windows were contiguous with zero excluded
frames after signal. Each raw file had bytes beyond its guarded prefix.
The two seed 7 strict failures, warm controls, listening and quality
disposition remain open.

The comparison `test-results/music-performance-275/296/observable-matched-cold-v5witness-comparison.json`
has SHA-256
`416509630b05b05f90c30a908e201b049d63951d8e97a61dec2d60e7d3b2dee6`.
All four ledger and four score receipt hashes matched the comparison.

## December 26 Observable Streams V5 listening

The owner reported “No issues heard” across the current and prior
seed 8 openings and piano excerpts at original gain. On a separate
opening-only comparison the owner heard neither seed 8 opening.
Both seed 7 openings were audible with no issues heard. All three
comparisons used Dell laptop speakers at volume 25.

The 5.5-second opening clips start at the first witnessed threshold
sample. The eight-second piano clips start eight seconds later.

| Excerpts | Current peak | Prior peak |
| --- | ---: | ---: |
| Seed 8 opening | .000423433 | .000434557 |
| Seed 8 piano | .028857835 | .028909924 |
| Seed 7 opening | .0300805 | .0293145 |

The earlier comparison reports different seed 8 opening peaks. Its
exact window origin remains unverified. Use the indexed clip ranges
for the listening results. Warm controls, seed 7 strict capture
failures and quality disposition remain open.

The `test-results/music-performance-275/296/observable-v5-listening/index.json`
SHA-256 is `6b05a5043740a5fdad26562712bd5bdd741469ad31e21bb3f1adcc6b91cdb47d`.
All three receipts matched that index and the six WAV hashes.
The `owner-2026-12-26-observable-` receipt suffixes and SHA-256 values are

- `seed8.json` `a2baf03f6e132869a570bfefdfd3242b437dae0bd32416be5179722b584eb0ac`
- `seed8-openings.json` `39c1cf23e85f71c1316c1058a3edd10cd9c2f2f83974500115c465f21e72626f`
- `seed7-openings.json` `a639eb4d9597c1d109fb3b9ea781365cd93fa7b2f89374c865170a2788d42d04`

## Actual local preparation and exact keyed proof — December 22

Local stage-only measured source `66ee8a7e6b2bdd7e94028869685b00b4471a0e4d` on integration base `9eb9a34bd60c339ae9955cf0783f9b04a06f8951` combines the independently reviewed shared generic recipe correction `dc76bb5f600123564747a8f0457c9149b6e66361` and unique rank source `dc1218691519f205e9de94d97c6338a112c05232`. Metadata receipt for 64 original JSON files matched SHA-256 `6965feb9b267eca3e9d10d6b9326e8fef3eb960854e03edd74715643bcb25dce` and exact source bytes; recipe SHA-256 `568a176a0e8c43577e3d39abdb5567b3a29ec0126bd7b471aaeb8b0e0a38a04a`. Private pinned-dependency readback was shared with #293 in `test-results/music-performance-275/293/stage-shared-dependency-receipt.txt` SHA-256 `b2ede121acc60a4dc01f5209c14c91a881d936a80f5da4e7f9eb9033077b4f4e`. The other source branches remain independent.

Actual rendered Yesterday role keys are C3/E3/G3/B3. Actual Beneath Waves exact prepared keyed roles are chorus C5/C6 and cor anglais F3/F4, with the matching original source-buffer keys. Each of all eight masters had nonzero finite measured Float32 signal; three independent pinned role checks (one sax and one from each Beneath group) matched exact PCM. Every stage and seal source/body/master/codec/manifest record was independently verified for exact SHA-256 and bytes. WAV decode matched exact master PCM, and all four formats decoded finite nonzero signal with zero clipped samples and observed alignment lag. Both verified old and local optimized offline candidate packs were read back through the existing pack path. Receipts:

| Station | Rendered roles | Float32 prepared bytes | Old verified pack bytes | Local prepared pack bytes | Opus min correlation | AAC min correlation | MP3 min correlation |
|---|---:|---:|---:|---:|---:|---:|---:|
| Yesterday | 4 | 9203120 | 1809196 | 371496 | .99943 | .99781 | .99921 |
| Beneath Waves | 4 | 8530496 | 1952760 | 389085 | .99208 | .99613 | .99592 |

Exact `stage-summary-yesterday-beneath-waves.json` SHA-256 `97da45979e540e6ddee5d735f657af3d063e60ec9c0033b89dfcdd06630f7a01`. Sealed Yesterday fixture SHA-256 `3c9721d3d9b489e720447f84547835c3d0429e4ec889d50f7119f4e10e02e6a0`, Beneath Waves `f87cb45fc4f3e6eff62a975491ff2c96e6479026b2b634eb1948ced2065c6cab`. Beneath chorus C6's largest Opus RMS error was .009244 and requires original-gain musical comparison alongside the C5 min correlation. Preserve the stage and exact source assets; evaluate separately measured codec alternatives if actual fidelity warrants. Compare matched Float32 chorus C5/C6 role excerpts at original gain against the existing Opus codec and a higher-quality re-encode if supported by measured differences. The actual application fixture should exercise the same controlled score seed, playback rate .15, four-second fades and delayed live parts across the WAV/master and encoded candidate, keeping ordinary-source and old pack journeys separate.

## Verification to complete

Use the exact sealed candidate and original metadata receipts above. Relate runtime equivalence to source-bound and legacy playback; sample-index alternatives, download verification, old packs and update rollback must remain functional. Execute 20 cold and 20 warm ordinary trials per station, targeted 25/5/1/cache scenarios, native connected/saved paths including old packs, and 30-minute holds with raw render witness and ordinary/legacy comparisons. Inspect signal boundaries, actual resource measurements, scheduling and lifecycle receipts. Obtain owner listening on representative/flagged excerpts, particularly the quiet Impact and Observable Streams output. No recipe is a publication or deployment authorization. Record actual results, limitations, exact Codex/CodeRabbit review coverage and any correction delta before claiming ticket acceptance.
