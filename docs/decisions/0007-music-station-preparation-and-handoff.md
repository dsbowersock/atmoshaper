# Music station preparation and continuous handoff

Status: Proposed. Product decisions approved on December 20, 2026. Implementation and verification remain pending.

Keep the music composition live while preparing expensive instrument effects ahead of time where a compatible rendered sample improves delivery. This trades additional prepared media for reduced device processing and startup time. Preserve the sound of the station, its stable identity and compatibility with existing downloads, and reuse identical samples wherever possible.

Keep the current station audible while the requested station prepares, including when the replacement fails. This trades brief overlapping resource use for continuity. Crossfade when the device can sustain both outputs and fade sequentially when necessary. Preserve one user-visible player and make the latest selection authoritative. Preparation and the handoff must preserve playback and cancellation ownership across the web and native Android paths.

See the [performance plan](../superpowers/plans/2026-12-20-music-station-performance.md) for targets, fidelity and verification obligations.
