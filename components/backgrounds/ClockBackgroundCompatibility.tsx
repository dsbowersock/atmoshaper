import { backgroundRegistry, type BackgroundId } from "@/components/backgrounds/backgroundRegistry"

const NOTE_8_BROWSER = "Galaxy Note 8 (Android 9, Chrome 119)"
const NOTE_8_INSTALLED = "Galaxy Note 8 (Android 9, WebView 119)"
const MOTO_X_BROWSER = "Moto X Pure Edition (Android 7, Chrome 119)"
const S22_ULTRA_INSTALLED = "Galaxy S22 Ultra (Android 16, installed Clock)"

const webGl2PreviewFallbacks: ReadonlySet<string> = new Set<BackgroundId>([
  "massage-lab-faulty-terminal",
  "massage-lab-lightning",
  "massage-lab-liquid-ether",
])

type ReviewedBackground = { id: string, label: string }

/** Returns a public observation only for the tested renderer and environment. */
function getObservedLimitation({ id, label }: ReviewedBackground) {
  // Match each observation to the measured renderer, host, and settings.
  if (id === "massage-lab-aurora-bars") {
    return `${label}’s fallback animation repeatedly stalled in short fullscreen web Clock tests on the ${NOTE_8_BROWSER}.`
  }
  if (id === "massage-lab-background-beams" || id === "massage-lab-light-speed") {
    return `${label}’s fallback animation showed gaps in short fullscreen tests of the effect alone on the ${NOTE_8_BROWSER}.`
  }
  if (id === "massage-lab-floating-lines") {
    return `${label} averaged about 10 compositor presentations per second at its default settings with the original renderer in fullscreen landscape on the ${MOTO_X_BROWSER}. The updated renderer averaged about 60 compositor presentations per second near the end of separate 20-minute fullscreen portrait and landscape tests at default settings.`
  }
  if (id === "massage-lab-bubble") {
    return `On the ${NOTE_8_BROWSER}, ${label} showed gaps when using CSS for customized settings or as the WebGL fallback. An earlier sustained test of its default CSS settings also fell below the smooth-motion target on the ${MOTO_X_BROWSER}. With WebGL at default settings on that Moto X, the power and temperature safeguard stopped an earlier fullscreen landscape test before fifteen minutes. In a separate 20-minute fullscreen landscape test using default WebGL settings, a fan, and a powered USB hub, ${label} averaged about 54 compositor presentations per second in the ending sample.`
  }
  if (id === "massage-lab-sparkles") {
    return `With the original stock renderer and Motion On, ${label} averaged 29.5 background updates per second in a fullscreen landscape test of the installed Clock on the ${NOTE_8_INSTALLED}. The updated renderer averaged about 45 compositor presentations per second in the ending sample of a 20-minute fullscreen landscape test. That test used the stock Fireflies settings, Motion On and the stock Clock appearance with 12-hour digital digits and seconds hidden, at an 846 × 412 CSS-pixel viewport at DPR 3.5. The dots looked smooth and the time stayed readable. In the installed Clock on the ${S22_ULTRA_INSTALLED} with WebView 158.0.8127.92, the updated stock renderer averaged about 59 compositor presentations per second at all five checkpoints in a 20-minute fullscreen landscape test at 60 Hz, at an 823 × 384 CSS-pixel viewport at DPR 3.75. Motion On ran at the intended speed and the time remained readable.`
  }
  if (id === "massage-lab-vortex") {
    return `With the saved bright pink backdrop (#F083B7) and Motion On, ${label} appeared as an unchanging white field in an earlier fullscreen landscape test in the installed Clock on the ${NOTE_8_INSTALLED}. The updated renderer drew about 35 distinct background frames per second in the ending sample of a 20-minute test at those settings. The test used Home Clock with WebView 119.0.6045.67, stock effect controls and an 846 × 412 CSS-pixel viewport at DPR 3.5. The moving artwork retained the saved pink backdrop and the digits remained readable.`
  }
  if (id === "massage-lab-twisted-cubes") {
    return `${label} showed uneven motion at default settings in a 20-minute fullscreen landscape test on the ${MOTO_X_BROWSER}, averaging about 23–25 displayed frames per second.`
  }
  if (id === "massage-lab-prismatic-burst") {
    return `${label} averaged about 3 compositor presentations per second at default settings in short fullscreen landscape web Clock tests on the ${MOTO_X_BROWSER}. In the installed Clock on the ${NOTE_8_INSTALLED} with WebView 119.0.6045.67, the updated renderer drew about 31 distinct background updates per second at five checkpoints during a 20-minute fullscreen landscape test at stock background settings with Motion On. The test used the stock Clock readout appearance, including its default glow, 12-hour digital digits and seconds hidden, at an 846 × 412 CSS-pixel viewport at DPR 3.5. The rays moved smoothly between minute changes, with a slight hitch when the digits changed. With the same stock appearance and 12-hour digital digits with seconds shown, the updated renderer drew about 31 distinct background updates per second at six checkpoints through 20 minutes. The rays looked smooth and the digits stayed readable across two observed minute changes. The same stock Clock appearance with 24-hour digital time and seconds hidden held at least 30 distinct background updates and 30 compositor presentations in every sampled rolling second at six checkpoints through 20 minutes and across two actual minute changes. In the Previous Tools Clock on the ${S22_ULTRA_INSTALLED} with WebView 158.0.8127.92, the updated renderer averaged about 31 distinct background frames per second after 20 minutes in fullscreen landscape with 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette. The Clock used Lighten blending and a 796 × 384 CSS-pixel viewport at DPR 3.75. At those same settings, the earlier renderer averaged about 28 presentations per second near the end of a separate run. Two earlier short fullscreen landscape samples with the original renderer in Previous Tools Clock on the ${NOTE_8_INSTALLED} averaged about 6 compositor presentations per second for the demanding 64-ray preset. With the dispersed Screen renderer, 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette, the Note 8 averaged about 57 compositor presentations and 60 distinct background updates per second in the ending sample of a 20-minute test. That Previous Tools test used WebView 119.0.6045.67, Motion On, default 12-hour digital digits with seconds hidden, and an 846 × 412 CSS-pixel fullscreen landscape viewport at DPR 3.5.`
  }
  if (id === "massage-lab-galaxy") {
    return `${label} averaged about 6 compositor presentations per second at default settings with the original renderer in short fullscreen landscape web Clock tests on the ${MOTO_X_BROWSER}. With the updated renderer, default settings, a fan and a powered USB hub, ${label} drew about 33 distinct background updates per second near the end of a 20-minute fullscreen landscape test on that Moto X. In a separate short fullscreen landscape test on the ${NOTE_8_INSTALLED}, the original renderer averaged about 12 frames per second with default settings and Motion On. With WebView 119.0.6045.67 and an 846 × 412 Clock viewport, the updated renderer drew 33 distinct background frames per second near the end of a 20-minute fullscreen landscape test with the same settings. On the ${S22_ULTRA_INSTALLED} with WebView 158.0.8127.92, the updated renderer averaged 52 compositor presentations per second near the end of a 20-minute fullscreen landscape test at an 823 × 384 Clock viewport with default settings and Motion On. The original renderer averaged about 29 compositor presentations per second and moved unevenly in the same profile. The installed Clock can return to the original renderer if graphics rendering is interrupted again after recovery.`
  }
  if (id === "massage-lab-aerial-rays") {
    return `${label} averaged about 25 compositor presentations per second with its original renderer near the end of a 20-minute fullscreen landscape test in the installed Clock on the ${NOTE_8_INSTALLED}. The updated renderer averaged 43 compositor presentations per second near the end of a separate 20-minute fullscreen landscape test with Motion On, the default ray controls, a purple backdrop (#27113E), and light blue rays (#79E5FA). That test ran with WebView 119.0.6045.67 at an 846 × 412 CSS-pixel viewport at DPR 3.5.`
  }
  if (id === "massage-lab-hex-grid") {
    return `${label}’s updated renderer averaged about 58 compositor presentations per second near the end of separate 20-minute fullscreen landscape tests on the ${NOTE_8_BROWSER}. One test used default settings and the other used 18 px hexes, 1 px joints, and 60% active hexes. Both used the original colors and Motion On. In earlier short tests, the original renderer averaged about 19 and 4 frames per second at those settings.`
  }
  if (id === "massage-lab-dna") {
    return `${label} showed uneven motion with its original renderer at default settings in short fullscreen landscape tests on the ${NOTE_8_BROWSER}. With Chrome 119.0.6045.67 and an 846 × 412 Clock viewport, the updated renderer averaged about 57 presentations per second in a separate opening test and about 59 at the end of a 20-minute fullscreen landscape test. Both used the default settings with Motion On. In a separate 20-minute fullscreen landscape test on the ${MOTO_X_BROWSER}, the updated renderer at default settings averaged about 60 compositor presentations per second in the ending sample. The phone used USB power and a fan. The opening showed uneven pacing and long gaps between frames.`
  }
  if (id === "massage-lab-3d-globe") {
    return `${label} showed a dark globe at default settings in repeated fullscreen landscape web Clock tests on the ${MOTO_X_BROWSER}. The time remained readable in those tests. Chrome closed during a later fullscreen test while the animation was paused.`
  }
  if (id === "massage-lab-faulty-terminal") {
    return `With ${label} at default settings, the screen appeared black, including the time, in repeated fullscreen landscape web Clock tests on the ${MOTO_X_BROWSER}. Chrome also closed during a later fullscreen test. The cause is still unknown.`
  }
  if (id === "massage-lab-pixel-blast") {
    return `${label} showed no visible motion at default settings in repeated fullscreen landscape web Clock tests on the ${MOTO_X_BROWSER}. The time remained readable in those tests. Chrome closed during later fullscreen tests before sustained motion could be verified.`
  }
  if (id === "massage-lab-photon-beam") {
    return `${label} showed long pauses with alternate colors in fullscreen landscape on the ${NOTE_8_INSTALLED} in the installed Clock. With the pink and light blue preset, the updated animation drew 33 distinct background frames per second near the end of a 20-minute test with Motion On, default effect controls and the digital readout in an 846 × 412 fullscreen landscape Clock viewport. On the ${S22_ULTRA_INSTALLED} with WebView 158.0.8127.92, Previous Tools uses 12 lines, eight signals, bloom strength 1 and radius 0.35 with the Source palette when the other controls match the stock settings and the Clock runs fullscreen landscape at 60 Hz in the measured 796 × 384 CSS-pixel viewport at DPR 3.75. That setup averaged about 31 compositor presentations per second at all five checkpoints in a 20-minute fullscreen test. The limits apply when all four saved controls are at or above the listed values. If any is lower, the renderer uses the saved values for all four controls. Saved settings remain available on other setups.`
  }
  if (id === "massage-lab-background-lines") {
    return `${label} moved unevenly with long gaps at default settings with the original renderer on the ${MOTO_X_BROWSER}. The updated WebGL path averaged 50 compositor presentations per second near the end of a 20-minute ordinary Clock test in fullscreen landscape at default settings. Chrome closed when opening the default live fullscreen preview on that Moto X. On the ${S22_ULTRA_INSTALLED}, the original renderer averaged 23 compositor presentations per second near the end of a 20-minute fullscreen portrait test with alternate colors. The updated renderer averaged 57 compositor presentations per second in the same installed profile. With the default colors, the original installed renderer averaged 23 compositor presentations per second near the end of a separate 20-minute fullscreen portrait test, and the updated renderer averaged 56 compositor presentations per second.`
  }
  if (id === "massage-lab-hole") {
    return `${label}’s Canvas fallback showed gaps in earlier fullscreen tests on the ${NOTE_8_BROWSER} and fell below the smooth-motion target in earlier sustained tests on the ${MOTO_X_BROWSER}. The updated fallback averaged 60 compositor presentations per second on the Note 8 and 41 on the Moto X near the end of separate 20-minute fullscreen landscape tests on Chrome 119 with WebGL disabled, the original colors, 96 lines, and 96 discs. In the installed Clock on the ${NOTE_8_INSTALLED}, the updated WebGL renderer averaged 51–52 compositor presentations per second near the end of 20-minute fullscreen landscape tests with the default colors or the saved pink and light blue pair. The original installed Canvas renderer averaged 20–24 compositor presentations per second in two-minute landscape tests with those settings. After WebGL context loss, the updated installed Canvas fallback averaged 35–36 compositor presentations per second near the end of separate 20-minute fullscreen landscape tests with those same two palettes.`
  }
  return null
}

