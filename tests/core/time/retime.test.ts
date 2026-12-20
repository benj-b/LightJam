import { describe, it, expect } from 'vitest'
import { retimeProject } from '@core/time/retime'
import { beatToSeconds, constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type { Project, Song } from '@core/model/types'

/** 120 BPM until beat 32 (bar 8), then 100 BPM; section bars 8..16 re-tracked. */
function newTimes(): number[] {
  const old = constantGrid(120, 120).beatTimes
  const out = old.slice(0, 33)
  for (let i = 1; i <= 40; i++) out.push(out[32] + i * 0.6)
  return out
}

function make(): Project {
  const p = createEmptyProject('t')
  const grid = {
    ...constantGrid(120, 60),
    tempoMarkers: [{ id: 'm', atBeat: 40, ratio: 0.5, kind: 'feel' as const }]
  }
  const song = {
    kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
    grid,
    sections: [
      { id: 's1', name: 'A', kind: 'couplet', start: 0, end: 32, free: false },
      { id: 's2', name: 'B', kind: 'refrain', start: 32, end: 64, free: false }
    ],
    energyPerBeat: Array.from({ length: grid.beatTimes.length - 1 }, (_, i) => i / 100),
    kicks: [4, 60], mode: 'majeur', genre: 'rock', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 1, baseBpm: 120
  } as unknown as Song
  p.song = song
  p.program.tracks = [{
    id: 't1', target: { kind: 'fixture', id: 'f' }, expanded: true,
    lanes: [{
      param: 'intensity',
      clips: [
        { id: 'before', effectId: 'niveau', start: 8, length: 8, params: {} },
        { id: 'in', effectId: 'niveau', start: 60, length: 8, params: {} } // 30 s .. 34 s
      ],
      keyframes: [{ id: 'k', beat: 70, value: 0.5, curve: 'linear' }]
    }]
  }]
  return p
}

describe('retimeProject', () => {
  it('keeps a clip at 30 s at the same instant and leaves earlier items unchanged', () => {
    const p = make()
    const before = JSON.stringify(p)
    const out = retimeProject(p, newTimes())
    expect(JSON.stringify(p)).toBe(before) // no mutation
    const oldGrid = p.song!.grid
    const newGrid = out.song!.grid
    const clips = out.program.tracks[0].lanes[0].clips
    expect(clips[0].start).toBeCloseTo(8, 9)
    expect(clips[0].length).toBeCloseTo(8, 9)
    expect(beatToSeconds(newGrid, clips[1].start)).toBeCloseTo(30, 3)
    expect(beatToSeconds(newGrid, clips[1].start + clips[1].length)).toBeCloseTo(beatToSeconds(oldGrid, 68), 3)
    expect(clips[1].start).not.toBeCloseTo(60, 3)
    const kf = out.program.tracks[0].lanes[0].keyframes[0]
    expect(beatToSeconds(newGrid, kf.beat)).toBeCloseTo(beatToSeconds(oldGrid, 70), 3)
  })

  it('moves sections, kicks and tempo markers by their time', () => {
    const p = make()
    const out = retimeProject(p, newTimes())
    const g = out.song!.grid
    expect(g.beatTimes).toEqual(newTimes())
    expect(out.song!.sections[0].end).toBeCloseTo(32, 9)
    expect(out.song!.sections[1].start).toBeCloseTo(32, 9)
    expect(beatToSeconds(g, out.song!.sections[1].end)).toBeCloseTo(32, 3)
    expect(out.song!.kicks[0]).toBeCloseTo(4, 9)
    expect(beatToSeconds(g, out.song!.kicks[1])).toBeCloseTo(30, 3)
    expect(beatToSeconds(g, out.song!.grid.tempoMarkers[0].atBeat)).toBeCloseTo(20, 3)
  })

  it('rounds meter changes to integers', () => {
    const p = make()
    p.song!.grid.meters.push({ atBeat: 60, beatsPerBar: 3, denominator: 4 })
    const out = retimeProject(p, newTimes())
    for (const m of out.song!.grid.meters) expect(Number.isInteger(m.atBeat)).toBe(true)
  })

  it('resamples energyPerBeat by linear interpolation in seconds', () => {
    const p = make()
    const out = retimeProject(p, newTimes())
    const e = out.song!.energyPerBeat
    expect(e).toHaveLength(newTimes().length - 1)
    // before the re-tracked part the beats are identical
    expect(e[10]).toBeCloseTo(0.1, 9)
    // new beat 40 is at 16 + 8 * 0.6 = 20.8 s; old value i sits at i * 0.5 s => index 41.6
    expect(e[40]).toBeCloseTo(0.416, 6)
  })

  it('returns the project unchanged when there is no song', () => {
    const p = createEmptyProject('t')
    expect(retimeProject(p, [0, 1, 2])).toEqual(p)
  })
})
