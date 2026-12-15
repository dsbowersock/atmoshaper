"use client"

import { memo, type CSSProperties, useRef, useState } from "react"
import {
  createDnaStrandAssignments,
  DEFAULT_DNA_BACKGROUND_OPTIONS,
  DNA_OPTION_BOUNDS,
  DNA_SOURCE_BACKGROUND_COLOR,
  DNA_SOURCE_CONNECTOR_COLOR,
  DNA_SOURCE_GEOMETRY,
  DNA_SOURCE_NODE_ROLE_COLORS,
  DNA_SOURCE_OUTLINE_COLOR,
  getDnaNodeCycleSeconds,
  getDnaStrandDelaySeconds,
  getDnaStrandRotationSeconds,
  sanitizeDnaBackgroundOptions,
} from "@/lib/dna-background"
import {
  resolveRenderCount,
  resolveResponsiveBackgroundTransform,
} from "@/lib/background-effect-layout"
import type { BackgroundEffectProps, MassageLabDnaOptions } from "./css-backgrounds"
import styles from "./massage-lab-dna-background.module.css"
import { useStockDnaSurface } from "./use-stock-dna-surface"

type MassageLabDnaBackgroundProps = Pick<BackgroundEffectProps, "reduceMotion" | "compactViewport" | "dnaClockCanvas"> & {
  massageLabDna?: MassageLabDnaOptions
}
type MassageLabDnaRendererProps = MassageLabDnaBackgroundProps & { massageLabDna: MassageLabDnaOptions }

/**
 * Renders the source DNA geometry with CSS-only motion. Biologically valid
 * base pairs belong to a mount, while A/T/G/C always resolve to their own
 * palette roles whether labels are visible or hidden. A changed strand count
 * receives one fresh base-pair assignment set.
 */
