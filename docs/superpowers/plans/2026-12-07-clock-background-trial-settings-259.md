# Clock background trial settings and acquisition

[Issue #259](https://github.com/dsbowersock/atmoshaper/issues/259) builds on the isolated Clock scene from [#258](https://github.com/dsbowersock/atmoshaper/issues/258). The normal web Clock and its signed-in commerce surfaces are the acceptance seams. Use only synthetic session, ownership, credit, purchase, and collection responses.

## Implementation

- Resolve only enabled premium Clock entries with a renderer. Individual unlock and credit confirmation inherit the selected locked entry from the Clock. The individual cart and collection review pass the exact item by ID and retain the reviewed items, price, consent and existing checkout guards.
- Expand and exit the existing modal for the trial. Escape, the End preview button, the playback deadline and native fullscreen exit use the same teardown. Credit and checkout restore the prior review and focus. The individual picker entry returns to the previous Clock.
- Start with the source appearance. Use the existing renderer's Harmony palette where supported. Interstellar and Bubbles expose the Clock's motion speed and intensity controls. Shimmer exposes motion speed and dot spacing. Each offers one sample preset using existing in-range values. Reset restores the source color and control defaults. The existing Clock time display supplies the live digits and preference-derived styling when opened from the Clock's own UI.
- Keep selections, controls, presets and timers local to the mounted trial. The scoped renderer can accept the temporary options while the existing preference editor, account access, credit and purchase paths still require their normal permissions. The trial has no storage and initiates no commerce operation.
- Report loading and failure visibly and bound startup to 15 seconds. The initial 30-second window begins after CSS presentation or a renderer first-frame signal when available. Elsewhere it begins after mount and uses the neutral “Preview open” status. Those renderers still need instrumentation for first-frame confirmation and silent GPU or 2D initialization failure. Installed native Compose and physical-device compatibility require separate acceptance.

## Verification

- Exercise guest entry, read back actual Interstellar renderer styles, apply a sample preset and a manual change, reset and expire. Compare the selected Clock background and persisted settings and preset with the seeded values.
- Exercise a signed-in credit confirmation, exit native fullscreen, and check focus, consent, credits, cart and ownership. Exercise individual and collection checkout previews and submit through the synthetic review with the same cart or collection revision. Check desktop and mobile Chromium.
- Run TypeScript, scoped lint, and the Clock entry-point suite before handing the branch back for integration. Record local Chromium configuration and any unverified behavior in the acceptance receipt.
