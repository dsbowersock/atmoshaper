# Galaxy Note 8 full Clock catalog screen

The Galaxy Note 8 ran Android 9 and Chrome 119. All 84 enabled registry entries were attempted in the synthetic subscriber Clock at source `3b35ab98`, using the actual Clock UI and each effect’s default options. The device rendered in landscape fullscreen at 846 × 412 CSS pixels and device pixel ratio 3.5. Battery Saver was off and USB power connected. Battery temperature read 32.8 °C after the sweep. The temporary tab and port were removed and the original Clock was reactivated. The normal Equalizer, Roaming Sweep and Starlight renderers were active. Descent included the elapsed-time correction.

Startup records milliseconds from local development navigation to Clock renderer readiness or mount, depending on the renderer’s signal. It includes the development build and local tunnel. Each mounted scene had a brief callback screen after entering fullscreen. Callback gaps show when the page could schedule work. They do not establish presentation pacing, visible smoothness, or compatibility. Static colors and gradients are scheduling controls. See the [renderer launch baseline](2026-12-06-clock-background-baseline.md) for the separate isolated screen and [performance plan](../superpowers/plans/2026-12-06-clock-background-performance.md) for remaining acceptance.

84 effects reported callback gaps. 72 had p95 over 40 ms. The browser context-event listener did not attach. The screen recorded successful starts and could not count context-loss events. Longer presentation traces, demanding settings in actual Clock, the installed Android hosts, and a newer reference remain necessary.

