import type { ResolvedFloatingLinesOptions } from "./massage-lab-floating-lines-background"

const bandWidth = [144, 352, 112] as const
const atlasWidth = 352
const bandHeight = 768
const atlasHeight = bandHeight * bandWidth.length
const stockLineCapacity = 8
const denseMinLineCount = 8
const demandingLineCapacity = 16
// A line contributes at most half of (0.0175 / 0.01 + 0.01) per channel.
const demandingColorRange = 15

type ArcMotion = {
  mouse: { x: number; y: number }
  parallax: { x: number; y: number }
  bendInfluence: number
}

const atlasVertex = `
  attribute vec2 aPosition;
  void main(){gl_Position=vec4(aPosition,0.0,1.0);}
`

const atlasFragment = (lineCapacity: number, demanding: boolean) => `
  precision highp float;
  uniform vec2 heights[${lineCapacity}];
  uniform vec3 colors[${lineCapacity}];
  uniform float rowStart,xRange,sampleWidth;
  uniform int lineCount;
  void main(){
    float u=(gl_FragCoord.y-rowStart)/768.-.5;
    float absoluteU=abs(u);
    float y=sign(u)*(absoluteU<.375 ? absoluteU*(.36/.375) : .36+(absoluteU-.375)*(3.4/.125));
    float x=(gl_FragCoord.x/sampleWidth-.5)*2.*xRange;
    vec2 basis=vec2(sin(x),cos(x));
    vec3 color=vec3(0.);
    for(int i=0;i<${lineCapacity};i++){
      if(i<lineCount)color+=colors[i]*(.0175/(abs(y-dot(basis,heights[i]))+.01)+.01);
    }
    gl_FragColor=vec4(${demanding ? `sqrt(color/${demandingColorRange.toFixed(1)})` : "clamp(color/4.,0.,1.)"},1.);
  }
`

const bandSample = "texture2D(bandTexture,vec2(x,(y+band)/3.)).rgb"
const combineFragment = (demanding: boolean) => `
  precision highp float;
  uniform sampler2D bandTexture;
  uniform vec2 size, mouse, offset;
  uniform vec3 waveY, rotation;
  uniform float xRange, bendRadius, bendStrength, bendInfluence;
  uniform vec3 weights;
  mat2 rotate(float theta){return mat2(cos(theta),sin(theta),-sin(theta),cos(theta));}
  vec3 sampleBand(vec2 point,float band,float columns){
    float distance=abs(point.y);
    float vertical=distance<.36 ? distance*(.375/.36) : .375+(distance-.36)*(.125/3.4);
    float x=clamp((point.x/(2.*xRange)+.5)*columns,.5,columns-.5)/352.;
    float y=clamp(.5+sign(point.y)*vertical,.5/768.,1.-.5/768.);
    ${demanding
      ? `vec3 encoded=${bandSample};
    return encoded*encoded*${demandingColorRange.toFixed(1)};`
      : `return ${bandSample}*4.;`}
  }
  void main(){
    vec2 base=(2.*gl_FragCoord.xy-size)/size.y;
    base.y*=-1.;
    base+=offset;
    vec2 mousePosition=(2.*mouse-size)/size.y;
    mousePosition.y*=-1.;
    float bend=0.;
    if(bendInfluence!=0.){
      vec2 delta=base-mousePosition;
      bend=(mousePosition.y-base.y)*exp(-dot(delta,delta)*bendRadius)*bendStrength*bendInfluence;
    }
    float radial=log(length(base)+1.);
    vec3 color=vec3(0.);
    if(weights.x>0.){
      vec2 point=base*rotate(rotation.x*radial);
      point.y+=waveY.x-bend;
      color+=sampleBand(point,0.,144.)*weights.x;
    }
    if(weights.y>0.){
      vec2 point=base*rotate(rotation.y*radial);
      point.y+=waveY.y-bend;
      color+=sampleBand(point,1.,352.)*weights.y;
    }
    if(weights.z>0.){
      vec2 point=base*rotate(rotation.z*radial);
      point.x=-point.x;
      point.y+=waveY.z-bend;
      color+=sampleBand(point,2.,112.)*weights.z;
    }
    gl_FragColor=vec4(color,1.);
  }
`

