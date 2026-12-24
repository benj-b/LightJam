import { describe, expect, it } from 'vitest'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { pyroShotsAt } from '@core/effects/pyro'
import { generateProgram } from '@core/autoprog/generate'
import { migrate } from '@core/project/fileFormat'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import type { Clip, Id, Project, SectionKind } from '@core/model/types'
import { createProjectStore } from '../../../src/renderer/src/store/projectStore'

const level = (id: string, start: number, length: number, value: number): Clip => ({
  id, effectId: 'niveau', start, length, params: { level: value }
})

function project(...kinds: SectionKind[]): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('intermediaire', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = [{
    id: 'V', name: 'V', instrument: 'chant', position: { x: 0.5, y: 0, z: -2 }, rotationY: 0,
    sings: false, second: null, look: lookFromId('V')
  }]
  const beats = kinds.length * 32
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: 'agressif', audioFileName: 'a.wav',
    durationSec: beats / 2, grid: constantGrid(120, beats / 2),
    sections: kinds.map((kind, i) => ({ id: `s${i}`, name: kind, kind, start: i * 32, end: i * 32 + 32, free: false })),
    energyPerBeat: Array(beats).fill(0.5), kicks: [], mode: 'mineur', genre: 'metal',
    mainColor: { r: 0.5, g: 0.1, b: 1 }, mainColorCustom: true, programSeed: 1234, baseBpm: 120
  }
  return p
}

/** A store holding a lit song, and the washes of the back truss. */
function lit(...kinds: SectionKind[]): { st: ReturnType<typeof createProjectStore>; group: Id; washes: Id[] } {
  const p = project(...kinds)
  p.program = generateProgram(p)
  const group = p.groups.find((g) => g.name.startsWith('Lyres wash'))!
  return { st: createProjectStore(p), group: group.id, washes: group.fixtureIds }
}
const at = (p: Project, id: Id, beat: number): number => evaluateFixtureState(p, id, beat).intensity

describe('a light programmed by itself', () => {
  it('follows its group where it has no instruction', () => {
    const { st, washes } = lit('refrain')
    const before = evaluateFixtureState(st.getState().project, washes[1], 9)
    expect(before.intensity).toBeGreaterThan(0)
    const track = st.getState().addTrackFor({ kind: 'fixture', id: washes[1] })
    expect(evaluateFixtureState(st.getState().project, washes[1], 9)).toEqual(before)

    st.getState().addClip(track, 'intensity', level('c', 0, 8, 0.123))
    const now = st.getState().project
    expect(at(now, washes[1], 4)).toBeCloseTo(0.123)
    expect(evaluateFixtureState(now, washes[1], 9)).toEqual(before)
  })

  it('in solo, is out where it has no instruction; the others do not change', () => {
    const { st, washes } = lit('refrain')
    const others = (): unknown => [washes[0], washes[2]].map((id) => evaluateFixtureState(st.getState().project, id, 9))
    const before = others()
    const track = st.getState().addTrackFor({ kind: 'fixture', id: washes[1] })
    st.getState().setTrackSolo(track, true)
    st.getState().addClip(track, 'intensity', level('c', 0, 8, 0.5))
    const now = st.getState().project
    expect(at(now, washes[1], 4)).toBeCloseTo(0.5)
    // Its colour is not the group's either.
    expect(evaluateFixtureState(now, washes[1], 4).color).toEqual({ r: 1, g: 1, b: 1 })
    expect(at(now, washes[1], 9)).toBe(0)
    expect(others()).toEqual(before)

    st.getState().setTrackSolo(track, false)
    expect(at(st.getState().project, washes[1], 9)).toBeGreaterThan(0)
  })

  it('a special effect in solo does not fire with its group', () => {
    const p = project('refrain')
    const st = createProjectStore(p)
    const cannons = p.groups.find((g) => p.fixtures.find((f) => f.id === g.fixtureIds[0])!.typeId === 'etincelles')!
    const group = st.getState().addTrackFor({ kind: 'group', id: cannons.id })
    st.getState().addClip(group, 'tir', { id: 'x', effectId: 'tir', start: 4, length: 4, params: {} })
    const shots = (): number => pyroShotsAt(st.getState().project, cannons.fixtureIds[0], 5, []).length
    expect(shots()).toBe(1)
    st.getState().setTrackSolo(st.getState().addTrackFor({ kind: 'fixture', id: cannons.fixtureIds[0] }), true)
    expect(shots()).toBe(0)
  })

  it('its line comes under that of its group', () => {
    const { st, group, washes } = lit('refrain')
    const a = st.getState().addTrackFor({ kind: 'fixture', id: washes[1] })
    const b = st.getState().addTrackFor({ kind: 'fixture', id: washes[2] })
    const ids = st.getState().project.program.tracks.map((t) => t.id)
    const g = st.getState().project.program.tracks.findIndex((t) => t.target.id === group)
    expect(ids.slice(g + 1, g + 3)).toEqual([a, b])
  })

  it('removing the line gives the light back to its group; each step can be undone', () => {
    const { st, washes } = lit('refrain')
    const start = st.getState().project
    const track = st.getState().addTrackFor({ kind: 'fixture', id: washes[1] })
    st.getState().setTrackSolo(track, true)
    st.getState().removeTrack(track)
    expect(at(st.getState().project, washes[1], 9)).toBe(at(start, washes[1], 9))
    st.getState().undo()
    expect(st.getState().project.program.tracks.find((t) => t.id === track)?.solo).toBe(true)
    st.getState().undo()
    expect(st.getState().project.program.tracks.find((t) => t.id === track)?.solo).toBeUndefined()
  })

  it('the automatic lighting leaves the solo lights alone, and picks another for a silence', () => {
    const { st, washes } = lit('couplet', 'silence', 'refrain')
    const lights = (): Id[] => washes.filter((id) => at(st.getState().project, id, 40) > 0)
    const [first, ...more] = lights()
    expect(more).toEqual([])
    const track = st.getState().addTrackFor({ kind: 'fixture', id: first })
    st.getState().setTrackSolo(track, true)
    st.getState().addClip(track, 'intensity', level('mine', 70, 4, 0.7))
    const mine = (): unknown => st.getState().project.program.tracks.find((t) => t.id === track)
    const before = mine()

    st.getState().regenerateSection('s1')
    expect(mine()).toEqual(before)
    st.getState().regenerateProgram()
    expect(mine()).toEqual(before)
    expect(lights().filter((id) => id !== first)).toHaveLength(1)
    expect(st.getState().project.program.tracks.filter((t) => t.target.id === first)).toHaveLength(1)
  })

  it('the mode is saved', () => {
    const { st, washes } = lit('refrain')
    st.getState().setTrackSolo(st.getState().addTrackFor({ kind: 'fixture', id: washes[1] }), true)
    const raw = JSON.parse(JSON.stringify(st.getState().project))
    raw.program.tracks[0].solo = 'yes'
    const read = migrate(raw).program.tracks
    expect(read.find((t) => t.target.id === washes[1])?.solo).toBe(true)
    expect(read.filter((t) => t.solo)).toHaveLength(1)
  })
})

