import { describe, expect, it } from 'vitest'
import { generateProgram } from '@core/autoprog/generate'
import { sectionEnergyClasses } from '@core/autoprog/energy'
import { MOODS } from '@core/analysis/mood'
import { EFFECTS } from '@core/effects/registry'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type { Project, Song } from '@core/model/types'

// 4 sections of 16 beats: Intro low, Couplet medium, Refrain high, Outro low.
function makeSong(freeCouplet = false): Song {
  const energy = [
    ...Array(16).fill(0.1),
    ...Array(16).fill(0.4),
    ...Array(16).fill(0.9),
    ...Array(16).fill(0.1)
  ]
  return {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 32, grid: constantGrid(120, 32),
    sections: [
      { id: 's1', name: 'Intro', start: 0, end: 16, free: false },
      { id: 's2', name: 'Couplet', start: 16, end: 32, free: freeCouplet },
      { id: 's3', name: 'Refrain', start: 32, end: 48, free: false },
      { id: 's4', name: 'Outro', start: 48, end: 64, free: false }
    ],
    energyPerBeat: energy, kicks: [0, 1, 2, 17, 33, 34, 35, 49], mode: 'majeur'
  }
}

function makeProject(freeCouplet = false): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.song = makeSong(freeCouplet)
  return p
}

describe('sectionEnergyClasses', () => {
  it('forces Intro and Outro to basse and ranks the Refrain haute', () => {
    const c = sectionEnergyClasses(makeSong())
    expect(c.s1).toBe('basse')
    expect(c.s4).toBe('basse')
    expect(c.s2).toBe('moyenne')
    expect(c.s3).toBe('haute')
  })
  it('gives moyenne to everything when energies are all equal', () => {
    const song = makeSong()
    song.energyPerBeat = Array(64).fill(0.5)
    song.sections[0].name = 'A'
    song.sections[3].name = 'B'
    expect(Object.values(sectionEnergyClasses(song))).toEqual(['moyenne', 'moyenne', 'moyenne', 'moyenne'])
  })
})

describe('generateProgram', () => {
  it('throws without a song', () => {
    const p = makeProject()
    p.song = null
    expect(() => generateProgram(p)).toThrow()
  })

  it('creates one track per group and does not mutate the project', () => {
    const p = makeProject()
    const before = JSON.stringify(p)
    const prog = generateProgram(p)
    expect(prog.tracks).toHaveLength(p.groups.length)
    expect(JSON.stringify(p)).toBe(before)
  })

  it('gives a fixture outside any group its own track', () => {
    const p = makeProject()
    p.groups = p.groups.slice(1)
    const orphans = p.fixtures.length - p.groups.reduce((n, g) => n + g.fixtureIds.length, 0)
    expect(generateProgram(p).tracks).toHaveLength(p.groups.length + orphans)
  })

  it('places strobe-kicks only in the high section', () => {
    const prog = generateProgram(makeProject())
    const strobes = prog.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips)).filter((c) => c.effectId === 'strobe-kicks')
    expect(strobes.length).toBeGreaterThan(0)
    for (const c of strobes) expect(c.start).toBe(32)
  })

  it('places no rhythmic clip in a free section', () => {
    const prog = generateProgram(makeProject(true))
    const inFree = prog.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips)).filter((c) => c.start >= 16 && c.start < 32)
    expect(inFree.length).toBeGreaterThan(0)
    for (const c of inFree) expect(EFFECTS[c.effectId].rhythmic).toBe(false)
  })

  it('has no overlapping clips on a lane and stays within the song', () => {
    const prog = generateProgram(makeProject())
    for (const t of prog.tracks) {
      for (const l of t.lanes) {
        const sorted = [...l.clips].sort((a, b) => a.start - b.start)
        sorted.forEach((c, i) => {
          expect(c.start).toBeGreaterThanOrEqual(0)
          expect(c.start + c.length).toBeLessThanOrEqual(64)
          expect(EFFECTS[c.effectId].param).toBe(l.param)
          if (i > 0) expect(c.start).toBeGreaterThanOrEqual(sorted[i - 1].start + sorted[i - 1].length)
        })
      }
    }
  })

  it('uses the mood peak color on contre-jour color lanes in the Refrain', () => {
    const p = makeProject()
    const prog = generateProgram(p)
    const track = prog.tracks.find((t) => {
      const g = p.groups.find((x) => x.id === t.target.id)!
      return p.fixtures.find((f) => f.id === g.fixtureIds[0])!.role === 'contre-jour'
    })!
    const clip = track.lanes.find((l) => l.param === 'color')!.clips.find((c) => c.start === 32)!
    expect(clip.params.color).toEqual(MOODS.energique.palette.peak)
  })

  it('actually lights the fixtures during the Refrain', () => {
    const p = makeProject()
    p.program = generateProgram(p)
    const lit = p.fixtures.filter((f) => evaluateFixtureState(p, f.id, 40).intensity > 0)
    expect(lit.length).toBeGreaterThan(0)
  })
})
