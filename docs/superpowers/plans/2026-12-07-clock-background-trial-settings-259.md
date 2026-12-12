# Clock background trial settings and acquisition

[Issue #259](https://github.com/dsbowersock/atmoshaper/issues/259) builds on the isolated Clock scene from [#258](https://github.com/dsbowersock/atmoshaper/issues/258). The normal web Clock and its signed-in commerce surfaces are the acceptance seams. Use only synthetic session, ownership, credit, purchase, and collection responses.

## Implementation

- Resolve enabled premium Clock entries with a renderer that can confirm presentation. Individual unlock and credit confirmation inherit the selected locked entry from the Clock. The individual cart and collection review pass the exact item by ID and retain the reviewed items, price, consent and existing checkout guards.
- Expand and exit the existing modal for the trial. Escape, the End preview button, the playback deadline and native fullscreen exit use the same teardown. Credit and checkout restore the prior review and focus. The individual picker entry returns to the previous Clock.
- Start with the source appearance. Use the existing renderer's Harmony palette where supported. Interstellar and Bubbles expose the Clock's motion speed and intensity controls. Shimmer exposes motion speed and dot spacing. Each offers one sample preset using existing in-range values. Reset restores the source color and control defaults. The existing Clock time display supplies the live digits and preference-derived styling when opened from the Clock's own UI.
- Keep selections, controls, presets and timers local to the mounted trial. The scoped renderer can accept the temporary options while the existing preference editor, account access, credit and purchase paths still require their normal permissions. The trial has no storage and initiates no commerce operation.
- Report loading and failure visibly and bound startup to 15 seconds. The initial 30-second window begins after CSS presentation, a renderer first-frame signal, or its reduced-motion still. An effect without a presentation signal keeps its existing purchase and access paths. Extending live trial eligibility requires verifying the first complete frame and the silent GPU or 2D initialization failure paths. Installed native Compose and physical-device compatibility require separate acceptance.

## Verification

- Exercise guest entry, read back actual Interstellar renderer styles, apply a sample preset and a manual change, reset and expire. Compare the selected Clock background and persisted settings and preset with the seeded values.
- Exercise a signed-in credit confirmation, exit native fullscreen, and check focus, consent, credits, cart and ownership. Exercise individual and collection checkout previews and submit through the synthetic review with the same cart or collection revision. Check desktop and mobile Chromium.
- Run TypeScript, scoped lint, and the Clock entry-point suite before handing the branch back for integration. Record local Chromium configuration and any unverified behavior in the acceptance receipt.

### Local acceptance

Source `3f0a3258` passed all eight synthetic desktop and mobile Chromium cases. The four journeys were guest control changes and expiry, signed-in credit preview and native fullscreen exit, individual checkout with a synthetic verified receipt, and collection checkout with the reviewed revision intact. The local launcher applied Chromium's loopback access override for the routed fixtures. The reconciled Clock entry-point suite passed all 243 cases. No provider or physical device was part of this run.

### Checkout and Pale Blue Dot corrections

Clock checkout reached through the shared cart now uses the existing Clock’s live digits and appearance. Opening the fullscreen trial suspends the covered Clock renderer. Leaving the trial restores the renderer and checkout focus. The shared cart offers the live Clock trial only while a Clock owns the display.

Pale Blue Dot starts the trial window after the first frame with the Earth and bump textures in its default view. The Graphic view’s readiness check uses its mask-derived dots. If the default assets fail to load, the trial shows its unavailable fallback after the existing 15-second startup limit.

Combined source `d0152457` passed 18 synthetic desktop and mobile Chromium cases, including the shared cart reopened after sign-in, delayed and failed Globe textures, individual checkout, credit, and collection review. The Globe fixtures exercised the default view. The 80 focused Node checks, all 50 Secondary Clock checks, TypeScript, and scoped lint also passed. The local Chromium launcher used the loopback access override for routed fixtures.


### Trial renderer inventory

The draft offers timed fullscreen trials for 26 of 81 enabled premium Clock backgrounds. The remaining 55 retain the usual purchase, credit, membership, and owned-renderer paths. Coverage for those backgrounds remains an open acceptance requirement. The unpublished combined candidate offers 78 of 81 and has separate playback, restoration, and startup-failure receipts. Electric Storm, Scanline, and Fluid Infusion stay gated because the tested readiness probes introduced material rendering stalls. The candidate still needs physical and shipping review beyond the verified samples.

- CSS and DOM paint: Skybreak, DNA, Hypercube, Mantra Drift, Interstellar, Color Drift, Roaming Sweep, Firework Dust, Signal Comets, Star Lattice, Falling Sky, Wish, Spotlight, Lamp Glow, Equalizer, Bubbles, Colorfield Drift, and Drifting Starfield.
- Renderer first frame: Starlight, Ripple Grid, Dot Field, Pegboard, Geometric Current, Shimmer, Pale Blue Dot, and Descent. Pale Blue Dot also waits for the selected view's required textures.

Trials use the shared numeric and color controls. The color editor stays inside the active fullscreen dialog so keyboard focus and pointer interaction remain available.
