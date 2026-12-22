# Package patches

## `metal-fx` 1.0.4

The installed 1.0.4 distribution can serialize negative SVG mask dimensions
when an attention-ring renderer collapses below twice its inset. The local
patch clamps those inner mask dimensions to zero in both the CommonJS and ESM
bundles so transient zero-size layout cannot create invalid SVG geometry.

The equivalent fix is not present in the installed upstream distribution.
Remove this patch only after upgrading to an upstream release that clamps both
bundles and after the collapsed-ring browser regression passes without the
patch.

## Generative.fm priority pieces 5.2.0

These patches preserve the pinned live scores in both ESM and CommonJS. They
address defects recorded in the original station performance audit.

- Pinwheels copies the octave pool before the two-successor branch pops values.
  Repeated successors previously exhausted the module-level array and generated
  notes without octaves.
- Above the Rain uses the existing pitched prerender utility for the seven
  authored chorus keys. The compatible source media omits F5 and A5, so the
  original direct buffer lookup failed when the middle layer selected them.
- Animalia Chordata prepares the only ordinal selected by the existing
  `Math.round(rng() * 0.5)` expression for `[0, 1)` RNG values. Every source
  recording remains in the media manifest and verified packs. The short
  underwater substitution needs the existing 30-second Reverb response beyond
  the three-second playback offset and a positive recurrence. Recordings at
  or below that offset are placed at three seconds before the unchanged effect,
  then rendered to 12.3 seconds. Longer short recordings retain their timing
  and are rendered to 9.3 seconds; source buffers of at least nine seconds
  retain their original duration. Both short variants preserve the measured
  audible decay without adding gain. The old baseline
  yielded silence; this correction requires its own listening qualification.

Remove a patch only after confirming the replacement package corrects the defect
and passing `npm run music:performance:priority-regression` on both distributions.
