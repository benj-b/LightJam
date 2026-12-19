import { describe, it, expect } from 'vitest'
import type { MonoAudio } from '@core/analysis/wav'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { detectTempoSegments } from '@core/analysis/tempoChanges'
import { analyzeSong } from '@core/analysis/analyzeSong'
import { beatToSeconds, constantGrid } from '@core/time/beatGrid'
import { clickTrack, drumPattern, silence, tempoChange } from '../../helpers/synth'

function envelopes(audio: MonoAudio): {
  onset: Float32Array
  low: Float32Array
  hopSec: number
  durationSec: number
} {
  const s = computeSpectra(audio)
  return {
    onset: spectralFlux(s),
    low: spectralFlux(s, 30, 150),
    hopSec: s.hopSec,
    durationSec: audio.samples.length / audio.sampleRate
  }
}

describe('detectTempoSegments', () => {
  it('finds nothing in silence', () => {
    const e = envelopes(silence(40))
    const beats = constantGrid(120, e.durationSec).beatTimes
    expect(detectTempoSegments(e.onset, e.low, e.hopSec, beats, 4)).toEqual([])
  })

  it('finds nothing in a steady 3/4 click track', () => {
    const e = envelopes(clickTrack({ bpm: 120, bars: 40, beatsPerBar: 3 }))
    const beats = constantGrid(120, e.durationSec).beatTimes
    expect(detectTempoSegments(e.onset, e.low, e.hopSec, beats, 3)).toEqual([])
  })

  it('respects a 3/4 meter: a tempo change starts on a 3-beat bar line, within 1 bar', () => {
    const e = envelopes(tempoChange({ bpmA: 120, bpmB: 150, barsA: 20, barsB: 20, beatsPerBar: 3 }))
    // The grid as the tracker leaves it: the first tempo carried on to the end.
    const beats = constantGrid(120, e.durationSec).beatTimes
    const segments = detectTempoSegments(e.onset, e.low, e.hopSec, beats, 3)
    expect(segments.length).toBeGreaterThan(0)
    for (const s of segments) expect(s.startBeat % 3).toBe(0)
    const change = segments.find((s) => s.kind === 'tempo' && s.ratio > 1)
    expect(change).toBeDefined()
    // 20 bars of 3 beats at 120 BPM = 30 s; 1 bar = 1.5 s.
    expect(Math.abs(beats[change!.startBeat] - 30)).toBeLessThanOrEqual(1.5)
    expect(change!.ratio).toBeCloseTo(150 / 120, 1)
    expect(segments.some((s) => s.kind === 'feel')).toBe(false)
  })
})

describe('analyzeSong : marqueurs de tempo détectés', () => {
  it('a half-time passage (bars 16–24 at 120 BPM) gets a ×0.5 feel marker between bars 15 and 17, reset after', () => {
    const r = analyzeSong(drumPattern({ bpm: 120, bars: 36, halfTimeBars: [16, 24] }))
    expect(r.baseBpm).toBeCloseTo(120, 0)
    expect(r.tempoMarkers.filter((m) => m.kind === 'tempo')).toEqual([])
    const feel = r.tempoMarkers.filter((m) => m.kind === 'feel')
    expect(feel.map((m) => m.ratio)).toEqual([0.5, 1])
    // 1 bar = 2 s at 120 BPM.
    const start = beatToSeconds(r.grid, feel[0].atBeat)
    expect(start).toBeGreaterThanOrEqual(30)
    expect(start).toBeLessThanOrEqual(34)
    const end = beatToSeconds(r.grid, feel[1].atBeat)
    expect(end).toBeGreaterThanOrEqual(46)
    expect(end).toBeLessThanOrEqual(50)
    for (const m of r.tempoMarkers) expect(Number.isInteger(m.atBeat)).toBe(true)
    expect(r.grid.tempoMarkers).toEqual(r.tempoMarkers)
  })

  it('the same pattern without half-time gets no marker', () => {
    expect(analyzeSong(drumPattern({ bpm: 120, bars: 36 })).tempoMarkers).toEqual([])
  })

  it('120 → 150 BPM gets a tempo marker at the change (±1 bar) and the beats follow 150 after it', () => {
    const r = analyzeSong(tempoChange({ bpmA: 120, bpmB: 150, barsA: 20, barsB: 20 }))
    const tempo = r.tempoMarkers.filter((m) => m.kind === 'tempo')
    expect(tempo.length).toBeGreaterThan(0)
    expect(r.tempoMarkers.some((m) => m.kind === 'feel')).toBe(false)
    // 20 bars at 120 BPM = 40 s; 1 bar = 2 s.
    const atChange = tempo.filter((m) => Math.abs(beatToSeconds(r.grid, m.atBeat) - 40) <= 2)
    expect(atChange.length).toBe(1)
    // The ratio is relative to the base tempo, and gives 150 BPM after the change.
    const after = tempo.filter((m) => beatToSeconds(r.grid, m.atBeat) <= 42).pop()!
    expect(after.ratio * r.baseBpm).toBeGreaterThan(145)
    expect(after.ratio * r.baseBpm).toBeLessThan(155)
    // Beats after the change are re-tracked at 150 BPM (0.4 s apart).
    const t = r.grid.beatTimes.filter((x) => x > 44 && x < 62)
    const gaps = t
      .slice(1)
      .map((x, i) => x - t[i])
      .sort((a, b) => a - b)
    expect(gaps[gaps.length >> 1]).toBeCloseTo(0.4, 1)
    for (const m of r.tempoMarkers) expect(Number.isInteger(m.atBeat)).toBe(true)
  })

  it.each([100, 120, 140, 170])('a steady %i BPM click track gets no marker', (bpm) => {
    const r = analyzeSong(clickTrack({ bpm, bars: 32 }))
    expect(r.tempoMarkers).toEqual([])
    expect(r.grid.tempoMarkers).toEqual([])
    expect(r.baseBpm).toBe(r.bpm)
  })

  it('silence gets no marker and the fallback base tempo', () => {
    const r = analyzeSong(silence(30))
    expect(r.tempoMarkers).toEqual([])
    expect(r.baseBpm).toBe(120)
  })
})
