import { describe, expect, it } from 'vitest'
import { metronomeClicks } from '@core/time/metronome'
import { constantGrid } from '@core/time/beatGrid'
import type { Section, Song } from '@core/model/types'

const section = (start: number, end: number, free: boolean): Section => ({
  id: `S${start}`,
  name: 'x',
  start,
  end,
  free
})
/** 120 BPM: a beat every half second. */
const song = (sections: Section[] = []): Pick<Song, 'grid' | 'sections'> => ({
  grid: constantGrid(120, 10),
  sections
})
const secs = (from: number, to: number, s = song()): number[] =>
  metronomeClicks(s, from, to).map((c) => c.sec)

describe('metronomeClicks', () => {
  it('one per beat, the start included and the end left out', () => {
    expect(secs(1, 2.5)).toEqual([1, 1.5, 2])
    expect(secs(1.1, 1.4)).toEqual([])
  })

  it('stronger on the first beat of each bar, whatever the meter', () => {
    const s = song()
    s.grid.meters = [
      { atBeat: 0, beatsPerBar: 4, denominator: 4 },
      { atBeat: 4, beatsPerBar: 3, denominator: 4 }
    ]
    const strong = metronomeClicks(s, 0, 5.1).filter((c) => c.strong)
    expect(strong.map((c) => c.sec)).toEqual([0, 2, 3.5, 5])
  })

  it('none in the sections without a tempo, nor before the first beat', () => {
    expect(
      secs(0, 4, song([section(0, 2, false), section(2, 6, true), section(6, 20, false)]))
    ).toEqual([0, 0.5, 3, 3.5])
    const late = song()
    late.grid.beatTimes = late.grid.beatTimes.map((t) => t + 1)
    expect(secs(0, 2, late)).toEqual([1, 1.5])
  })

  it('stretches side by side never miss nor repeat one', () => {
    const cut = [0, 0.7, 1.5, 1.6, 3].flatMap((from, i, all) =>
      i + 1 < all.length ? secs(from, all[i + 1]) : []
    )
    expect(cut).toEqual(secs(0, 3))
  })
})