describe('lights programmed together', () => {
  /** Two washes and a light of another group, on a line of their own. */
  function together(...kinds: SectionKind[]): ReturnType<typeof lit> & { mine: Id[]; track: Id; id: Id } {
    const all = lit(...kinds)
    const { st, washes, group } = all
    const { groups, fixtures } = st.getState().project
    const other = groups.find(
      (g) =>
        g.id !== group && fixtures.find((f) => f.id === g.fixtureIds[0])!.role === 'contre-jour'
    )!
    const mine = [washes[1], washes[2], other.fixtureIds[0]]
    const id = st.getState().createGroup('Mes lumières', mine)
    return { ...all, mine, id, track: st.getState().addTrackFor({ kind: 'group', id }) }
  }

  it('follow their groups where their line is empty, and the line elsewhere', () => {
    const { st, mine, track, washes } = together('refrain')
    const states = (beat: number): unknown =>
      mine.map((id) => evaluateFixtureState(st.getState().project, id, beat))
    const before = states(9)
    st.getState().addClip(track, 'intensity', level('c', 0, 8, 0.123))
    expect(states(9)).toEqual(before)
    for (const id of mine) expect(at(st.getState().project, id, 4)).toBeCloseTo(0.123)
    expect(at(st.getState().project, washes[0], 4)).not.toBeCloseTo(0.123)
  })

  it('in solo, are out where it is empty; a light with its own line follows that first', () => {
    const { st, mine, track, washes } = together('refrain')
    st.getState().setTrackSolo(track, true)
    st.getState().addClip(track, 'intensity', level('c', 0, 8, 0.5))
    const own = st.getState().addTrackFor({ kind: 'fixture', id: mine[0] })
    st.getState().addClip(own, 'intensity', level('d', 0, 2, 0.9))
    const p = st.getState().project
    expect(at(p, mine[0], 1)).toBeCloseTo(0.9)
    expect(at(p, mine[0], 4)).toBeCloseTo(0.5)
    expect(mine.map((id) => at(p, id, 9))).toEqual([0, 0, 0])
    expect(at(p, washes[0], 9)).toBeGreaterThan(0)
  })

  it('in solo, the automatic lighting leaves their line alone, and gives the others the same', () => {
    const { st, track, washes, id } = together('couplet', 'silence', 'refrain')
    st.getState().setTrackSolo(track, true)
    st.getState().addClip(track, 'intensity', level('mine', 70, 4, 0.7))
    const mine = (): unknown => st.getState().project.program.tracks.find((t) => t.id === track)
    const before = mine()
    const other = at(st.getState().project, washes[0], 9)
    st.getState().regenerateSection('s1')
    st.getState().regenerateLine({ kind: 'group', id })
    st.getState().regenerateProgram()
    expect(mine()).toEqual(before)
    expect(at(st.getState().project, washes[0], 9)).toBe(other)
    const read = migrate(JSON.parse(JSON.stringify(st.getState().project))).program.tracks
    expect(read.find((t) => t.id === track)?.solo).toBe(true)
  })

  it('in solo, a special effect does not fire with its group', () => {
    const p = project('refrain')
    const st = createProjectStore(p)
    const cannons = p.groups.find((g) => p.fixtures.find((f) => f.id === g.fixtureIds[0])!.typeId === 'etincelles')!
    const group = st.getState().addTrackFor({ kind: 'group', id: cannons.id })
    st.getState().addClip(group, 'tir', { id: 'x', effectId: 'tir', start: 4, length: 4, params: {} })
    const id = st.getState().createGroup('Deux', cannons.fixtureIds.slice(0, 2))
    const track = st.getState().addTrackFor({ kind: 'group', id })
    const shots = (beat: number): number =>
      pyroShotsAt(st.getState().project, cannons.fixtureIds[0], beat, []).length
    expect(shots(5)).toBe(1)
    st.getState().setTrackSolo(track, true)
    expect(shots(5)).toBe(0)
    st.getState().addClip(track, 'tir', { id: 'y', effectId: 'tir', start: 12, length: 4, params: {} })
    expect(shots(13)).toBe(1)
  })
})
