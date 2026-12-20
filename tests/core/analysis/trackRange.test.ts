import { describe, it, expect } from 'vitest'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { trackBeatsInRange } from '@core/analysis/beats'
import type { MonoAudio } from '@core/analysis/wav'
import { clickTrack, silence } from '../../helpers/synth'

/** `audio` delayed by `sec` seconds of silence. */
function delayed(audio: MonoAudio, sec: number): MonoAudio {
  const lead = silence(sec, audio.sampleRate).samples
  const samples = new Float32Array(lead.length + audio.samples.length)
  samples.set(audio.samples, lead.length)
  return { samples, sampleRate: audio.sampleRate }
}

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

  it('keeps every beat inside [startSec, endSec) on a phase-shifted track whose range edges fall between clicks', () => {
    const phase = 0.237
    const shifted = computeSpectra(delayed(clickTrack({ bpm, bars: 24 }), phase))
    const shiftedOnset = spectralFlux(shifted)
    const click = (k: number): number => phase + k * period
    // Each edge sits just after a click: the click nearest each edge lies outside the range.
    const startSec = click(20) + 0.1 * period
    const endSec = click(45) + 0.1 * period
    const beats = trackBeatsInRange(shiftedOnset, shifted.hopSec, bpm, startSec, endSec)
    for (const b of beats) {
      expect(b).toBeGreaterThanOrEqual(startSec)
      expect(b).toBeLessThan(endSec)
    }
    // The clicks 21..45 are all found, on their phase-shifted instants.
    expect(beats).toHaveLength(25)
    beats.forEach((b, i) => expect(Math.abs(b - click(21 + i))).toBeLessThan(0.02))
  })
})
