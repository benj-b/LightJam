import { describe, it, expect } from 'vitest'
import { GENRES, suggestedMainColor } from '@core/autoprog/genres'
import { MOODS } from '@core/analysis/mood'
import type { MoodId } from '@core/model/types'

describe('suggestedMainColor', () => {
  const moods = Object.keys(MOODS) as MoodId[]

  it('covers 8 genres and 7 moods, deterministic, components in [0, 1]', () => {
    expect(GENRES).toHaveLength(8)
    expect(moods).toHaveLength(7)
    for (const g of GENRES) {
      for (const m of moods) {
        const c = suggestedMainColor(g.id, m)
        expect(suggestedMainColor(g.id, m)).toEqual(c)
        for (const v of [c.r, c.g, c.b]) {
          expect(Number.isFinite(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it("'autre' is the mood's base colour", () => {
    for (const m of moods) expect(suggestedMainColor('autre', m)).toEqual(MOODS[m].palette.base)
  })

  it('returns a copy', () => {
    const c = suggestedMainColor('metal', 'energique')
    c.r = 0
    expect(suggestedMainColor('metal', 'energique').r).not.toBe(0)
  })
})
