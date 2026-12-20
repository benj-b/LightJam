import type { V3 } from './playing'

/**
 * Two-bone IK: elbow position for shoulder → hand with segment lengths `upper` and `fore`, bent
 * toward `hint` (a point: the elbow lies in the plane of shoulder, hand and hint, on the hint's
 * side of the shoulder–hand line). Out of reach: the arm is stretched straight toward the hand.
 * Too close (closer than |upper − fore|): the arm folds as far as it can. Writes into `out` and
 * returns it; allocates nothing.
 */
export function solveElbow(
  shoulder: V3,
  hand: V3,
  upper: number,
  fore: number,
  hint: V3,
  out: V3
): V3 {
  const sx = shoulder[0]
  const sy = shoulder[1]
  const sz = shoulder[2]
  let dx = hand[0] - sx
  let dy = hand[1] - sy
  let dz = hand[2] - sz
  let len = Math.hypot(dx, dy, dz)
  if (len < 1e-9) {
    // Hand on the shoulder: any axis will do, take the one toward the hint (or straight down).
    dx = hint[0] - sx
    dy = hint[1] - sy
    dz = hint[2] - sz
    len = Math.hypot(dx, dy, dz)
    if (len < 1e-9) {
      dx = 0
      dy = -1
      dz = 0
      len = 1
    }
  }
  // Unit axis shoulder → hand.
  const ux = dx / len
  const uy = dy / len
  const uz = dz / len
  if (len >= upper + fore) {
    out[0] = sx + ux * upper
    out[1] = sy + uy * upper
    out[2] = sz + uz * upper
    return out
  }
  const reach = Math.max(len, Math.abs(upper - fore))
  // Distance along the axis to the elbow's foot, and the elbow's distance from the axis.
  const a = (upper * upper - fore * fore + reach * reach) / (2 * reach)
  const h = Math.sqrt(Math.max(0, upper * upper - a * a))
  // Bend direction: the hint's component perpendicular to the axis.
  let vx = hint[0] - sx
  let vy = hint[1] - sy
  let vz = hint[2] - sz
  let k = vx * ux + vy * uy + vz * uz
  vx -= k * ux
  vy -= k * uy
  vz -= k * uz
  let vl = Math.hypot(vx, vy, vz)
  if (vl < 1e-9) {
    // Hint on the line: bend toward −y (or −z for a vertical arm), made perpendicular.
    vx = 0
    vy = Math.abs(uy) > 0.9 ? 0 : -1
    vz = Math.abs(uy) > 0.9 ? -1 : 0
    k = vx * ux + vy * uy + vz * uz
    vx -= k * ux
    vy -= k * uy
    vz -= k * uz
    vl = Math.hypot(vx, vy, vz)
  }
  out[0] = sx + ux * a + (vx / vl) * h
  out[1] = sy + uy * a + (vy / vl) * h
  out[2] = sz + uz * a + (vz / vl) * h
  return out
}
