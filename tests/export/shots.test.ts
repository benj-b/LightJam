import { describe, expect, it } from 'vitest'
import {
  cameraAt,
  directorPoses,
  directorShots,
  exportShots,
  fixedShot,
  type ExportCamera,
  type Shot
} from '../../src/renderer/src/export/shots'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { CameraPose, Section, SectionShot, Song, Vec3 } from '@core/model/types'
import { cameraPresets } from '../../src/renderer/src/three/cameraPresets'

const stage = createEmptyProject('t').stage

/** 120 BPM in 4/4: a beat is 0.5 s, a bar 2 s. */
function makeSong(sections: Section[], durationSec: number, programSeed = 1): Song {
  return {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec,
    grid: constantGrid(120, durationSec),
    sections,
    energyPerBeat: Array(Math.ceil(durationSec * 2) + 1).fill(0.5),
    kicks: [],
    mode: 'majeur',
    genre: 'rock',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false,
    programSeed,
    baseBpm: 120
  }
}

const section = (id: string, start: number, end: number): Section => ({
  id,
  name: id,
  kind: 'autre',
  start,
  end,
  free: false
})

/** Sections of 4, 8, 4 and 6 bars (beats 0, 16, 48, 64, end 88), 44 s. */
const fourSections = makeSong(
  [section('A', 0, 16), section('B', 16, 48), section('C', 48, 64), section('D', 64, 88)],
  44
)

const same = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function expectTiled(shots: Shot[], start: number, end: number): void {
  expect(shots.length).toBeGreaterThan(0)
  expect(shots[0].start).toBe(start)
  expect(shots[shots.length - 1].end).toBe(end)
  for (let i = 0; i < shots.length; i++) {
    expect(shots[i].end).toBeGreaterThan(shots[i].start)
    if (i > 0) expect(shots[i].start).toBe(shots[i - 1].end)
  }
}

describe('directorShots', () => {
  it('shots tile the range with no gap and no overlap, cut on section starts', () => {
    const shots = directorShots(fourSections, stage, { start: 0, end: 44 })
    expectTiled(shots, 0, 44)
    expect(shots.map((s) => s.start)).toEqual([0, 8, 24, 32])
  })

  it('no two consecutive shots share a pose', () => {
    // Many short sections and several seeds, so that repeats would show up.
    const sections = Array.from({ length: 40 }, (_, i) => section(`s${i}`, i * 4, i * 4 + 4))
    for (let seed = 1; seed <= 20; seed++) {
      const shots = directorShots(makeSong(sections, 80, seed), stage, { start: 0, end: 80 })
      expect(shots).toHaveLength(40)
      for (let i = 1; i < shots.length; i++)
        expect(same(shots[i].from.position, shots[i - 1].from.position)).toBe(false)
    }
  })

  it('a 20-bar section is split at 8 and 16 bars', () => {
    const song = makeSong([section('A', 0, 80)], 40)
    const shots = directorShots(song, stage, { start: 0, end: 40 })
    expect(shots.map((s) => [s.start, s.end])).toEqual([
      [0, 16],
      [16, 32],
      [32, 40]
    ])
  })

  it('same inputs give the same shots', () => {
    const a = directorShots(fourSections, stage, { start: 0, end: 44 })
    const b = directorShots(structuredClone(fourSections), stage, { start: 0, end: 44 })
    expect(b).toEqual(a)
    const other = directorShots({ ...fourSections, programSeed: 99 }, stage, { start: 0, end: 44 })
    expect(other).not.toEqual(a)
  })

  it('a range inside one section gives shots clipped to it', () => {
    // Section B runs from 8 s to 24 s.
    const shots = directorShots(fourSections, stage, { start: 10, end: 20 })
    expect(shots).toHaveLength(1)
    expect(shots[0].start).toBe(10)
    expect(shots[0].end).toBe(20)
    // The same shot as in the whole song: a loop shows what the full export shows.
    const whole = directorShots(fourSections, stage, { start: 0, end: 44 })
    expect(shots[0].from).toEqual(whole[1].from)
    expect(shots[0].to).toEqual(whole[1].to)
  })

  it('a range starting just before a cut gives no flash shot at its edge', () => {
    // The cut at 8 s is 0.3 s after the start: the first shot is the one after the cut.
    const shots = directorShots(fourSections, stage, { start: 7.7, end: 20 })
    const whole = directorShots(fourSections, stage, { start: 0, end: 44 })
    expect(shots).toHaveLength(1)
    expect(shots[0]).toEqual({ ...whole[1], start: 7.7, end: 20 })
  })

  it('without sections, the range is split every 8 bars', () => {
    const shots = directorShots(makeSong([], 40), stage, { start: 0, end: 40 })
    expect(shots.map((s) => s.start)).toEqual([0, 16, 32])
    expectTiled(shots, 0, 40)
  })

  it('the gaps between sections go to the shot before them', () => {
    // A 1-bar gap (beats 16 to 20) between A and B.
    const song = makeSong([section('A', 0, 16), section('B', 20, 52)], 26)
    const shots = directorShots(song, stage, { start: 0, end: 26 })
    expect(shots.map((s) => s.start)).toEqual([0, 10])
  })

  it('each shot moves by a dolly of 10–20 % or a sideways shift of 1–2 m', () => {
    const shots = directorShots(fourSections, stage, { start: 0, end: 44 })
    for (const { from, to } of shots) {
      const moved = dist(from.position, to.position)
      const range = dist(from.position, from.target)
      const dolly = moved / range
      const sideways = moved >= 1 - 1e-9 && moved <= 2 + 1e-9
      expect(dolly >= 0.1 - 1e-9 && dolly <= 0.2 + 1e-9 ? true : sideways).toBe(true)
      expect(to.target).toEqual(from.target)
    }
  })

  it('high-energy sections favour the close and three-quarter poses', () => {
    const poses = directorPoses(stage)
    const close = (s: Shot): boolean =>
      same(s.from.position, poses['face-serre'].position) ||
      same(s.from.position, poses['trois-quarts'].position)
    // One section in three is loud: those rank 'haute', the others 'basse'.
    const sections = Array.from({ length: 60 }, (_, i) => section(`s${i}`, i * 4, i * 4 + 4))
    const loud = (i: number): boolean => i % 3 === 0
    const tally = { loud: 0, loudClose: 0, quiet: 0, quietClose: 0 }
    for (let seed = 1; seed <= 10; seed++) {
      const song = makeSong(sections, 120, seed)
      song.energyPerBeat = song.energyPerBeat.map((_, b) => (loud(Math.floor(b / 4)) ? 1 : 0))
      directorShots(song, stage, { start: 0, end: 120 }).forEach((s, i) => {
        if (loud(i)) {
          tally.loud++
          if (close(s)) tally.loudClose++
        } else {
          tally.quiet++
          if (close(s)) tally.quietClose++
        }
      })
    }
    expect(tally.loudClose / tally.loud).toBeGreaterThan(0.55)
    expect(tally.loudClose / tally.loud).toBeGreaterThan(tally.quietClose / tally.quiet + 0.15)
  })
})

