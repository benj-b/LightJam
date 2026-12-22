import { describe, expect, it } from 'vitest'
import {
  clipboardText,
  describeTrack,
  findTargets,
  parseClipboard,
  supportsParam,
  type TimelineClipboard
} from '@core/project/timelineClipboard'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { newSongProjectFromRig } from '@core/project/reuseRig'
import type { Fixture, Project, Track } from '@core/model/types'

/** A project with a kit and one empty track per group. */
function project(kit: KitLevel = 'pro'): Project {
  const p = createEmptyProject('t')
  const { fixtures, groups } = buildKit(kit, p.stage)
  p.fixtures = fixtures
  p.groups = groups
  p.program.tracks = groups.map((g, i) => ({ id: `${p.id}-t${i}`, target: { kind: 'group', id: g.id }, lanes: [], expanded: false }))
  return p
}
const nameOf = (p: Project, [t]: Track['target'][] = []): string | undefined =>
  t && (t.kind === 'group' ? p.groups.find((g) => g.id === t.id)?.name : p.fixtures.find((f) => f.id === t.id)?.name)

/** A clipboard holding one clip and one point per track of `p`. */
function copyAll(p: Project): TimelineClipboard {
  return {
    projectId: p.id,
    tracks: p.program.tracks.map((t) => describeTrack(p, t)),
    clips: p.program.tracks.map((t, i) => {
      const lit = supportsParam(p, t.target, 'intensity')
      return { trackId: t.id, param: lit ? 'intensity' : 'tir', clip: { id: `c${i}`, effectId: lit ? 'niveau' : 'tir', start: i, length: 2, params: { level: 0.5 } } }
    }),
    keyframes: p.program.tracks.map((t, i) => ({ trackId: t.id, param: 'color', keyframe: { id: `k${i}`, beat: i, value: { r: 1, g: 0, b: 0 }, curve: 'linear' } }))
  }
}

describe('clipboard text', () => {
  it('comes back as it was written', () => {
    const c = copyAll(project())
    expect(parseClipboard(clipboardText(c))).toEqual(c)
  })

  it.each(['', 'bonjour', '{', 'null', '[]', '{}', '{"format":"lightjam-timeline"}', '{"format":"autre","version":1}'])('%j is not a LightJam copy', (text) => {
    expect(parseClipboard(text)).toBeNull()
  })

  it('a later version is ignored', () => {
    const raw = JSON.parse(clipboardText(copyAll(project())))
    expect(parseClipboard(JSON.stringify({ ...raw, version: raw.version + 1 }))).toBeNull()
  })

  it('drops what cannot be used and keeps the rest', () => {
    const c = copyAll(project())
    const good = c.clips[0]
    const goodKey = c.keyframes[0]
    const raw = JSON.parse(clipboardText(c))
    const clip = (patch: object, param = 'intensity'): object => ({ ...good, param, clip: { ...good.clip, ...patch } })
    const key = (patch: object, param = 'color'): object => ({ ...goodKey, param, keyframe: { ...goodKey.keyframe, ...patch } })
    raw.clips = [
      clip({ effectId: 'laser' }), clip({ effectId: 'toString' }), clip({ effectId: 'cercle' }), clip({}, 'constructor'),
      clip({ start: null }), clip({ start: -1 }), clip({ length: 0 }), clip({ length: '4' }), clip({ params: null }),
      clip({ params: { level: { x: 1 } } }), clip({ id: 3 }), { ...good, trackId: 'inconnue' }, null, good
    ]
    raw.keyframes = [
      key({ value: 1 }), key({ value: { r: 1 } }), key({ beat: 'x' }), key({ beat: -2 }), key({ curve: 'bosse' }),
      key({}, 'intensity'), key({ value: { pan: 1, tilt: 2 } }, 'intensity'), 7, goodKey
    ]
    const back = parseClipboard(JSON.stringify(raw))!
    expect(back.clips).toEqual([good])
    expect(back.keyframes).toEqual([goodKey])
    raw.clips = []
    raw.keyframes = []
    expect(parseClipboard(JSON.stringify(raw))).toBeNull()
  })

  it('unknown fixture kinds and roles of the copied tracks do not matter', () => {
    const p = project()
    const raw = JSON.parse(clipboardText(copyAll(p)))
    raw.tracks[0].typeId = 'laser'
    raw.tracks[0].role = 42
    const back = parseClipboard(JSON.stringify(raw))!
    expect(back.tracks[0]).toMatchObject({ typeId: null, role: null })
    expect(() => findTargets(project(), back)).not.toThrow()
  })
})

