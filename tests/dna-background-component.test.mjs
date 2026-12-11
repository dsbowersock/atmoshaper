import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { createDnaSurfacePainter } from "../components/backgrounds/effects/dna-surface-painter.ts"

import {
  extractInterfaceBody,
  maskCssComments,
  maskSourceComments,
  NON_INTERACTIVE_BACKGROUND_SOURCE_PATTERNS,
} from "./helpers/source-structure.mjs"
import {
  DEFAULT_DNA_BACKGROUND_OPTIONS,
  DNA_BASE_ROLE_INDEX,
  DNA_OPTION_BOUNDS,
} from "../lib/dna-background.js"

const testsDirectory = path.dirname(fileURLToPath(import.meta.url))
const rootDirectory = path.resolve(testsDirectory, "..")
const componentPath = path.join(rootDirectory, "components/backgrounds/effects/massage-lab-dna-background.tsx")
const stylesheetPath = path.join(rootDirectory, "components/backgrounds/effects/massage-lab-dna-background.module.css")
const effectPropsPath = path.join(rootDirectory, "components/backgrounds/effects/css-backgrounds.tsx")

test("the DNA renderer stays a scoped, non-interactive CSS DOM effect", () => {
  assert.equal(existsSync(componentPath), true, "the scoped DNA renderer exists")
  assert.equal(existsSync(stylesheetPath), true, "the scoped DNA stylesheet exists")

  const componentSource = readFileSync(componentPath, "utf8")
  const stylesheetSource = readFileSync(stylesheetPath, "utf8")
  const componentCode = maskSourceComments(componentSource)
  const stylesheetCode = maskCssComments(stylesheetSource)

  assert.equal(DNA_OPTION_BOUNDS.strandCount.maximum, 81)
  assert.deepEqual(DNA_BASE_ROLE_INDEX, { A: 0, T: 1, G: 2, C: 3 })
  assert.match(componentCode, /const resolvedOptions = sanitizeDnaBackgroundOptions\(massageLabDna\)/)
  const sanitizedDestructuring = /const\s*\{([^{}]*)\}\s*=\s*resolvedOptions\b/.exec(componentCode)
  assert.notEqual(sanitizedDestructuring, null, "the renderer destructures sanitized DNA options")
  for (const optionName of Object.keys(DEFAULT_DNA_BACKGROUND_OPTIONS).filter((name) => name !== "strandCount")) {
    assert.match(sanitizedDestructuring[1], new RegExp(`\\b${optionName}\\b`), optionName)
  }
  assert.match(componentCode, /const \{[\s\S]*?\bstrandCount\b[\s\S]*?\} = massageLabDna/)
  assert.match(componentCode, /const renderStrandCount = resolveRenderCount\([\s\S]*?strandCount,[\s\S]*?DNA_OPTION_BOUNDS\.strandCount\.maximum,[\s\S]*?\)/)
  assert.match(componentCode, /createDnaStrandAssignments\(renderStrandCount\)/)
  assert.match(componentCode, /const \[previousStrandCount, setPreviousStrandCount\] = useState\(renderStrandCount\)[\s\S]*?if \(previousStrandCount !== renderStrandCount\) \{[\s\S]*?setStrandAssignments\(createDnaStrandAssignments\(renderStrandCount\)\)/)
  assert.doesNotMatch(componentCode, /\buseEffect\b/)
  assert.match(componentCode, /useStockDnaSurface\(\s*compositionRef,\s*dnaClockCanvas\s*&&\s*!reduceMotion\s*&&\s*strandCount\s*===\s*DEFAULT_DNA_BACKGROUND_OPTIONS\.strandCount\s*&&\s*stockColors\s*&&\s*stockGeometry\s*\)/)
  assert.match(componentCode, /data-base=\{strand\.startBase\}/)
  assert.match(componentCode, /data-base=\{strand\.endBase\}/)
  assert.match(componentCode, /showBaseLetters && <span className=\{styles\.nodeLabel\}>/)
  assert.doesNotMatch(componentCode, /Array\.from\(\s*\{\s*length:\s*strandCount\s*\}/)
  assert.match(componentCode, /resolveResponsiveBackgroundTransform/)
  assert.match(componentCode, /minimumScale:\s*DNA_OPTION_BOUNDS\.scale\.minimum/)
  assert.match(componentCode, /aria-hidden="true"/)
  assert.match(componentCode, /data-reduce-motion=\{reduceMotion \|\| undefined\}/)
  assert.match(componentCode, /className=\{styles\.root\}/)
  assert.match(componentCode, /className=\{styles\.scene\}/)
  assert.match(componentCode, /className=\{styles\.composition\}/)
  assert.match(componentCode, /className=\{styles\.strand\}/)
  assert.match(componentCode, /className=\{styles\.connector\}/)
  assert.match(componentCode, /className=\{styles\.node\}/)
  for (const forbiddenPattern of NON_INTERACTIVE_BACKGROUND_SOURCE_PATTERNS) {
    assert.doesNotMatch(componentCode, forbiddenPattern)
  }

  assert.match(componentCode, /"--ml-dna-scene-width": `\$\{DNA_SOURCE_GEOMETRY\.widthVmin\}vmin`/)
  assert.match(componentCode, /"--ml-dna-scene-height": `max\(\$\{DNA_SOURCE_GEOMETRY\.minimumHeightVmin\}vmin, \$\{DNA_SOURCE_GEOMETRY\.viewportHeightVmax\}vmax\)`/)
  assert.match(componentCode, /"--ml-dna-node-size":/)
  assert.match(componentCode, /"--ml-dna-strand-offset":/)
  assert.match(stylesheetCode, /width:\s*var\(--ml-dna-scene-width\)/)
  assert.match(stylesheetCode, /height:\s*var\(--ml-dna-scene-height\)/)
  assert.match(stylesheetCode, /\.scene\s*\{[\s\S]*?transform-style:\s*preserve-3d/)
  assert.match(stylesheetCode, /@keyframes\s+mlDnaNodeCrossover/)
  assert.match(stylesheetCode, /@keyframes\s+mlDnaConnectorCollapse/)
  assert.match(stylesheetCode, /@keyframes\s+mlDnaStrandRotate/)
  assert.match(stylesheetCode, /gap:\s*0/)
  assert.match(stylesheetCode, /\.strand\s*\{[\s\S]*?translate:\s*0 var\(--ml-dna-strand-offset\)/)
  assert.match(stylesheetCode, /\.node\s*\{[\s\S]*?height:\s*var\(--ml-dna-node-size\)/)
  assert.match(stylesheetCode, /animation-direction:\s*var\(--ml-dna-rotation-direction\)/)
  assert.match(stylesheetCode, /animation-direction:\s*reverse/)
  assert.match(stylesheetCode, /\.nodeLabel\s*\{[\s\S]*?font-weight:\s*800/)
  assert.match(stylesheetCode, /\.nodeLabel\s*\{[\s\S]*?color:\s*var\(--ml-dna-outline-color\)/)
  assert.match(componentCode, /if \(!props\.massageLabDna\) return null/)
  assert.match(stylesheetCode, /25%,[\s\S]*?75%[\s\S]*?scaleX\(0\)/)
  assert.match(stylesheetCode, /\[data-reduce-motion\]/)
  assert.match(componentCode, /data-strand-rotation-disabled=\{!strandRotationEnabled \|\| undefined\}/)
  assert.match(stylesheetCode, /\[data-strand-rotation-disabled\] \.composition \{[\s\S]*?animation:\s*none/)
  assert.match(stylesheetCode, /\.root \{[\s\S]*?pointer-events:\s*none;/)
  assert.match(stylesheetCode, /\.root\[data-reduce-motion\] \.composition,[\s\S]*?\.root\[data-reduce-motion\] \.node \{[\s\S]*?animation:\s*none;/)
  assert.doesNotMatch(stylesheetCode, /(?:^|\n)\s*(?:body|:root|\*)\s*(?:,|\{)/m)
  assert.doesNotMatch(stylesheetCode, /(?:@font-face|font-family|min-height|touch-action)/i)
})

test("DNA options extend the shared background effect contract", () => {
  const effectPropsSource = readFileSync(effectPropsPath, "utf8")
  const dnaOptions = extractInterfaceBody(effectPropsSource, "MassageLabDnaOptions", "css-backgrounds.tsx")
  const effectProps = extractInterfaceBody(effectPropsSource, "BackgroundEffectProps", "css-backgrounds.tsx")

  assert.match(dnaOptions, /strandCount: number;?/)
  assert.match(dnaOptions, /showBaseLetters: boolean;?/)
  assert.match(dnaOptions, /strandRotationEnabled: boolean;?/)
  assert.match(dnaOptions, /strandRotationDirection: "clockwise" \| "counterclockwise";?/)
  assert.match(dnaOptions, /nodeSize: number;?/)
  assert.match(dnaOptions, /nodeRoleColors: readonly \[string, string, string, string\];?/)
  assert.match(dnaOptions, /outlineColor: string;?/)
  assert.doesNotMatch(dnaOptions, /\bnodeColors\b/)
  assert.match(effectProps, /reduceMotion\?: boolean;?/)
  assert.match(effectProps, /compactViewport\?: boolean;?/)
  assert.match(effectProps, /massageLabDna\?: MassageLabDnaHostOptions;?/)
})

test("a lost sprite releases the DNA surface even after its context restores before the next paint", () => {
  function mockCanvas(ownerDocument) {
    const canvas = Object.assign(new EventTarget(), {
      ownerDocument,
      contextLost: false,
      painted: false,
      draws: [],
      contextReads: 0,
      removedLossListeners: 0,
    })
    const context = {
      roundRect() {},
      resetTransform() {},
      setTransform() {},
      beginPath() {},
      fill() { canvas.painted = true },
      clearRect() { canvas.draws.length = 0 },
      drawImage(sprite) { canvas.draws.push(sprite.painted) },
      isContextLost() {
        canvas.contextReads++
        return canvas.contextLost
      },
    }
    canvas.getContext = () => context
    canvas.removeEventListener = (name, listener) => {
      if (name === "contextlost") canvas.removedLossListeners++
      EventTarget.prototype.removeEventListener.call(canvas, name, listener)
    }
    return canvas
  }

  for (const restoreBeforePaint of [false, true]) {
    const sprites = []
    const ownerDocument = {
      createElement() {
        const canvas = mockCanvas(ownerDocument)
        sprites.push(canvas)
        return canvas
      },
    }
    const viewport = { width: 100, height: 100 }
    const destination = Object.assign(mockCanvas(ownerDocument), viewport)
    const timing = { delay: 0, duration: 1000, direction: "normal" }
    const layout = {
      angle: 0,
      perspective: { distance: 100, origin: [50, 50] },
      composition: { origin: [50, 50], timing },
      scene: { width: 100, scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, transformOrigin: [50, 50] },
      nodes: [20, 30].map(x => ({
        kind: "node", side: "start", strandOffset: 0, timing, box: { x, y: 20, width: 10, height: 10 },
      })),
    }
    const paints = ["#ffffff", "#ff0000"].map(fill => ({ fill, border: "#000000", stroke: 0 }))
    const painter = createDnaSurfacePainter(destination, layout, paints, viewport, 1)
    assert.ok(painter)
    assert.equal(painter.paint(0), true)
    assert.deepEqual(destination.draws, [true, true])
    assert.equal(sprites.length, 2)
    const contextReads = sprites.map(sprite => sprite.contextReads)
    assert.equal(painter.paint(16), true)
    assert.deepEqual(sprites.map(sprite => sprite.contextReads), contextReads, "steady frames don't poll sprite contexts")

    const [lost] = sprites
    lost.contextLost = true
    lost.painted = false
    lost.dispatchEvent(new Event("contextlost"))
    if (restoreBeforePaint) {
      lost.contextLost = false
      lost.dispatchEvent(new Event("contextrestored"))
    }

    assert.equal(painter.paint(32), false, "the caller can restore the authored CSS")
    assert.deepEqual(destination.draws, [], "no blank sprite was presented as a successful paint")
    assert.deepEqual(sprites.map(sprite => sprite.width), [0, 0])
    assert.deepEqual(sprites.map(sprite => sprite.removedLossListeners), [1, 1])
    painter.release()
    assert.equal(painter.paint(48), false)
    assert.deepEqual(sprites.map(sprite => sprite.removedLossListeners), [1, 1], "release is idempotent")
  }
})
