import { describe, it, expect } from 'vitest'
import { beatAtFelt, bpmAt, constantGrid, feltBeat, feltRatioAt } from '@core/time/beatGrid'
import type { BeatGrid, TempoMarker } from '@core/model/types'

function feel(id: string, atBeat: number, ratio: number): TempoMarker {
  return { id, atBeat, ratio, kind: 'feel' }
}
function withMarkers(markers: TempoMarker[]): BeatGrid {
  return { ...constantGrid(120, 120), tempoMarkers: markers }
}

describe('feltBeat', () => {
  it('is the identity without feel markers', () => {
    const g = constantGrid(120, 60)
    expect(feltBeat(g, 17.5)).toBe(17.5)
    expect(feltRatioAt(g, 17.5)).toBe(1)
  })

  it('ignores tempo markers', () => {
    const g = withMarkers([{ id: 't', atBeat: 8, ratio: 1.25, kind: 'tempo' }])
    expect(feltBeat(g, 20)).toBe(20)
    expect(feltRatioAt(g, 20)).toBe(1)
  })

  it('integrates one half-time marker', () => {
    const g = withMarkers([feel('a', 32, 0.5)])
    expect(feltBeat(g, 32)).toBe(32)
    expect(feltBeat(g, 40)).toBe(36)
    expect(feltBeat(g, 10)).toBe(10)
    expect(feltBeat(g, -3)).toBe(-3)
    expect(feltRatioAt(g, 31.9)).toBe(1)
    expect(feltRatioAt(g, 32)).toBe(0.5)
  })

  it('applies a ratio until the next feel marker (half-time then double-time)', () => {
    const g = withMarkers([feel('b', 48, 2), feel('a', 32, 0.5)]) // unsorted on purpose
    expect(feltBeat(g, 48)).toBe(40)
    expect(feltBeat(g, 52)).toBe(48)
    expect(feltRatioAt(g, 40)).toBe(0.5)
    expect(feltRatioAt(g, 50)).toBe(2)
  })

  it('a ratio of 1 restores the normal tempo', () => {
    const g = withMarkers([feel('a', 32, 0.5), feel('b', 40, 1)])
    expect(feltBeat(g, 40)).toBe(36)
    expect(feltBeat(g, 44)).toBe(40)
  })
})

describe('bpmAt with felt tempo', () => {
  it('shows 60 inside a half-time section of a 120 grid', () => {
    const g = withMarkers([feel('a', 32, 0.5), feel('b', 64, 1)])
    expect(bpmAt(g, 20)).toBeCloseTo(120, 3)
    expect(bpmAt(g, 40)).toBeCloseTo(60, 3)
    expect(bpmAt(g, 70)).toBeCloseTo(120, 3)
  })
})

describe('beatAtFelt', () => {
  it('inverts feltBeat, before, between and after feel markers (unsorted)', () => {
    const g = withMarkers([feel('b', 40, 2), feel('a', 16, 0.5), feel('c', 60, 1)])
    for (const b of [-3, 0, 10, 16, 20.5, 39, 40, 47.25, 60, 75]) {
      expect(beatAtFelt(g, feltBeat(g, b))).toBeCloseTo(b, 9)
    }
    expect(beatAtFelt(withMarkers([]), 12.5)).toBe(12.5)
  })
})
