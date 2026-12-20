import { DRUM_GRIPS, type V3 } from '@core/anim/playing'
import { handTargets } from '@core/stage/memberSpots'

/**
 * Drum sticks held at the pose engine's hand targets (grips). Each stroke has a direction from
 * its grip to where the tip lands on the kit (`STICK_TIPS`, see `KIT`); a stick between strokes
 * takes the blend of the strokes' directions weighted by how close the grip is to theirs, and
 * the wrist pitches it up with the hand's lift, so the tip rises more than the hand. Pure and
 * allocation-free (per-frame use).
 */

export const STICK_LENGTH = 0.4
/** Grip distance from the butt end. */
export const STICK_GRIP = 0.12
/** Tip distance from the grip. */
export const STICK_REACH = STICK_LENGTH - STICK_GRIP

/** Where the tips land (drummer's frame): drum head / cymbal top plus the stick's radius. */
export const STICK_TIPS = {
  snare: [0.297, 0.705, 0.612],
  hihat: [0.431, 0.935, 0.408],
  crash: [0.236, 1.298, 0.579],
  ride: [-0.532, 1.013, 0.681],
  /** Right stick at rest (no song): on the floor tom. */
  floorTom: [-0.392, 0.585, 0.408]
} as const satisfies Record<string, Readonly<V3>>

/** Tip rise per metre of hand lift, along the stick's up direction (wrist snap). */
const WRIST = 2.5
/** Squared-distance softening of the blend weights, m². */
const SOFT = 1e-4

interface Aim {
  grip: Readonly<V3>
  dir: V3
}

function aim(grip: Readonly<V3>, tip: Readonly<V3>): Aim {
  const dx = tip[0] - grip[0]
  const dy = tip[1] - grip[1]
  const dz = tip[2] - grip[2]
  const l = Math.hypot(dx, dy, dz)
  return { grip, dir: [dx / l, dy / l, dz / l] }
}

const REST = handTargets('batterie', true)
const LEFT: readonly Aim[] = [aim(DRUM_GRIPS.snare, STICK_TIPS.snare)]
const RIGHT: readonly Aim[] = [
  aim(DRUM_GRIPS.hihat, STICK_TIPS.hihat),
  aim(DRUM_GRIPS.crash, STICK_TIPS.crash),
  aim(DRUM_GRIPS.ride, STICK_TIPS.ride),
  aim(REST.right, STICK_TIPS.floorTom)
]

/** Unit direction grip → tip of the stick held at `grip` by `hand`. Fills and returns `out`. */
export function stickDirection(hand: 'left' | 'right', grip: Readonly<V3>, out: V3): V3 {
  const aims = hand === 'left' ? LEFT : RIGHT
  let sw = 0
  let x = 0
  let y = 0
  let z = 0
  let gy = 0
  for (let i = 0; i < aims.length; i++) {
    const a = aims[i]
    const dx = grip[0] - a.grip[0]
    const dy = grip[1] - a.grip[1]
    const dz = grip[2] - a.grip[2]
    const d2 = dx * dx + dy * dy + dz * dz + SOFT
    const w = 1 / (d2 * d2)
    sw += w
    x += w * a.dir[0]
    y += w * a.dir[1]
    z += w * a.dir[2]
    gy += w * a.grip[1]
  }
  const lift = Math.max(0, grip[1] - gy / sw)
  x /= sw
  y = y / sw + WRIST * lift
  z /= sw
  const l = Math.hypot(x, y, z)
  out[0] = x / l
  out[1] = y / l
  out[2] = z / l
  return out
}

/** Tip of the stick held at `grip` by `hand`. Fills and returns `out`. */
export function stickTip(hand: 'left' | 'right', grip: Readonly<V3>, out: V3): V3 {
  stickDirection(hand, grip, out)
  out[0] = grip[0] + out[0] * STICK_REACH
  out[1] = grip[1] + out[1] * STICK_REACH
  out[2] = grip[2] + out[2] * STICK_REACH
  return out
}