| Stable ID | Startup (ms) | Callback gaps | p95 (ms) | Longest (ms) | Run error |
| --- | ---: | ---: | ---: | ---: | --- |
| `massage-lab-moving-gradient` | 7246 | 43 | 183.7 | 217.1 | — |
| `static-gradient` | 5595 | 95 | 16.7 | 250.5 | — |
| `solid-color` | 5250 | 96 | 16.7 | 250.6 | — |
| `massage-lab-retro-grid` | 5246 | 93 | 33.4 | 217.1 | — |
| `massage-lab-aerial-rays` | 5318 | 65 | 50.1 | 234.0 | — |
| `massage-lab-dna` | 5547 | 2 | 1002.0 | 1002.0 | — |
| `massage-lab-twisted-cubes` | 5748 | 2 | 1001.9 | 1001.9 | — |
| `massage-lab-wave-current` | 5482 | 82 | 50.1 | 217.1 | — |
| `massage-lab-electric-mist` | 5402 | 90 | 33.4 | 200.5 | — |
| `massage-lab-astral-flow` | 5182 | 72 | 150.4 | 200.5 | — |
| `massage-lab-deep-space-nebula` | 5442 | 80 | 33.4 | 250.5 | — |
| `massage-lab-grid-bloom` | 5306 | 83 | 66.8 | 233.8 | — |
| `massage-lab-chrome-flow` | 5414 | 69 | 167.1 | 283.9 | — |
| `massage-lab-light-speed` | 5475 | 10 | 283.9 | 283.9 | — |
| `massage-lab-ferrofluid` | 5370 | 61 | 83.5 | 200.4 | — |
| `massage-lab-lightfall` | 5307 | 58 | 167.0 | 200.4 | — |
| `massage-lab-liquid-ether` | 6094 | 67 | 66.8 | 200.5 | — |
| `massage-lab-prism` | 5603 | 35 | 183.8 | 217.2 | — |
| `massage-lab-dark-veil` | 5474 | 75 | 200.4 | 267.2 | — |
| `massage-lab-light-pillar` | 6167 | 87 | 33.4 | 267.2 | — |
| `massage-lab-silk` | 5981 | 72 | 150.3 | 233.8 | — |
| `massage-lab-floating-lines` | 5355 | 43 | 167.0 | 217.1 | — |
| `massage-lab-side-rays` | 5650 | 75 | 150.3 | 250.5 | — |
| `massage-lab-light-rays` | 5329 | 68 | 50.1 | 217.2 | — |
| `massage-lab-pixel-blast` | 5312 | 73 | 167.0 | 217.1 | — |
| `massage-lab-color-bends` | 5268 | 72 | 183.7 | 200.4 | — |
| `massage-lab-evil-eye` | 5474 | 86 | 50.1 | 218.1 | — |
| `massage-lab-line-waves` | 5305 | 82 | 50.1 | 200.5 | — |
| `massage-lab-radar` | 5471 | 74 | 150.3 | 233.9 | — |
| `massage-lab-soft-aurora` | 5297 | 42 | 183.3 | 200.5 | — |
| `massage-lab-plasma` | 5306 | 29 | 167.0 | 217.1 | — |
| `massage-lab-plasma-wave` | 5606 | 73 | 183.7 | 217.1 | — |
| `massage-lab-particles` | 5445 | 79 | 133.6 | 200.5 | — |
| `massage-lab-gradient-blinds` | 5457 | 78 | 200.4 | 267.2 | — |
| `massage-lab-grainient` | 5309 | 77 | 150.3 | 200.4 | — |
| `massage-lab-grid-scan` | 5325 | 82 | 50.1 | 200.4 | — |
| `massage-lab-synthesis` | 5480 | 83 | 33.4 | 200.4 | — |
| `massage-lab-beams` | 5347 | 80 | 66.8 | 233.8 | — |
| `massage-lab-pixel-snow` | 5346 | 71 | 133.6 | 267.1 | — |
| `massage-lab-lightning` | 5481 | 67 | 167.0 | 233.8 | — |
| `massage-lab-prismatic-burst` | 5259 | 12 | 500.3 | 500.3 | — |
| `massage-lab-galaxy` | 5361 | 19 | 300.6 | 300.6 | — |
| `massage-lab-dither` | 5508 | 75 | 66.8 | 267.2 | — |
| `massage-lab-faulty-terminal` | 5785 | 38 | 183.7 | 183.7 | — |
| `massage-lab-ripple-grid` | 5363 | 83 | 33.4 | 233.8 | — |
| `massage-lab-dot-field` | 5410 | 82 | 33.4 | 217.1 | — |
| `massage-lab-dot-grid` | 6005 | 75 | 150.3 | 217.1 | — |
| `massage-lab-threads` | 5480 | 29 | 200.4 | 200.4 | — |
| `massage-lab-iridescence` | 5731 | 74 | 50.1 | 200.4 | — |
| `massage-lab-waves` | 6148 | 80 | 83.5 | 217.1 | — |
| `massage-lab-grid-distortion` | 5913 | 75 | 167.0 | 217.1 | — |
| `massage-lab-orb` | 5344 | 72 | 150.3 | 217.0 | — |
| `massage-lab-letter-glitch` | 6139 | 45 | 200.4 | 250.5 | — |
| `massage-lab-grid-motion` | 5450 | 87 | 33.4 | 233.8 | — |
| `massage-lab-shape-grid` | 5310 | 85 | 33.4 | 233.8 | — |
| `massage-lab-liquid-chrome` | 5479 | 40 | 183.7 | 217.1 | — |
| `massage-lab-balatro` | 5553 | 85 | 33.4 | 217.1 | — |
| `massage-lab-novatrix` | 5321 | 78 | 150.3 | 217.1 | — |
| `massage-lab-matrix-rain` | 5381 | 91 | 50.1 | 200.5 | — |
| `massage-lab-photon-beam` | 5452 | 24 | 183.7 | 217.1 | — |
| `massage-lab-aurora` | 5438 | 37 | 200.5 | 217.1 | — |
| `massage-lab-dotted-glow` | 5420 | 24 | 217.1 | 233.9 | — |
| `massage-lab-sparkles` | 5406 | 58 | 217.1 | 250.5 | — |
| `massage-lab-gradient-animation` | 6279 | 11 | 1002.1 | 1002.1 | — |
| `massage-lab-background-beams` | 5378 | 2 | 701.5 | 701.5 | — |
| `massage-lab-collision-beams` | 5472 | 33 | 250.5 | 1002.1 | — |
| `massage-lab-background-lines` | 5370 | 20 | 183.7 | 200.4 | — |
| `massage-lab-glowing-stars` | 5443 | 48 | 284.3 | 317.4 | — |
| `massage-lab-meteors` | 5372 | 19 | 1001.9 | 1001.9 | — |
| `massage-lab-shooting-stars` | 5495 | 67 | 83.5 | 267.3 | — |
| `massage-lab-reveal-dots` | 5464 | 31 | 233.8 | 250.5 | — |
| `massage-lab-3d-globe` | 5311 | 86 | 50.1 | 217.0 | — |
| `massage-lab-spotlight` | 6027 | 3 | 1002.5 | 1002.5 | — |
| `massage-lab-lamp-effect` | 5372 | 53 | 217.2 | 267.3 | — |
| `massage-lab-wavy-background` | 5411 | 72 | 150.3 | 217.1 | — |
| `massage-lab-vortex` | 5441 | 37 | 183.3 | 200.4 | — |
| `massage-lab-pixel-liquid` | 5428 | 31 | 250.5 | 267.2 | — |
| `massage-lab-tile-grid` | 5510 | 63 | 83.5 | 217.1 | — |
| `massage-lab-hex-grid` | 5505 | 14 | 801.5 | 801.5 | — |
| `massage-lab-aurora-bars` | 5591 | 10 | 267.3 | 267.3 | — |
| `massage-lab-bubble` | 5488 | 26 | 300.0 | 434.3 | — |
| `massage-lab-gradient` | 5433 | 68 | 50.1 | 250.5 | — |
| `massage-lab-stars` | 5395 | 90 | 50.1 | 200.5 | — |
| `massage-lab-hole` | 5308 | 22 | 167.0 | 183.7 | — |
