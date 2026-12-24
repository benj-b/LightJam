import { describe, expect, it } from 'vitest'
import {
  copySectionLighting,
  copySelection,
  duplicateClipAt,
  duplicateSelection,
  pasteClipboard,
  pasteOnSection
} from '../../src/renderer/src/ui/timeline/clipboard'
import { createProjectStore, type ProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'
import { constantGrid } from '@core/time/beatGrid'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { lookFromId } from '@core/model/memberLook'
import { generateProgram } from '@core/autoprog/generate'
import { aimAtMusicians } from '@core/stage/aimMusicians'
import { evaluateFixtureState } from '@core/effects/evaluate'

import type { Clip, Id, Instrument, Keyframe, Member, ParamId, SectionKind } from '@core/model/types'
import { AUTO_SALVO, isAutoSalvo } from '@core/autoprog/pyro'

/** A song, two tracks (A and B), and the stores to edit them. */
function setup(): { st: ProjectStore; ui: UiStore; a: Id; b: Id } {
  const st = createProjectStore()
  st.getState().setSong({
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 24, grid: constantGrid(120, 24),
    sections: [{ id: 'S', name: 'S', start: 0, end: 48, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur'
  }, null)
  const a = st.getState().addTrackFor({ kind: 'fixture', id: 'fa' })
  const b = st.getState().addTrackFor({ kind: 'fixture', id: 'fb' })
  return { st, ui: createUiStore(), a, b }
}

function clip(id: Id, start: number, length: number, effectId: Clip['effectId'] = 'niveau'): Clip {
  return { id, effectId, start, length, params: { level: 0.5 } }
}

/** Every clip of the program with its lane. */
function allClips(st: ProjectStore): { trackId: Id; param: ParamId; clip: Clip }[] {
  return st.getState().project.program.tracks.flatMap((t) =>
    t.lanes.flatMap((l) => l.clips.map((c) => ({ trackId: t.id, param: l.param, clip: c })))
  )
}

const selectClips = (ui: UiStore, ...ids: Id[]): void =>
  ui.getState().select(ids.map((id) => ({ kind: 'clip' as const, id })))

const selectedIds = (ui: UiStore): Id[] =>
  ui.getState().selection.filter((s) => s.kind === 'clip').map((s) => s.id)

function removeTrack(st: ProjectStore, id: Id): void {
  const program = structuredClone(st.getState().project.program)
  program.tracks = program.tracks.filter((t) => t.id !== id)
  st.getState().setProgram(program)
}

describe('clip clipboard', () => {
  it('copy then paste at beat 8 on the same lanes', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    st.getState().addClip(b, 'color', { ...clip('c2', 3.5, 2, 'couleur-fixe'), params: { color: { r: 1, g: 0, b: 0 } } })
    selectClips(ui, 'c1', 'c2')
    expect(copySelection(st, ui)).toBe(true)
    expect(pasteClipboard(st, ui, 8)).toBe(true)

    const pasted = allClips(st).filter((x) => x.clip.id !== 'c1' && x.clip.id !== 'c2')
    expect(pasted).toHaveLength(2)
    const onA = pasted.find((x) => x.trackId === a)!
    const onB = pasted.find((x) => x.trackId === b)!
    expect(onA).toMatchObject({ param: 'intensity', clip: { start: 8, length: 1, effectId: 'niveau' } })
    expect(onB).toMatchObject({ param: 'color', clip: { start: 9.5, length: 2, effectId: 'couleur-fixe', params: { color: { r: 1, g: 0, b: 0 } } } })
    expect(new Set(selectedIds(ui))).toEqual(new Set([onA.clip.id, onB.clip.id]))
  })

  it('copy with nothing selected returns false and keeps the clipboard', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    selectClips(ui, 'c1')
    copySelection(st, ui)
    ui.getState().clearSelection()
    expect(copySelection(st, ui)).toBe(false)
    expect(ui.getState().timelineClipboard!.clips.map((c) => c.clip.id)).toEqual(['c1'])
  })

  it('the clipboard holds clones: later edits of the original do not leak in', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    selectClips(ui, 'c1')
    copySelection(st, ui)
    st.getState().updateClip('c1', { start: 20, params: { level: 0.1 } })
    expect(pasteClipboard(st, ui, 4)).toBe(true)
    const pasted = allClips(st).find((x) => x.clip.id !== 'c1')!
    expect(pasted.clip).toMatchObject({ start: 4, params: { level: 0.5 } })
  })

  it('paste skips clips whose track was deleted', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    st.getState().addClip(b, 'intensity', clip('c2', 3, 1))
    selectClips(ui, 'c1', 'c2')
    copySelection(st, ui)
    removeTrack(st, a)
    expect(pasteClipboard(st, ui, 8)).toBe(true)
    const pasted = allClips(st).filter((x) => x.clip.id !== 'c2')
    // The earliest copied start (2, of the skipped clip) still lands on 8.
    expect(pasted).toHaveLength(1)
    expect(pasted[0]).toMatchObject({ trackId: b, param: 'intensity', clip: { start: 9 } })
  })

  it('paste of clips whose tracks are all gone changes nothing', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    selectClips(ui, 'c1')
    copySelection(st, ui)
    removeTrack(st, a)
    const past = st.getState().past.length
    const before = st.getState().project
    expect(pasteClipboard(st, ui, 8)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
    expect(st.getState().project).toBe(before)
  })

  it('paste with an empty clipboard returns false', () => {
    const { st, ui } = setup()
    const past = st.getState().past.length
    expect(pasteClipboard(st, ui, 8)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
  })

  it('paste on a target lane', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    st.getState().addClip(a, 'intensity', clip('c2', 4, 1))
    selectClips(ui, 'c1', 'c2')
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 10, { trackId: b, param: 'intensity' })).toBe(true)
    const onB = allClips(st).filter((x) => x.trackId === b)
    expect(onB.map((x) => [x.param, x.clip.start])).toEqual([['intensity', 10], ['intensity', 12]])
    expect(allClips(st).filter((x) => x.trackId === a)).toHaveLength(2)
  })

  it('paste on a target lane of another param is refused', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'color', { ...clip('c1', 2, 1, 'couleur-fixe'), params: { color: { r: 0, g: 1, b: 0 } } })
    selectClips(ui, 'c1')
    copySelection(st, ui)
    const past = st.getState().past.length
    expect(pasteClipboard(st, ui, 10, { trackId: b, param: 'intensity' })).toBe(false)
    expect(st.getState().past).toHaveLength(past)
    expect(allClips(st)).toHaveLength(1)
  })

  it('paste never starts below 0', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 4, 1))
    st.getState().addClip(b, 'intensity', clip('c2', 5.5, 1))
    selectClips(ui, 'c1', 'c2')
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, -2)).toBe(true)
    const pasted = allClips(st).filter((x) => x.clip.id !== 'c1' && x.clip.id !== 'c2')
    expect(pasted.map((x) => x.clip.start).sort()).toEqual([0, 1.5])
  })

  it('duplicate shifts by the selection span', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 0, 2))
    st.getState().addClip(b, 'intensity', clip('c2', 1, 4))
    selectClips(ui, 'c1', 'c2')
    expect(duplicateSelection(st, ui)).toBe(true)
    const copies = allClips(st).filter((x) => x.clip.id !== 'c1' && x.clip.id !== 'c2')
    expect(copies.find((x) => x.trackId === a)!.clip).toMatchObject({ start: 5, length: 2 })
    expect(copies.find((x) => x.trackId === b)!.clip).toMatchObject({ start: 6, length: 4 })
    expect(new Set(selectedIds(ui))).toEqual(new Set(copies.map((x) => x.clip.id)))
    // The clipboard is untouched.
    expect(ui.getState().timelineClipboard).toBeNull()
  })

  it('duplicate with no clip selected returns false', () => {
    const { st, ui } = setup()
    const past = st.getState().past.length
    expect(duplicateSelection(st, ui)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
  })

  it('one undo step per paste and per duplicate', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 0, 2))
    st.getState().addClip(b, 'intensity', clip('c2', 1, 4))
    const start = st.getState().project
    selectClips(ui, 'c1', 'c2')
    copySelection(st, ui)

    const past = st.getState().past.length
    expect(pasteClipboard(st, ui, 16)).toBe(true)
    expect(st.getState().past).toHaveLength(past + 1)
    const afterPaste = st.getState().project
    expect(duplicateSelection(st, ui)).toBe(true)
    expect(st.getState().past).toHaveLength(past + 2)
    expect(allClips(st)).toHaveLength(6)

    st.getState().undo()
    expect(st.getState().project).toEqual(afterPaste)
    st.getState().undo()
    expect(st.getState().project).toEqual(start)
  })

  it('duplicateClipAt keeps the original', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1.5))
    selectClips(ui, 'c1')
    const past = st.getState().past.length
    duplicateClipAt(st, ui, 'c1', 7)
    expect(st.getState().past).toHaveLength(past + 1)
    const lane = allClips(st)
    expect(lane.find((x) => x.clip.id === 'c1')!.clip).toMatchObject({ start: 2, length: 1.5 })
    const copy = lane.find((x) => x.clip.id !== 'c1')!
    expect(copy).toMatchObject({ trackId: a, param: 'intensity', clip: { start: 7, length: 1.5, params: { level: 0.5 } } })
    expect(selectedIds(ui)).toEqual([copy.clip.id])
  })
})

