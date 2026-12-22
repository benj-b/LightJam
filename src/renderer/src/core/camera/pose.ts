import type { CameraPose, SectionShot, Vec3 } from '../model/types'

/** Vertical field of view of the video camera, in degrees. */
export const VIDEO_FOV = 45
/** Distances to the target, in metres: those of the 3D view. */
const MIN_DISTANCE = 1.5
const MAX_DISTANCE = 90
/** Angle from the vertical: never quite above the target, nor under it. */
const MIN_POLAR = 1e-3
const MAX_POLAR = Math.PI * 0.495
/** The camera stays this far above the floor. */
const MIN_HEIGHT = 0.1
/** Farthest coordinate accepted from a file. */
const MAX_COORD = 1000

interface Orbit {
  /** Around the vertical axis: 0 in front of the target (+z). */
  azimuth: number
  polar: number
  distance: number
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

function orbitOf({ position: p, target: t }: CameraPose): Orbit {
  const x = p.x - t.x
  const y = p.y - t.y
  const z = p.z - t.z
  return {
    azimuth: Math.atan2(x, z),
    polar: Math.atan2(Math.hypot(x, z), y),
    distance: Math.hypot(x, y, z)
  }
}

function poseOf({ azimuth, polar, distance }: Orbit, target: Vec3): CameraPose {
  const h = distance * Math.sin(polar)
  return {
    position: {
      x: target.x + h * Math.sin(azimuth),
      y: target.y + distance * Math.cos(polar),
      z: target.z + h * Math.cos(azimuth)
    },
    target: { ...target }
  }
}

/** Raised as a whole when the camera or its target would be under the floor. */
function aboveFloor({ position, target }: CameraPose): CameraPose {
  const lift = Math.max(0, MIN_HEIGHT - position.y, -target.y)
  return {
    position: { ...position, y: position.y + lift },
    target: { ...target, y: target.y + lift }
  }
}

/** The camera turned around its target by a drag of (dx, dy) pixels in an image `height` high. */
export function orbitPose(pose: CameraPose, dx: number, dy: number, height: number): CameraPose {
  const o = orbitOf(pose)
  const turn = (2 * Math.PI) / height
  return aboveFloor(
    poseOf(
      {
        azimuth: o.azimuth - dx * turn,
        polar: clamp(o.polar - dy * turn, MIN_POLAR, MAX_POLAR),
        distance: o.distance
      },
      pose.target
    )
  )
}

/** The camera and its target shifted so that the image follows a drag of (dx, dy) pixels. */
export function panPose(pose: CameraPose, dx: number, dy: number, height: number): CameraPose {
  const { azimuth, polar, distance } = orbitOf(pose)
  const metres = (2 * distance * Math.tan((VIDEO_FOV * Math.PI) / 360)) / height
  const right = -dx * metres
  const up = dy * metres
  const shift: Vec3 = {
    x: right * Math.cos(azimuth) - up * Math.cos(polar) * Math.sin(azimuth),
    y: up * Math.sin(polar),
    z: -right * Math.sin(azimuth) - up * Math.cos(polar) * Math.cos(azimuth)
  }
  const add = (v: Vec3): Vec3 => ({ x: v.x + shift.x, y: v.y + shift.y, z: v.z + shift.z })
  return aboveFloor({ position: add(pose.position), target: add(pose.target) })
}

/** The camera closer to its target, or further, by a wheel move of `deltaY` pixels. */
export function zoomPose(pose: CameraPose, deltaY: number): CameraPose {
  const o = orbitOf(pose)
  const distance = clamp(o.distance * Math.exp(deltaY * 0.001), MIN_DISTANCE, MAX_DISTANCE)
  return aboveFloor(poseOf({ ...o, distance }, pose.target))
}

/**
 * The camera a share `k` (0 to 1) of the way from `a` to `b`: it turns around its target by the
 * shorter side while the target, the height angle and the distance glide, so that two opposite
 * viewpoints are not joined through the band.
 */
export function blendPoses(a: CameraPose, b: CameraPose, k: number): CameraPose {
  if (k <= 0) return a
  if (k >= 1) return b
  const from = orbitOf(a)
  const to = orbitOf(b)
  // Right above its target, a camera has no side: it takes the other one's.
  if (Math.sin(from.polar) < 0.01) from.azimuth = to.azimuth
  if (Math.sin(to.polar) < 0.01) to.azimuth = from.azimuth
  const turn = to.azimuth - from.azimuth
  const shorter = turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))
  const mix = (x: number, y: number): number => x + (y - x) * k
  return poseOf(
    {
      azimuth: from.azimuth + shorter * k,
      polar: mix(from.polar, to.polar),
      distance: mix(from.distance, to.distance)
    },
    {
      x: mix(a.target.x, b.target.x),
      y: mix(a.target.y, b.target.y),
      z: mix(a.target.z, b.target.z)
    }
  )
}

/** The shot of the second half of a cut section: the framing the first half ends on. */
export function restOfShot(shot: SectionShot): SectionShot {
  return { from: structuredClone(shot.to ?? shot.from) }
}

function readVec(raw: unknown): Vec3 | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { x, y, z } = raw as Record<string, unknown>
  const ok = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD
  return ok(x) && ok(y) && ok(z) ? { x, y, z } : null
}

function readPose(raw: unknown): CameraPose | null {
  if (typeof raw !== 'object' || raw === null) return null
  const position = readVec((raw as Record<string, unknown>).position)
  const target = readVec((raw as Record<string, unknown>).target)
  if (!position || !target) return null
  return orbitOf({ position, target }).distance > 0.01 ? { position, target } : null
}

/** A shot read from a file, or null (automatic) when its framing is damaged. */
export function sanitizeShot(raw: unknown): SectionShot | null {
  if (typeof raw !== 'object' || raw === null) return null
  const from = readPose((raw as Record<string, unknown>).from)
  const to = readPose((raw as Record<string, unknown>).to)
  if (!from) return null
  return to ? { from, to } : { from }
}
