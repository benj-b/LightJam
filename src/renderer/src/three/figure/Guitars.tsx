import * as THREE from 'three'
import type { BassShape, Finish, GuitarShape } from '@core/model/types'
import { FINISH_COLORS } from '@core/model/memberLook'
import { standardMaterial } from './materialCache'
import { STAND_BODY_Y, STAND_BODY_Z, STAND_LEAN } from './guitarStand'

/**
 * Guitar and bass models. Local frame: body around the origin, neck along +x, face toward +z,
 * metres. Body outlines are extruded once per shape and shared by every figure.
 */

export type StringShape = GuitarShape | BassShape

interface ShapeSpec {
  /** Outline in the x/y plane (y+ = the upper horn, toward the player's head). */
  outline(s: THREE.Shape): void
  /** Neck joint, x. */
  joint: number
  depth: number
  neck: number
  /** Headstock length, width, and angle (rad) relative to the neck. */
  head: [number, number, number]
}

const strat =
  (k: number) =>
  (s: THREE.Shape): void => {
    const m = (x: number, y: number): [number, number] => [x * k, y * k]
    s.moveTo(...m(0.2, 0.03))
    s.bezierCurveTo(...m(0.1, 0.04), ...m(0.12, 0.12), ...m(0.25, 0.15))
    s.bezierCurveTo(...m(0.22, 0.19), ...m(0.1, 0.17), ...m(0.03, 0.14))
    s.bezierCurveTo(...m(-0.02, 0.12), ...m(-0.06, 0.17), ...m(-0.14, 0.17))
    s.bezierCurveTo(...m(-0.26, 0.17), ...m(-0.29, 0.06), ...m(-0.28, 0))
    s.bezierCurveTo(...m(-0.29, -0.06), ...m(-0.26, -0.17), ...m(-0.14, -0.17))
    s.bezierCurveTo(...m(-0.06, -0.17), ...m(-0.02, -0.12), ...m(0.03, -0.135))
    s.bezierCurveTo(...m(0.09, -0.15), ...m(0.18, -0.15), ...m(0.2, -0.11))
    s.bezierCurveTo(...m(0.13, -0.09), ...m(0.12, -0.04), ...m(0.2, -0.03))
  }

