import { describe, expect, it } from 'vitest'
import {
  beatToX, xToBeat, visibleBars, clipRect, dragClip, MIN_CLIP_LENGTH
} from '../../../src/renderer/src/ui/timeline/geometry'
import { constantGrid, setMeterFrom, snapBeat } from '@core/time/beatGrid'
import type { Clip } from '@core/model/types'

const g = constantGrid(120, 60)

describe('timeline geometry', () => {
  it('xToBeat inverts beatToX', () => {
    const views = [{ zoom: 24, scrollBeat: 0 }, { zoom: 7.5, scrollBeat: 13.25 }, { zoom: 100, scrollBeat: -2 }]
    for (const view of views) {
      for (const b of [0, 1, 3.4, 17.125, 250]) {
        expect(xToBeat(beatToX(b, view), view)).toBeCloseTo(b, 10)
      }
    }
    expect(beatToX(4, { zoom: 24, scrollBeat: 2 })).toBe(48)
  })

  it('visibleBars follows a 6/8 meter change (bar 3 at beat 14)', () => {
    const h = setMeterFrom(g, 8, 6, 8)
    const view = { zoom: 10, scrollBeat: 0 }
    const bars = visibleBars(h, view, 300) // beats 0..30
    expect(bars.slice(0, 5).map((b) => [b.bar, b.beat])).toEqual([[0, 0], [1, 4], [2, 8], [3, 14], [4, 20]])
    expect(bars.find((b) => b.bar === 3)).toEqual({ bar: 3, beat: 14, x: 140 })
    expect(bars[bars.length - 1].beat).toBeLessThanOrEqual(30)
  })

  it('visibleBars only returns bars inside the window', () => {
    const view = { zoom: 10, scrollBeat: 21 }
    const bars = visibleBars(g, view, 100) // beats 21..31
    expect(bars.map((b) => b.bar)).toEqual([5, 6, 7])
    expect(bars[0]).toEqual({ bar: 5, beat: 20, x: -10 })
  })

  it('clipRect places the clip at its start with its length', () => {
    const clip: Clip = { id: 'c', effectId: 'niveau', start: 4, length: 2.5, params: {} }
    expect(clipRect(clip, { zoom: 24, scrollBeat: 1 })).toEqual({ x: 72, w: 60 })
  })

  it('dragClip snaps the start on move and the moved edge on resize', () => {
    const clip = { start: 4, length: 4 }
    const snap = (b: number): number => snapBeat(g, b, 'beat')
    expect(dragClip(clip, 'move', 3.4, snap)).toEqual({ start: 7, length: 4 })
    expect(dragClip(clip, 'move', -9, snap)).toEqual({ start: 0, length: 4 })
    expect(dragClip(clip, 'end', 1.6, snap)).toEqual({ start: 4, length: 6 })
    expect(dragClip(clip, 'start', -1.3, snap)).toEqual({ start: 3, length: 5 })
    // Never shorter than the minimum length.
    expect(dragClip(clip, 'end', -10, snap)).toEqual({ start: 4, length: MIN_CLIP_LENGTH })
    expect(dragClip(clip, 'start', 10, snap)).toEqual({ start: 8 - MIN_CLIP_LENGTH, length: MIN_CLIP_LENGTH })
  })
})
