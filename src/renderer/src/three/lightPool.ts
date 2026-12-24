import type { FixtureTypeId, RGB, Vec3 } from '@core/model/types'

/**
 * Tie-break between beams of equal level when sharing the real lights: lower first. The spots and
 * front lights are on the musicians; the washes light the stage, the beams mostly draw in the air;
 * strobes and blinders flash the audience.
 */
export const TYPE_PRIORITY: Record<FixtureTypeId, number> = {
  'lyre-spot': 0,
  'par-led': 0,
  'lyre-wash': 1,
  'wash-led': 1,
  'lyre-beam': 2,
  'barre-led': 2,
  strobe: 3,
  blinder: 3,
  // Special effects have no beam (a flame light comes with their 3D rendering).
  flammes: 4,
  etincelles: 4,
  co2: 4,
  confettis: 4
}

/** What one fixture's beam asks of the light pool this frame (mutated in place). */
export interface BeamSlot {
  /** Beam level when visible, 0 when not. */
  score: number
  priority: number
  origin: Vec3
  direction: Vec3
  /** sRGB 0..1. */
  color: RGB
  /** Candela. */
  intensity: number
  /** Half angle of the light cone, radians. */
  angle: number
}

export function createBeamSlot(): BeamSlot {
  return {
    score: 0,
    priority: 0,
    origin: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: -1, z: 0 },
    color: { r: 1, g: 1, b: 1 },
    intensity: 0,
    angle: 0.3
  }
}

/** Beams of the mounted fixtures; each fixture registers one slot while mounted. */
export class BeamRegistry {
  readonly slots: BeamSlot[] = []

  add(slot: BeamSlot): void {
    if (!this.slots.includes(slot)) this.slots.push(slot)
  }

  remove(slot: BeamSlot): void {
    const i = this.slots.indexOf(slot)
    if (i >= 0) this.slots.splice(i, 1)
  }
}

/** True when beam `a` should get a light before beam `b`. */
function before(
  scores: ArrayLike<number>,
  priorities: ArrayLike<number>,
  a: number,
  b: number
): boolean {
  if (scores[a] !== scores[b]) return scores[a] > scores[b]
  if (priorities[a] !== priorities[b]) return priorities[a] < priorities[b]
  return a < b
}

/**
 * Writes into `out` the indices of the (at most) `n` strongest visible beams (score > 0),
 * strongest first; ties go to the lower priority value, then to the lower index. Returns how
 * many were written. Allocates nothing.
 */
export function pickPoolBeams(
  scores: ArrayLike<number>,
  priorities: ArrayLike<number>,
  n: number,
  out: Int32Array
): number {
  const limit = Math.min(n, out.length)
  let count = 0
  while (count < limit) {
    let best = -1
    for (let i = 0; i < scores.length; i++) {
      if (!(scores[i] > 0)) continue
      let taken = false
      for (let k = 0; k < count; k++) {
        if (out[k] === i) {
          taken = true
          break
        }
      }
      if (taken) continue
      if (best < 0 || before(scores, priorities, i, best)) best = i
    }
    if (best < 0) break
    out[count++] = best
  }
  return count
}

/**
 * House/work light (hemisphere + front fill), in three's physical units. Chosen so that, with
 * ACES tone mapping, an unlit rig still shows the stage deck at ~35-60/255 in Face view.
 * `minLevel` is the fraction kept when the rig is fully lit, so beams still pop.
 */
/**
 * Level of the house light while the audience is lit between two songs: with lamps over it, the
 * stage stays dim; without real lights (« basse »), the house light does it all.
 */
export const AUDIENCE_LIGHT_LEVEL = { lamps: 0.45, alone: 1.4 }
export const HOUSE_LIGHT = { hemisphere: 4.5, fill: 5.5, minLevel: 0.2 }

/** Summed level of the visible beams (0 with no fixtures or a dark rig). */
export function rigLevel(registry: BeamRegistry): number {
  let sum = 0
  for (const s of registry.slots) sum += s.score
  return sum
}

/**
 * Level (minLevel..1) of the house light given the rig level: full when the rig is dark so the
 * stage stays readable, dimmed when the show lights take over.
 */
export function houseLightLevel(rig: number): number {
  return 1 - (1 - HOUSE_LIGHT.minLevel) * Math.min(1, Math.max(0, rig) / 3)
}

/**
 * Flame lights: writes into `out` the indices of the (at most) `n` lit flames (level > 0)
 * nearest to (`cx`, `cz`), nearest first; ties go to the lower index. Returns how many were
 * written. Allocates nothing.
 */
export function pickNearestLit(
  levels: ArrayLike<number>,
  xs: ArrayLike<number>,
  zs: ArrayLike<number>,
  cx: number,
  cz: number,
  n: number,
  out: Int32Array
): number {
  const limit = Math.min(n, out.length)
  let count = 0
  while (count < limit) {
    let best = -1
    let bestD = Infinity
    for (let i = 0; i < levels.length; i++) {
      if (!(levels[i] > 0)) continue
      let taken = false
      for (let k = 0; k < count; k++) {
        if (out[k] === i) {
          taken = true
          break
        }
      }
      if (taken) continue
      const d = (xs[i] - cx) * (xs[i] - cx) + (zs[i] - cz) * (zs[i] - cz)
      if (d < bestD) {
        best = i
        bestD = d
      }
    }
    if (best < 0) break
    out[count++] = best
  }
  return count
}