describe('directorPoses', () => {
  it('derives five distinct poses from the presets', () => {
    const presets = cameraPresets(stage)
    const p = directorPoses(stage)
    expect(p['face-large']).toEqual(presets.face)
    expect(p.cote).toEqual(presets.cote)
    expect(p.plongee).toEqual(presets.plongee)
    const f = presets.face
    expect(dist(p['face-serre'].position, f.target)).toBeCloseTo(
      0.6 * dist(f.position, f.target),
      9
    )
    // Three-quarter: horizontally halfway in angle between face and side.
    const q = p['trois-quarts']
    const angle = Math.atan2(q.position.x - q.target.x, q.position.z - q.target.z)
    const side = Math.atan2(
      presets.cote.position.x - presets.cote.target.x,
      presets.cote.position.z - presets.cote.target.z
    )
    expect(angle).toBeCloseTo(side / 2, 9)
  })
})

describe('fixedShot', () => {
  it('is one static shot over the range', () => {
    const presets = cameraPresets(stage)
    expect(fixedShot(stage, 'cote', { start: 3, end: 9 })).toEqual([
      { start: 3, end: 9, from: presets.cote, to: presets.cote }
    ])
    expect(exportShots('plongee', fourSections, stage, { start: 0, end: 2 })).toEqual([
      { start: 0, end: 2, from: presets.plongee, to: presets.plongee }
    ])
  })
})

describe('cameraAt', () => {
  const shots: Shot[] = [
    {
      start: 0,
      end: 10,
      from: { position: { x: 0, y: 2, z: 10 }, target: { x: 0, y: 1, z: 0 } },
      to: { position: { x: 0, y: 2, z: 8 }, target: { x: 0, y: 1, z: 0 } }
    },
    {
      start: 10,
      end: 20,
      from: { position: { x: 5, y: 3, z: 5 }, target: { x: 0, y: 1, z: 0 } },
      to: { position: { x: 6, y: 3, z: 5 }, target: { x: 0, y: 1, z: 0 } }
    }
  ]

  it('returns `from` at the shot start and `to` at its end', () => {
    expect(cameraAt(shots, 0)).toEqual(shots[0].from)
    expect(cameraAt(shots, 10)).toEqual(shots[1].from)
    expect(cameraAt(shots, 20)).toEqual(shots[1].to)
    const justBefore = cameraAt(shots, 10 - 1e-9).position
    expect(justBefore.z).toBeCloseTo(8, 6)
  })

  it('eases with a smoothstep', () => {
    expect(cameraAt(shots, 5).position.z).toBeCloseTo(9, 9)
    // smoothstep(0.25) = 0.15625
    expect(cameraAt(shots, 2.5).position.z).toBeCloseTo(10 - 2 * 0.15625, 9)
  })

  it('holds the ends outside the shots', () => {
    expect(cameraAt(shots, -1)).toEqual(shots[0].from)
    expect(cameraAt(shots, 25)).toEqual(shots[1].to)
  })
})

