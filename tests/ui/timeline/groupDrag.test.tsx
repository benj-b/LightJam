// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Timeline } from '../../../src/renderer/src/ui/timeline/Timeline'
import { itemsWithin, type Row } from '../../../src/renderer/src/ui/timeline/marquee'
import { raisedValues } from '../../../src/renderer/src/ui/timeline/groupDrag'
import { projectStore } from '../../../src/renderer/src/store/projectStore'
import { uiStore, type SelectionItem } from '../../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Keyframe, Lane, Project } from '@core/model/types'

/** Pixels per beat (default zoom of the timeline). */
const BEAT = 24
const clip = (id: string, start: number): Clip => ({
  id,
  effectId: 'niveau',
  start,
  length: 4,
  params: { level: 0.5 }
})
const point = (id: string, beat: number, value: number): Keyframe => ({
  id,
  beat,
  value,
  curve: 'linear'
})

/** One light: A and B on the intensity, then a curve K1, K2 there; C on the strobe. */
function project(): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [
    {
      id: 'F1', typeId: 'lyre-wash', name: 'Lyre 1', role: 'mobile-wash',
      position: { x: 0, y: 6, z: -2 }, aim: { pan: 0, tilt: -90 }, mount: 'pont',
      dmx: { universe: 1, address: 1, modeId: '14ch' }
    }
  ]
  p.song = {
    kind: 'compo', title: 'Morceau', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60, grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur', genre: 'metal',
    mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false, programSeed: 7, baseBpm: 120
  }
  p.program.tracks = [
    {
      id: 'T1', target: { kind: 'fixture', id: 'F1' }, expanded: true,
      lanes: [
        { param: 'intensity', clips: [clip('A', 4), clip('B', 8)], keyframes: [point('K1', 20, 0.2), point('K2', 24, 0.6)] },
        { param: 'strobe', clips: [{ ...clip('C', 2), effectId: 'strobe-continu', params: { hz: 8 } }], keyframes: [] }
      ]
    }
  ]
  return p
}

const lanes = (): Lane[] => projectStore.getState().project.program.tracks[0].lanes
const starts = (): Record<string, number> =>
  Object.fromEntries(
    lanes().flatMap((l) => [
      ...l.clips.map((c) => [c.id, c.start]),
      ...l.keyframes.map((k) => [k.id, k.beat])
    ])
  )
const select = (...items: SelectionItem[]): void => act(() => uiStore.getState().select(items))
const clips = (...ids: string[]): SelectionItem[] => ids.map((id) => ({ kind: 'clip', id }))
const chosen = (): string[] => uiStore.getState().selection.map((s) => s.id)
const node = (id: string): HTMLElement =>
  document.querySelector(`[data-clip-id="${id}"], [data-keyframe-id="${id}"]`)!
const press = (id: string, keys: object = {}): void => {
  fireEvent.pointerDown(node(id), { clientX: 300, clientY: 10, button: 0, pointerId: 1, ...keys })
}
const move = (id: string, beats: number, dy = 0): void => {
  fireEvent.pointerMove(node(id), { clientX: 300 + beats * BEAT, clientY: 10 + dy, pointerId: 1 })
}
const release = (id: string, beats: number, dy = 0): void => {
  fireEvent.pointerUp(node(id), { clientX: 300 + beats * BEAT, clientY: 10 + dy, pointerId: 1 })
}
const drag = (id: string, beats: number, keys: object = {}, dy = 0): void => {
  press(id, keys)
  move(id, beats, dy)
  release(id, beats, dy)
}

beforeEach(() => {
  projectStore.getState().loadFrom(project(), null, null)
  uiStore.setState({
    selection: [],
    snap: 'beat',
    timelineZoom: BEAT,
    timelineDrag: null,
    selectTool: false,
    timelineClipboard: null
  })
  render(<Timeline />)
})
afterEach(cleanup)

