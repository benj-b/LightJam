import { describe, expect, it } from 'vitest'
import { shiftGrid } from '@core/time/shiftGrid'
import { addTap, tapBpm, TAP_RESET_MS } from '@core/time/tapTempo'
import { barAt, beatToSeconds } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type { Clip, Keyframe, Project, Section } from '@core/model/types'

const DURATION = 20
const section = (id: string, start: number, end: number): Section => ({
  id,
  name: id,
  kind: 'couplet',
  start,
  end,
  free: false
})
const clip = (id: string, start: number, length: number): Clip => ({
  id,
  effectId: 'niveau',
  start,
  length,
  params: { level: 1 }
})
const point = (id: string, beat: number): Keyframe => ({ id, beat, value: 1, curve: 'linear' })

/** 120 BPM in 4/4 over 20 s, first beat at `first`; two sections, a clip in each, a kick at 5 s. */
function project(first = 0): Project {
  const p = createEmptyProject('Test')
  const beatTimes: number[] = []
  for (let t = first; ; t += 0.5) {
    beatTimes.push(t)
    if (t >= DURATION) break
  }
  const last = beatTimes.length - 1
  p.song = {
    kind: 'compo',
    title: 'x',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: DURATION,
    grid: {
      beatTimes,
      meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }],
      tempoMarkers: [{ id: 'M', atBeat: 16, ratio: 0.5, kind: 'feel' }]
    },
    sections: [section('A', 0, 16), section('B', 16, last)],
    energyPerBeat: beatTimes.slice(0, -1).map((t) => t / DURATION),
    kicks: [(5 - first) * 2],
    mode: 'majeur',
    genre: 'metal',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  }
  p.program.tracks = [
    {
      id: 'T',
      target: { kind: 'fixture', id: 'F' },
      expanded: true,
      lanes: [
        {
          param: 'intensity',
          clips: [clip('a', 0, 16), clip('b', 16, last - 16)],
          keyframes: [point('k', 18)]
        }
      ]
    }
  ]
  return p
}

const secOf = (p: Project, beat: number): number => beatToSeconds(p.song!.grid, beat)
const clips = (p: Project): Clip[] => p.program.tracks[0].lanes[0].clips
/** What must hold after any move. */
function sound(p: Project): void {
  const { grid, sections, kicks, energyPerBeat, durationSec } = p.song!
  const last = grid.beatTimes.length - 1
  expect(grid.beatTimes[0]).toBeLessThanOrEqual(0.05)
  expect(grid.beatTimes[last]).toBeGreaterThanOrEqual(durationSec)
  grid.beatTimes.forEach((t, i) => {
    if (i > 0) expect(t).toBeGreaterThan(grid.beatTimes[i - 1])
  })
  expect(sections[0].start).toBe(0)
  expect(sections.at(-1)!.end).toBe(last)
  expect(sections[0].end).toBe(sections[1].start)
  expect(clips(p)[0].start).toBe(0)
  expect(clips(p)[1].start + clips(p)[1].length).toBe(last)
  // On the bar lines still, and the lights still on the sections.
  expect(barAt(grid, sections[1].start).beatInBar).toBe(0)
  expect(clips(p)[1].start).toBe(sections[1].start)
  expect(grid.tempoMarkers[0].atBeat).toBe(sections[1].start)
  // Measured in the sound: they do not move with the grid.
  expect(secOf(p, kicks[0])).toBeCloseTo(5, 6)
  expect(energyPerBeat).toHaveLength(last)
  const at4 = grid.beatTimes.findIndex((t) => t >= 4)
  expect(energyPerBeat[at4]).toBeCloseTo(grid.beatTimes[at4] / DURATION, 6)
}

describe('shiftGrid', () => {
  it('a beat later: all of it, the song still covered from its start', () => {
    const p = shiftGrid(project(), { beats: 1 })
    sound(p)
    expect(secOf(p, p.song!.sections[1].start)).toBeCloseTo(8.5, 6)
    expect(secOf(p, p.program.tracks[0].lanes[0].keyframes[0].beat)).toBeCloseTo(9.5, 6)
  })

  it('a beat earlier', () => {
    const p = shiftGrid(project(), { beats: -1 })
    sound(p)
    expect(secOf(p, p.song!.sections[1].start)).toBeCloseTo(7.5, 6)
  })

  it('half a beat, and a few hundredths', () => {
    const half = shiftGrid(project(-1), { beats: 0.5 })
    sound(half)
    expect(secOf(half, half.song!.sections[1].start)).toBeCloseTo(7.25, 6)
    const fine = shiftGrid(project(-1), { seconds: -0.01 })
    sound(fine)
    expect(secOf(fine, fine.song!.sections[1].start)).toBeCloseTo(6.99, 6)
  })

  it('a whole bar later then back: the same grid, whatever the number of moves', () => {
    let p = project()
    for (let i = 0; i < 9; i++) sound((p = shiftGrid(p, { beats: 1 })))
    expect(secOf(p, p.song!.sections[1].start)).toBeCloseTo(12.5, 6)
    for (let i = 0; i < 9; i++) sound((p = shiftGrid(p, { beats: -1 })))
    const start = project()
    expect(p.song!.grid.beatTimes.length).toBe(start.song!.grid.beatTimes.length)
    p.song!.grid.beatTimes.forEach((t, i) =>
      expect(t).toBeCloseTo(start.song!.grid.beatTimes[i], 6)
    )
    expect(p.song!.sections).toEqual(start.song!.sections)
    expect(clips(p)).toEqual(clips(start))
  })

  it('a later change of meter follows, and the first meter starts the song', () => {
    const before = project()
    before.song!.grid.meters.push({ atBeat: 24, beatsPerBar: 3, denominator: 4 })
    const p = shiftGrid(before, { beats: 1 })
    const [first, second] = p.song!.grid.meters
    expect(first.atBeat).toBe(0)
    expect(secOf(p, second.atBeat)).toBeCloseTo(12.5, 6)
    expect(barAt(p.song!.grid, second.atBeat).beatInBar).toBe(0)
  })

  it('leaves its input alone; nothing to do gives it back', () => {
    const p = project()
    const copy = structuredClone(p)
    shiftGrid(p, { beats: 1 })
    expect(p).toEqual(copy)
    expect(shiftGrid(p, { beats: 0 })).toBe(p)
    expect(shiftGrid(p, { seconds: NaN })).toBe(p)
  })
})

describe('tapped tempo', () => {
  const taps = (gaps: number[]): number[] =>
    gaps.reduce<number[]>((all, gap) => addTap(all, (all.at(-1) ?? 1000) + gap), [])

  it('needs four taps, then follows them', () => {
    expect(tapBpm(taps([0, 500, 500]))).toBeNull()
    expect(tapBpm(taps([0, 500, 500, 500]))).toBeCloseTo(120, 6)
  })

  it('a hand is never exact: 20 ms here and there change it by less than 1 BPM', () => {
    const late = [0, 12, -15, 20, -8, 5, -20, 14, 3, -11, 18, -6, 0, 9, -17, 10]
    const times = late.map((d, i) => 1000 + i * 400 + d)
    expect(Math.abs(tapBpm(times)! - 150)).toBeLessThan(1)
  })

  it('starts over after a pause', () => {
    const before = taps([0, 500, 500, 500])
    expect(addTap(before, before.at(-1)! + TAP_RESET_MS + 1)).toHaveLength(1)
  })
})