function MassageLabDnaRenderer({
  massageLabDna,
  reduceMotion = false,
  compactViewport = false,
  dnaClockCanvas = false,
}: MassageLabDnaRendererProps) {
  const {
    strandCount,
    backgroundColor = DNA_SOURCE_BACKGROUND_COLOR,
    nodeRoleColors,
    connectorColor = DNA_SOURCE_CONNECTOR_COLOR,
    outlineColor = DNA_SOURCE_OUTLINE_COLOR,
  } = massageLabDna
  const resolvedOptions = sanitizeDnaBackgroundOptions(massageLabDna)
  const {
    showBaseLetters,
    nodeMotionSpeed,
    strandRotationEnabled,
    strandRotationSpeed,
    strandRotationDirection,
    strandAngle,
    scale,
    positionX,
    positionY,
    strandSpacing,
    nodeSize,
    connectorWidth,
    connectorThickness,
    outlineThickness,
  } = resolvedOptions
  const resolvedNodeRoleColors = DNA_SOURCE_NODE_ROLE_COLORS.map((sourceColor, index) => (
    nodeRoleColors?.[index] ?? sourceColor
  ))
  const compositionRef = useRef<HTMLDivElement | null>(null)
  const stockColors = backgroundColor === DNA_SOURCE_BACKGROUND_COLOR
    && connectorColor === DNA_SOURCE_CONNECTOR_COLOR && outlineColor === DNA_SOURCE_OUTLINE_COLOR
    && resolvedNodeRoleColors.every((color, index) => color === DNA_SOURCE_NODE_ROLE_COLORS[index])
  const stockGeometry = Object.entries(DEFAULT_DNA_BACKGROUND_OPTIONS).every(([key, value]) =>
    resolvedOptions[key as keyof typeof resolvedOptions] === value,
  )
  // The measured landscape viewport has a short edge and still uses the stock geometry.
  useStockDnaSurface(compositionRef, dnaClockCanvas && !reduceMotion
    && strandCount === DEFAULT_DNA_BACKGROUND_OPTIONS.strandCount && stockColors && stockGeometry)
  // Persisted options enforce the product minimum; malformed direct host input
  // fails closed to inert DOM instead of fabricating the minimum render load.
  const renderStrandCount = resolveRenderCount(
    strandCount,
    DNA_OPTION_BOUNDS.strandCount.maximum,
  )
  const [strandAssignments, setStrandAssignments] = useState(() => (
    createDnaStrandAssignments(renderStrandCount)
  ))
  const [previousStrandCount, setPreviousStrandCount] = useState(renderStrandCount)

  // React restarts this render immediately, so a new count never paints with
  // stale assignments while the mount-stable set remains unchanged otherwise.
  if (previousStrandCount !== renderStrandCount) {
    setPreviousStrandCount(renderStrandCount)
    setStrandAssignments(createDnaStrandAssignments(renderStrandCount))
  }

  const responsiveTransform = resolveResponsiveBackgroundTransform({
    scale,
    positionX,
    positionY,
    compactViewport,
    minimumScale: DNA_OPTION_BOUNDS.scale.minimum,
  })
  const nodeCycleSeconds = getDnaNodeCycleSeconds(nodeMotionSpeed)
  const strandRotationSeconds = getDnaStrandRotationSeconds(strandRotationSpeed)
  const rootStyle = {
    "--ml-dna-background-color": backgroundColor,
    "--ml-dna-node-color-0": resolvedNodeRoleColors[0],
    "--ml-dna-node-color-1": resolvedNodeRoleColors[1],
    "--ml-dna-node-color-2": resolvedNodeRoleColors[2],
    "--ml-dna-node-color-3": resolvedNodeRoleColors[3],
    "--ml-dna-connector-color": connectorColor,
    "--ml-dna-outline-color": outlineColor,
    "--ml-dna-scene-width": `${DNA_SOURCE_GEOMETRY.widthVmin}vmin`,
    "--ml-dna-scene-height": `max(${DNA_SOURCE_GEOMETRY.minimumHeightVmin}vmin, ${DNA_SOURCE_GEOMETRY.viewportHeightVmax}vmax)`,
    "--ml-dna-strand-angle": `${strandAngle}deg`,
    "--ml-dna-strand-spacing": `${strandSpacing}vmin`,
    "--ml-dna-node-size": `${nodeSize}%`,
    "--ml-dna-connector-width": `${connectorWidth}%`,
    "--ml-dna-connector-thickness": `${connectorThickness}%`,
    "--ml-dna-outline-thickness": `${outlineThickness}vmin`,
    "--ml-dna-rotation-duration": `${strandRotationSeconds}s`,
    "--ml-dna-rotation-direction": strandRotationDirection === "counterclockwise" ? "reverse" : "normal",
  } as CSSProperties
  const sceneStyle = {
    "--ml-dna-scale": responsiveTransform.scale,
    "--ml-dna-position-x": `${responsiveTransform.positionX}%`,
    "--ml-dna-position-y": `${responsiveTransform.positionY}%`,
  } as CSSProperties
  const strands = Array.from({ length: renderStrandCount }, (_, index) => {
    const assignment = strandAssignments[index] ?? {
      startBase: "A",
      endBase: "T",
      startRole: 0,
      endRole: 1,
    }
    const oneBasedIndex = index + 1
    const delaySeconds = getDnaStrandDelaySeconds({
      oneBasedIndex,
      total: renderStrandCount,
      speed: nodeMotionSpeed,
    })

    return {
      index,
      ...assignment,
      style: {
        "--ml-dna-strand-offset": `${(index - ((renderStrandCount - 1) / 2)) * strandSpacing}vmin`,
        "--ml-dna-node-duration": `${nodeCycleSeconds}s`,
        "--ml-dna-node-delay": `${delaySeconds}s`,
        "--ml-dna-start-color": `var(--ml-dna-node-color-${assignment.startRole})`,
        "--ml-dna-end-color": `var(--ml-dna-node-color-${assignment.endRole})`,
      } as CSSProperties,
    }
  })

  return (
    <div
      className={styles.root}
      style={rootStyle}
      data-reduce-motion={reduceMotion || undefined}
      data-strand-rotation-disabled={!strandRotationEnabled || undefined}
      aria-hidden="true"
    >
      <div className={styles.scene} style={sceneStyle}>
        <div ref={compositionRef} className={styles.composition} data-testid="massage-lab-dna-composition">
          {strands.map((strand) => (
            <span className={styles.strand} style={strand.style} key={strand.index}>
              <span className={styles.connector} />
              <span className={styles.node} data-side="start" data-base={strand.startBase}>
                {showBaseLetters && <span className={styles.nodeLabel}>{strand.startBase}</span>}
              </span>
              <span className={styles.node} data-side="end" data-base={strand.endBase}>
                {showBaseLetters && <span className={styles.nodeLabel}>{strand.endBase}</span>}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Fails closed when a loosely typed registry caller omits the required DNA options. */
export const MassageLabDnaBackground = memo(function MassageLabDnaBackground(
  props: MassageLabDnaBackgroundProps,
) {
  if (!props.massageLabDna) return null
  return <MassageLabDnaRenderer {...props} massageLabDna={props.massageLabDna} />
})
