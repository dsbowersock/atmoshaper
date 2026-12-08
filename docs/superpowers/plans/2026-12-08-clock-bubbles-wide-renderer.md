# Contingent Clock Bubbles wide-blur renderer

Issue #249 under Clock background performance #247. The earlier physical
compiled Bubbles fixture presented 23.24 frames/s at the end of a demanding
20-minute Note 8 run. The local half-resolution inner Gaussian reduced the
median software draw time from 20.71 to 11.65 ms. The short matched Note 8 runs
were close between the candidate and compiled control, so adoption depends on
the sustained comparison and the matched visual evidence.

## Candidate scope

The shared Bubbles effect accepts the optional `bubblesClockWebGL` prop.
The development performance page exercises that path through
`effect=massage-lab-bubble&variant=gpu-bubbles&settings=custom`.
The existing `variant=candidate` remains available as the unoptimized GPU
control. Use the authored CSS comparison to establish scene fidelity.

The optional renderer runs above 48 px outer blur. It samples the current
five live CSS animation transforms, draws the horizontal inner Gaussian
into a half-resolution destination and completes the vertical pass on the
same grid. The original raw orb texture feeds the goo composite. CSS still
owns the underlying backdrop, vignette, animation timing, colors and geometry.
The GPU shader receives the same resolved colors as the SVG/CSS path.

The authored layer stays visible while the module loads and gives way only
after a successful first draw. The shared lifecycle waits while hidden,
rebuilds on real CSS size changes and stops the frame loop when CSS motion
pauses. The original animation objects remain attached and retain their phase.
An explicit reduced-motion request uses CSS. Context denial, initial draw
failure, context loss and unavailable resize observation leave or restore CSS.

## Acceptance and handoff

- Compare the original and optional paths on the real Clock, including the
  highest supported blur and the accepted landscape and portrait profiles.
  Keep the captured digits, animation identity, phase, palette and durations
  in the receipt. Check visible motion for 20 minutes, and sample both Chrome
  and the active Android layer at the end.
- The two earlier Note 8 right-edge mismatches were greater against its
  legacy CSS surface than against authored desktop CSS. Match the same
  pinned phases in the physical candidate and retain an authored reference.
  Stress palettes already produced larger CSS-to-compiled differences in the
  experiment. Resolve those before applying the opt-in to all wide-blur
  custom settings.
- If the device and visual gates pass, use the existing Clock host path to
  pass `bubblesClockWebGL` for the resolved Bubbles entry. Repeat local
  Chromium, native packaging and exact-source review with that bridge.
  The branch supplies the prop and its fixture while the bridge is pending.
