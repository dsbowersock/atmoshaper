import { backgroundRegistry, type BackgroundId } from "@/components/backgrounds/backgroundRegistry"

const NOTE_8_BROWSER = "Galaxy Note 8 (Android 9, Chrome 119)"
const MOTO_X_BROWSER = "Moto X Pure Edition (Android 7, Chrome 119)"

// Live previews verify samples with WebGL 2 for these effects. The regular
// Clock renders them with WebGL 1, including in the packaged Android app.
const differentPreviewGraphics: ReadonlySet<string> = new Set<BackgroundId>([
  "massage-lab-faulty-terminal",
  "massage-lab-lightning",
  "massage-lab-liquid-ether",
])

type ReviewedBackground = { id: string, label: string }

/** Returns a public observation only for the tested renderer and environment. */
function getObservedLimitation({ id, label }: ReviewedBackground) {
  // These observations apply to the original renderers, which Clock retains
  // as fallbacks for the newer drawing paths.
  if (id === "massage-lab-aurora-bars") {
    return `${label}’s fallback animation repeatedly stalled in short fullscreen web Clock tests on the ${NOTE_8_BROWSER}.`
  }
  if (id === "massage-lab-background-beams" || id === "massage-lab-light-speed") {
    return `${label}’s fallback animation showed gaps in short fullscreen tests of the effect alone on the ${NOTE_8_BROWSER}.`
  }
  if (id === "massage-lab-floating-lines") {
    return `${label} averaged about 10 frames per second at its default settings in fullscreen landscape on the ${MOTO_X_BROWSER}.`
  }
  if (id === "massage-lab-bubble") {
    return `On the ${NOTE_8_BROWSER}, ${label} showed gaps when using CSS for customized settings or as the WebGL fallback. An earlier sustained test of its default CSS settings also fell below the smooth-motion target on the ${MOTO_X_BROWSER}.`
  }
  if (id === "massage-lab-hole") {
    return `${label}’s Canvas fallback showed gaps in fullscreen tests on the ${NOTE_8_BROWSER} and fell below the smooth-motion target in sustained tests on the ${MOTO_X_BROWSER}.`
  }
  return null
}

// Keep the same measured observations visible in the picker after purchase.
const observedBrowserLimitations = backgroundRegistry.flatMap(background => {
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
        <p>The AtmoShaper Android app requires Android 9 or later.</p>
        <p>Below Android 9, open Clock in your browser and check that it loads and the controls respond. The web app targets Chrome 111 and later.</p>
        <p>Basic Clock controls and fullscreen worked on a Moto X Pure Edition with Android 7 and Chrome 119. Other setups below Android 9 still need testing.</p>
        <p>Near the end of 20-minute fullscreen tests, default Bubbles using WebGL in Chrome on the Galaxy Note 8 averaged 59 frames per second. Roaming Sweep with alternate colors in the installed app on the Galaxy S22 Ultra averaged 60 frames per second in WebView.</p>
        <p>Background settings, Battery Saver, and heat can affect performance. When available, try a fullscreen preview on the device you plan to use.</p>
        <ul aria-label="Observed Android browser limitations" className="grid list-disc gap-1 pl-4">
          {observedBrowserLimitations.map(({ id, text }) => <li key={id}>{text}</li>)}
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
  continuation: string
}) {
  const limitations = backgrounds.flatMap((background) => {
    const text = getObservedLimitation(background)
    return text ? [{ id: background.id, text }] : []
  })
  const webGl2PreviewLabels = canTry
    ? backgrounds.filter(({ id }) => differentPreviewGraphics.has(id)).map(({ label }) => label)
    : []
  if (limitations.length === 0 && !canTry) return null

  return (
    <div className="grid gap-2 text-sm">
      {limitations.length > 0 && (
        <section aria-label="Observed Android browser limitations" className="grid gap-1 rounded-md border border-border p-3">
          <p className="font-medium">Observed Android browser limitations</p>
          {limitations.map(({ id, text }) => <p key={id}>{text}</p>)}
          <p>{continuation}</p>
        </section>
      )}
      {canTry && (
        <p className="text-xs text-muted-foreground">Sustained motion varies by background, settings, and device. When available, try a fullscreen preview on the device you plan to use.</p>
      )}
      {webGl2PreviewLabels.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {webGl2PreviewLabels.length === 1
            ? `The live preview for ${webGl2PreviewLabels[0]} requires WebGL 2.`
            : `Live previews for ${webGl2PreviewLabels.join(", ")} require WebGL 2.`}{" "}
          The regular Clock uses WebGL 1 for {webGl2PreviewLabels.length === 1 ? "this effect" : "these effects"}.
        </p>
      )}
    </div>
  )
}