describe('dragging the selection', () => {
  it('all its blocks and points move alike, whatever their row, in one undo step', () => {
    select(...clips('A', 'C'), { kind: 'keyframe', id: 'K1' })
    press('A')
    move('A', 2.1)
    // Shown where they will land; nothing written yet.
    expect(node('C').style.left).toBe(`${4 * BEAT}px`)
    expect(node('B').style.left).toBe(`${8 * BEAT}px`)
    expect(node('K1').getAttribute('cx')).toBe(`${22 * BEAT}`)
    expect(starts().C).toBe(2)
    release('A', 2.1)
    expect(starts()).toEqual({ A: 6, B: 8, C: 4, K1: 22, K2: 24 })
    expect(chosen()).toEqual(['A', 'C', 'K1'])
    expect(uiStore.getState().timelineDrag).toBeNull()
    act(() => projectStore.getState().undo())
    expect(starts()).toEqual({ A: 4, B: 8, C: 2, K1: 20, K2: 24 })
    expect(projectStore.getState().past).toHaveLength(0)
  })

  it('a folded track shows its blocks moving too', () => {
    const p = project()
    p.fixtures.push({ ...p.fixtures[0], id: 'F2', name: 'Lyre 2' })
    p.program.tracks.push({
      id: 'T2', target: { kind: 'fixture', id: 'F2' }, expanded: false,
      lanes: [{ param: 'intensity', clips: [clip('D', 6)], keyframes: [] }]
    })
    act(() => projectStore.getState().loadFrom(p, null, null))
    select(...clips('A', 'D'))
    press('A')
    move('A', 2)
    expect(document.querySelector<HTMLElement>('.tl-block')!.style.left).toBe(`${8 * BEAT}px`)
    release('A', 2)
    expect(document.querySelector<HTMLElement>('.tl-block')!.style.left).toBe(`${8 * BEAT}px`)
  })

  it('stops when the first one reaches the start: the gaps stay', () => {
    select(...clips('A', 'C'))
    drag('A', -4)
    expect(starts()).toMatchObject({ A: 2, C: 0 })
  })

  it('a block out of the selection moves alone', () => {
    select(...clips('A', 'C'))
    drag('B', 1)
    expect(starts()).toMatchObject({ A: 4, B: 9, C: 2 })
    expect(chosen()).toEqual(['B'])
  })

  it('back to where it was: no undo step', () => {
    select(...clips('A', 'C'))
    drag('A', 0.2)
    expect(projectStore.getState().past).toHaveLength(0)
  })

  it('a cancelled gesture leaves everything in place', () => {
    select(...clips('A', 'C'))
    press('A')
    move('A', 3)
    fireEvent.pointerCancel(node('A'), { pointerId: 1 })
    expect(starts()).toMatchObject({ A: 4, C: 2 })
    expect(node('C').style.left).toBe(`${2 * BEAT}px`)
  })

  it('Alt: copies of all of it, the originals stay', () => {
    select(...clips('A', 'C'))
    press('A', { altKey: true })
    move('A', 10)
    expect(document.querySelectorAll('.tl-clip-ghost')).toHaveLength(2)
    release('A', 10)
    expect(lanes().map((l) => l.clips.map((c) => c.start))).toEqual([[4, 8, 14], [2, 12]])
    expect(chosen()).toHaveLength(2)
    expect(chosen()).not.toContain('A')
    act(() => projectStore.getState().undo())
    expect(lanes().flatMap((l) => l.clips)).toHaveLength(3)
  })

  it('an edge resizes one block only', () => {
    select(...clips('A', 'C'))
    const handle = node('A').querySelector('[data-handle="end"]')!
    fireEvent.pointerDown(handle, { clientX: 200, button: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 200 + BEAT, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientX: 200 + BEAT, pointerId: 1 })
    expect(lanes().map((l) => l.clips[0].length)).toEqual([5, 4])
  })

  it('a point takes its whole curve up, without crushing it at the top', () => {
    select({ kind: 'keyframe', id: 'K1' }, { kind: 'keyframe', id: 'K2' })
    drag('K1', 1, {}, -200)
    const [k1, k2] = lanes()[0].keyframes
    expect([k1.beat, k2.beat]).toEqual([21, 25])
    expect(k2.value).toBe(1)
    expect(k1.value).toBeCloseTo(0.6, 6)
  })

  it('Maj+drag on a block does not move it', () => {
    drag('A', 3, { shiftKey: true })
    expect(starts().A).toBe(4)
  })
})

