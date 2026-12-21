import { describe, expect, it } from 'vitest'
import {
  copySelectedClips,
  duplicateClipAt,
  duplicateSelectedClips,
  pasteClips
} from '../../src/renderer/src/ui/timeline/clipboard'
import { createProjectStore, type ProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Id, ParamId } from '@core/model/types'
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
    expect(copySelectedClips(st, ui)).toBe(true)
    expect(pasteClips(st, ui, 8)).toBe(true)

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
    copySelectedClips(st, ui)
    ui.getState().clearSelection()
    expect(copySelectedClips(st, ui)).toBe(false)
    expect(ui.getState().clipClipboard.map((c) => c.clip.id)).toEqual(['c1'])
  })

  it('the clipboard holds clones: later edits of the original do not leak in', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    selectClips(ui, 'c1')
    copySelectedClips(st, ui)
    st.getState().updateClip('c1', { start: 20, params: { level: 0.1 } })
    expect(pasteClips(st, ui, 4)).toBe(true)
    const pasted = allClips(st).find((x) => x.clip.id !== 'c1')!
    expect(pasted.clip).toMatchObject({ start: 4, params: { level: 0.5 } })
  })

  it('paste skips clips whose track was deleted', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    st.getState().addClip(b, 'intensity', clip('c2', 3, 1))
    selectClips(ui, 'c1', 'c2')
    copySelectedClips(st, ui)
    removeTrack(st, a)
    expect(pasteClips(st, ui, 8)).toBe(true)
    const pasted = allClips(st).filter((x) => x.clip.id !== 'c2')
    // The earliest copied start (2, of the skipped clip) still lands on 8.
    expect(pasted).toHaveLength(1)
    expect(pasted[0]).toMatchObject({ trackId: b, param: 'intensity', clip: { start: 9 } })
  })

  it('paste of clips whose tracks are all gone changes nothing', () => {
    const { st, ui, a } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    selectClips(ui, 'c1')
    copySelectedClips(st, ui)
    removeTrack(st, a)
    const past = st.getState().past.length
    const before = st.getState().project
    expect(pasteClips(st, ui, 8)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
    expect(st.getState().project).toBe(before)
  })

  it('paste with an empty clipboard returns false', () => {
    const { st, ui } = setup()
    const past = st.getState().past.length
    expect(pasteClips(st, ui, 8)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
  })

  it('paste on a target lane', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 2, 1))
    st.getState().addClip(a, 'intensity', clip('c2', 4, 1))
    selectClips(ui, 'c1', 'c2')
    copySelectedClips(st, ui)
    expect(pasteClips(st, ui, 10, { trackId: b, param: 'intensity' })).toBe(true)
    const onB = allClips(st).filter((x) => x.trackId === b)
    expect(onB.map((x) => [x.param, x.clip.start])).toEqual([['intensity', 10], ['intensity', 12]])
    expect(allClips(st).filter((x) => x.trackId === a)).toHaveLength(2)
  })

  it('paste on a target lane of another param is refused', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'color', { ...clip('c1', 2, 1, 'couleur-fixe'), params: { color: { r: 0, g: 1, b: 0 } } })
    selectClips(ui, 'c1')
    copySelectedClips(st, ui)
    const past = st.getState().past.length
    expect(pasteClips(st, ui, 10, { trackId: b, param: 'intensity' })).toBe(false)
    expect(st.getState().past).toHaveLength(past)
    expect(allClips(st)).toHaveLength(1)
  })

  it('paste never starts below 0', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 4, 1))
    st.getState().addClip(b, 'intensity', clip('c2', 5.5, 1))
    selectClips(ui, 'c1', 'c2')
    copySelectedClips(st, ui)
    expect(pasteClips(st, ui, -2)).toBe(true)
    const pasted = allClips(st).filter((x) => x.clip.id !== 'c1' && x.clip.id !== 'c2')
    expect(pasted.map((x) => x.clip.start).sort()).toEqual([0, 1.5])
  })

  it('duplicate shifts by the selection span', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 0, 2))
    st.getState().addClip(b, 'intensity', clip('c2', 1, 4))
    selectClips(ui, 'c1', 'c2')
    expect(duplicateSelectedClips(st, ui)).toBe(true)
    const copies = allClips(st).filter((x) => x.clip.id !== 'c1' && x.clip.id !== 'c2')
    expect(copies.find((x) => x.trackId === a)!.clip).toMatchObject({ start: 5, length: 2 })
    expect(copies.find((x) => x.trackId === b)!.clip).toMatchObject({ start: 6, length: 4 })
    expect(new Set(selectedIds(ui))).toEqual(new Set(copies.map((x) => x.clip.id)))
    // The clipboard is untouched.
    expect(ui.getState().clipClipboard).toEqual([])
  })

  it('duplicate with no clip selected returns false', () => {
    const { st, ui } = setup()
    const past = st.getState().past.length
    expect(duplicateSelectedClips(st, ui)).toBe(false)
    expect(st.getState().past).toHaveLength(past)
  })

  it('one undo step per paste and per duplicate', () => {
    const { st, ui, a, b } = setup()
    st.getState().addClip(a, 'intensity', clip('c1', 0, 2))
    st.getState().addClip(b, 'intensity', clip('c2', 1, 4))
    const start = st.getState().project
    selectClips(ui, 'c1', 'c2')
    copySelectedClips(st, ui)

    const past = st.getState().past.length
    expect(pasteClips(st, ui, 16)).toBe(true)
    expect(st.getState().past).toHaveLength(past + 1)
    const afterPaste = st.getState().project
    expect(duplicateSelectedClips(st, ui)).toBe(true)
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
    copySelectedClips(st, ui)
    expect(pasteClips(st, ui, 20)).toBe(true)
    expect(copies(st)[0].start).toBe(20)
  })

  it('« Coller ici »: the pasted salvo is hand-placed', () => {
    const { st, ui, a } = salvo()
    copySelectedClips(st, ui)
    expect(pasteClips(st, ui, 12, { trackId: a, param: 'tir' })).toBe(true)
    expect(copies(st)[0].start).toBe(12)
  })

  it('Ctrl+D: the duplicated salvo is hand-placed', () => {
    const { st, ui } = salvo()
    expect(duplicateSelectedClips(st, ui)).toBe(true)
    expect(copies(st)[0].start).toBe(6)
  })

  it('Alt+drag: the copied salvo is hand-placed', () => {
    const { st, ui } = salvo()
    duplicateClipAt(st, ui, 's1', 9)
    expect(copies(st)[0].start).toBe(9)
  })
})
