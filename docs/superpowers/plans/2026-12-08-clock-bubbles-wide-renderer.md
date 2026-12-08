# Contingent Clock Bubbles default renderer

Issue #249 under Clock background performance #247. The isolated wide-blur
experiment reduced median software draw time from 20.71 to 11.65 ms.
The earlier compiled control presented 23.24 frames/s at the end of a
demanding 20-minute Note 8 run. The wide experiment remains a development
comparison while custom-profile fidelity is unresolved.

## Optional default path

The shared Bubbles effect accepts the optional `bubblesClockWebGL` prop.
It can mount WebGL only for Source mode with the canonical five colors,
speed 1, intensity 1, size 1, blur 40 px and blend strength 18. Existing
customizations and presets continue to select the authored CSS. The
candidate evaluates the resolved options, so old saves that resolve to
the authored defaults follow the same decision as a new selection.

The renderer reads the existing five CSS animation transforms. The CSS
still owns the backdrop, vignette, geometry and animation timing. The
authored layer stays visible until a successful first draw. The shared
lifecycle waits while hidden, rebuilds on CSS size changes and stops drawing
when motion pauses. Resize, fallback and customization preserve the original
animation objects. Context denial, initial draw failure, context loss,
unavailable resize observation or an explicit reduced-motion request leave
or restore CSS. A committed customization restores the original layer before
the next paint.

The development performance page exercises the optional path through
`effect=massage-lab-bubble&variant=gpu-bubbles&settings=default`. The
`candidate` variant retains the compiled control and `wide-gaussian`
selects the separately measured inner Gaussian experiment.

## Visual limits

Seven matched authored-default phases each at DPR 3.5 measured mean absolute
RGB channel differences of 0.187–0.336 out of 255 in 796 × 384 landscape and
0.242–0.492 in 390 × 844 portrait. Both maxima were 6/255. All five CSS
animation times, durations and orbital bounds matched throughout.

With a demanding 80 px blur, 1.8× size and speed and the source palette,
the wide diagnostic remained inside the compiled control’s visual envelope.
A separate high-contrast 80 px, minimum-size custom case differed by up to
23/255 at the Note 8 landscape viewport, concentrated on the left where
colored orbs intersect. The control and wide experiment agreed within 2/255.
Both raw-only and outer-blur-only follow-ups reduced the discrepancy to
under 0.28/255 mean, tracing it to the inner goo composite. High-contrast
custom settings remain on the authored filter pending parity.

## Acceptance and handoff

- The guarded physical runner needs a settled, paired CSS → compiled → CSS
  comparison on the ordinary Clock using the exact authored defaults,
  direct digit checks and matched phase captures. A passing short sample
  permits an extended fullscreen run with both Chrome and active Android
  presentation samples.
- Verify portrait and landscape on the relevant devices. Check unchanged
  digit legibility, actual motion speed, responsiveness and return to CSS
  on custom settings. Record packaged WebView behavior separately.
- After the physical and visual gates pass, the normal Clock host can pass
  `bubblesClockWebGL` for the resolved Bubbles entry. This candidate supplies
  the optional prop and fixture. The switch requires exact-source review
  and packaging verification with that bridge.