const SPECS: Record<StringShape, ShapeSpec> = {
  strat: { outline: strat(1), joint: 0.2, depth: 0.05, neck: 0.56, head: [0.17, 0.06, 0] },
  lespaul: {
    outline(s) {
      s.moveTo(0.18, 0.03)
      s.bezierCurveTo(0.19, 0.1, 0.1, 0.155, 0.02, 0.145)
      s.bezierCurveTo(-0.04, 0.14, -0.06, 0.175, -0.14, 0.175)
      s.bezierCurveTo(-0.25, 0.175, -0.28, 0.07, -0.28, 0)
      s.bezierCurveTo(-0.28, -0.07, -0.25, -0.175, -0.14, -0.175)
      s.bezierCurveTo(-0.06, -0.175, -0.04, -0.14, 0.02, -0.145)
      s.bezierCurveTo(0.08, -0.15, 0.15, -0.14, 0.17, -0.1)
      s.bezierCurveTo(0.13, -0.08, 0.12, -0.04, 0.18, -0.03)
    },
    joint: 0.18,
    depth: 0.065,
    neck: 0.54,
    head: [0.14, 0.085, 0]
  },
  sg: {
    outline(s) {
      s.moveTo(0.2, 0.03)
      s.quadraticCurveTo(0.1, 0.04, 0.12, 0.08)
      s.lineTo(0.23, 0.14)
      s.lineTo(0.12, 0.15)
      s.bezierCurveTo(0.05, 0.155, 0.03, 0.12, -0.04, 0.125)
      s.bezierCurveTo(-0.1, 0.15, -0.2, 0.15, -0.24, 0.1)
      s.bezierCurveTo(-0.27, 0.06, -0.27, -0.06, -0.24, -0.1)
      s.bezierCurveTo(-0.2, -0.15, -0.1, -0.15, -0.04, -0.125)
      s.bezierCurveTo(0.03, -0.12, 0.05, -0.15, 0.12, -0.15)
      s.lineTo(0.21, -0.13)
      s.lineTo(0.12, -0.075)
      s.quadraticCurveTo(0.1, -0.04, 0.2, -0.03)
    },
    joint: 0.2,
    depth: 0.04,
    neck: 0.56,
    head: [0.14, 0.085, 0]
  },
  explorer: {
    outline(s) {
      s.moveTo(0.2, 0.035)
      s.lineTo(0.37, 0.095)
      s.lineTo(0.34, 0.135)
      s.lineTo(-0.05, 0.155)
      s.lineTo(-0.22, 0.02)
      s.lineTo(-0.27, 0.04)
      s.lineTo(-0.4, -0.16)
      s.lineTo(-0.06, -0.16)
      s.lineTo(0.12, -0.08)
      s.lineTo(0.2, -0.035)
    },
    joint: 0.2,
    depth: 0.045,
    neck: 0.56,
    head: [0.2, 0.055, -0.35]
  },
  precision: { outline: strat(1.14), joint: 0.228, depth: 0.05, neck: 0.78, head: [0.19, 0.07, 0] },
  thunderbird: {
    outline(s) {
      s.moveTo(0.22, 0.03)
      s.bezierCurveTo(0.3, 0.04, 0.4, 0.06, 0.43, 0.085)
      s.bezierCurveTo(0.41, 0.125, 0.25, 0.15, 0.12, 0.14)
      s.bezierCurveTo(0.0, 0.13, -0.04, 0.11, -0.1, 0.13)
      s.bezierCurveTo(-0.2, 0.17, -0.34, 0.14, -0.36, 0.04)
      s.bezierCurveTo(-0.37, -0.06, -0.3, -0.18, -0.16, -0.18)
      s.bezierCurveTo(-0.04, -0.18, 0.02, -0.12, 0.08, -0.1)
      s.bezierCurveTo(0.14, -0.09, 0.18, -0.06, 0.22, -0.03)
    },
    joint: 0.22,
    depth: 0.045,
    neck: 0.8,
    head: [0.2, 0.06, -0.2]
  }
}

interface BodyGeometry {
  geometry: THREE.BufferGeometry
  /** Centre of the outline's bounding box (x, y), for the sunburst's inner layer. */
  center: [number, number]
}

const bodies = new Map<StringShape, BodyGeometry>()

/** Extruded body of a shape, centred in z (built once, shared, never disposed). */
function bodyGeometry(shape: StringShape): BodyGeometry {
  let b = bodies.get(shape)
  if (!b) {
    const spec = SPECS[shape]
    const outline = new THREE.Shape()
    spec.outline(outline)
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth: spec.depth,
      bevelEnabled: false,
      curveSegments: 4
    })
    geometry.translate(0, 0, -spec.depth / 2)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox as THREE.Box3
    b = { geometry, center: [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2] }
    bodies.set(shape, b)
  }
  return b
}

const SUNBURST_INNER = 0.74
const neckWood = standardMaterial('#3b2414', { rough: 0.6 })
const fretboard = standardMaterial('#1c120c', { rough: 0.7 })
const hardware = standardMaterial('#141416', { rough: 0.5 })
const chromeBits = standardMaterial('#c9ccd2', { metal: 0.9, rough: 0.25 })

/** Total length from the body's butt end to the headstock tip (for stands). */
function headstockReach(shape: StringShape): number {
  const spec = SPECS[shape]
  return spec.joint + spec.neck + spec.head[0]
}