describe('copies of a generated confetti salvo (final review I1)', () => {
  /** A « Tir » salvo written by the automatic lighting on track A, selected. */
  function salvo(): { st: ProjectStore; ui: UiStore; a: Id } {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'tir', {
      id: 's1', effectId: 'tir', start: 4, length: 2,
      params: { hauteur: 3, couleurs: 'morceau', mode: 'ensemble', [AUTO_SALVO]: 1 }
    })
    selectClips(ui, 's1')
    return { st, ui, a }
  }

  /** The copies: every clip but the original, which keeps its marker. */
  function copies(st: ProjectStore): Clip[] {
    const all = allClips(st).map((x) => x.clip)
    expect(isAutoSalvo(all.find((c) => c.id === 's1')!)).toBe(true)
    const out = all.filter((c) => c.id !== 's1')
    expect(out).toHaveLength(1)
    for (const c of out) {
      expect(isAutoSalvo(c)).toBe(false)
      expect(AUTO_SALVO in c.params).toBe(false)
      expect(c.params).toEqual({ hauteur: 3, couleurs: 'morceau', mode: 'ensemble' })
    }
    return out
  }

  it('Ctrl+V: the pasted salvo is hand-placed', () => {
    const { st, ui } = salvo()
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 20)).toBe(true)
    expect(copies(st)[0].start).toBe(20)
  })

  it('« Coller ici »: the pasted salvo is hand-placed', () => {
    const { st, ui, a } = salvo()
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 12, { trackId: a, param: 'tir' })).toBe(true)
    expect(copies(st)[0].start).toBe(12)
  })

  it('Ctrl+D: the duplicated salvo is hand-placed', () => {
    const { st, ui } = salvo()
    expect(duplicateSelection(st, ui)).toBe(true)
    expect(copies(st)[0].start).toBe(6)
  })

  it('Alt+drag: the copied salvo is hand-placed', () => {
    const { st, ui } = salvo()
    duplicateClipAt(st, ui, 's1', 9)
    expect(copies(st)[0].start).toBe(9)
  })
})