function usesDenseLineProfile(options: ResolvedFloatingLinesOptions) {
  const counts = [options.bottomLineCount, options.middleLineCount, options.topLineCount]
  return counts.every(count => Number.isInteger(count) && count >= denseMinLineCount && count <= demandingLineCapacity)
    && options.animationSpeed >= 0 && options.animationSpeed <= 4
}

/** Keeps stock admission exact and limits the wider atlas to dense line counts
 * with the same authored colors, geometry and pointer controls. */
export function canUseFloatingLinesAtlas(options: ResolvedFloatingLinesOptions) {
  const palette = options.linesGradient
  const stock = options.bottomLineCount === 6 && options.middleLineCount === 6 && options.topLineCount === 6
    && options.animationSpeed === 1
  return (stock || usesDenseLineProfile(options))
    && options.bottomWaveX === 2 && options.bottomWaveY === -0.7 && options.bottomWaveRotate === -1
    && options.middleWaveX === 5 && options.middleWaveY === 0 && options.middleWaveRotate === 0.2
    && options.topWaveX === 10 && options.topWaveY === 0.5 && options.topWaveRotate === -0.4
    && options.bottomLineDistance === 0.1 && options.middleLineDistance === 0.1 && options.topLineDistance === 5
    && options.enableBottom && options.enableMiddle && options.enableTop
    && options.mixBlendMode === "screen"
    && options.interactive && options.bendRadius === 5 && options.bendStrength === -0.5 && options.mouseDamping === 0.05
    && options.parallax && options.parallaxStrength === 0.2
    && palette.length === 3 && palette[0].map(value => Math.round(value * 255)).join(",") === "233,71,245"
    && palette[1].map(value => Math.round(value * 255)).join(",") === "47,75,162" && palette[2].map(value => Math.round(value * 255)).join(",") === "255,255,255"
}

export interface FloatingLinesAtlas {
  draw(width: number, height: number, elapsed: number, motion: ArcMotion): boolean
  dispose(): void
}

/** Pre-rasterizes line bands in their own coordinates, then applies the authored
 * twist and pointer bend at full Canvas resolution. The demanding profile's
 * square-root encoding preserves dark detail in the wider unclipped range. */
