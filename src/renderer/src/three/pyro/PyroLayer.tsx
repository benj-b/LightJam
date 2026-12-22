import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Fixture, Quality, RGB, Stage } from '@core/model/types'
import { isPyro, pyroShotsAfter, type PyroKind, type PyroShot } from '@core/effects/pyro'
import { projectStore } from '../../store/projectStore'
import { interludeNow, stageInterlude } from '../../setlist/stageInterlude'
import { uiStore } from '../../store/uiStore'
import { FLAME_LIGHTS, PYRO_PARTICLES } from '../quality'
import { pickNearestLit, type BeamRegistry } from '../lightPool'
import {
  co2JetTop,
  createPyroParticle,
  flameGlow,
  pyroParticle,
  PYRO_NOZZLE_Y,
  type PyroEnv
} from './particles'
import { noRaycast } from '../selection'

/** Newest shots drawn per unit (overlapping tails of an « En alternance » clip). */
const MAX_SHOTS = 3
/** Sparks are drawn as streaks this long in time (motion blur). */
const STREAK_SEC = 0.035
/** Space kept under the rig: hung fixtures hang below the truss pivot height. */
const RIG_MARGIN = 0.3
/** Flame light at full level, candela; warm orange. */
const FLAME_LIGHT_CD = 130
const FLAME_LIGHT_COLOR = new THREE.Color().setRGB(1, 0.5, 0.16, THREE.SRGBColorSpace)
/** « Couleur du morceau » without a song. */
const NO_SONG_COLOR: RGB = { r: 1, g: 0.8, b: 0.25 }
/** CO₂ plume: own whiteness and how much nearby beam colours add. */
const CO2_WHITE = 0.72
const CO2_TINT = 0.5


// ---------------------------------------------------------------------------------------------
// Shaders (positions come from the CPU; sRGB colours written as is, no tone mapping).

const spriteVertex = /* glsl */ `
attribute vec4 rgba;
attribute float size;
uniform float uViewportH;
varying vec4 vRgba;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = size * projectionMatrix[1][1] * 0.5 * uViewportH / max(0.05, -mv.z);
  gl_PointSize = clamp(px, 1.5, 700.0);
  vRgba = rgba;
  // A sprite smaller than its 1.5 px floor keeps the light it would have had.
  vRgba.a *= min(1.0, px * px / 2.25);
}
`

const spriteFragment = /* glsl */ `
uniform float uSharp;
varying vec4 vRgba;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d) * 4.0;
  if (r2 >= 1.0) discard;
  gl_FragColor = vec4(vRgba.rgb, vRgba.a * exp(-r2 * uSharp) * (1.0 - r2));
}
`

const streakVertex = /* glsl */ `
attribute vec4 rgba;
varying vec4 vRgba;
void main() {
  vRgba = rgba;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const streakFragment = /* glsl */ `
