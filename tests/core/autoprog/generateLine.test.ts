import { describe, expect, it } from 'vitest'
import { generateLine } from '@core/autoprog/generateLine'
import { generateProgram } from '@core/autoprog/generate'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import type { Project, SectionKind, Track } from '@core/model/types'

const KINDS: SectionKind[] = ['intro', 'couplet', 'refrain', 'silence', 'refrain']

/** Pro kit and its automatic lighting, over five sections of eight bars. */
function project(): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = [
    {
      id: 'chant',
      name: 'Chant',
      instrument: 'chant',
      position: { x: 0, y: 0, z: -2 },
      rotationY: 0,
      sings: false,
      second: null,
      look: lookFromId('x')
    }
  ]
  const beats = KINDS.length * 32
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'agressif',
    audioFileName: 'a.wav',
    durationSec: beats / 2,
    grid: constantGrid(120, beats / 2),
    sections: KINDS.map((kind, i) => ({
      id: `s${i}`,
      name: kind,
      kind,
      start: i * 32,
      end: (i + 1) * 32,
      free: false
    })),
    energyPerBeat: Array(beats).fill(0.5),
    kicks: [],
    mode: 'mineur',
    genre: 'metal',
    mainColor: { r: 0.5, g: 0.1, b: 1 },
    mainColorCustom: true,
    programSeed: 1234,
    baseBpm: 120
  }
  p.program = generateProgram(p)
  return p
}

const find = (tracks: Track[], id: string): Track | undefined =>
  tracks.find((t) => t.target.id === id)
/** What a line plays, whatever the ids. */
const played = (t: Track | undefined): string =>
  JSON.stringify(t?.lanes, (key, v: unknown) => (key === 'id' ? undefined : v))
const strangers = (p: Project, ids: string[]): Track[] =>
  p.program.tracks.filter((t) => !ids.includes(t.target.id))

/** The first group of several lights replaced by a new one of its first two lights. */
function regrouped(): { p: Project; lights: string[] } {
  const p = project()
  const old = p.groups.find((g) => g.fixtureIds.length >= 4)!
  const lights = old.fixtureIds.slice(0, 2)
  p.groups = [
    ...p.groups.filter((g) => g !== old),
    { id: 'new', name: 'Nouveau', fixtureIds: lights }
  ]
  p.program = { tracks: p.program.tracks.filter((t) => t.target.id !== old.id) }
  return { p, lights }
}

describe('generateLine', () => {
  it('a new group gets the line that a full generation gives it; the others keep theirs', () => {
    const { p, lights } = regrouped()
    const tracks = generateLine(p, { kind: 'group', id: 'new' }).tracks
    const line = find(tracks, 'new')!
    expect(line.lanes.some((l) => l.clips.length > 0)).toBe(true)
    expect(played(line)).toBe(played(find(generateProgram(p).tracks, 'new')))
    expect(line.expanded).toBe(true)
    for (const t of strangers(p, lights)) expect(tracks).toContain(t)
  })

  it('takes the place of the lines of its lights, except in solo', () => {
    const { p, lights } = regrouped()
    const single = (id: string, solo?: true): Track => ({
      id: `line-${id}`,
      ...(solo && { solo }),
      target: { kind: 'fixture', id },
      lanes: [],
      expanded: false
    })
    p.program.tracks = [single(lights[0]), single(lights[1], true), ...strangers(p, lights)]
    const tracks = generateLine(p, { kind: 'group', id: 'new' }).tracks
    expect(tracks[0].target.id).toBe('new')
    expect(tracks.some((t) => t.id === `line-${lights[0]}`)).toBe(false)
    expect(tracks.some((t) => t.id === `line-${lights[1]}`)).toBe(true)
  })

  it('an existing line is lit again in place, and no other', () => {
    const p = project()
    const target = p.program.tracks.find((t) => t.target.kind === 'group')!
    const before = played(target)
    target.lanes = []
    const tracks = generateLine(p, target.target).tracks
    expect(tracks.map((t) => t.id)).toEqual(p.program.tracks.map((t) => t.id))
    expect(played(find(tracks, target.target.id))).toBe(before)
    tracks.forEach((t, i) => {
      if (t.id !== target.id) expect(t).toBe(p.program.tracks[i])
    })
  })

  it('nothing for a light in solo, or lights already in another group', () => {
    const p = project()
    const [first] = p.groups
    p.groups.push({ id: 'twice', name: 'Encore', fixtureIds: first.fixtureIds })
    expect(generateLine(p, { kind: 'group', id: 'twice' })).toBe(p.program)
    const id = first.fixtureIds[0]
    p.program.tracks.push({
      id: 'S',
      solo: true,
      target: { kind: 'fixture', id },
      lanes: [],
      expanded: false
    })
    expect(generateLine(p, { kind: 'fixture', id })).toBe(p.program)
  })
})
