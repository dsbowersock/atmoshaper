# Clock background catalog baseline

This inventory follows the enabled Clock registry at `57a76d35`. It links each background to its review issue and records two historical default-settings screens from December 6, 2026. The three native drawing paths also appear in the CSS/DOM review for web. Each background occupies one catalog row. Catalog family comes from the registry’s palette adapter. The per-effect source reviews record the actual drawing path.

- **Galaxy Note 8** ran Chrome 119 on Android 9 at 60 Hz. Its isolated renderer preview ran fullscreen at 846 × 412 CSS pixels and device pixel ratio 3.5. All 84 effects supplied short callback samples. The Note 8 column reports the median and 95th-percentile callback gap in milliseconds. Twenty-five exceeded 40 ms at the 95th percentile.
- **Desktop Chromium** ran the synthetic offline Clock with a fresh browser per effect at 390 × 844 CSS pixels. Its column reports the 95th-percentile callback gap after entering Focus Clock. Hypercube mounted and its fullscreen action timed out. A static effect's callback gap measures scheduling on the page.
- The historical samples measure callback scheduling. The separate browser presentation traces and original Clock reproduction are summarized in the [performance plan](../superpowers/plans/2026-12-06-clock-background-performance.md#verification-checkpoint).

Sustained presentation, visible motion, startup, demanding controls, saved settings, delivery and resource cost, and the installed Android Clock paths still require their own evidence. Each renderer issue records its own disposition. The Moto X Pure Edition and newer physical reference remain outstanding.

| Effect | Stable ID | Catalog family | Issue | Note 8 p50 / p95 (ms) | Desktop p95 (ms) |
| --- | --- | --- | --- | ---: | ---: |
| Lava Lamp | `massage-lab-moving-gradient` | css-dom / native Compose | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) / [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 49.9 |
| In Transition | `static-gradient` | css-dom / native Compose | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) / [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.7 |
| Solid Color | `solid-color` | css-dom / native Compose | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) / [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.8 / 16.8 | 16.7 |
| Endless Perspective | `massage-lab-retro-grid` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Skybreak | `massage-lab-aerial-rays` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 33.4 |
| DNA | `massage-lab-dna` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 33.4 / 100.3 | 16.7 |
| Hypercube | `massage-lab-twisted-cubes` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 33.4 / 50.2 | — |
| Tidal Glass | `massage-lab-wave-current` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.8 |
| Electric Glow | `massage-lab-electric-mist` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.8 |
| Celestial Breath | `massage-lab-astral-flow` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Clouded Cosmos | `massage-lab-deep-space-nebula` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 33.3 |
| Connective Pulse | `massage-lab-grid-bloom` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Reflective Currents | `massage-lab-chrome-flow` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.8 |
| Starlight | `massage-lab-light-speed` | canvas | [#250](https://github.com/dsbowersock/atmoshaper/issues/250) | 233.9 / 300.7 | 166.7 |
| Fluid Filament | `massage-lab-ferrofluid` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 33.4 | 16.7 |
| Lightfall | `massage-lab-lightfall` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 33.4 | 16.7 |
| Fluid Infusion | `massage-lab-liquid-ether` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 33.4 | 16.7 |
| Prismatic | `massage-lab-prism` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 33.4 / 84.0 | 50.1 |
| Shadows | `massage-lab-dark-veil` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.8 |
| Monolight | `massage-lab-light-pillar` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 116.7 |
| Silk | `massage-lab-silk` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Arc Currant | `massage-lab-floating-lines` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 33.4 / 66.8 | 316.7 |
| Lateral Rays | `massage-lab-side-rays` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Cascading Rays | `massage-lab-light-rays` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Nomad | `massage-lab-pixel-blast` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Prismatic Ribbons | `massage-lab-color-bends` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Ember Iris | `massage-lab-evil-eye` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Filament Waves | `massage-lab-line-waves` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Deep Search | `massage-lab-radar` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 16.7 / 16.7 | 16.7 |
| Polar Aurora | `massage-lab-soft-aurora` | webgl | [#253](https://github.com/dsbowersock/atmoshaper/issues/253) | 33.4 / 50.1 | 33.4 |
| Charged Foam | `massage-lab-plasma` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 33.4 / 116.9 | 33.4 |
| Folded Plasma | `massage-lab-plasma-wave` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Particle Drift | `massage-lab-particles` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Slats | `massage-lab-gradient-blinds` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Velvet Grain | `massage-lab-grainient` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Neon Survey | `massage-lab-grid-scan` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Emulsion | `massage-lab-synthesis` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Rising Monoliths | `massage-lab-beams` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Snowglobe | `massage-lab-pixel-snow` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 66.7 |
| Electric Storm | `massage-lab-lightning` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Kaleidoscope Rays | `massage-lab-prismatic-burst` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 33.4 / 217.1 | 83.4 |
| Constellations | `massage-lab-galaxy` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 33.4 / 133.6 | 83.3 |
| Dithered Smoke | `massage-lab-dither` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Scanline | `massage-lab-faulty-terminal` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 33.4 / 50.1 | 100.1 |
| Ripple Grid | `massage-lab-ripple-grid` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Dot Field | `massage-lab-dot-field` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.7 |
| Pegboard | `massage-lab-dot-grid` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.8 |
| Threads | `massage-lab-threads` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 33.4 / 83.6 | 50.1 |
| Soapfilm | `massage-lab-iridescence` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Currents | `massage-lab-waves` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.7 |
| Mosaic Warp | `massage-lab-grid-distortion` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Halo | `massage-lab-orb` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Code Confetti | `massage-lab-letter-glitch` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 33.4 / 50.1 | 16.7 |
| Mantra Drift | `massage-lab-grid-motion` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.8 |
| Geometric Current | `massage-lab-shape-grid` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.7 |
| Molten Mirror | `massage-lab-liquid-chrome` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 50.1 | 50.1 |
| Chromatic Swirl | `massage-lab-balatro` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Drift | `massage-lab-novatrix` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.7 |
| Encrypted | `massage-lab-matrix-rain` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.8 |
| Convergence | `massage-lab-photon-beam` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 100.2 / 100.2 | 33.4 |
| Interstellar | `massage-lab-aurora` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 33.4 / 50.1 | 16.7 |
| Shimmer | `massage-lab-dotted-glow` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 66.8 / 83.5 | 16.8 |
| Fireflies | `massage-lab-sparkles` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.8 |
| Color Drift | `massage-lab-gradient-animation` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 33.4 / 50.1 | 33.4 |
| Roaming Sweep | `massage-lab-background-beams` | css-dom | [#249](https://github.com/dsbowersock/atmoshaper/issues/249) | 651.3 / 1169.0 | 66.8 |
| Firework Dust | `massage-lab-collision-beams` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.8 |
| Signal Comets | `massage-lab-background-lines` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 83.5 / 133.6 | 16.7 |
| Star Lattice | `massage-lab-glowing-stars` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.7 |
| Falling Sky | `massage-lab-meteors` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 33.4 | 16.8 |
| Wish | `massage-lab-shooting-stars` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.7 |
| Speckled Veil | `massage-lab-reveal-dots` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 33.4 / 50.1 | 16.7 |
| Pale Blue Dot | `massage-lab-3d-globe` | webgl | [#254](https://github.com/dsbowersock/atmoshaper/issues/254) | 16.7 / 16.7 | 16.8 |
| Spotlight | `massage-lab-spotlight` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.8 |
| Lamp Glow | `massage-lab-lamp-effect` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.7 |
| Ribbons | `massage-lab-wavy-background` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 16.7 | 16.7 |
| Orbits | `massage-lab-vortex` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 33.4 | 16.7 |
| Simulation | `massage-lab-pixel-liquid` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 50.1 / 66.8 | 16.7 |
| Tile grid | `massage-lab-tile-grid` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 16.7 / 33.4 | 16.8 |
| Hex grid | `massage-lab-hex-grid` | canvas | [#252](https://github.com/dsbowersock/atmoshaper/issues/252) | 50.1 / 66.8 | 16.7 |
| Equalizer | `massage-lab-aurora-bars` | css-dom | [#248](https://github.com/dsbowersock/atmoshaper/issues/248) | 217.2 / 217.2 | 16.8 |
| Bubbles | `massage-lab-bubble` | css-dom | [#249](https://github.com/dsbowersock/atmoshaper/issues/249) | 66.8 / 150.3 | 50.1 |
| Colorfield Drift | `massage-lab-gradient` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.7 |
| Drifting Starfield | `massage-lab-stars` | css-dom | [#251](https://github.com/dsbowersock/atmoshaper/issues/251) | 16.7 / 16.7 | 16.7 |
| Descent | `massage-lab-hole` | canvas | [#250](https://github.com/dsbowersock/atmoshaper/issues/250) | 83.5 / 100.2 | 16.7 |
