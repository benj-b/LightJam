import type { FixtureState, RGB, Vec3 } from '@core/model/types'
import type { FixtureType } from '@core/fixtures/library'

export interface BeamProps {
  visible: boolean
  color: RGB
  /** 0..1, from the intensity (haze is applied by the renderer). */
  opacity: number
  /** Full beam angle in degrees. */
  angleDeg: number
  /** Unit vector in world space. */
  direction: Vec3
}

const DEG = Math.PI / 180

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/**
 * Approximate colour of a black body at `kelvin` (Tanner Helland's fit), 0..1 per channel.
 * Writes into `out` when given.
 */
export function kelvinToRgb(kelvin: number, out: RGB = { r: 0, g: 0, b: 0 }): RGB {
  const t = Math.min(Math.max(kelvin, 1000), 40000) / 100
  let r: number
  let g: number
  let b: number
  if (t <= 66) {
    r = 255
    g = 99.4708025861 * Math.log(t) - 161.1195681661
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592)
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492)
    b = 255
  }
  out.r = clamp01(r / 255)
  out.g = clamp01(g / 255)
  out.b = clamp01(b / 255)
  return out
}

/** Writes the world direction of absolute pan/tilt (degrees) into `out`. */
export function aimDirection(pan: number, tilt: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const p = pan * DEG
  const t = tilt * DEG
  const c = Math.cos(t)
  out.x = Math.sin(p) * c
  out.y = Math.sin(t)
  out.z = -Math.cos(p) * c
  return out
}

/** True while a strobing fixture is in the "on" half of its period. */
export function strobeOn(strobeHz: number, time: number): boolean {
  if (strobeHz <= 0) return true
  const phase = time * strobeHz
  return phase - Math.floor(phase) < 0.5
}

export function createBeamProps(): BeamProps {
  return {
    visible: false,
    color: { r: 1, g: 1, b: 1 },
    opacity: 0,
    angleDeg: 0,
    direction: { x: 0, y: -1, z: 0 }
  }
}

/**
 * Visual properties of a fixture's beam at wall-clock `time` (seconds).
 * Pass `out` to reuse an object in per-frame code (no allocation).
 */
export function beamProps(
  state: FixtureState,
  type: FixtureType,
  time: number,
  out: BeamProps = createBeamProps()
): BeamProps {
  const intensity = clamp01(state.intensity)
  out.visible = intensity > 0 && strobeOn(state.strobeHz, time)
  out.opacity = intensity
  if (state.colorTemp !== null) kelvinToRgb(state.colorTemp, out.color)
  else {
    out.color.r = state.color.r
    out.color.g = state.color.g
    out.color.b = state.color.b
  }
  // Effects may ask for a zoom the fixture cannot reach.
  out.angleDeg = Math.min(Math.max(state.zoom, type.beamAngle.min), type.beamAngle.max)
  aimDirection(state.pan, state.tilt, out.direction)
  return out
}