// Keep the same measured observations visible in the picker after purchase.
const observedAndroidLimitations = backgroundRegistry.flatMap(background => {
  const text = getObservedLimitation(background)
  return text ? [{ id: background.id, text }] : []
})

/** Explains the installation floor and how to check an unverified browser setup. */
export function ClockAndroidCompatibilityGuide() {
  return (
    <details className="mx-3 text-xs">
      <summary className="cursor-pointer py-1 font-medium">Android compatibility</summary>
      <div
        role="region"
        aria-label="Android compatibility details"
        tabIndex={0}
        className="grid max-h-[30dvh] gap-1 overflow-y-auto pb-2 text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      >
        <dl className="grid gap-2">
          <div>
            <dt className="font-medium">Android 9 and later</dt>
            <dd>The AtmoShaper Android app requires Android 9 or later.</dd>
          </div>
          <div>
            <dt className="font-medium">Android 9 browser tests</dt>
            <dd>On a Galaxy Note 8 with Chrome 119, default Bubbles using WebGL averaged 59 compositor presentations per second near the end of a 20-minute fullscreen landscape test.</dd>
            <dd>Descent’s updated Canvas fallback averaged 60 compositor presentations per second near the end of a 20-minute fullscreen landscape test in Chrome on the Galaxy Note 8 with the original colors, 96 lines, 96 discs, and WebGL disabled for the test.</dd>
          </div>
          <div>
            <dt className="font-medium">Android 16 app tests</dt>
            <dd>On a Galaxy S22 Ultra, Roaming Sweep with alternate colors measured 60 compositor presentations per second in its ending sample. In the same installed Clock, Bubbles with alternate colors measured 58 in the ending sample of a separate 20-minute test.</dd>
          </div>
          <div>
            <dt className="font-medium">Below Android 9</dt>
            <dd>Open Clock in your browser and check that it loads and the controls respond. The web app targets Chrome 111 and later.</dd>
            <dd>Basic Clock controls and fullscreen worked on a Moto X Pure Edition with Android 7 and Chrome 119. Some backgrounds have limits on that tested browser. See the observations below. Other setups below Android 9 still need testing.</dd>
            <dd>The updated Arc Currant renderer averaged about 60 compositor presentations per second near the end of separate 20-minute fullscreen portrait and landscape tests at default settings on that Moto X.</dd>
            <dd>Descent’s updated Canvas fallback averaged 41 compositor presentations per second near the end of a 20-minute fullscreen landscape test in Chrome on that Moto X with the original colors, 96 lines, 96 discs, and WebGL disabled for the test.</dd>
          </div>
        </dl>
        <p>Background settings, Battery Saver, and heat can affect performance. For other devices, Android versions, or settings, try a fullscreen preview in your browser when available. The installed Clock can behave differently.</p>
        <ul aria-label="Observed Android limitations" className="grid list-disc gap-1 pl-4">
          {observedAndroidLimitations.map(({ id, text }) => <li key={id}>{text}</li>)}
        </ul>
      </div>
    </details>
  )
}

