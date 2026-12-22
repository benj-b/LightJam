import { describe, expect, it } from 'vitest'
import { joinCurves, sliceCurve } from '@core/effects/curve'
import { keyframeValue } from '@core/effects/evaluate'
import type { Keyframe } from '@core/model/types'

const k = (beat: number, value: Keyframe['value'], curve: Keyframe['curve'] = 'linear'): Keyframe => ({ id: `k${beat}${curve}`, beat, value, curve })
const CURVES: Record<string, Keyframe[]> = {
  linear: [k(2, 0), k(10, 1), k(30, 0.2)],
  step: [k(2, 0.3, 'step'), k(10, 1, 'step'), k(16, 0.5, 'step')],
  ease: [k(2, 0, 'ease'), k(24, 1, 'ease'), k(40, 0)],
  'ended early': [k(2, 0), k(6, 1)],
  'with an end': [k(2, 0), k(12, 1, 'end'), k(20, 0.4), k(28, 0.8, 'end')],
  'a jump': [k(2, 0), k(8, 1, 'end'), k(8, 0.2), k(20, 0.9)],
  colour: [k(2, { r: 0, g: 0, b: 1 }, 'ease'), k(20, { r: 1, g: 0, b: 0 })],
  'on the bounds': [k(8, 0.2), k(16, 0.9), k(24, 0.1)],
  after: [k(20, 0.5)],
  none: []
}
/** The difference between two values; infinite when only one of the curves responds. */
function gap(a: Keyframe['value'] | undefined, b: Keyframe['value'] | undefined): number {
  if (a === undefined || b === undefined) return a === b ? 0 : Infinity
  if (typeof a === 'number' || typeof b === 'number') return Math.abs((a as number) - (b as number))
  return Math.max(...Object.keys(a).map((c) => Math.abs((a as never)[c] - (b as never)[c])))
}

describe('an end point', () => {
  it('the curve reaches it, then no longer responds until the next point', () => {
    const c = [k(0, 0), k(4, 1, 'end'), k(8, 0.5)]
    expect(keyframeValue(c, 2)).toBeCloseTo(0.5)
    expect(keyframeValue(c, 3.999)).toBeCloseTo(1, 2)
    expect([4, 6, 7.99].map((t) => keyframeValue(c, t))).toEqual([undefined, undefined, undefined])
    expect(keyframeValue(c, 9)).toBe(0.5)
  })
})

describe('cutting a curve', () => {
  it.each(Object.entries(CURVES))('%s: the same values inside, no response outside', (_, curve) => {
    for (const [a, b] of [[8, 16], [0, 16], [5, 9.5], [16, 24], [12, 13], [30, 44]]) {
      const cut = sliceCurve(curve, a, b)
      for (let t = 0.03; t < 50; t += 0.37) expect(gap(keyframeValue(cut, t), t >= a && t < b ? keyframeValue(curve, t) : undefined), `[${a}, ${b}) at ${t}`).toBeLessThan(0.015)
    }
  })

  it.each(Object.entries(CURVES))('%s: cut in three and joined, unchanged', (_, curve) => {
    const again = joinCurves(sliceCurve(curve, -Infinity, 8), sliceCurve(curve, 8, 16), sliceCurve(curve, 16, Infinity))
    for (let t = 0.03; t < 50; t += 0.37) expect(gap(keyframeValue(again, t), keyframeValue(curve, t)), `${t}`).toBeLessThan(0.015)
    expect(new Set(again.map((x) => x.id)).size).toBe(again.length)
  })

  it('does not touch the curve it cuts, nor add points where none is needed', () => {
    const curve = [k(0, 0), k(8, 1), k(16, 0)]
    const before = structuredClone(curve)
    expect(joinCurves(sliceCurve(curve, -Infinity, 8), sliceCurve(curve, 8, Infinity))).toEqual(before)
    expect(curve).toEqual(before)
  })
})