varying vec4 vRgba;
void main() {
  gl_FragColor = vRgba;
}
`

function additive(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  blending: THREE.Blending = THREE.AdditiveBlending
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending,
    toneMapped: false,
    fog: false
  })
}

/** Preallocated points (soft additive sprites): position, rgba, size; drawn up to `count`. */
class SpriteBuffer {
  readonly points: THREE.Points
  readonly position: THREE.BufferAttribute
  readonly rgba: THREE.BufferAttribute
  readonly size: THREE.BufferAttribute
  readonly material: THREE.ShaderMaterial
  count = 0
  private drawn = -1

  /** `blending`: additive for light (flames, sparks), normal for smoke (CO₂). */
  constructor(capacity: number, sharp: number, blending: THREE.Blending = THREE.AdditiveBlending) {
    const g = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
    this.rgba = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4)
    this.size = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    for (const a of [this.position, this.rgba, this.size]) a.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.position)
    g.setAttribute('rgba', this.rgba)
    g.setAttribute('size', this.size)
    g.setDrawRange(0, 0)
    this.material = additive(
      spriteVertex,
      spriteFragment,
      { uViewportH: { value: 1 }, uSharp: { value: sharp } },
      blending
    )
    this.points = new THREE.Points(g, this.material)
    this.points.frustumCulled = false
    this.points.raycast = noRaycast
  }

  get capacity(): number {
    return this.size.count
  }

  push(
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    a: number,
    size: number
  ): void {
    const i = this.count++
    const p = this.position.array as Float32Array
    const c = this.rgba.array as Float32Array
    p[i * 3] = x
    p[i * 3 + 1] = y
    p[i * 3 + 2] = z
    c[i * 4] = r
    c[i * 4 + 1] = g
    c[i * 4 + 2] = b
    c[i * 4 + 3] = a
    ;(this.size.array as Float32Array)[i] = size
  }

  /** Uploads what was written this frame (nothing when it is empty). */
  commit(viewportH: number): void {
    this.material.uniforms.uViewportH.value = viewportH
    if (this.count === 0 && this.drawn === 0) return
    this.drawn = this.count
    this.points.geometry.setDrawRange(0, this.count)
    if (this.count === 0) return
    upload(this.position, this.count * 3)
    upload(this.rgba, this.count * 4)
    upload(this.size, this.count)
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.material.dispose()
  }
}

/** Preallocated line segments (spark streaks): head bright, tail transparent. */
class StreakBuffer {
  readonly lines: THREE.LineSegments
  readonly position: THREE.BufferAttribute
  readonly rgba: THREE.BufferAttribute
  readonly material: THREE.ShaderMaterial
  count = 0
  private drawn = -1

  constructor(capacity: number) {
    const g = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3)
    this.rgba = new THREE.BufferAttribute(new Float32Array(capacity * 8), 4)
    this.position.setUsage(THREE.DynamicDrawUsage)
    this.rgba.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.position)
    g.setAttribute('rgba', this.rgba)
    g.setDrawRange(0, 0)
    this.material = additive(streakVertex, streakFragment, {})
    this.lines = new THREE.LineSegments(g, this.material)
    this.lines.frustumCulled = false
    this.lines.raycast = noRaycast
  }

  push(
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    const i = this.count++
    const p = this.position.array as Float32Array
    const c = this.rgba.array as Float32Array
    p[i * 6] = x
    p[i * 6 + 1] = y
    p[i * 6 + 2] = z
    p[i * 6 + 3] = tx
    p[i * 6 + 4] = ty
    p[i * 6 + 5] = tz
    c[i * 8] = r
    c[i * 8 + 1] = g
    c[i * 8 + 2] = b
    c[i * 8 + 3] = a
    c[i * 8 + 4] = r
    c[i * 8 + 5] = g * 0.7
    c[i * 8 + 6] = b * 0.4
    c[i * 8 + 7] = 0
  }

  commit(): void {
    if (this.count === 0 && this.drawn === 0) return
    this.drawn = this.count
    this.lines.geometry.setDrawRange(0, this.count * 2)
    if (this.count === 0) return
    upload(this.position, this.count * 6)
    upload(this.rgba, this.count * 8)
  }

  dispose(): void {
    this.lines.geometry.dispose()
    this.material.dispose()
  }
}

/** One update range per attribute, reused every frame (`addUpdateRange` would allocate one). */
const ranges = new WeakMap<THREE.BufferAttribute, { start: number; count: number }>()

/** Uploads the first `length` values of `attr` (> 0) at the next render. */
function upload(attr: THREE.BufferAttribute, length: number): void {
  let range = ranges.get(attr)
  if (!range) {
    // Once per attribute, never per frame.
    range = { start: 0, count: 0 }
    ranges.set(attr, range)
  }
  range.start = 0
  range.count = length
  attr.clearUpdateRanges()
  attr.updateRanges.push(range)
  attr.needsUpdate = true
}

// Confetti: small paper rectangles (unlit, tinted per instance), facing +z before their tumble.
const confettiGeometry = new THREE.PlaneGeometry(1, 0.7)

/** Draw objects of one layer, sized for its units and quality. */
interface Buffers {
  flames: SpriteBuffer
  sparks: StreakBuffer
  sparkHeads: SpriteBuffer
  co2: SpriteBuffer
  confetti: THREE.InstancedMesh
  confettiMaterial: THREE.MeshBasicMaterial
}

function createBuffers(units: Record<PyroKind, number>, quality: Quality): Buffers {
  const n = PYRO_PARTICLES[quality]
  const cap = (kind: PyroKind): number => Math.max(1, units[kind] * MAX_SHOTS * n[kind])
  const confettiMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  const confetti = new THREE.InstancedMesh(confettiGeometry, confettiMaterial, cap('confettis'))
  confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  confetti.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(cap('confettis') * 3),
    3
  )
  confetti.instanceColor.setUsage(THREE.DynamicDrawUsage)
  confetti.count = 0
  confetti.frustumCulled = false
  confetti.raycast = noRaycast
  return {
    flames: new SpriteBuffer(cap('flammes'), 2.2),
    sparks: new StreakBuffer(cap('etincelles')),
    sparkHeads: new SpriteBuffer(cap('etincelles'), 3),
    // Smoke, not light: normal blending, so overlapping puffs never blow out past white.
    co2: new SpriteBuffer(cap('co2'), 1.4, THREE.NormalBlending),
    confetti,
    confettiMaterial
  }
}

interface Props {
  fixtures: Fixture[]
  quality: Quality
  stage: Stage
  /** Beams of the frame (CO₂ takes their colours); mount the layer after the fixtures. */
  registry: BeamRegistry
}

/**
 * Every special effect of the stage: flames, sparks, CO₂ and confettis, computed each frame
 * from `pyroShotsAt` at the playhead (time since each shot, no state), into preallocated
 * buffers. Flames also drive a few warm point lights.
 */
function PyroLayerImpl({ fixtures, quality, stage, registry }: Props): React.JSX.Element | null {
  const units = useMemo(() => {
    const u: Record<PyroKind, Fixture[]> = { flammes: [], etincelles: [], co2: [], confettis: [] }
    for (const f of fixtures) if (isPyro(f.typeId)) u[f.typeId].push(f)
    return u
  }, [fixtures])
  // Buffers follow the number of units per kind, not their identities (a drag preview or an
  // edit makes a new fixture list without changing what must be allocated).
  const nFlames = units.flammes.length
  const nSparks = units.etincelles.length
  const nCo2 = units.co2.length
  const nConfettis = units.confettis.length
  const buffers = useMemo(
    () =>
      nFlames + nSparks + nCo2 + nConfettis > 0
        ? createBuffers(
            { flammes: nFlames, etincelles: nSparks, co2: nCo2, confettis: nConfettis },
            quality
          )
        : null,
    [nFlames, nSparks, nCo2, nConfettis, quality]
  )
  // Read by the frame loop (which writes into them).
  const live = useRef<Buffers | null>(null)
  useLayoutEffect(() => {
    live.current = buffers
    return () => {
      if (live.current === buffers) live.current = null
      if (!buffers) return
      buffers.flames.dispose()
      buffers.sparks.dispose()
      buffers.sparkHeads.dispose()
      buffers.co2.dispose()
      buffers.confetti.dispose()
      buffers.confettiMaterial.dispose()
    }
  }, [buffers])

  const lightCount = Math.min(FLAME_LIGHTS[quality], nFlames)
  const lights = useRef<(THREE.PointLight | null)[]>([])

  const scratch = useRef({
    shots: [] as PyroShot[],
    particle: createPyroParticle(),
    env: { ceiling: 0, main: NO_SONG_COLOR } as PyroEnv,
    color: new THREE.Color(),
    matrix: new Float32Array(16),
    tint: { r: 0, g: 0, b: 0 } as RGB,
    // Flame lights: level, position and light height per flame unit.
    glow: new Float32Array(0),
    xs: new Float32Array(0),
    zs: new Float32Array(0),
    ys: new Float32Array(0),
    picked: new Int32Array(Math.max(1, FLAME_LIGHTS.haute))
  })

  useFrame((state) => {
    const buffers = live.current
    if (!buffers) return
    const project = projectStore.getState().project
    const beat = uiStore.getState().playheadBeat
    // What the last beat fired ends its course, until the next song has the stage.
    const after = stageInterlude()?.changed === null ? interludeNow() : 0
    const sc = scratch.current
    if (sc.glow.length !== units.flammes.length) {
      // Only when flame units are added or removed, never per frame.
      const n = units.flammes.length
      sc.glow = new Float32Array(n)
      sc.xs = new Float32Array(n)
      sc.zs = new Float32Array(n)
      sc.ys = new Float32Array(n)
    }
    const { shots, particle: p, env } = sc
    env.ceiling = stage.trussHeight - RIG_MARGIN
    env.main = project.song ? project.song.mainColor : NO_SONG_COLOR
    const { flames, sparks, sparkHeads, co2, confetti } = buffers
    flames.count = 0
    sparks.count = 0
    sparkHeads.count = 0
    co2.count = 0
    let confettiCount = 0
    const counts = PYRO_PARTICLES[quality]

    // Flames.
    const nf = counts.flammes
    for (let u = 0; u < units.flammes.length; u++) {
      const f = units.flammes[u]
      pyroShotsAfter(project, f.id, beat, after, shots)
      let glow = 0
      let height = 0
      for (let s = Math.max(0, shots.length - MAX_SHOTS); s < shots.length; s++) {
        const shot = shots[s]
        const g = flameGlow(shot)
        if (g > glow) {
          glow = g
          height = shot.height
        }
        for (let i = 0; i < nf; i++) {
          pyroParticle('flammes', shot, i, nf, env, p)
          if (p.a <= 0) continue
          flames.push(f.position.x + p.x, p.y, f.position.z + p.z, p.r, p.g, p.b, p.a, p.size)
        }
      }
      sc.glow[u] = glow
      sc.xs[u] = f.position.x
      sc.zs[u] = f.position.z
      sc.ys[u] = PYRO_NOZZLE_Y.flammes + Math.min(height, env.ceiling) * 0.45
    }

    // Sparks: a streak along the velocity and a small glowing head.
    const ns = counts.etincelles
    for (const f of units.etincelles) {
      pyroShotsAfter(project, f.id, beat, after, shots)
      for (let s = Math.max(0, shots.length - MAX_SHOTS); s < shots.length; s++) {
        for (let i = 0; i < ns; i++) {
          pyroParticle('etincelles', shots[s], i, ns, env, p)
          if (p.a <= 0) continue
          const x = f.position.x + p.x
          const z = f.position.z + p.z
          sparks.push(
            x,
            p.y,
            z,
            x - p.vx * STREAK_SEC,
            Math.max(0, p.y - p.vy * STREAK_SEC),
            z - p.vz * STREAK_SEC,
            p.r,
            p.g,
            p.b,
            p.a
          )
          sparkHeads.push(x, p.y, z, p.r, p.g, p.b, p.a * 0.6, p.size)
        }
      }
    }

    // CO₂: white, tinted by the beams that cross the plume.
    const nc = counts.co2
    const co2Mid = (PYRO_NOZZLE_Y.co2 + co2JetTop(env)) / 2
    for (const f of units.co2) {
      pyroShotsAfter(project, f.id, beat, after, shots)
      if (shots.length === 0) continue
      // Sampled halfway up the jet (lower under a low rig).
      beamTint(registry, f.position.x, co2Mid, f.position.z, sc.tint)
      const r = CO2_WHITE + CO2_TINT * Math.min(1, sc.tint.r)
      const g = CO2_WHITE + CO2_TINT * Math.min(1, sc.tint.g)
      const b = CO2_WHITE + CO2_TINT * Math.min(1, sc.tint.b)
      for (let s = Math.max(0, shots.length - MAX_SHOTS); s < shots.length; s++) {
        for (let i = 0; i < nc; i++) {
          pyroParticle('co2', shots[s], i, nc, env, p)
          if (p.a <= 0) continue
          co2.push(f.position.x + p.x, p.y, f.position.z + p.z, r, g, b, p.a, p.size)
        }
      }
    }

    // Confettis: instanced paper, tumbling (scale fades them out).
    const nk = counts.confettis
    const m = sc.matrix
    const mat = confetti.instanceMatrix.array as Float32Array
    const col = (confetti.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array
    for (const f of units.confettis) {
      pyroShotsAfter(project, f.id, beat, after, shots)
      for (let s = Math.max(0, shots.length - MAX_SHOTS); s < shots.length; s++) {
        for (let i = 0; i < nk; i++) {
          pyroParticle('confettis', shots[s], i, nk, env, p)
          if (p.a <= 0) continue
          const k = p.size * p.a
          const cx = Math.cos(p.rx)
          const sx = Math.sin(p.rx)
          const cy = Math.cos(p.ry)
          const sy = Math.sin(p.ry)
          // Ry · Rx · scale, column-major.
          m[0] = cy * k
          m[1] = 0
          m[2] = -sy * k
          m[3] = 0
          m[4] = sy * sx * k
          m[5] = cx * k
          m[6] = cy * sx * k
          m[7] = 0
          m[8] = sy * cx * k
          m[9] = -sx * k
          m[10] = cy * cx * k
          m[11] = 0
          // Lying confetti float a hair above the floor.
          m[12] = f.position.x + p.x
          m[13] = Math.max(0.004, p.y)
          m[14] = f.position.z + p.z
          m[15] = 1
          mat.set(m, confettiCount * 16)
          sc.color.setRGB(p.r, p.g, p.b, THREE.SRGBColorSpace)
          col[confettiCount * 3] = sc.color.r
          col[confettiCount * 3 + 1] = sc.color.g
          col[confettiCount * 3 + 2] = sc.color.b
          confettiCount++
        }
      }
    }

    const viewportH = state.gl.domElement.height
    flames.commit(viewportH)
    sparks.commit()
    sparkHeads.commit(viewportH)
    co2.commit(viewportH)
    confetti.count = confettiCount
    if (confettiCount > 0) {
      upload(confetti.instanceMatrix, confettiCount * 16)
      upload(confetti.instanceColor as THREE.InstancedBufferAttribute, confettiCount * 3)
    }

    // Flame lights: the lit flames nearest the stage centre.
    if (lightCount > 0) {
      const lit = pickNearestLit(sc.glow, sc.xs, sc.zs, 0, -stage.depth / 2, lightCount, sc.picked)
      for (let k = 0; k < lightCount; k++) {
        const light = lights.current[k]
        if (!light) continue
        if (k >= lit) {
          light.intensity = 0
          continue
        }
        const u = sc.picked[k]
        light.position.set(sc.xs[u], sc.ys[u], sc.zs[u] + 0.3)
        light.intensity = FLAME_LIGHT_CD * sc.glow[u]
      }
    }
  })

  if (!buffers) return null
  return (
    <>
      <primitive object={buffers.co2.points} />
      <primitive object={buffers.flames.points} />
      <primitive object={buffers.sparks.lines} />
      <primitive object={buffers.sparkHeads.points} />
      <primitive object={buffers.confetti} />
      {/* One light per flame unit up to the quality's pool (see FLAME_LIGHTS). */}
      <group key={`${quality}:${lightCount}`}>
        {Array.from({ length: lightCount }, (_, k) => (
          <pointLight
            key={k}
            ref={(l) => {
              lights.current[k] = l
            }}
            color={FLAME_LIGHT_COLOR}
            intensity={0}
            decay={2}
            distance={0}
          />
        ))}
      </group>
    </>
  )
}

/**
 * Sum of the colours of the visible beams passing near (x, y, z), weighted by level and
 * closeness (sRGB, written into `out`). Allocates nothing.
 */
function beamTint(registry: BeamRegistry, x: number, y: number, z: number, out: RGB): RGB {
  out.r = 0
  out.g = 0
  out.b = 0
  for (const s of registry.slots) {
    if (!(s.score > 0)) continue
    const vx = x - s.origin.x
    const vy = y - s.origin.y
    const vz = z - s.origin.z
    const t = vx * s.direction.x + vy * s.direction.y + vz * s.direction.z
    if (t <= 0) continue
    const off = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - t * t))
    const reach = t * Math.tan(Math.min(s.angle, 1.2)) + 1.2
    const w = s.score * Math.max(0, 1 - off / reach)
    out.r += s.color.r * w
    out.g += s.color.g * w
    out.b += s.color.b * w
  }
  return out
}

/** Re-renders only when its units, the quality or the stage size change. */
export const PyroLayer = memo(
  PyroLayerImpl,
  (a, b) =>
    a.fixtures === b.fixtures &&
    a.quality === b.quality &&
    a.registry === b.registry &&
    a.stage.trussHeight === b.stage.trussHeight &&
    a.stage.depth === b.stage.depth
)
