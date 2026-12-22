# Music performance #296 — ranks 36–43 candidate

Status on 2026-12-22: source investigation and local preparation recipes drafted. Actual stage, installed playback, listening, acceptance, and reviews remain pending. The baseline measurements below are from the frozen #285 ranking, and do not establish candidate performance.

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

## Verification to complete

Record exact pinned candidate source and original metadata hashes; compare every generated role against the expected key/notes, source identity, lengths, nonzero finite Float32 master signal, independent pinned role repeat and each supported codec. Seal candidates locally. Relate runtime equivalence to source-bound and legacy playback; sample-index alternatives, download verification, old packs and update rollback must remain functional. Execute 20 cold and 20 warm ordinary trials per station, targeted 25/5/1/cache scenarios, native connected/saved paths including old packs, and 30-minute holds with raw render witness and ordinary/legacy comparisons. Inspect signal boundaries, actual resource measurements, scheduling and lifecycle receipts. Obtain owner listening on representative/flagged excerpts, particularly the quiet Impact and Observable Streams output. No recipe is a publication or deployment authorization. Record actual results, limitations, exact Codex/CodeRabbit review coverage and any correction delta before claiming ticket acceptance.
