import { describe, it, expect } from 'vitest'
import type { MonoAudio } from '@core/analysis/wav'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { detectTempoSegments } from '@core/analysis/tempoChanges'
import { analyzeSong } from '@core/analysis/analyzeSong'
import { barCount, barStartBeat, beatToSeconds, constantGrid } from '@core/time/beatGrid'
import { clickTrack, drumPattern, silence, tempoChange, tempoSequence } from '../../helpers/synth'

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

const FOUR_FOUR = { atBeat: 0, beatsPerBar: 4, denominator: 4 }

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

describe('a syncopated riff is not a tempo change', () => {
  /** 120 BPM throughout; over bars 16 to 32 the beat is softer, under a riff at `ratio` times it. */
  const riff = (ratio: number): MonoAudio => {
    const clicks = (bpm: number, bars: number, amplitude: number): MonoAudio =>
      clickTrack({ bpm, bars, amplitude, accentDownbeat: false })
    const { samples, sampleRate } = clicks(120, 48, 0.8)
    const over = clicks(120 * ratio, Math.round(16 * ratio), 0.8).samples
    const from = 32 * sampleRate
    samples.set(clicks(120, 48, 0.2).samples.subarray(from, from + over.length), from)
    over.forEach((v, i) => (samples[from + i] += v))
    return { samples, sampleRate }
  }

  it.each([0.75, 4 / 3])('riff at %f times the beat', (ratio) => {
    const r = analyzeSong(riff(ratio), { forcedBpm: 120 })
    expect(r.tempoMarkers.filter((m) => m.kind === 'tempo')).toEqual([])
    expect(r.grid.meters).toEqual([FOUR_FOUR])
  })

  it.each([
    [120, 160],
    [160, 120]
  ])('but %i to %i BPM for real is one', (a, b) => {
    const r = analyzeSong(tempoChange({ bpmA: a, bpmB: b, barsA: 24, barsB: 12 }))
    const change = r.tempoMarkers.filter((m) => m.kind === 'tempo')
    expect(change).toHaveLength(1)
    expect(change[0].ratio * r.baseBpm).toBeCloseTo(b, -1)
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
    expect(r.grid.meters).toEqual([FOUR_FOUR])
  })

  it('the same pattern without half-time gets no marker', () => {
    const r = analyzeSong(drumPattern({ bpm: 120, bars: 36 }))
    expect(r.tempoMarkers).toEqual([])
    expect(r.grid.meters).toEqual([FOUR_FOUR])
  })

  it('after a tempo segment of 61 beats (not whole bars), the bars land on the downbeats again', () => {
    // 120 BPM for 20 bars, 150 BPM for 61 beats (15¼ bars), then 120 BPM for 20 bars.
    const r = analyzeSong(
      tempoSequence([
        { bpm: 120, beats: 80 },
        { bpm: 150, beats: 61 },
        { bpm: 120, beats: 80 }
      ])
    )
    const back = 40 + (61 * 60) / 150 // start of the last part: a downbeat, then one every 2 s
    const tempo = r.tempoMarkers.filter((m) => m.kind === 'tempo')
    expect(tempo.map((m) => m.ratio > 1)).toEqual([true, false])
    // One short bar realigns the meter: a change to fewer beats, then 4/4 again.
    expect(r.grid.meters.length).toBe(3)
    expect(r.grid.meters[0]).toEqual(FOUR_FOUR)
    const [short, restore] = r.grid.meters.slice(1)
    expect(short.beatsPerBar).toBeGreaterThanOrEqual(1)
    expect(short.beatsPerBar).toBeLessThanOrEqual(3)
    expect(restore).toEqual({
      atBeat: short.atBeat + short.beatsPerBar,
      beatsPerBar: 4,
      denominator: 4
    })
    // Every bar of the last part starts on a synthetic downbeat (within half a beat: 0.25 s).
    const starts: number[] = []
    for (let bar = 0; bar < barCount(r.grid); bar++)
      starts.push(beatToSeconds(r.grid, barStartBeat(r.grid, bar)))
    const after = starts.filter((t) => t > back + 4 && t < r.durationSec - 2)
    expect(after.length).toBeGreaterThan(10)
    for (const t of after) {
      const k = Math.round((t - back) / 2)
      expect(Math.abs(t - (back + 2 * k))).toBeLessThan(0.25)
    }
    // Sections start on bar lines of the meter-aware grid.
    const barLines = new Set(
      Array.from({ length: barCount(r.grid) }, (_, b) => barStartBeat(r.grid, b))
    )
    for (const s of r.sections) expect(barLines.has(s.start)).toBe(true)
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
    expect(r.grid.meters).toEqual([FOUR_FOUR])
    expect(r.baseBpm).toBe(r.bpm)
  })

  it('silence gets no marker and the fallback base tempo', () => {
    const r = analyzeSong(silence(30))
    expect(r.tempoMarkers).toEqual([])
    expect(r.baseBpm).toBe(120)
  })
})