describe('« Sélection » tool', () => {
  const tool = (): HTMLElement => screen.getByRole('button', { name: 'Sélection' })

  it('a drag from a block draws the rectangle and moves nothing; a click still selects', () => {
    fireEvent.click(tool())
    expect(tool().getAttribute('aria-pressed')).toBe('true')
    press('A')
    move('A', 3)
    expect(document.querySelector('.tl-marquee')).not.toBeNull()
    release('A', 3)
    expect(document.querySelector('.tl-marquee')).toBeNull()
    expect(starts()).toMatchObject({ A: 4, B: 8 })
    drag('B', 0)
    expect(chosen()).toEqual(['B'])
  })

  it('from a selected block, the drag moves the selection', () => {
    fireEvent.click(tool())
    select(...clips('A', 'B'))
    drag('A', 3)
    expect(starts()).toMatchObject({ A: 7, B: 11 })
  })

  it('without it, the drag moves the block', () => {
    drag('A', 3)
    expect(starts().A).toBe(7)
  })
})

describe('folded track', () => {
  const block = (): HTMLElement => document.querySelector('.tl-block')!
  beforeEach(() => act(() => projectStore.getState().toggleTrackExpanded('T1')))

  it('a drag from one of its blocks draws the rectangle', () => {
    fireEvent.pointerDown(block(), { clientX: 300, clientY: 10, button: 0, pointerId: 1 })
    fireEvent.pointerMove(block(), { clientX: 340, clientY: 12, pointerId: 1 })
    expect(document.querySelector('.tl-marquee')).not.toBeNull()
    fireEvent.pointerUp(block(), { clientX: 340, clientY: 12, pointerId: 1 })
  })

  it('right-click: copies or deletes all that is selected', () => {
    select(...clips('A', 'B', 'C'))
    fireEvent.contextMenu(block())
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copier' }))
    expect(uiStore.getState().timelineClipboard).not.toBeNull()
    fireEvent.contextMenu(block())
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    expect(lanes().flatMap((l) => l.clips)).toEqual([])
  })
})

describe('raisedValues', () => {
  it('colours are left out; points already at the limit hold the others', () => {
    const range = { min: 0, max: 1 }
    const colour: Keyframe = { ...point('c', 0, 0), value: { r: 1, g: 0, b: 0 } }
    expect(raisedValues([colour], 0.5, range)).toEqual({})
    expect(raisedValues([point('a', 0, 0), point('b', 1, 1)], 0.5, range)).toEqual({ a: 0, b: 1 })
  })
})

describe('itemsWithin (selection rectangle)', () => {
  const rows: Row[] = [
    { top: 0, bottom: 30, clips: [clip('a', 0), clip('b', 4)], keyframes: [] },
    { top: 30, bottom: 60, clips: [clip('c', 2)], keyframes: [point('k', 10, 1)] }
  ]
  const ids = (a: [number, number], b: [number, number]): string[] =>
    itemsWithin(rows, { beat: a[0], y: a[1] }, { beat: b[0], y: b[1] }).map((i) => i.id)

  it('takes the blocks it touches, drawn in any direction', () => {
    expect(ids([1, 5], [5, 20])).toEqual(['a', 'b'])
    expect(ids([5, 50], [1, 5])).toEqual(['a', 'b', 'c'])
  })

  it('not those it only borders, in time or by a row', () => {
    expect(ids([4, 5], [6, 31])).toEqual(['b'])
  })

  it('takes the curve points too', () => {
    expect(ids([9, 40], [11, 45])).toEqual(['k'])
  })
})
