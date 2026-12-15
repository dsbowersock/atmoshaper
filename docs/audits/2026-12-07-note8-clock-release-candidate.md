# Note 8 release-candidate Clock replay

This replay used source `d0152457` in the development subscriber Clock on the Galaxy Note 8 with Android 9 and Chrome 119. The harness reloaded the Clock between entries and verified the selected renderer before entering settled landscape fullscreen at 846 × 412 CSS pixels and device pixel ratio 3.5. Every entry used its default settings. Battery temperature read 31.1 °C before and 32.9 °C after the run, with USB power connected. The release-facing renderer choices were active. This was separate from the development Equalizer, Roaming Sweep, and Starlight comparisons.

Startup includes development navigation and renderer mount or its available readiness signal. The short callback sample measures scheduling after fullscreen settles. Callback gaps do not substitute for physical compositor presentation or show that motion looks smooth. Static entries serve as scheduling controls.

84 of 84 entries supplied callback samples and 84 reached matched fullscreen. The context observer attached before document execution in 84 cases and 0 context events were reported. 0 cases reported run errors. 71 had a 95th-percentile callback gap over 40 ms. The temporary tab, fixture settings, and mapping were removed. The original Clock was restored to its previous foreground and fullscreen state.

| Stable ID | Startup (ms) | Callback gaps | p95 (ms) | Longest (ms) | Context events |
| --- | ---: | ---: | ---: | ---: | ---: |
| `massage-lab-moving-gradient` | 6778 | 62 | 200.3 | 233.8 | 0 |
| `static-gradient` | 6306 | 92 | 16.7 | 267.2 | 0 |
| `solid-color` | 5274 | 98 | 16.7 | 250.6 | 0 |
| `massage-lab-retro-grid` | 5329 | 78 | 66.8 | 217.1 | 0 |
| `massage-lab-aerial-rays` | 5450 | 45 | 183.7 | 250.6 | 0 |
| `massage-lab-dna` | 5709 | 2 | 1002.1 | 1002.1 | 0 |
| `massage-lab-twisted-cubes` | 5520 | 2 | 1001.9 | 1001.9 | 0 |
| `massage-lab-wave-current` | 5704 | 74 | 150.3 | 217.1 | 0 |
| `massage-lab-electric-mist` | 5357 | 81 | 66.8 | 250.4 | 0 |
| `massage-lab-astral-flow` | 5561 | 82 | 33.4 | 217.2 | 0 |
| `massage-lab-deep-space-nebula` | 6223 | 78 | 150.3 | 217.1 | 0 |
| `massage-lab-grid-bloom` | 5664 | 87 | 33.4 | 250.5 | 0 |
| `massage-lab-chrome-flow` | 5564 | 73 | 167.1 | 217.1 | 0 |
| `massage-lab-light-speed` | 5571 | 11 | 283.9 | 283.9 | 0 |
| `massage-lab-ferrofluid` | 5446 | 51 | 200.4 | 233.7 | 0 |
| `massage-lab-lightfall` | 5428 | 59 | 167.0 | 217.1 | 0 |
| `massage-lab-liquid-ether` | 5493 | 60 | 100.2 | 233.8 | 0 |
| `massage-lab-prism` | 5398 | 27 | 200.4 | 216.9 | 0 |
| `massage-lab-dark-veil` | 5503 | 78 | 183.7 | 217.2 | 0 |
| `massage-lab-light-pillar` | 5943 | 93 | 33.4 | 233.8 | 0 |
| `massage-lab-silk` | 5685 | 81 | 66.8 | 217.1 | 0 |
| `massage-lab-floating-lines` | 5271 | 40 | 183.7 | 200.4 | 0 |
| `massage-lab-side-rays` | 6003 | 77 | 150.3 | 250.5 | 0 |
| `massage-lab-light-rays` | 5287 | 77 | 150.3 | 217.1 | 0 |
| `massage-lab-pixel-blast` | 5417 | 81 | 50.1 | 200.4 | 0 |
| `massage-lab-color-bends` | 5401 | 78 | 50.5 | 200.9 | 0 |
| `massage-lab-evil-eye` | 5569 | 83 | 50.1 | 217.1 | 0 |
| `massage-lab-line-waves` | 5571 | 86 | 33.4 | 233.8 | 0 |
| `massage-lab-radar` | 5619 | 75 | 150.3 | 283.9 | 0 |
| `massage-lab-soft-aurora` | 5637 | 48 | 166.5 | 200.4 | 0 |
| `massage-lab-plasma` | 6254 | 30 | 200.4 | 217.0 | 0 |
| `massage-lab-plasma-wave` | 5764 | 83 | 33.4 | 233.8 | 0 |
| `massage-lab-particles` | 5500 | 63 | 133.6 | 283.9 | 0 |
| `massage-lab-gradient-blinds` | 5648 | 90 | 33.4 | 217.1 | 0 |
| `massage-lab-grainient` | 5676 | 70 | 66.8 | 233.8 | 0 |
| `massage-lab-grid-scan` | 5443 | 70 | 167.0 | 217.1 | 0 |
| `massage-lab-synthesis` | 5528 | 81 | 66.8 | 200.4 | 0 |
| `massage-lab-beams` | 5465 | 84 | 66.8 | 234.6 | 0 |
| `massage-lab-pixel-snow` | 5367 | 74 | 183.7 | 217.0 | 0 |
| `massage-lab-lightning` | 5478 | 71 | 167.0 | 217.1 | 0 |
| `massage-lab-prismatic-burst` | 5366 | 12 | 317.2 | 317.2 | 0 |
| `massage-lab-galaxy` | 5630 | 21 | 217.1 | 250.5 | 0 |
| `massage-lab-dither` | 5770 | 75 | 167.0 | 217.1 | 0 |
| `massage-lab-faulty-terminal` | 5375 | 35 | 217.0 | 250.5 | 0 |
| `massage-lab-ripple-grid` | 5490 | 84 | 33.4 | 217.1 | 0 |
| `massage-lab-dot-field` | 5625 | 78 | 167.0 | 233.8 | 0 |
| `massage-lab-dot-grid` | 5521 | 74 | 200.4 | 217.1 | 0 |
| `massage-lab-threads` | 5361 | 27 | 183.7 | 200.4 | 0 |
| `massage-lab-iridescence` | 6332 | 80 | 50.1 | 200.4 | 0 |
| `massage-lab-waves` | 5712 | 74 | 150.3 | 267.2 | 0 |
| `massage-lab-grid-distortion` | 5386 | 73 | 167.0 | 233.8 | 0 |
| `massage-lab-orb` | 5438 | 73 | 167.0 | 217.1 | 0 |
| `massage-lab-letter-glitch` | 5594 | 44 | 217.1 | 250.5 | 0 |
| `massage-lab-grid-motion` | 6251 | 65 | 200.4 | 250.5 | 0 |
| `massage-lab-shape-grid` | 5370 | 81 | 33.4 | 250.5 | 0 |
| `massage-lab-liquid-chrome` | 5671 | 39 | 200.4 | 217.1 | 0 |
| `massage-lab-balatro` | 6341 | 90 | 33.4 | 200.8 | 0 |
| `massage-lab-novatrix` | 5519 | 70 | 150.3 | 233.8 | 0 |
| `massage-lab-matrix-rain` | 5505 | 92 | 33.4 | 217.2 | 0 |
| `massage-lab-photon-beam` | 5560 | 27 | 150.3 | 233.7 | 0 |
| `massage-lab-aurora` | 5465 | 37 | 183.2 | 183.8 | 0 |
| `massage-lab-dotted-glow` | 5421 | 25 | 233.8 | 249.9 | 0 |
| `massage-lab-sparkles` | 5502 | 59 | 217.1 | 267.1 | 0 |
| `massage-lab-gradient-animation` | 5514 | 15 | 1002.2 | 1002.2 | 0 |
| `massage-lab-background-beams` | 5564 | 2 | 667.4 | 667.4 | 0 |
| `massage-lab-collision-beams` | 5588 | 2 | 1001.9 | 1001.9 | 0 |
| `massage-lab-background-lines` | 6239 | 21 | 217.1 | 250.5 | 0 |
| `massage-lab-glowing-stars` | 5527 | 26 | 317.3 | 334.0 | 0 |
| `massage-lab-meteors` | 5702 | 18 | 1002.1 | 1002.1 | 0 |
| `massage-lab-shooting-stars` | 5514 | 46 | 233.8 | 267.3 | 0 |
| `massage-lab-reveal-dots` | 5398 | 27 | 250.5 | 250.5 | 0 |
| `massage-lab-3d-globe` | 5406 | 89 | 33.4 | 217.1 | 0 |
| `massage-lab-spotlight` | 5651 | 2 | 1002.3 | 1002.3 | 0 |
| `massage-lab-lamp-effect` | 5506 | 51 | 200.4 | 267.2 | 0 |
| `massage-lab-wavy-background` | 5505 | 75 | 150.3 | 217.1 | 0 |
| `massage-lab-vortex` | 5508 | 37 | 217.1 | 217.1 | 0 |
| `massage-lab-pixel-liquid` | 5460 | 31 | 267.1 | 267.2 | 0 |
| `massage-lab-tile-grid` | 5556 | 64 | 100.2 | 217.1 | 0 |
| `massage-lab-hex-grid` | 5570 | 25 | 235.6 | 250.5 | 0 |
| `massage-lab-aurora-bars` | 5971 | 12 | 267.3 | 267.3 | 0 |
| `massage-lab-bubble` | 5583 | 28 | 250.5 | 300.5 | 0 |
| `massage-lab-gradient` | 5533 | 72 | 167.0 | 233.8 | 0 |
| `massage-lab-stars` | 5524 | 2 | 1002.0 | 1002.0 | 0 |
| `massage-lab-hole` | 5552 | 23 | 150.3 | 167.0 | 0 |