export function createFloatingLinesAtlas(
  gl: WebGLRenderingContext,
  position: WebGLBuffer,
  options: ResolvedFloatingLinesOptions,
): FloatingLinesAtlas | null {
  if (gl.isContextLost() || gl.getParameter(gl.MAX_TEXTURE_SIZE) < atlasHeight || !canUseFloatingLinesAtlas(options)) return null
  const demanding = usesDenseLineProfile(options)
  const lineCapacity = demanding ? demandingLineCapacity : stockLineCapacity
  const shaders: WebGLShader[] = []
  const programs: WebGLProgram[] = []
  const texture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  const dispose = () => {
    gl.deleteFramebuffer(framebuffer)
    gl.deleteTexture(texture)
    for (const program of programs) gl.deleteProgram(program)
    for (const shader of shaders) gl.deleteShader(shader)
  }

  const shader = (kind: number, source: string) => {
    const result = gl.createShader(kind)
    if (!result) throw Error("Arc Currant shader allocation failed")
    shaders.push(result)
    gl.shaderSource(result, source)
    gl.compileShader(result)
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw Error("Arc Currant shader compilation failed")
    return result
  }
  const program = (vertex: WebGLShader, source: string) => {
    const result = gl.createProgram()
    if (!result) throw Error("Arc Currant program allocation failed")
    programs.push(result)
    gl.attachShader(result, vertex)
    gl.attachShader(result, shader(gl.FRAGMENT_SHADER, source))
    gl.bindAttribLocation(result, 0, "aPosition")
    gl.linkProgram(result)
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error("Arc Currant shader link failed")
    return result
  }
  function locations<T extends readonly string[]>(program: WebGLProgram, names: T) {
    return Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)])) as Record<T[number], WebGLUniformLocation | null>
  }

  try {
    if (!texture || !framebuffer) throw Error("Arc Currant texture allocation failed")
    const vertex = shader(gl.VERTEX_SHADER, atlasVertex)
    const atlasProgram = program(vertex, atlasFragment(lineCapacity, demanding))
    const outputProgram = program(vertex, combineFragment(demanding))
    const atlas = locations(atlasProgram, ["heights[0]", "colors[0]", "rowStart", "xRange", "sampleWidth", "lineCount"] as const)
    const output = locations(outputProgram, ["bandTexture", "size", "mouse", "offset", "waveY", "rotation", "xRange",
      "bendRadius", "bendStrength", "bendInfluence", "weights"] as const)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlasWidth, atlasHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Arc Currant atlas unavailable")

    const bands = [
      { count: options.bottomLineCount, x: options.bottomWaveX, distance: options.bottomLineDistance, phase: 1.5, step: .2, alpha: options.enableBottom ? .2 : 0 },
      { count: options.middleLineCount, x: options.middleWaveX, distance: options.middleLineDistance, phase: 2, step: .15, alpha: options.enableMiddle ? 1 : 0 },
      { count: options.topLineCount, x: options.topWaveX, distance: options.topLineDistance, phase: 1, step: .2, alpha: options.enableTop ? .1 : 0 },
    ]
    const stops = options.linesGradient
    const palette = bands.map(({ count }) => {
      const colors = new Float32Array(lineCapacity * 3)
      for (let line = 0; line < count; line++) {
        const shape = Math.min(.9999, line / Math.max(count - 1, 1)) * (stops.length - 1)
        const before = Math.floor(shape), next = Math.min(before + 1, stops.length - 1)
        const fraction = shape - before
        for (let channel = 0; channel < 3; channel++) {
          colors[line * 3 + channel] = .5 * (stops[before][channel] * (1 - fraction) + stops[next][channel] * fraction)
        }
      }
      return colors
    })
    const heights = new Float32Array(lineCapacity * 2)
    let first = true

    return {
      draw(width, height, elapsed, motion) {
        if (gl.isContextLost() || !width || !height) return false
        const range = Math.hypot(width / height + .22, 1.22)
        const time = elapsed * options.animationSpeed
        gl.bindBuffer(gl.ARRAY_BUFFER, position)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        gl.useProgram(atlasProgram)
        gl.uniform1f(atlas.xRange, range)
        for (const [index, band] of bands.entries()) {
          if (!band.alpha) continue
          for (let line = 0; line < band.count; line++) {
            const phase = band.phase + band.step * line
            const angle = band.x + band.distance * .01 * line + phase + time * .1
            const amplitude = Math.sin(phase + time * .2) * .3
            heights[line * 2] = Math.cos(angle) * amplitude
            heights[line * 2 + 1] = Math.sin(angle) * amplitude
          }
          gl.viewport(0, index * bandHeight, bandWidth[index], bandHeight)
          gl.uniform2fv(atlas["heights[0]"], heights)
          gl.uniform3fv(atlas["colors[0]"], palette[index])
          gl.uniform1f(atlas.rowStart, index * bandHeight)
          gl.uniform1f(atlas.sampleWidth, bandWidth[index])
          gl.uniform1i(atlas.lineCount, band.count)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, width, height)
        gl.useProgram(outputProgram)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.uniform1i(output.bandTexture, 0)
        gl.uniform2f(output.size, width, height)
        gl.uniform2f(output.mouse, motion.mouse.x, motion.mouse.y)
        gl.uniform2f(output.offset, motion.parallax.x, motion.parallax.y)
        gl.uniform3f(output.waveY, options.bottomWaveY, options.middleWaveY, options.topWaveY)
        gl.uniform3f(output.rotation, options.bottomWaveRotate, options.middleWaveRotate, options.topWaveRotate)
        gl.uniform1f(output.xRange, range)
        gl.uniform1f(output.bendRadius, options.bendRadius)
        gl.uniform1f(output.bendStrength, options.bendStrength)
        gl.uniform1f(output.bendInfluence, options.interactive ? motion.bendInfluence : 0)
        gl.uniform3f(output.weights, bands[0].alpha, bands[1].alpha, bands[2].alpha)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        if (first) {
          first = false
          return gl.getError() === gl.NO_ERROR
        }
        return true
      },
      dispose,
    }
  } catch {
    dispose()
    return null
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }
}
