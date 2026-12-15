import { useEffect, useState } from "react"
import styles from "./running-timer.module.css"

type ClockTime = { time: string, meridiem: string }
type ClockFont = "digital" | "mono" | "sans" | "serif"

const preparedGlyphCells = [
  { column: 1, digits: "01" },
  { column: 2, digits: "0123456789" },
  { column: 4, digits: "012345" },
  { column: 5, digits: "0123456789" },
]

/** Keep the visible and next minute's glyph layers ready. Keep the old pair
 * briefly after each tick so changing the digits does not rebuild those layers. */
function PreparedClockGlyphs({ time }: { time: string }) {
  const activeGlyphs = time.replace(":", "").padStart(4, "0")
  const [retainedGlyphs, setRetainedGlyphs] = useState(activeGlyphs)

  useEffect(() => {
    if (retainedGlyphs === activeGlyphs) return
    const nextPreparation = window.setTimeout(() => setRetainedGlyphs(activeGlyphs), 1000)
    return () => window.clearTimeout(nextPreparation)
  }, [activeGlyphs, retainedGlyphs])

  const retainedHour = Number(retainedGlyphs.slice(0, 2))
  const retainedMinute = Number(retainedGlyphs.slice(2))
  const nextHour = retainedMinute === 59 ? retainedHour % 12 + 1 : retainedHour
  const nextMinute = (retainedMinute + 1) % 60
  const nextGlyphs = String(nextHour).padStart(2, "0") + String(nextMinute).padStart(2, "0")

  return <span className={styles.preparedClockGlyphs} aria-hidden="true" data-clock-prepared-glyphs="true">
    {preparedGlyphCells.map(({ column, digits }, cell) => Array.from(digits, (glyph) => {
      const canShow = cell !== 0 || glyph !== "0"
      return <span key={`${column}-${glyph}`} className={`${styles.currentTimeDigit} ${styles.preparedClockGlyph}`}
        data-clock-glyph-active={canShow && activeGlyphs[cell] === glyph}
        data-clock-glyph-retained={canShow && (retainedGlyphs[cell] === glyph || nextGlyphs[cell] === glyph)}
        style={{ gridColumn: column }}>
        {glyph}
      </span>
    }))}
    <span className={`${styles.colon} ${styles.clockColon} ${styles.preparedClockColon}`}>:</span>
  </span>
}

/** The measured readout covers a digital 12-hour time with inset AM/PM. */
export function canPrepareClockGlyphs(currentTime: ClockTime, fontFamily: ClockFont) {
  return fontFamily === "digital" && /^[AP]M$/i.test(currentTime.meridiem)
    && /^(?:0?[1-9]|1[0-2]):[0-5][0-9]$/.test(currentTime.time)
}

/** Reuse the unused part of the digital 12-hour tens cell for AM/PM. Reserve
 * both hour cells so a 9-to-10 transition never shifts the minute digits. Other
 * font choices and localized day-period labels retain their trailing layout. */
export function CurrentTimeDisplay({ currentTime, isPrimary, fontFamily, prepareClockGlyphs = false, onClockGlyphsReady }: {
  currentTime: ClockTime,
  isPrimary: boolean,
  fontFamily: ClockFont,
  prepareClockGlyphs?: boolean,
  onClockGlyphsReady?: (ready: boolean) => void,
}) {
  const [hour = "", minute = "", second = ""] = currentTime.time.split(":")
  const inset = fontFamily === "digital" && /^[AP]M$/i.test(currentTime.meridiem)
    && /^(?:0?[1-9]|1[0-2])$/.test(hour) && Boolean(minute)
  const prepared = prepareClockGlyphs && canPrepareClockGlyphs(currentTime, fontFamily)

  useEffect(() => {
    if (!prepared || !onClockGlyphsReady) return

    let cancelled = false
    let frame = 0
    let paintDrain = 0
    // Wait for the clock font and allow a paint between callbacks. The browser
    // owns rasterization and compositor scheduling for the prepared surfaces.
    void document.fonts.ready.then(() => {
      if (cancelled) return
      frame = requestAnimationFrame(() => {
        // Reuse the paint-drain window measured on the admitted Note 8 while
        // the semantic Clock remains visible and the animated canvas waits.
        paintDrain = window.setTimeout(() => onClockGlyphsReady(true), 1200)
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      window.clearTimeout(paintDrain)
      onClockGlyphsReady(false)
    }
  }, [prepared, onClockGlyphsReady])

  const digits = (value: string, hideLeadingZero = false) => value.padStart(2, "0").split("").map((digit, index) => (
    <span key={index} className={styles.currentTimeDigit}
      style={hideLeadingZero && index === 0 && digit === "0" ? { visibility: "hidden" } : undefined}>
      {digit}
    </span>
  ))
  const label = currentTime.meridiem ? <span className={styles.currentTimeMeridiem}>{currentTime.meridiem}</span> : null
  const container = isPrimary ? styles.currentTimeStack : styles.currentTimeInline

  return <span className={prepared ? `${container} ${styles.preparedClockReadout}` : container}>
    <span className={styles.currentTimeRow} data-clock-label-placement={inset ? "leading" : "trailing"}>
      {minute ? <>
        <span className={`${styles.timeUnit} ${styles.currentTimeUnit}`}>{digits(hour, inset)}</span>
        <span className={`${styles.colon} ${styles.clockColon}`}>:</span>
        <span className={`${styles.timeUnit} ${styles.currentTimeUnit}`}>{digits(minute)}</span>
        {second ? <>
          <span className={`${styles.colon} ${styles.clockColon}`}>:</span>
          <span className={`${styles.timeUnit} ${styles.currentTimeUnit}`}>{digits(second)}</span>
        </> : null}
      </> : <span className={styles.currentTimeValue}>{currentTime.time}</span>}
      {inset ? <span className={styles.currentTimeLeadingMeridiem}>{label}</span> : label}
    </span>
    {prepared ? <PreparedClockGlyphs time={currentTime.time} /> : null}
  </span>
}
