import { describe, expect, it } from 'vitest'
import { solveElbow } from '@core/anim/arm'
import type { V3 } from '@core/anim/playing'

const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Component of `p − shoulder` perpendicular to the shoulder→hand line. */
function perp(shoulder: V3, hand: V3, p: V3): V3 {
  const d = sub(hand, shoulder)
  const len = Math.hypot(...d)
  const u: V3 = [d[0] / len, d[1] / len, d[2] / len]
  const v = sub(p, shoulder)
  const k = dot(v, u)
  return [v[0] - k * u[0], v[1] - k * u[1], v[2] - k * u[2]]
}

describe('solveElbow', () => {
  const shoulder: V3 = [-0.22, 1.42, 0]
  const upper = 0.3
  const fore = 0.28

  it('keeps both segment lengths for a reachable hand', () => {
    const hands: V3[] = [
      [-0.12, 1.0, 0.24],
      [0.2, 1.3, 0.3],
      [-0.3, 1.9, 0.25],
      [-0.22, 1.42, 0.1]
    ]
    for (const hand of hands) {
      const elbow: V3 = [0, 0, 0]
      solveElbow(shoulder, hand, upper, fore, [-1, 0.5, -0.5], elbow)
      expect(dist(elbow, shoulder)).toBeCloseTo(upper, 6)
      expect(dist(hand, elbow)).toBeCloseTo(fore, 6)
    }
  })

  it('bends toward the hint side of the shoulder–hand line', () => {
    const hand: V3 = [-0.12, 1.0, 0.24]
    for (const hint of [
      [-1, 1, 0],
      [1, 1, 0],
      [-0.2, 1.2, -1],
      [0, 0, 1]
    ] as V3[]) {
      const elbow: V3 = [0, 0, 0]
      solveElbow(shoulder, hand, upper, fore, hint, elbow)
      const side = dot(perp(shoulder, hand, elbow), perp(shoulder, hand, hint))
      expect(side).toBeGreaterThan(0)
    }
  })

  it('stretches straight toward an out-of-reach hand', () => {
    const hand: V3 = [0.6, 1.0, 0.8]
    const elbow: V3 = [0, 0, 0]
    solveElbow(shoulder, hand, upper, fore, [-1, 0, 0], elbow)
    expect(dist(elbow, shoulder)).toBeCloseTo(upper, 6)
    // On the segment: |shoulder→elbow| + |elbow→hand| = |shoulder→hand|.
    expect(dist(shoulder, elbow) + dist(elbow, hand)).toBeCloseTo(dist(shoulder, hand), 6)
  })

  it('returns `out`', () => {
    const out: V3 = [0, 0, 0]
    expect(solveElbow(shoulder, [-0.12, 1.0, 0.24], upper, fore, [-1, 0, 0], out)).toBe(out)
  })

  it('still returns a finite elbow when the hand is on the shoulder or the hint on the line', () => {
    const a: V3 = [0, 0, 0]
    solveElbow(shoulder, shoulder, upper, fore, [-1, 0, 0], a)
    expect(a.every(Number.isFinite)).toBe(true)
    const hand: V3 = [-0.22, 1.0, 0]
    const b: V3 = [0, 0, 0]
    solveElbow(shoulder, hand, upper, fore, [-0.22, 0.5, 0], b)
    expect(b.every(Number.isFinite)).toBe(true)
    expect(dist(b, shoulder)).toBeCloseTo(upper, 6)
    expect(dist(hand, b)).toBeCloseTo(fore, 6)
  })
})