/** Discloses observations about the items under review without changing access or consent. */
export function ClockBackgroundPurchaseNotice({
  backgrounds,
  canTry,
  continuation,
}: {
  backgrounds: readonly ReviewedBackground[]
  canTry: boolean
  continuation?: string
}) {
  const limitations = backgrounds.flatMap((background) => {
    const text = getObservedLimitation(background)
    return text ? [{ id: background.id, text }] : []
  })
  const fallbackLabels = canTry
    ? backgrounds.filter(({ id }) => webGl2PreviewFallbacks.has(id)).map(({ label }) => label)
    : []
  if (limitations.length === 0 && !canTry) return null

  return (
    <div className="grid gap-2 text-sm">
      {limitations.length > 0 && (
        <section aria-label="Observed Android limitations" className="grid gap-1 rounded-md border border-border p-3">
          <p className="font-medium">Observed Android limitations</p>
          {limitations.map(({ id, text }) => <p key={id}>{text}</p>)}
          {continuation ? <p>{continuation}</p> : null}
        </section>
      )}
      {canTry && (
        <p className="text-xs text-muted-foreground">Sustained motion varies by background, settings, and device. When available, try a fullscreen preview in your browser on the device you plan to use. The installed Clock can behave differently.</p>
      )}
      {fallbackLabels.length > 0 && (
        <p className="text-xs text-muted-foreground">
          If bitmap verification is unavailable, WebGL 2 is required to preview {fallbackLabels.join(", ")}.
        </p>
      )}
    </div>
  )
}