describe('« Mes plans »', () => {
  const pose = (x: number, y = 3): CameraPose => ({ position: { x, y, z: 9 }, target: { x: 0, y: 1.5, z: -3 } })
  /** `fourSections` with the user's shot on some of them. */
  const withShots = (shots: Record<string, SectionShot>, base = fourSections): Song => ({
    ...base,
    sections: base.sections.map((s) => (shots[s.id] ? { ...s, shot: shots[s.id] } : s))
  })
  const whole = { start: 0, end: 44 }
  const at = (song: Song, t: number, range = whole, camera: ExportCamera = 'plans'): CameraPose => cameraAt(exportShots(camera, song, stage, range), t)

  it('without any, films as « Réalisateur »', () => {
    expect(exportShots('plans', fourSections, stage, whole)).toEqual(directorShots(fourSections, stage, whole))
  })

  it('a fixed framing holds for the whole part; the other parts keep their automatic shot', () => {
    // 20-bar parts: the automatic shot changes inside them.
    const long = makeSong([section('A', 0, 80), section('B', 80, 160), section('C', 160, 240)], 120)
    const range = { start: 0, end: 120 }
    const song = withShots({ B: { from: pose(4) } }, long)
    for (let t = 0; t < 120; t += 0.7) expect(at(song, t, range)).toEqual(t >= 40 && t < 80 ? pose(4) : at(long, t, range, 'realisateur'))
    expectTiled(exportShots('plans', song, stage, range), 0, 120)
  })

  it('a moving one starts and ends on its framings, a loop shows the same as the whole song', () => {
    const song = withShots({ B: { from: pose(-4), to: pose(6, 5) } })
    expect(at(song, 8)).toEqual(pose(-4))
    expect(dist(at(song, 23.999).position, pose(6, 5).position)).toBeLessThan(0.01)
    expect(at(song, 24)).toEqual(at(fourSections, 24, whole, 'realisateur'))
    for (const t of [12, 15, 19]) expect(at(song, t, { start: 11, end: 20 })).toEqual(at(song, t))
  })

  it('a gap or a lead-in joined to the part holds its framing', () => {
    const song = withShots({ A: { from: pose(1), to: pose(3) } }, makeSong([section('A', 4, 16), section('B', 20, 52)], 26))
    const range = { start: 0, end: 26 }
    expect([at(song, 0, range), at(song, 2, range)]).toEqual([pose(1), pose(1)])
    expect([at(song, 8, range), at(song, 9.9, range)]).toEqual([pose(3), pose(3)])
  })

  it('the last part ends its move with the song, even when its beats go further', () => {
    const song = withShots({ D: { from: pose(1), to: pose(3) } }, { ...fourSections, durationSec: 40 })
    expect(dist(at(song, 39.99, { start: 0, end: 40 }).position, pose(3).position)).toBeLessThan(0.01)
  })

  it('a song whose first beat is before 0 s: the video starts on the framing', () => {
    const song = withShots({ A: { from: pose(-4), to: pose(6) } })
    song.grid = { ...song.grid, beatTimes: song.grid.beatTimes.map((t) => t - 1.3) }
    expect(at(song, 0)).toEqual(pose(-4))
  })

  it('a framed part shorter than a second is filmed; not the tail of a longer one at a loop edge', () => {
    const song = withShots({ C: { from: pose(4) }, A: { from: pose(-4) } }, makeSong([section('A', 0, 1), section('B', 1, 119), section('C', 119, 120)], 60))
    const range = { start: 0, end: 60 }
    expect([at(song, 0.2, range), at(song, 59.8, range)]).toEqual([pose(-4), pose(4)])
    const loop = withShots({ A: { from: pose(4) } })
    expect(at(loop, 7.8, { start: 7.7, end: 20 })).toEqual(at(fourSections, 7.8, { start: 7.7, end: 20 }, 'realisateur'))
  })

  it('« Réalisateur » and the fixed cameras ignore them', () => {
    const song = withShots({ B: { from: pose(4) } })
    for (const c of ['realisateur', 'face'] as const) expect(exportShots(c, song, stage, whole)).toEqual(exportShots(c, fourSections, stage, whole))
  })
})