describe('where copied tracks go', () => {
  it('the same track, then the same lights (same rig, other song)', () => {
    const a = project()
    const c = copyAll(a)
    expect([...findTargets(a, c).values()].flat()).toEqual(a.program.tracks.map((t) => t.target))
    const b = newSongProjectFromRig(a, 'autre')
    expect([...findTargets(b, c).values()].flat()).toEqual(a.program.tracks.map((t) => t.target))
  })

  it('another project with the same kit: the lights of the same name', () => {
    const a = project()
    const b = project()
    b.program.tracks.reverse()
    b.groups.reverse()
    const found = findTargets(b, copyAll(a))
    for (const t of a.program.tracks) expect(nameOf(b, found.get(t.id))).toBe(nameOf(a, [t.target]))
  })

  it.each([['pro', 'debutant'], ['debutant', 'pro'], ['intermediaire', 'pro'], ['pro', 'intermediaire']] as [KitLevel, KitLevel][])('from the kit %s to the kit %s: alike or nowhere, one to one', (from, to) => {
    const a = project(from)
    const b = project(to)
    const c = copyAll(a)
    const found = findTargets(b, c)
    const targets = [...found.values()].flat().map((t) => t.id)
    expect(found.size).toBeGreaterThan(0)
    expect(new Set(targets).size).toBe(targets.length)
    for (const [id, [target]] of found) {
      const source = c.tracks.find((t) => t.id === id)!
      const got = describeTrack(b, { id: 'x', target, lanes: [], expanded: false })
      expect(got.role === source.role || got.typeId === source.typeId).toBe(true)
      if (source.role === 'pyro' || got.role === 'pyro') expect(got.typeId).toBe(source.typeId)
    }
  })

  it('a renamed group is still found by its lights', () => {
    const a = project()
    const b = project()
    b.groups.forEach((g, i) => (g.name = `Rampe ${i}`))
    const found = findTargets(b, copyAll(a))
    expect(found.size).toBe(a.groups.length)
    a.program.tracks.forEach((t, i) => expect(nameOf(b, found.get(t.id))).toBe(`Rampe ${i}`))
  })

  it('flames never become confetti', () => {
    const a = project()
    const b = project()
    const flames = a.fixtures.find((f) => f.typeId === 'flammes')!
    const track: Track = { id: 'f', target: { kind: 'fixture', id: flames.id }, lanes: [], expanded: false }
    a.program.tracks = [track]
    b.fixtures = b.fixtures.filter((f) => f.typeId !== 'flammes')
    const left = new Set(b.fixtures.map((f) => f.id))
    b.groups = b.groups.map((g) => ({ ...g, fixtureIds: g.fixtureIds.filter((x) => left.has(x)) })).filter((g) => g.fixtureIds.length > 0)
    expect(findTargets(b, copyAll(a)).size).toBe(0)
  })

  it('in the same project, a track whose light is gone goes nowhere', () => {
    const a = project()
    const c = copyAll(a)
    const gone = a.program.tracks[0]
    const twin: Fixture[] = a.fixtures.filter((f) => a.groups[0].fixtureIds.includes(f.id)).map((f) => ({ ...f, id: `${f.id}-bis` }))
    a.fixtures = [...a.fixtures, ...twin]
    a.groups = [...a.groups.slice(1), { ...a.groups[0], id: 'bis', fixtureIds: twin.map((f) => f.id) }]
    a.program.tracks = a.program.tracks.slice(1)
    const found = findTargets(a, c)
    expect(found.has(gone.id)).toBe(false)
    expect(found.size).toBe(c.tracks.length - 1)
  })

  /** `p` with one level clip per given light, each on its own track. */
  const alone = (p: Project, ids: string[]): Project => {
    p.program.tracks = ids.map((id, i) => ({ id: `${p.id}-f${i}`, target: { kind: 'fixture', id }, lanes: [], expanded: false }))
    return p
  }
  const lights = (p: Project, group: string): string[] => p.groups.find((g) => g.name.startsWith(group))!.fixtureIds

  it('a light driven alone goes to the same light, though it is in a group there', () => {
    const a = project()
    alone(a, lights(a, 'Lyres spot'))
    const b = project()
    const found = findTargets(b, copyAll(a))
    expect([...found.values()].flat()).toEqual(lights(b, 'Lyres spot').map((id) => ({ kind: 'fixture', id })))
    // Renamed there: the lights of the same kind, one each.
    for (const f of b.fixtures) f.name = `Projo ${f.id}`
    expect(new Set([...findTargets(b, copyAll(a)).values()].flat().map((t) => t.id))).toEqual(new Set(lights(b, 'Lyres spot')))
  })

  it('a light alone never becomes a whole group, even when there are too few lights', () => {
    const a = project()
    alone(a, lights(a, 'Lyres spot'))
    const b = project()
    const [one, ...gone] = lights(b, 'Lyres spot')
    b.fixtures = b.fixtures.filter((f) => !gone.includes(f.id))
    b.groups.find((g) => g.name.startsWith('Lyres spot'))!.fixtureIds = [one]
    const found = [...findTargets(b, copyAll(a)).values()].flat()
    expect(found.every((t) => t.kind === 'fixture')).toBe(true)
    expect(found[0].id).toBe(one)
  })

  it('a light outside any group does not land inside a group that is pasted too', () => {
    const a = project('debutant')
    const par = a.fixtures.find((f) => f.typeId === 'par-led')!
    a.fixtures.push({ ...par, id: 'extra', name: 'PAR du bar' })
    a.program.tracks.push({ id: 'x', target: { kind: 'fixture', id: 'extra' }, lanes: [], expanded: false })
    expect(findTargets(project('debutant'), copyAll(a)).has('x')).toBe(false)
  })

  it('a group whose lights are not grouped there goes to all of them', () => {
    const a = project()
    const b = project()
    const pars = lights(b, 'PAR LED')
    b.groups = b.groups.filter((g) => !g.name.startsWith('PAR LED'))
    b.program.tracks = []
    const track = a.program.tracks.find((t) => nameOf(a, [t.target])!.startsWith('PAR LED'))!
    expect(findTargets(b, copyAll(a)).get(track.id)).toEqual(pars.map((id) => ({ kind: 'fixture', id })))
  })

  it('goes by role only to lights that have one of the copied settings', () => {
    const a = project()
    const track = a.program.tracks.find((t) => nameOf(a, [t.target])!.startsWith('Lyres wash'))!
    const ids = lights(a, 'Lyres wash')
    a.groups.find((g) => g.id === track.target.id)!.name = 'Mes lyres'
    for (const f of a.fixtures) if (ids.includes(f.id)) f.role = 'contre-jour'
    const c = copyAll(a)
    c.tracks = c.tracks.filter((t) => t.id === track.id)
    c.keyframes = []
    c.clips = [{ trackId: track.id, param: 'movement', clip: { id: 'm', effectId: 'cercle', start: 0, length: 4, params: {} } }]
    const b = project('intermediaire')
    expect(nameOf(b, findTargets(b, c).get(track.id))).toMatch(/^Lyres wash/)
  })

  it('knows the settings a light has', () => {
    const p = project()
    const par = p.fixtures.find((f) => f.typeId.startsWith('par'))!
    expect(supportsParam(p, { kind: 'fixture', id: par.id }, 'intensity')).toBe(true)
    expect(supportsParam(p, { kind: 'fixture', id: par.id }, 'movement')).toBe(false)
    expect(supportsParam(p, { kind: 'fixture', id: 'rien' }, 'intensity')).toBe(false)
  })
})
