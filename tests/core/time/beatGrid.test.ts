import { describe, it, expect } from 'vitest'
import {
  beatToSeconds, secondsToBeat, beatsPerBarAt, barAt, barStartBeat, barCount,
  snapBeat, bpmAt, constantGrid, removeMeterChange, setMeterFrom, withBarLineAt
} from '@core/time/beatGrid'
import type { BeatGrid } from '@core/model/types'

const g = constantGrid(120, 60)

describe('beatGrid', () => {
  it('convertit beats <-> secondes', () => {
    expect(beatToSeconds(g, 4)).toBe(2)
    expect(secondsToBeat(g, 3)).toBe(6)
    expect(beatToSeconds(g, -1)).toBe(-0.5)
    expect(secondsToBeat(g, -0.5)).toBe(-1)
    expect(beatToSeconds(g, 130)).toBe(65)
  })

  it('constantGrid couvre la durée et applique le décalage', () => {
    expect(g.meters).toEqual([{ atBeat: 0, beatsPerBar: 4, denominator: 4 }])
    expect(g.tempoMarkers).toEqual([])
    expect(g.beatTimes[g.beatTimes.length - 1]).toBeGreaterThanOrEqual(60)
    expect(constantGrid(60, 10, 0.25).beatTimes[0]).toBe(0.25)
  })

  it('mesures en 4/4', () => {
    expect(barAt(g, 9)).toEqual({ bar: 2, beatInBar: 1 })
    expect(barAt(g, -1)).toEqual({ bar: -1, beatInBar: 3 })
    expect(barStartBeat(g, 3)).toBe(12)
    expect(barStartBeat(g, -1)).toBe(-4)
    expect(beatsPerBarAt(g, 5)).toBe(4)
    expect(barCount(g)).toBe(30)
  })

  it('setMeterFrom regroupe sans rien déplacer dans le temps', () => {
    const h = setMeterFrom(g, 8, 6, 8)
    expect(barAt(h, 14)).toEqual({ bar: 3, beatInBar: 0 })
    expect(barStartBeat(h, 3)).toBe(14)
    expect(beatsPerBarAt(h, 7)).toBe(4)
    expect(beatsPerBarAt(h, 8)).toBe(6)
    expect(h.beatTimes).toEqual(g.beatTimes)
    expect(g.meters).toHaveLength(1)
    expect(h.meters[0].atBeat).toBe(0)
  })

  it('setMeterFrom remplace au même beat, garde les suivants, valide atBeat', () => {
    const a = setMeterFrom(setMeterFrom(g, 8, 6, 8), 20, 3, 4)
    const b = setMeterFrom(a, 8, 5, 4)
    expect(b.meters.map(m => [m.atBeat, m.beatsPerBar])).toEqual([[0, 4], [8, 5], [20, 3]])
    expect(setMeterFrom(g, 0, 3, 4).meters).toEqual([{ atBeat: 0, beatsPerBar: 3, denominator: 4 }])
    expect(() => setMeterFrom(g, 1.5, 3, 4)).toThrow()
    expect(() => setMeterFrom(g, -2, 3, 4)).toThrow()
  })

  describe('one false bar, 1/4 at beat 32 then 4/4 again', () => {
    const at = (h: BeatGrid): number[][] => h.meters.map((m) => [m.atBeat, m.beatsPerBar])
    const odd = { ...g, meters: withBarLineAt(g.meters, 33) }

    it('is there', () => expect(at(odd)).toEqual([[0, 4], [32, 1], [33, 4]]))

    it('set to 4/4, it is gone: the bars go on in 4/4', () => {
      const h = setMeterFrom(odd, 32, 4, 4)
      expect(at(h)).toEqual([[0, 4]])
      expect(barStartBeat(h, 9)).toBe(36)
    })

    it('set to 2/4, it lasts two beats and 4/4 starts after it', () => {
      expect(at(setMeterFrom(odd, 32, 2, 4))).toEqual([[0, 4], [32, 2], [34, 4]])
    })

    it('removed from either of its two marks, it is gone', () => {
      expect(at(removeMeterChange(odd, 32))).toEqual([[0, 4]])
      expect(at(removeMeterChange(odd, 33))).toEqual([[0, 4]])
    })

    it('a longer passage is removed alone, and the first meter stays', () => {
      const h = setMeterFrom(setMeterFrom(g, 8, 3, 4), 20, 4, 4)
      expect(at(removeMeterChange(h, 20))).toEqual([[0, 4], [8, 3]])
      expect(at(removeMeterChange(h, 8))).toEqual([[0, 4]])
      expect(at(removeMeterChange(h, 0))).toEqual(at(h))
    })
  })

  it('un changement hors frontière raccourcit la mesure précédente', () => {
    const h = setMeterFrom(g, 6, 3, 4)
    expect(barStartBeat(h, 1)).toBe(4)
    expect(barStartBeat(h, 2)).toBe(6)
    expect(barStartBeat(h, 3)).toBe(9)
    expect(barAt(h, 7)).toEqual({ bar: 2, beatInBar: 1 })
  })

  it('snapBeat', () => {
    expect(snapBeat(g, 5.6, 'bar')).toBe(4)
    expect(snapBeat(g, 5.6, 'beat')).toBe(6)
    expect(snapBeat(g, 5.6, 'half')).toBe(5.5)
    expect(snapBeat(g, 5.6, 'off')).toBe(5.6)
    expect(snapBeat(g, 2, 'bar')).toBe(0)
    expect(snapBeat(g, 6.5, 'bar')).toBe(8)
    expect(snapBeat(g, -1, 'bar')).toBe(0)
    expect(snapBeat(g, -3, 'bar')).toBe(-4)
  })

  it('snapBeat quarter and eighth', () => {
    expect(snapBeat(g, 1.13, 'quarter')).toBe(1.25)
    expect(snapBeat(g, 1.13, 'eighth')).toBe(1.125)
  })

  it('bpmAt', () => {
    expect(bpmAt(g, 10)).toBeCloseTo(120, 9)
    expect(bpmAt(g, -3)).toBeCloseTo(120, 9)
    expect(bpmAt(g, 1000)).toBeCloseTo(120, 9)
  })

  it('bpmAt is not fooled by frame-quantised beat times', () => {
    // Alternating 0.511 / 0.487 s intervals: a single interval reads 117 or 123 BPM.
    const beatTimes = [0]
    for (let i = 0; i < 40; i++) beatTimes.push(beatTimes[i] + (i % 2 === 0 ? 0.511 : 0.487))
    const jitter: BeatGrid = { beatTimes, meters: g.meters, tempoMarkers: [] }
    for (const beat of [0, 0.5, 3.2, 10, 17.7, 38.9]) {
      expect(Math.abs(bpmAt(jitter, beat) - 120)).toBeLessThan(0.5)
    }
  })

  it('bpmAt follows tempo changes at tempo markers without mixing both tempos', () => {
    // 16 beats at 120 BPM, then 60 BPM from beat 16 (half-time marker).
    const beatTimes: number[] = []
    for (let i = 0; i <= 16; i++) beatTimes.push(i * 0.5)
    for (let i = 1; i <= 16; i++) beatTimes.push(8 + i)
    const changed: BeatGrid = {
      beatTimes, meters: g.meters, tempoMarkers: [{ id: 'T', atBeat: 16, ratio: 0.5 }]
    }
    expect(bpmAt(changed, 15.5)).toBeCloseTo(120, 9)
    expect(bpmAt(changed, 16)).toBeCloseTo(60, 9)
    expect(bpmAt(changed, 17.2)).toBeCloseTo(60, 9)
  })

  it('grille irrégulière : aller-retour', () => {
    const irr: BeatGrid = { beatTimes: [0, 0.5, 1.1, 1.6], meters: g.meters, tempoMarkers: [] }
    expect(secondsToBeat(irr, beatToSeconds(irr, 2.3))).toBeCloseTo(2.3, 9)
    expect(secondsToBeat(irr, beatToSeconds(irr, 5.7))).toBeCloseTo(5.7, 9)
    expect(secondsToBeat(irr, beatToSeconds(irr, -0.8))).toBeCloseTo(-0.8, 9)
  })

  it('grille invalide', () => {
    const bad: BeatGrid = { beatTimes: [0], meters: g.meters, tempoMarkers: [] }
    expect(() => beatToSeconds(bad, 1)).toThrow('Grille invalide')
  })
})

describe('withBarLineAt', () => {
  const four = [{ atBeat: 0, beatsPerBar: 4, denominator: 4 as const }]

  it('shortens the bar holding the beat so that a bar line falls on it', () => {
    expect(withBarLineAt(four, 62)).toEqual([
      { atBeat: 0, beatsPerBar: 4, denominator: 4 },
      { atBeat: 60, beatsPerBar: 2, denominator: 4 },
      { atBeat: 62, beatsPerBar: 4, denominator: 4 }
    ])
  })

  it('leaves the meters alone on a bar line, or when that bar starts on its own meter change', () => {
    expect(withBarLineAt(four, 64)).toBe(four)
    const changed = [...four, { atBeat: 60, beatsPerBar: 4, denominator: 4 as const }]
    expect(withBarLineAt(changed, 62)).toBe(changed)
  })
})
