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
    expect(m.read(0)).toEqual({ state: 'absent', bpm: null, min: null, max: null, jitterMs: null, holes: 0 })
    send(m, 120, 1)
    expect(m.read(490).state).toBe('mesure')
    const t = send(m, 120, 4, 500)
    const r = m.read(t)
    expect(r.state).toBe('ok')
    expect(r.bpm).toBeCloseTo(120, 6)
    expect(r.jitterMs).toBeCloseTo(0, 6)
    expect(r.holes).toBe(0)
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
    expect(r.holes).toBe(0)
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
    expect(r.holes).toBe(0)
  })

  it('counts a missing signal once, and a much slower tempo not at all', () => {
    const m = createClockMeter()
    const step = 60000 / 120 / 24
    for (let i = 0; i < 480; i++) if (i !== 200) m.tick(i * step)
    const r = m.read(480 * step)
    expect(r.holes).toBe(1)
    // The missing one does not pass for a slower tempo.
    expect(r.min).toBeCloseTo(120, 6)
    expect(r.max).toBeCloseTo(120, 6)
    const slow = createClockMeter()
    const t = send(slow, 200, 8)
    expect(slow.read(send(slow, 80, 8, t)).holes).toBe(0)
  })

  it('a late signal followed by its neighbour does not change the tempo either', () => {
    const m = createClockMeter()
    const step = 60000 / 120 / 24
    for (let i = 0; i < 480; i++) m.tick(i * step + (i === 200 ? 0.9 * step : 0))
    const r = m.read(480 * step)
    expect(r.holes).toBe(1)
    expect(r.min!).toBeGreaterThan(119.7)
    expect(r.max!).toBeLessThan(120.3)
  })

  it('starts again from nothing after a reset', () => {
    const m = createClockMeter()
    const t = send(m, 120, 8)
    m.reset()
    expect(m.read(t).state).toBe('absent')
  })
})
