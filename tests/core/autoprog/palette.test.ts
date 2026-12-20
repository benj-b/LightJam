import { describe, expect, it } from 'vitest'
import { paletteFor } from '@core/autoprog/palette'
import { GENRE_STYLES } from '@core/autoprog/styles'
import { seeded } from '@core/autoprog/random'
import { GENRES } from '@core/autoprog/genres'
import { constantGrid } from '@core/time/beatGrid'
import type { GenreId, RGB, Song } from '@core/model/types'

const VIOLET: RGB = { r: 0.55, g: 0.1, b: 1 }
const WHITE: RGB = { r: 1, g: 1, b: 1 }

function song(genre: GenreId, mainColor: RGB): Song {
  return {
    kind: 'compo', title: 't', artist: null, mood: 'agressif', audioFileName: 'a.wav',
    durationSec: 10, grid: constantGrid(120, 10), sections: [], energyPerBeat: [], kicks: [],
    mode: 'mineur', genre, mainColor, mainColorCustom: true, programSeed: 1, baseBpm: 120
  }
}

/** Hue in degrees, 0..360. */
function hue(c: RGB): number {
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  const d = max - min
  let h: number
  if (d === 0) h = 0
  else if (max === c.r) h = ((c.g - c.b) / d) % 6
  else if (max === c.g) h = (c.b - c.r) / d + 2
  else h = (c.r - c.g) / d + 4
  return (h * 60 + 360) % 360
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

describe('paletteFor', () => {
  it('metal in custom violet: violet base, white accents and peak', () => {
    const p = paletteFor(song('metal', VIOLET))
    expect(p.base).toEqual(VIOLET)
    expect(p.accent).toEqual(WHITE)
    expect(p.peak).toEqual(WHITE)
  })

  it('near variants stay within 15° of hue of the main colour, and are not the base itself', () => {
    const p = paletteFor(song('metal', VIOLET))
    expect(p.near.length).toBeGreaterThanOrEqual(2)
    for (const n of p.near) {
      expect(hueDistance(hue(n), hue(VIOLET))).toBeLessThanOrEqual(15.5)
      expect(n).not.toEqual(VIOLET)
      for (const v of [n.r, n.g, n.b]) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
    const hues = p.near.map((n) => hue(n))
    expect(hues.some((h) => hueDistance(h, hue(VIOLET)) > 10)).toBe(true)
  })

  it('a complementary genre gets the opposite hue as accent', () => {
    const genre = (Object.keys(GENRE_STYLES) as GenreId[]).find((g) => GENRE_STYLES[g].accent === 'complementaire')!
    const p = paletteFor(song(genre, VIOLET))
    expect(hueDistance(hue(p.accent), hue(VIOLET))).toBeGreaterThan(170)
    expect(p.peak).toEqual(WHITE)
  })

  it('does not mutate the song colour', () => {
    const s = song('pop', { ...VIOLET })
    const p = paletteFor(s)
    p.base.r = 0
    expect(s.mainColor).toEqual(VIOLET)
  })
})

describe('GENRE_STYLES', () => {
  it('has a style for every genre; metal blacks out before breakdowns and strobes on kicks', () => {
    for (const g of GENRES) expect(GENRE_STYLES[g.id]).toBeDefined()
    expect(GENRE_STYLES.metal).toMatchObject({ accent: 'blanc', strobes: 'kicks', movement: 'sec', blackoutBeforeBreakdown: true })
    expect(GENRE_STYLES.pop.movement).toBe('fluide')
    expect(GENRE_STYLES.pop.strobes).not.toBe('kicks')
  })
})

describe('seeded', () => {
  it('is deterministic, in [0, 1), and depends on the seed', () => {
    const a = seeded(42)
    const b = seeded(42)
    const xs = Array.from({ length: 50 }, () => a())
    expect(Array.from({ length: 50 }, () => b())).toEqual(xs)
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
    const c = seeded(43)
    expect(Array.from({ length: 50 }, () => c())).not.toEqual(xs)
  })
})
