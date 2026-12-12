import styles from "@/components/backgrounds/BackgroundHost.module.css"

const WIDTH = 846
const HEIGHT = 412
const DPR = 3.5
const RAY_COUNT = 7
const MAX_TEXTURE_PIXELS = 4_000_000

function matchesMeasuredLayout(root: HTMLElement) {
  const bounds = root.getBoundingClientRect()
  return window.devicePixelRatio === DPR
    && Math.abs(bounds.width - WIDTH) < 0.5
    && Math.abs(bounds.height - HEIGHT) < 0.5
}

function rasterizeRay(ray: HTMLElement, rgb: string) {
  const rayStyle = getComputedStyle(ray)
  const width = Math.round(parseFloat(rayStyle.width) * DPR)
  const height = Math.round(parseFloat(rayStyle.height) * DPR)
  const sigma = parseFloat(rayStyle.getPropertyValue("--ml-light-rays-blur")) * DPR
  if (!(width > 0 && height > 0 && sigma > 0)) return null

  const padding = Math.ceil(sigma * 3 + 2)
  const backingWidth = width + 2 * padding
  const backingHeight = height + 2 * padding
  if (backingWidth * backingHeight > MAX_TEXTURE_PIXELS) return null

  const source = document.createElement("canvas")
  const texture = document.createElement("canvas")
  let ready = false
  try {
    source.width = width
    source.height = height
    const paint = source.getContext("2d")
    if (!paint || typeof paint.roundRect !== "function") return null

    // Keep the authored rounded edge and gradient before applying its blur.
    const gradient = paint.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, `rgba(${rgb},0.7)`)
    gradient.addColorStop(1, `rgba(${rgb},0)`)
    paint.fillStyle = gradient
    paint.roundRect(0, 0, width, height, Math.min(width, height) / 2)
    paint.fill()

    texture.width = backingWidth
    texture.height = backingHeight
    const target = texture.getContext("2d")
    if (!target || typeof target.filter !== "string") return null
    target.filter = `blur(${sigma}px)`
    if (target.filter === "none") return null
    target.drawImage(source, padding, padding)

    // Keep the CSS ray visible for a blank or unsupported backing.
    const pixel = target.getImageData(padding + Math.floor(width / 2), padding + Math.floor(height / 4), 1, 1)
    if (!pixel.data[3]) return null
    Object.assign(texture.style, {
      position: "absolute",
      left: `${-padding / DPR}px`,
      top: `${-padding / DPR}px`,
      width: `${backingWidth / DPR}px`,
      height: `${backingHeight / DPR}px`,
      pointerEvents: "none",
    })
    ready = true
    return texture
  } finally {
    source.width = 1
    source.height = 1
    if (!ready) {
      texture.width = 1
      texture.height = 1
    }
  }
}

/** Retain the authored CSS animation and screen blend while caching the seven blurred ray backings. */
export function observeSkybreakClockRaster(root: HTMLDivElement, foreground: string) {
  // Limit the cache to the engine and layout measured in the installed Note 8 Clock.
  if (!/Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(navigator.userAgent)) return
  const color = Number.parseInt(foreground.slice(1), 16)
  const rgb = [color >>> 16, (color >>> 8) & 255, color & 255].join(",")
  const textures: HTMLCanvasElement[] = []
  let frame: number | null = null
  let attempted = false

  const release = () => {
    if (frame !== null) {
      window.cancelAnimationFrame(frame)
      frame = null
    }
    delete root.dataset.skybreakClockRaster
    for (const texture of textures) {
      texture.removeEventListener("contextlost", release)
      texture.remove()
      texture.width = 1
      texture.height = 1
    }
    textures.length = 0
  }

  const reconcile = () => {
    if (!matchesMeasuredLayout(root) || document.hidden) {
      release()
      attempted = false
      return
    }
    if (attempted) return
    attempted = true

    const rays = Array.from(root.querySelectorAll<HTMLElement>(`.${styles.massageLabAerialRaysRay}`))
    if (rays.length !== RAY_COUNT) return
    const cacheRay = () => {
      frame = null
      try {
        const texture = rasterizeRay(rays[textures.length], rgb)
        if (!texture) {
          release()
          return
        }
        texture.addEventListener("contextlost", release, { once: true })
        textures.push(texture)
        if (textures.length < rays.length) {
          frame = window.requestAnimationFrame(cacheRay)
          return
        }
        // Keep the CSS rays visible during allocation. The textures reuse
        // their animated parents and inherit the current phase when attached.
        rays.forEach((ray, index) => ray.append(textures[index]))
        root.dataset.skybreakClockRaster = ""
      } catch {
        release()
      }
    }
    frame = window.requestAnimationFrame(cacheRay)
  }

  const resize = new ResizeObserver(reconcile)
  resize.observe(root)
  document.addEventListener("visibilitychange", reconcile)
  reconcile()
  return () => {
    resize.disconnect()
    document.removeEventListener("visibilitychange", reconcile)
    release()
  }
}
