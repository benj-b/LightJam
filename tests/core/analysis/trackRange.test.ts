import { describe, it, expect } from 'vitest'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { trackBeatsInRange } from '@core/analysis/beats'
import { clickTrack } from '../../helpers/synth'

describe('trackBeatsInRange', () => {
  const bpm = 140
  const s = computeSpectra(clickTrack({ bpm, bars: 24 }))
  const onset = spectralFlux(s)
  const period = 60 / bpm

  it('finds the clicks of a 140 BPM track between 10 s and 20 s', () => {
    const beats = trackBeatsInRange(onset, s.hopSec, bpm, 10, 20)
    expect(beats.length).toBeGreaterThanOrEqual(22)
    expect(beats[0]).toBeGreaterThanOrEqual(10 - period / 2)
    expect(beats[0]).toBeLessThan(10 + period)
    expect(beats[beats.length - 1]).toBeLessThan(20)
    for (let i = 1; i < beats.length; i++) expect(beats[i]).toBeGreaterThan(beats[i - 1])
    for (const b of beats) {
      const k = Math.round(b / period)
      expect(Math.abs(b - k * period)).toBeLessThan(0.02)
    }
  })

  it('returns nothing for an empty range', () => {
    expect(trackBeatsInRange(onset, s.hopSec, bpm, 20, 10)).toEqual([])
  })
})
