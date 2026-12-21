import type { Mount, Stage, Vec3 } from '../model/types'

export type Placeable = { kind: 'member' } | { kind: 'fixture'; mount: Mount }

/** Fixtures may sit this far in front of the stage edge (front truss, as in the kits). */
export const FLOOR_FIXTURE_FRONT = 0.5
const MAX_RAY_DISTANCE = 200
const ROTATION_STEP = Math.PI / 12

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

export function snap5cm(v: number): number {
  return Math.round(v * 20) / 20
}

/** Largest z allowed on the stage: FLOOR_FIXTURE_FRONT for a fixture, 0 (the stage edge) for a member. */
export function stageFront(kind: 'member' | 'fixture'): number {
  return kind === 'fixture' ? FLOOR_FIXTURE_FRONT : 0
}

/** Clamp x/z to the stage for the 2D plan rules (fixture: front up to FLOOR_FIXTURE_FRONT, member: 0). */
export function clampToStage(
  kind: 'member' | 'fixture',
  x: number,
  z: number,
  stage: Pick<Stage, 'width' | 'depth'>
): { x: number; z: number } {
  const front = stageFront(kind)
  return {
    x: clamp(x, -stage.width / 2, stage.width / 2),
    z: clamp(z, -stage.depth, front)
  }
}

/** 3D rules: floor items move in x/z (snapped then clamped); hung fixtures move in x only. y always from `from`. */
export function placeOnStage(
  item: Placeable,
  from: Vec3,
  wanted: { x: number; z: number },
  stage: Pick<Stage, 'width' | 'depth'>
): Vec3 {
  const hung = item.kind === 'fixture' && item.mount !== 'sol'
  if (hung) {
    return { x: clamp(snap5cm(wanted.x), -stage.width / 2, stage.width / 2), y: from.y, z: from.z }
  }
  const c = clampToStage(item.kind, snap5cm(wanted.x), snap5cm(wanted.z), stage)
  return { x: c.x, y: from.y, z: c.z }
}

export interface DragPlane {
  point: Vec3
  normal: Vec3
}

/** Floor items: horizontal plane through `at`; hung fixtures: vertical plane z = at.z. */
export function dragPlane(item: Placeable, at: Vec3): DragPlane {
  const hung = item.kind === 'fixture' && item.mount !== 'sol'
  return { point: { ...at }, normal: hung ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 } }
}

/** Null when the ray is parallel (|n·d| < 1e-6), the hit is behind the origin, or farther than 200 m. */
export function rayPlaneHit(origin: Vec3, dir: Vec3, plane: DragPlane): Vec3 | null {
  const n = plane.normal
  const denom = n.x * dir.x + n.y * dir.y + n.z * dir.z
  if (Math.abs(denom) < 1e-6) return null
  const t =
    ((plane.point.x - origin.x) * n.x +
      (plane.point.y - origin.y) * n.y +
      (plane.point.z - origin.z) * n.z) /
    denom
  if (t < 0 || t > MAX_RAY_DISTANCE) return null
  return { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t }
}

/** Wrap to [−π, π]. */
export function wrapAngle(a: number): number {
  const twoPi = 2 * Math.PI
  let r = a - twoPi * Math.round(a / twoPi)
  if (r < -Math.PI) r += twoPi
  if (r > Math.PI) r -= twoPi
  return r
}

/** Angles closer than this (rad) are the same: the knob, wheel and inspector differ by ulps. */
const ANGLE_EPS = 1e-9

/** True when two angles differ by more than rounding noise (modulo a full turn). */
export const angleChanged = (a: number, b: number): boolean =>
  Math.abs(wrapAngle(a - b)) > ANGLE_EPS

/** rotationY making a member at `center` face `toward` (θ = atan2(dx, dz)); snapped to `stepDeg` unless null; wrapped. */
export function facingAngle(
  center: Vec3,
  toward: { x: number; z: number },
  stepDeg: number | null
): number {
  let theta = Math.atan2(toward.x - center.x, toward.z - center.z)
  if (stepDeg !== null) {
    const step = (stepDeg * Math.PI) / 180
    theta = Math.round(theta / step) * step
  }
  return wrapAngle(theta)
}

/** Turn by `steps` × 15°, result snapped to a multiple of 15° and wrapped. */
export function rotateBySteps(rotationY: number, steps: number): number {
  const turned = rotationY + steps * ROTATION_STEP
  return wrapAngle(Math.round(turned / ROTATION_STEP) * ROTATION_STEP)
}