export function StringInstrument({
  shape,
  finish
}: {
  shape: StringShape
  finish: Finish
}): React.JSX.Element {
  const spec = SPECS[shape]
  const { geometry, center } = bodyGeometry(shape)
  const colors = FINISH_COLORS[finish]
  const sunburst = colors.edge !== colors.body
  const lacquer = (c: string): THREE.MeshStandardMaterial =>
    standardMaterial(c, { metal: 0.1, rough: 0.3 })
  const front = spec.depth / 2
  const [headLength, headWidth, headAngle] = spec.head
  const neckEnd = spec.joint + spec.neck
  const bass = shape === 'precision' || shape === 'thunderbird'
  return (
    <group>
      <mesh
        geometry={geometry}
        material={lacquer(sunburst ? colors.edge : colors.body)}
        castShadow
      />
      {sunburst && (
        // Lighter centre, slightly proud of the darker edge: two tones from the centre outward.
        <mesh
          geometry={geometry}
          material={lacquer(colors.body)}
          position={[center[0] * (1 - SUNBURST_INNER), center[1] * (1 - SUNBURST_INNER), 0.003]}
          scale={[SUNBURST_INNER, SUNBURST_INNER, 1]}
        />
      )}
      {/* Pickups and bridge */}
      {[0.12, 0.25].map((d) => (
        <mesh key={d} position={[spec.joint - d, 0, front + 0.006]} material={hardware}>
          <boxGeometry args={[bass ? 0.05 : 0.035, bass ? 0.09 : 0.075, 0.012]} />
        </mesh>
      ))}
      <mesh position={[spec.joint - 0.36, 0, front + 0.006]} material={chromeBits}>
        <boxGeometry args={[0.03, bass ? 0.1 : 0.08, 0.012]} />
      </mesh>
      {/* Neck, from inside the body to the headstock */}
      <mesh
        position={[spec.joint - 0.04 + (spec.neck + 0.04) / 2, 0, front - 0.01]}
        material={neckWood}
      >
        <boxGeometry args={[spec.neck + 0.04, bass ? 0.052 : 0.046, 0.03]} />
      </mesh>
      <mesh position={[spec.joint + spec.neck / 2, 0, front + 0.008]} material={fretboard}>
        <boxGeometry args={[spec.neck, bass ? 0.05 : 0.044, 0.006]} />
      </mesh>
      <group position={[neckEnd, 0, front - 0.01]} rotation-z={headAngle}>
        <mesh position={[headLength / 2, headAngle < 0 ? -0.01 : 0.008, 0]} material={hardware}>
          <boxGeometry args={[headLength, headWidth, 0.022]} />
        </mesh>
      </group>
    </group>
  )
}

/**
 * Guitar or bass standing on a floor stand, neck up, leaning back. Local frame of the stand:
 * face toward +z; `faceYaw` turns the instrument on its stand. Without `withInstrument` only the
 * stand is drawn (the instrument was taken: see `guitarOnStandMatrix` in `guitarStand`).
 */
export function StringInstrumentOnStand({
  shape,
  finish,
  faceYaw,
  withInstrument = true
}: {
  shape: StringShape
  finish: Finish
  faceYaw: number
  withInstrument?: boolean
}): React.JSX.Element {
  const top = STAND_BODY_Y + headstockReach(shape) * 0.82
  return (
    <group rotation-y={faceYaw}>
      {/* Stand: two front legs to the cradle, a back post to the neck rest */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.09, 0.08, 0.06]} rotation-z={s * 0.9} material={hardware}>
          <boxGeometry args={[0.02, 0.2, 0.02]} />
        </mesh>
      ))}
      <mesh position={[0, 0.15, 0.06]} material={hardware}>
        <boxGeometry args={[0.26, 0.025, 0.06]} />
      </mesh>
      <mesh position={[0, top / 2, -0.12]} rotation-x={-0.02} material={hardware}>
        <boxGeometry args={[0.022, top, 0.022]} />
      </mesh>
      <mesh position={[0, 0.02, -0.06]} material={hardware}>
        <boxGeometry args={[0.04, 0.03, 0.3]} />
      </mesh>
      {withInstrument && (
        <group position={[0, STAND_BODY_Y, STAND_BODY_Z]} rotation-x={-STAND_LEAN}>
          <group rotation-z={Math.PI / 2}>
            <StringInstrument shape={shape} finish={finish} />
          </group>
        </group>
      )}
    </group>
  )
}
