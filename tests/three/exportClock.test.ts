import { describe, expect, it } from 'vitest'
import { SETTLE_SEC, exportTicks } from '../../src/renderer/src/three/exportClock'

describe('exportTicks', () => {
  it('the next frame of a run is one tick of 1/fps', () => {
    expect(exportTicks(2, 2 + 1 / 30, 30)).toEqual([1 / 30])
    // Frame times computed as start + i / fps, as the export does.
    expect(exportTicks(3 + 9 / 60, 3 + 10 / 60, 60)).toEqual([1 / 60])
  })

  it('the same time again is one tick of 0 (the image does not change)', () => {
    expect(exportTicks(5, 5, 30)).toEqual([0])
  })

  it('a first frame or a jump is a tick of 0, then a settling tick', () => {
    expect(exportTicks(null, 5, 30)).toEqual([0, SETTLE_SEC])
    expect(exportTicks(5, 9, 30)).toEqual([0, SETTLE_SEC])
    // Backwards, or two frames ahead, is a jump too.
    expect(exportTicks(5, 5 - 1 / 30, 30)).toEqual([0, SETTLE_SEC])
    expect(exportTicks(5, 5 + 2 / 30, 30)).toEqual([0, SETTLE_SEC])
  })

  it('the settling tick lets a house-light fade reach its target', () => {
    // SceneLights' fade: level += (target − level) · (1 − exp(−delta / 0.6)).
    expect(1 - Math.exp(-SETTLE_SEC / 0.6)).toBe(1)
  })
})