describe('curve points', () => {
  const kf = (id: Id, beat: number, value = 0.5): Keyframe => ({ id, beat, value, curve: 'ease' })
  const points = (st: ProjectStore, trackId: Id, param: ParamId = 'intensity'): [number, unknown][] =>
    (st.getState().project.program.tracks.find((t) => t.id === trackId)?.lanes.find((l) => l.param === param)?.keyframes ?? []).map((k) => [k.beat, k.value])
  const pick = (ui: UiStore, ...ids: Id[]): void => ui.getState().select(ids.map((id) => ({ kind: 'keyframe' as const, id })))
  function curve(): ReturnType<typeof setup> {
    const s = setup()
    s.st.getState().addKeyframe(s.a, 'intensity', kf('k1', 0, 0))
    s.st.getState().addKeyframe(s.a, 'intensity', kf('k2', 1.5, 1))
    s.st.getState().addKeyframe(s.a, 'intensity', kf('k3', 3, 0.2))
    pick(s.ui, 'k1', 'k2', 'k3')
    return s
  }

  it('are copied and pasted with their shape, and become the selection', () => {
    const { st, ui, a } = curve()
    expect(copySelection(st, ui)).toBe(true)
    expect(pasteClipboard(st, ui, 8)).toBe(true)
    expect(points(st, a)).toEqual([[0, 0], [1.5, 1], [3, 0.2], [8, 0], [9.5, 1], [11, 0.2]])
    const lane = st.getState().project.program.tracks[0].lanes[0]
    expect(ui.getState().selection).toEqual(lane.keyframes.slice(3).map((k) => ({ kind: 'keyframe', id: k.id })))
    expect(new Set(lane.keyframes.map((k) => k.id)).size).toBe(6)
    expect(lane.keyframes[3].curve).toBe('ease')
  })

  it('clips and points keep their offsets', () => {
    const { st, ui, a, b } = curve()
    st.getState().addClip(b, 'intensity', clip('c1', 2, 4))
    ui.getState().select([{ kind: 'clip', id: 'c1' }], true)
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 16)).toBe(true)
    expect(points(st, a).slice(3).map(([beat]) => beat)).toEqual([16, 17.5, 19])
    expect(allClips(st).filter((x) => x.trackId === b).map((x) => x.clip.start)).toEqual([2, 18])
    expect(ui.getState().selection).toHaveLength(4)
  })

  it('replace the points they cover, only on their lane; one undo brings them back', () => {
    const { st, ui, a, b } = curve()
    for (const [id, beat] of [['x1', 7.9], ['x2', 8], ['x3', 10], ['x4', 11], ['x5', 11.1]] as const) st.getState().addKeyframe(a, 'intensity', kf(id, beat, 0.7))
    st.getState().addKeyframe(b, 'intensity', kf('y', 9, 0.7))
    copySelection(st, ui)
    const before = st.getState().project
    pasteClipboard(st, ui, 8)
    expect(points(st, a).slice(3)).toEqual([[7.9, 0.7], [8, 0], [9.5, 1], [11, 0.2], [11.1, 0.7]])
    expect(points(st, b)).toEqual([[9, 0.7]])
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('pasted over their own originals, they give the copied curve', () => {
    const { st, ui, a } = curve()
    copySelection(st, ui)
    pasteClipboard(st, ui, 1)
    expect(points(st, a)).toEqual([[0, 0], [1, 0], [2.5, 1], [4, 0.2]])
  })

  it('duplicated: on the next beat under a bar, else on the next bar, never on the last point', () => {
    const shifted = (...beats: number[]): number => {
      const { st, ui, a } = setup()
      beats.forEach((beat, i) => st.getState().addKeyframe(a, 'intensity', kf(`p${i}`, beat)))
      pick(ui, ...beats.map((_, i) => `p${i}`))
      expect(duplicateSelection(st, ui)).toBe(true)
      expect(points(st, a)).toHaveLength(beats.length * 2)
      return points(st, a)[beats.length][0] - beats[0]
    }
    expect(shifted(5)).toBe(1)
    expect(shifted(0, 0.5)).toBe(1)
    expect(shifted(0, 1, 2, 3)).toBe(4)
    expect(shifted(0, 4)).toBe(8)
    expect(shifted(2, 9)).toBe(8)
  })

  it('duplicated with clips: right after the clips, or past the last point', () => {
    const { st, ui, a, b } = curve()
    st.getState().addClip(b, 'intensity', clip('c1', 0, 6))
    ui.getState().select([{ kind: 'clip', id: 'c1' }], true)
    duplicateSelection(st, ui)
    expect(points(st, a)[3][0]).toBe(6)
    expect(allClips(st).map((x) => x.clip.start)).toEqual([0, 6])
    const s = curve()
    s.st.getState().addClip(s.b, 'intensity', clip('c1', 0, 3))
    s.ui.getState().select([{ kind: 'clip', id: 'c1' }], true)
    duplicateSelection(s.st, s.ui)
    // A curve that ends with the block: right after it, and both keep their shape.
    expect(points(s.st, s.a)).toEqual([[0, 0], [1.5, 1], [3, 0.2], [3, 0], [4.5, 1], [6, 0.2]])
    const last = curve()
    last.st.getState().addClip(last.b, 'intensity', clip('c1', 0, 2))
    last.ui.getState().select([{ kind: 'clip', id: 'c1' }], true)
    duplicateSelection(last.st, last.ui)
    expect(points(last.st, last.a)[3][0]).toBe(4)
  })

  it('« Coller ici »: same setting, and points of a single lane', () => {
    const { st, ui, a, b } = curve()
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 4, { trackId: b, param: 'zoom' })).toBe(false)
    expect(pasteClipboard(st, ui, 4, { trackId: b, param: 'intensity' })).toBe(true)
    expect(points(st, b).map(([beat]) => beat)).toEqual([4, 5.5, 7])
    st.getState().addKeyframe(b, 'intensity', kf('z', 20))
    pick(ui, 'k1', 'z')
    copySelection(st, ui)
    expect(pasteClipboard(st, ui, 30, { trackId: a, param: 'intensity' })).toBe(false)
  })
})

