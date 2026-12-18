import { describe, it, expect } from 'vitest'
import {
  beatToSeconds, secondsToBeat, beatsPerBarAt, barAt, barStartBeat, barCount,
  snapBeat, bpmAt, constantGrid, setMeterFrom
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

  it('bpmAt', () => {
    expect(bpmAt(g, 10)).toBe(120)
    const irr: BeatGrid = { beatTimes: [0, 0.5, 1.1, 1.6], meters: g.meters, tempoMarkers: [] }
    expect(bpmAt(irr, 1.5)).toBeCloseTo(100, 9)
    expect(bpmAt(irr, 10)).toBeCloseTo(120, 9)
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
