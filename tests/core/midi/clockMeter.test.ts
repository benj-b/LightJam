import { describe, expect, it } from 'vitest'
import { createClockMeter } from '@core/midi/clockMeter'

type Meter = ReturnType<typeof createClockMeter>

/** Sends `beats` beats at `bpm` from `from`; returns the time of the next tick. */
function send(m: Meter, bpm: number, beats: number, from = 0, noise = (_i: number) => 0): number {
  const step = 60000 / bpm / 24
  for (let i = 0; i < beats * 24; i++) m.tick(from + i * step + noise(i))
  return from + beats * 24 * step
}
/** Repeatable noise in [-1, 1]. */
const rnd = (i: number): number => (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * 2 - 1

describe('MIDI clock meter', () => {
  it('has nothing to say before a signal, then measures, then gives the tempo', () => {
    const m = createClockMeter()
    expect(m.read(0)).toEqual({ state: 'absent', bpm: null, min: null, max: null, steady: null, noise: 0, jitterMs: null, lost: 0, cuts: 0 })
    send(m, 120, 1)
    expect(m.read(490).state).toBe('mesure')
    const t = send(m, 120, 4, 500)
    const r = m.read(t)
    expect(r.state).toBe('ok')
    expect(r.bpm).toBeCloseTo(120, 6)
    expect(r.jitterMs).toBeCloseTo(0, 6)
    expect(r).toMatchObject({ lost: 0, cuts: 0 })
  })

  it('stays steady with the uneven timing of a USB cable, and shows it', () => {
    for (const bpm of [60, 97.3, 200]) {
      const m = createClockMeter()
      const t = send(m, bpm, 40, 0, (i) => 3 * rnd(i))
      const r = m.read(t)
      expect(Math.abs(r.bpm! - bpm), `${bpm}`).toBeLessThan(0.5 * (bpm / 97))
      expect(r.max! - r.min!, `${bpm}`).toBeLessThan(2.5 * (bpm / 97))
      expect(r.jitterMs!).toBeGreaterThan(1)
      expect(r.jitterMs!).toBeLessThan(3)
    }
  })

  it('signals received in pairs (same time) still give the tempo', () => {
    const m = createClockMeter()
    const step = 60000 / 120 / 24
    for (let i = 0; i < 240; i++) m.tick(Math.floor(i / 2) * 2 * step)
    expect(m.read(239 * step).bpm).toBeCloseTo(120, 0)
  })

  it('follows a tempo tapped at the foot within two beats, never beyond the two tempos', () => {
    const m = createClockMeter()
    let t = send(m, 120, 8)
    t = send(m, 90, 3, t)
    const r = m.read(t)
    expect(r.bpm).toBeCloseTo(90, 1)
    expect(r.min!).toBeGreaterThan(89.5)
    expect(r.max!).toBeLessThan(120.5)
    expect(r).toMatchObject({ lost: 0, cuts: 0 })
  })

  it('a stop keeps the last tempo, and the pause counts for nothing afterwards', () => {
    const m = createClockMeter()
    let t = send(m, 120, 8)
    expect(m.read(t + 200).state).toBe('ok')
    expect(m.read(t + 600)).toMatchObject({ state: 'coupe' })
    expect(m.read(t + 600).bpm).toBeCloseTo(120, 6)
    t = send(m, 100, 8, t + 3000)
    const r = m.read(t)
    expect(r.state).toBe('ok')
    expect(r.bpm).toBeCloseTo(100, 6)
    expect(r.min).toBeCloseTo(100, 6)
    expect(r.max).toBeCloseTo(120, 6)
    expect(r).toMatchObject({ lost: 0, cuts: 1 })
  })

  it('an unsteady clock never passes for another tempo', () => {
    // Uniform noise, in ms; nothing is lost.
    for (const [bpm, ms] of [[120, 7], [120, 8], [140, 8], [160, 5], [180, 5]]) {
      const m = createClockMeter()
      const t = send(m, bpm, bpm * 2, 0, (i) => ms * rnd(i))
      const r = m.read(t)
      expect(r.min!, `${bpm} ±${ms}`).toBeGreaterThan(bpm - 2.5)
      expect(r.max!, `${bpm} ±${ms}`).toBeLessThan(bpm + 2.5)
      expect(r.jitterMs!, `${bpm} ±${ms}`).toBeGreaterThan(ms / 3)
      expect(r.lost, `${bpm} ±${ms}`).toBe(0)
    }
  })

  it('a clock sent on a coarse timer shows its true tempo and its unevenness', () => {
    for (const [bpm, timer] of [[120, 20], [150, 15]]) {
      const m = createClockMeter()
      const step = 60000 / bpm / 24
      for (let i = 0; i < 24 * 200; i++) m.tick(Math.ceil((i * step) / timer) * timer)
      const r = m.read(24 * 200 * step)
      expect(Math.abs(r.min! - bpm), `${bpm}`).toBeLessThan(2)
      expect(Math.abs(r.max! - bpm), `${bpm}`).toBeLessThan(2)
      expect(r.jitterMs!).toBeGreaterThan(1)
      expect(r.lost).toBe(0)
    }
  })

  it('counts lost signals, not late or paired ones, and keeps them out of the extremes', () => {
    const step = 60000 / 120 / 24
    const without = (...gone: number[]): ReturnType<Meter['read']> => {
      const m = createClockMeter()
      for (let i = 0; i < 480; i++) if (!gone.includes(i)) m.tick(i * step)
      return m.read(480 * step)
    }
    for (const [gone, lost] of [[[200], 1], [[200, 201], 2], [[200, 202], 2], [[200, 203], 2]] as const) {
      const r = without(...gone)
      expect(r.lost, `${gone}`).toBe(lost)
      expect(r.min!, `${gone}`).toBeCloseTo(120, 3)
      expect(r.max!, `${gone}`).toBeCloseTo(120, 3)
    }
    expect(without(12).min).toBeCloseTo(120, 3)
    const late = createClockMeter()
    for (let i = 0; i < 480; i++) late.tick(i * step + (i === 200 ? 0.9 * step : 0))
    expect(late.read(480 * step)).toMatchObject({ lost: 0, cuts: 0 })
    const pairs = createClockMeter()
    for (let i = 0; i < 2880; i++) pairs.tick(Math.floor(i / 2) * 2 * step)
    expect(pairs.read(2879 * step)).toMatchObject({ lost: 0, cuts: 0 })
  })

  it('a short pause is a cut: it does not pass for a slow tempo', () => {
    for (const [from, pause, to] of [[140, 450, 85], [120, 300, 70], [60, 450, 120]]) {
      const m = createClockMeter()
      const t = send(m, from, 8)
      const r = m.read(send(m, to, 8, t + pause))
      expect(r.cuts).toBe(1)
      expect(r.min).toBeCloseTo(Math.min(from, to), 3)
      expect(r.max).toBeCloseTo(Math.max(from, to), 3)
    }
  })

  it('a tapped change is not an unevenness', () => {
    const m = createClockMeter()
    let t = send(m, 120, 8)
    for (let beat = 0; beat < 8; beat++) {
      t = send(m, 90, 1, t)
      expect(m.read(t).jitterMs!, `${beat}`).toBeLessThan(0.5)
    }
    expect(m.read(t).steady).toBeCloseTo(90, 3)
  })

  it('starts again from nothing after a reset', () => {
    const m = createClockMeter()
    const t = send(m, 120, 8)
    m.reset()
    expect(m.read(t).state).toBe('absent')
  })
})