describe('paste into another project', () => {
  /** A project with a kit, an empty track per group, and a song. */
  function kitStore(kit: 'debutant' | 'pro'): ProjectStore {
    const st = createProjectStore()
    st.getState().applyKit(kit)
    for (const g of st.getState().project.groups) st.getState().addTrackFor({ kind: 'group', id: g.id })
    return st
  }
  const track = (st: ProjectStore, pick: (param: ParamId) => boolean): { id: Id; name: string } => {
    const p = st.getState().project
    for (const t of p.program.tracks) {
      const g = p.groups.find((x) => x.id === t.target.id)!
      if (FIXTURE_TYPES[p.fixtures.find((f) => f.id === g.fixtureIds[0])!.typeId].params.some(pick)) return { id: t.id, name: g.name }
    }
    throw new Error('no such track')
  }
  const NOWHERE = "ce projet n'a pas d'appareil qui corresponde."

  it('lands on the same lights of the other project, without a notice', () => {
    const from = kitStore('pro')
    const to = kitStore('pro')
    const ui = createUiStore()
    const heads = track(from, (p) => p === 'movement')
    from.getState().addClip(heads.id, 'movement', clip('m', 4, 8, 'cercle'))
    from.getState().addKeyframe(heads.id, 'intensity', { id: 'k', beat: 5, value: 1, curve: 'linear' })
    ui.getState().select([{ kind: 'clip', id: 'm' }, { kind: 'keyframe', id: 'k' }])
    copySelection(from, ui)
    expect(pasteClipboard(to, ui, 0)).toBe(true)
    const [pasted] = allClips(to)
    const p = to.getState().project
    const target = p.program.tracks.find((t) => t.id === pasted.trackId)!.target.id
    expect(p.groups.find((g) => g.id === target)!.name).toBe(heads.name)
    expect(p.program.tracks.find((t) => t.id === pasted.trackId)!.lanes.find((l) => l.param === 'intensity')!.keyframes.map((k) => k.beat)).toEqual([1])
    expect(ui.getState().notice).toBeNull()
  })

  it('a whole song part, solo and silence included: the same light in both projects', () => {
    const KINDS: SectionKind[] = ['couplet', 'solo', 'silence', 'refrain']
    const show = (kinds: SectionKind[], lit: boolean): ProjectStore => {
      const st = kitStore('pro')
      const p = structuredClone(st.getState().project)
      const member = (instrument: Instrument, x: number): Member => ({
        id: instrument, name: instrument, instrument, position: { x, y: 0, z: -2 }, rotationY: 0, sings: false, second: null, look: lookFromId(instrument)
      })
      p.members = [member('guitare', 2), member('chant', 0)]
      p.song = {
        kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: kinds.length * 16,
        grid: constantGrid(120, kinds.length * 16),
        sections: kinds.map((kind, i) => ({ id: `s${i}`, name: kind, kind, start: i * 32, end: (i + 1) * 32, free: false })),
        energyPerBeat: Array.from({ length: kinds.length * 32 }, () => 0.6), kicks: [], mode: 'majeur', genre: 'rock',
        mainColor: { r: 1, g: 0.3, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
      }
      aimAtMusicians(p)
      if (lit) p.program = generateProgram(p)
      else p.program = { tracks: [] }
      st.getState().loadFrom(p, null, null)
      return st
    }
    const from = show(KINDS, true)
    const to = show(KINDS, false)
    const ui = createUiStore()
    const alone = from.getState().project.program.tracks.filter((t) => t.target.kind === 'fixture' && t.lanes.some((l) => l.clips.length > 0))
    expect(alone.length).toBeGreaterThan(1)
    selectClips(ui, ...allClips(from).map((x) => x.clip.id))
    copySelection(from, ui)
    expect(pasteClipboard(to, ui, Math.min(...allClips(from).map((x) => x.clip.start)))).toBe(true)
    expect(ui.getState().notice).toBeNull()
    const a = from.getState().project
    const b = to.getState().project
    a.fixtures.forEach((f, i) => {
      for (let beat = 0.5; beat < KINDS.length * 32; beat += 3.25)
        expect(evaluateFixtureState(b, b.fixtures[i].id, beat), `${f.name} ${beat}`).toEqual(evaluateFixtureState(a, f.id, beat))
    })
  })

  it('makes the missing tracks, in the same undo step', () => {
    const from = kitStore('pro')
    const to = createProjectStore()
    to.getState().applyKit('pro')
    to.getState().setProgram({ tracks: [] })
    const ui = createUiStore()
    from.getState().project.program.tracks.slice(0, 2).forEach((t, i) => from.getState().addClip(t.id, 'intensity', clip(`c${i}`, i, 2)))
    selectClips(ui, 'c0', 'c1')
    copySelection(from, ui)
    const past = to.getState().past.length
    expect(pasteClipboard(to, ui, 0)).toBe(true)
    expect(to.getState().project.program.tracks).toHaveLength(2)
    expect(to.getState().past).toHaveLength(past + 1)
  })

  it('says what found no place, and pastes the rest', () => {
    const from = kitStore('pro')
    const to = kitStore('debutant')
    const ui = createUiStore()
    // Movement on heads: the small kit may have none, or not these.
    const heads = track(from, (p) => p === 'movement')
    const p = to.getState().project
    to.getState().loadFrom({ ...p, fixtures: p.fixtures.filter((f) => !FIXTURE_TYPES[f.typeId].params.includes('movement')) }, null, null)
    const par = track(from, (x) => x === 'intensity')
    from.getState().addClip(heads.id, 'movement', clip('m', 0, 8, 'cercle'))
    from.getState().addClip(par.id, 'intensity', clip('c', 0, 8))
    selectClips(ui, 'm')
    copySelection(from, ui)
    const past = to.getState().past.length
    expect(pasteClipboard(to, ui, 0)).toBe(false)
    expect(to.getState().past).toHaveLength(past)
    expect(ui.getState().notice).toBe(`Rien n'a été collé : ${NOWHERE}`)
    selectClips(ui, 'm', 'c')
    copySelection(from, ui)
    expect(pasteClipboard(to, ui, 0)).toBe(true)
    expect(allClips(to).map((x) => x.param)).toEqual(['intensity'])
    expect(ui.getState().notice).toBe(`1 élément n'a pas été collé : ${NOWHERE}`)
    // A paste that works clears it.
    selectClips(ui, 'c')
    copySelection(from, ui)
    pasteClipboard(to, ui, 8)
    expect(ui.getState().notice).toBeNull()
  })
})

describe('the lighting of a whole section', () => {
  /** Sections S1 [0, 16), S2 [16, 32), S3 [32, 48): one level clip each on tracks A and B. */
  function parts(): ReturnType<typeof setup> {
    const s = setup()
    s.st.getState().splitSection(16)
    s.st.getState().splitSection(32)
    ;[0, 16, 32].forEach((start, i) => {
      s.st.getState().addClip(s.a, 'intensity', { ...clip(`a${i}`, start, 16), params: { level: (i + 1) / 10 } })
      s.st.getState().addClip(s.b, 'intensity', { ...clip(`b${i}`, start, 16), params: { level: (i + 5) / 10 } })
    })
    return s
  }
  const section = (st: ProjectStore, i: number): Id => st.getState().project.song!.sections[i].id
  const levels = (st: ProjectStore, track: Id): unknown[] =>
    allClips(st).filter((x) => x.trackId === track).sort((x, y) => x.clip.start - y.clip.start).map((x) => [x.clip.start, x.clip.length, x.clip.params.level])
  const chooseSection = (ui: UiStore, id: Id): void => ui.getState().select([{ kind: 'section', id }])

  it('copied and put on another section, in place of its own; one undo step', () => {
    const { st, ui, a, b } = parts()
    expect(copySectionLighting(st, ui, section(st, 0))).toBe(true)
    const before = st.getState().project
    const past = st.getState().past.length
    expect(pasteOnSection(st, ui, section(st, 2))).toBe(true)
    expect(levels(st, a)).toEqual([[0, 16, 0.1], [16, 16, 0.2], [32, 16, 0.1]])
    expect(levels(st, b)).toEqual([[0, 16, 0.5], [16, 16, 0.6], [32, 16, 0.5]])
    expect(st.getState().past).toHaveLength(past + 1)
    expect(ui.getState().notice).toBeNull()
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('Ctrl+C on a selected section, Ctrl+V on another one', () => {
    const { st, ui, a } = parts()
    chooseSection(ui, section(st, 1))
    expect(copySelection(st, ui)).toBe(true)
    chooseSection(ui, section(st, 0))
    expect(pasteClipboard(st, ui, 40)).toBe(true)
    expect(levels(st, a)).toEqual([[0, 16, 0.2], [16, 16, 0.2], [32, 16, 0.3]])
  })

  it('Ctrl+V with the copied section still selected, or none: at the playhead', () => {
    for (const keep of [true, false]) {
      const { st, ui, a } = parts()
      chooseSection(ui, section(st, 0))
      copySelection(st, ui)
      if (!keep) ui.getState().clearSelection()
      expect(pasteClipboard(st, ui, 24)).toBe(true)
      expect(levels(st, a)).toEqual([[0, 16, 0.1], [16, 8, 0.2], [24, 16, 0.1], [40, 8, 0.3]])
    }
  })

  it('selected blocks win over a selected section, and several sections are not copied', () => {
    const { st, ui } = parts()
    ui.getState().select([{ kind: 'section', id: section(st, 0) }, { kind: 'clip', id: 'a1' }])
    copySelection(st, ui)
    expect(ui.getState().timelineClipboard!.part).toBeUndefined()
    expect(ui.getState().timelineClipboard!.clips).toHaveLength(1)
    ui.getState().setTimelineClipboard(null)
    ui.getState().select([0, 1].map((i) => ({ kind: 'section', id: section(st, i) })))
    expect(copySelection(st, ui)).toBe(false)
  })

  it('Ctrl+V at the playhead: stops at the end of the song, keeps the blackout of the next section', () => {
    const { st, ui, a } = parts()
    copySectionLighting(st, ui, section(st, 0))
    ui.getState().clearSelection()
    pasteClipboard(st, ui, 40)
    expect(levels(st, a).at(-1)).toEqual([40, 8, 0.1])
    const p = structuredClone(st.getState().project)
    p.song!.sections[2].kind = 'silence'
    st.getState().loadFrom(p, null, null)
    pasteClipboard(st, ui, 16)
    expect(levels(st, a)[1]).toEqual([16, 15, 0.1])
  })

  it('never goes on a single lane, and blocks never go on a section', () => {
    const { st, ui, a } = parts()
    copySectionLighting(st, ui, section(st, 0))
    expect(pasteClipboard(st, ui, 4, { trackId: a, param: 'intensity' })).toBe(false)
    selectClips(ui, 'a0')
    copySelection(st, ui)
    expect(pasteOnSection(st, ui, section(st, 2))).toBe(false)
  })

  it('forgets the selected blocks it replaced', () => {
    const { st, ui } = parts()
    copySectionLighting(st, ui, section(st, 0))
    selectClips(ui, 'a2')
    pasteOnSection(st, ui, section(st, 2))
    expect(ui.getState().selection).toEqual([])
  })

  it('a song without any lighting: nothing is copied, and the notice says so', () => {
    const { st, ui } = parts()
    copySectionLighting(st, ui, section(st, 0))
    const copied = ui.getState().timelineClipboard
    const p = st.getState().project
    st.getState().loadFrom({ ...p, program: { tracks: [] } }, null, null)
    expect(copySectionLighting(st, ui, section(st, 0))).toBe(false)
    expect(ui.getState().timelineClipboard).toBe(copied)
    expect(ui.getState().notice).toBe("Rien n'a été copié : ce morceau n'a pas encore d'éclairage.")
  })

  it('no light in common: nothing changes, and the notice says so', () => {
    const { st, ui } = parts()
    copySectionLighting(st, ui, section(st, 0))
    const other = parts().st
    const p = other.getState().project
    other.getState().loadFrom({ ...p, id: 'autre', program: { tracks: [] } }, null, null)
    expect(pasteOnSection(other, ui, section(other, 0))).toBe(false)
    expect(other.getState().past).toHaveLength(0)
    expect(ui.getState().notice).toMatch(/^Rien n'a été collé/)
  })
})
