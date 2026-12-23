// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Timeline } from '../../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../../src/renderer/src/store/projectStore'
import { uiStore } from '../../../src/renderer/src/store/uiStore'
import { copySelection } from '../../../src/renderer/src/ui/timeline/clipboard'
import { getTransport } from '../../../src/renderer/src/audio/transport'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { ClipboardClip, TimelineClipboard } from '@core/project/timelineClipboard'
import type { Lane, Project } from '@core/model/types'

function testProject(): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [{
    id: 'F1', typeId: 'par-led', name: 'PAR 1', role: 'face', position: { x: 0, y: 3, z: 0 },
    aim: { pan: 0, tilt: -90 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '7ch' }
  }]
  p.groups = [{ id: 'G1', name: 'Face', fixtureIds: ['F1'] }]
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60, grid: constantGrid(120, 60),
    sections: [
      { id: 'S1', name: 'Intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Couplet', start: 16, end: 48, free: false }
    ],
    energyPerBeat: [], kicks: [], mode: 'majeur'
  }
  p.program = {
    tracks: [{
      id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: true,
      lanes: [{
        param: 'intensity',
        clips: [{ id: 'C1', effectId: 'niveau', start: 4, length: 4, params: { level: 1 } }],
        keyframes: [{ id: 'K1', beat: 20, value: 0.5, curve: 'linear' }]
      }]
    }]
  }
  return p
}

/** A clipboard filled from track T1 of the open project. */
function board(clips: ClipboardClip[]): TimelineClipboard {
  return {
    projectId: projectStore.getState().project.id,
    tracks: [{ id: 'T1', target: { kind: 'group', id: 'G1' }, name: 'G', role: null, typeId: null }],
    clips,
    keyframes: []
  }
}

const lane = (track: number, param: string): Lane =>
    projectStore.getState().project.program.tracks[track].lanes.find((l) => l.param === param)!

function clipOf(id: string) {
  return projectStore.getState().project.program.tracks[0].lanes
    .flatMap((l) => l.clips).find((c) => c.id === id)
}

function el(selector: string): Element {
  const found = document.querySelector(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

beforeEach(() => {
  projectStore.getState().loadFrom(testProject(), null, null)
  uiStore.setState({
    selection: [], playheadBeat: 0, playing: false, loop: null, snap: 'beat', timelineZoom: 24, audioStatus: 'none',
    timelineClipboard: null
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Timeline', () => {
  it('styles « + Section » and « + Changement de tempo » like the toolbar buttons', () => {
    render(<Timeline />)
    for (const name of ['+ Section', '+ Changement de tempo']) {
      const button = screen.getByRole('button', { name })
      expect(button.classList.contains('tl-tool')).toBe(true)
      expect(button.classList.contains('tl-tool-small')).toBe(true)
      // In the lane header column, not over the lane content.
      expect(button.closest('.tl-head')).toBeTruthy()
    }
  })

  it('shows the bars, the sections and the track named after its group', () => {
    render(<Timeline />)
    expect(screen.getByText('Intro')).toBeTruthy()
    expect(screen.getByText('Couplet')).toBeTruthy()
    expect(screen.getByText('Face')).toBeTruthy()
    expect(screen.getByText('Intensité')).toBeTruthy()
    expect(document.querySelectorAll('[data-bar]').length).toBeGreaterThan(0)
  })

  it('drags a clip by +3.4 beats with beat snap → start + 3, one undo step', () => {
    render(<Timeline />)
    const clip = el('[data-clip-id="C1"]')
    fireEvent.pointerDown(clip, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(clip, { clientX: 140, pointerId: 1 })
    // Preview only: the store is not touched during the drag.
    expect(clipOf('C1')!.start).toBe(4)
    fireEvent.pointerMove(clip, { clientX: 181.6, pointerId: 1 })
    fireEvent.pointerUp(clip, { clientX: 181.6, pointerId: 1 })
    expect(clipOf('C1')!.start).toBe(7)
    expect(clipOf('C1')!.length).toBe(4)
    expect(projectStore.getState().past).toHaveLength(1)
  })

  it('resizes a clip from its right edge with snapping', () => {
    render(<Timeline />)
    const handle = el('[data-clip-id="C1"] [data-handle="end"]')
    fireEvent.pointerDown(handle, { clientX: 200, button: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 250, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientX: 250, pointerId: 1 })
    expect(clipOf('C1')).toMatchObject({ start: 4, length: 6 })
  })

  it('Alt+drag moves a copy and leaves the original in place, one undo step', () => {
    render(<Timeline />)
    const clip = el('[data-clip-id="C1"]')
    fireEvent.pointerDown(clip, { clientX: 100, altKey: true, button: 0, pointerId: 1 })
    fireEvent.pointerMove(clip, { clientX: 181.6, pointerId: 1 })
    // The preview shows the copy; the original stays drawn where it was.
    expect(document.querySelectorAll('.tl-clip')).toHaveLength(2)
    expect((el('[data-clip-id="C1"]') as HTMLElement).style.left).toBe(`${24 * 4}px`)
    expect((el('.tl-clip-ghost') as HTMLElement).style.left).toBe(`${24 * 7}px`)
    fireEvent.pointerUp(clip, { clientX: 181.6, pointerId: 1 })
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips.map((c) => [c.start, c.length])).toEqual([[4, 4], [7, 4]])
    expect(clips[1].id).not.toBe('C1')
    expect(uiStore.getState().selection).toEqual([{ kind: 'clip', id: clips[1].id }])
    expect(document.querySelector('.tl-clip-ghost')).toBeNull()
    expect(projectStore.getState().past).toHaveLength(1)
    projectStore.getState().undo()
    expect(projectStore.getState().project.program.tracks[0].lanes[0].clips).toHaveLength(1)
  })

  it('Alt on a resize handle is a plain resize', () => {
    render(<Timeline />)
    const handle = el('[data-clip-id="C1"] [data-handle="end"]')
    fireEvent.pointerDown(handle, { clientX: 200, altKey: true, button: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 250, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientX: 250, pointerId: 1 })
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips).toHaveLength(1)
    expect(clips[0]).toMatchObject({ id: 'C1', start: 4, length: 6 })
  })

  it('clip menu: Copier, Coller, Dupliquer, then Supprimer; « Coller ici » on an empty spot', () => {
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="C1"]'), { clientX: 120, clientY: 10 })
    const menu = screen.getByRole('menu')
    expect([...menu.children].map((c) => (c.getAttribute('role') === 'separator' ? '—' : c.textContent)))
      .toEqual(['Copier', 'Coller', 'Dupliquer', 'Sélectionner les mêmes effets de la rangée', '—', 'Supprimer'])
    expect((screen.getByRole('menuitem', { name: 'Coller' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copier' }))
    expect(uiStore.getState().timelineClipboard!.clips.map((c) => c.clip.id)).toEqual(['C1'])

    // An empty spot of the lane: one entry, pasting on this lane at the snapped beat.
    fireEvent.contextMenu(el('[data-lane="T1:intensity"]'), { clientX: 24 * 20.4, clientY: 10 })
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Coller ici', 'Sélectionner toute la courbe'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller ici' }))
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips.map((c) => c.start)).toEqual([4, 20])
    expect(projectStore.getState().past).toHaveLength(1)

    // « Coller » on a clip pastes right after it (final review M4): at its end, not under it.
    fireEvent.contextMenu(el(`[data-clip-id="${clips[1].id}"]`), { clientX: 24 * 21, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller' }))
    expect(projectStore.getState().project.program.tracks[0].lanes[0].clips.map((c) => c.start))
      .toEqual([4, 20, 24])
    expect(projectStore.getState().past).toHaveLength(2)
  })

  it('« Coller ici » is disabled for clips of another param', () => {
    uiStore.setState({
      timelineClipboard: board([{ trackId: 'T1', param: 'color', clip: { id: 'X', effectId: 'couleur-fixe', start: 0, length: 1, params: {} } }])
    })
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-lane="T1:intensity"]'), { clientX: 24 * 20.4, clientY: 10 })
    expect((screen.getByRole('menuitem', { name: 'Coller ici' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('right-click on a clip of a multi-selection keeps it: « Dupliquer » copies them all', () => {
    act(() => projectStore.getState().addClip('T1', 'intensity', { id: 'C2', effectId: 'flash', start: 10, length: 2, params: {} }))
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }, { kind: 'clip', id: 'C2' }])
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="C2"]'), { clientX: 24 * 10.5, clientY: 10 })
    expect(uiStore.getState().selection).toHaveLength(2)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dupliquer' }))
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips.map((c) => c.start)).toEqual([4, 10, 12, 18])
  })

  it('selects a clip on click and Suppr deletes it', () => {
    render(<Timeline />)
    const clip = el('[data-clip-id="C1"]')
    fireEvent.pointerDown(clip, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerUp(clip, { clientX: 100, pointerId: 1 })
    expect(uiStore.getState().selection).toEqual([{ kind: 'clip', id: 'C1' }])
    expect(el('[data-clip-id="C1"]').getAttribute('data-selected')).toBe('true')
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(clipOf('C1')).toBeUndefined()
    expect(document.querySelector('[data-clip-id="C1"]')).toBeNull()
  })

  it('renames a section after a double-click on its name', () => {
    render(<Timeline />)
    fireEvent.doubleClick(screen.getByText('Intro'))
    const input = screen.getByDisplayValue('Intro') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Pont' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(projectStore.getState().project.song!.sections[0].name).toBe('Pont')
    expect(screen.getByText('Pont')).toBeTruthy()
  })

  it('Escape cancels a section rename', () => {
    render(<Timeline />)
    fireEvent.doubleClick(screen.getByText('Intro'))
    const input = screen.getByDisplayValue('Intro')
    fireEvent.change(input, { target: { value: 'Pont' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(projectStore.getState().project.song!.sections[0].name).toBe('Intro')
    expect(screen.queryByDisplayValue('Pont')).toBeNull()
  })

  it('leaves Ctrl+Z / Ctrl+Y to the application (single history handler, see tabs.test)', () => {
    render(<Timeline />)
    const clip = el('[data-clip-id="C1"]')
    fireEvent.pointerDown(clip, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(clip, { clientX: 181.6, pointerId: 1 })
    fireEvent.pointerUp(clip, { clientX: 181.6, pointerId: 1 })
    expect(clipOf('C1')!.start).toBe(7)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(clipOf('C1')!.start).toBe(7)
  })

  it('ignores shortcuts typed in an input', () => {
    render(<Timeline />)
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    fireEvent.doubleClick(screen.getByText('Intro'))
    fireEvent.keyDown(screen.getByDisplayValue('Intro'), { key: 'Delete' })
    expect(clipOf('C1')).toBeDefined()
  })

  it('Suppr deletes selected keyframes and sections', () => {
    render(<Timeline />)
    uiStore.getState().select([{ kind: 'keyframe', id: 'K1' }, { kind: 'section', id: 'S2' }, { kind: 'group', id: 'G1' }])
    fireEvent.keyDown(window, { key: 'Backspace' })
    const p = projectStore.getState().project
    expect(p.program.tracks[0].lanes[0].keyframes).toEqual([])
    expect(p.song!.sections.map((s) => s.id)).toEqual(['S1'])
    expect(uiStore.getState().selection).toEqual([{ kind: 'group', id: 'G1' }])
  })

  it('Space is captured for play/pause, except in a text field', () => {
    render(<Timeline />)
    expect(fireEvent.keyDown(window, { key: ' ', code: 'Space' })).toBe(false) // default prevented
    fireEvent.doubleClick(screen.getByText('Intro'))
    expect(fireEvent.keyDown(screen.getByDisplayValue('Intro'), { key: ' ', code: 'Space' })).toBe(true)
  })

  it('clicking a track header selects its group in uiStore', () => {
    render(<Timeline />)
    fireEvent.click(screen.getByText('Face'))
    expect(uiStore.getState().selection).toEqual([{ kind: 'group', id: 'G1' }])
  })

  it('double-click on an empty lane offers the compatible effects and adds a one-bar clip', () => {
    render(<Timeline />)
    const lane = el('[data-lane="T1:intensity"]')
    fireEvent.doubleClick(lane, { clientX: 24 * 13.2 })
    expect(screen.getByRole('menuitem', { name: 'Montée' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Couleur fixe' })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Montée' }))
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips).toHaveLength(2)
    expect(clips[1]).toMatchObject({ effectId: 'montee', start: 13, length: 4, params: { from: 0, to: 1 } })
  })

  it('Alt+click on a lane adds a keyframe at the snapped beat', () => {
    render(<Timeline />)
    const lane = el('[data-lane="T1:intensity"]')
    fireEvent.pointerDown(lane, { clientX: 24 * 30.4, altKey: true, button: 0, pointerId: 1 })
    const kfs = projectStore.getState().project.program.tracks[0].lanes[0].keyframes
    expect(kfs).toHaveLength(2)
    expect(kfs[1].beat).toBe(30)
    expect(kfs[1].value).toBe(0.5) // evaluated value after the existing keyframe
    expect(kfs[1].curve).toBe('linear')
  })

  it('an end point: the curve is not drawn after it', () => {
    render(<Timeline />)
    const last = (): number => Math.max(...el('.tl-kf-curve').getAttribute('d')!.split(/[ML]/).filter(Boolean).map((p) => Number(p.split(' ')[0])))
    act(() => projectStore.getState().addKeyframe('T1', 'intensity', { id: 'K9', beat: 24, value: 1, curve: 'linear' }))
    const held = last()
    fireEvent.contextMenu(el('[data-keyframe-id="K9"]'), { clientX: 580, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Fin de la courbe' }))
    expect(last()).toBeLessThan(held)
    expect(last()).toBeCloseTo(24 * 24, 0)
  })

  it('right-click on a keyframe changes its curve', () => {
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-keyframe-id="K1"]'), { clientX: 480, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Palier' }))
    expect(projectStore.getState().project.program.tracks[0].lanes[0].keyframes[0].curve).toBe('step')
  })

  /** Track T1, intensity: points K1 (20), K2 (22), K3 (24), K4 (26). */
  const curve = (): void => {
    for (const [i, beat] of [22, 24, 26].entries())
      projectStore.getState().addKeyframe('T1', 'intensity', { id: `K${i + 2}`, beat, value: i / 4, curve: 'linear' })
  }
  const point = (id: string): Element => el(`[data-keyframe-id="${id}"]`)
  const press = (id: string, keys: object = {}): void => {
    fireEvent.pointerDown(point(id), { clientX: 0, clientY: 0, button: 0, pointerId: 1, ...keys })
    fireEvent.pointerUp(point(id), { clientX: 0, clientY: 0, pointerId: 1, ...keys })
  }
  const chosen = (): string[] => uiStore.getState().selection.map((s) => s.id).sort()

  it('Shift+click selects the points in between, Ctrl+click one more', () => {
    curve()
    render(<Timeline />)
    press('K1')
    press('K3', { shiftKey: true })
    expect(chosen()).toEqual(['K1', 'K2', 'K3'])
    press('K4')
    press('K2', { ctrlKey: true })
    expect(chosen()).toEqual(['K2', 'K4'])
    // From the last one chosen, backwards too.
    press('K1', { shiftKey: true })
    expect(chosen()).toEqual(['K1', 'K2', 'K4'])
    // With nothing chosen on this lane, only that point.
    act(() => uiStore.getState().select([{ kind: 'clip', id: 'C1' }]))
    press('K3', { shiftKey: true })
    expect(chosen()).toEqual(['C1', 'K3'])
  })

  it('point menu: select the whole curve, copy, duplicate, delete the selection', () => {
    curve()
    render(<Timeline />)
    const menu = (id: string, name: string): void => {
      fireEvent.contextMenu(point(id), { clientX: 480, clientY: 10 })
      fireEvent.click(screen.getByRole('menuitem', { name }))
    }
    menu('K2', 'Copier')
    expect(uiStore.getState().timelineClipboard!.keyframes.map((k) => k.keyframe.id)).toEqual(['K2'])
    menu('K2', 'Sélectionner toute la courbe')
    expect(chosen()).toEqual(['K1', 'K2', 'K3', 'K4'])
    menu('K3', 'Copier')
    expect(uiStore.getState().timelineClipboard!.keyframes).toHaveLength(4)
    menu('K3', 'Dupliquer')
    const beats = (): number[] => lane(0, 'intensity').keyframes.map((k) => k.beat)
    expect(beats()).toEqual([20, 22, 24, 26, 28, 30, 32, 34])
    // The copies are selected: « Supprimer » on one of them removes them all, in one step.
    const past = projectStore.getState().past.length
    menu(uiStore.getState().selection[0].id, 'Supprimer')
    expect(beats()).toEqual([20, 22, 24, 26])
    expect(projectStore.getState().past).toHaveLength(past + 1)
    menu('K4', 'Supprimer')
    expect(beats()).toEqual([20, 22, 24])
  })

  it('lane menu: paste a curve here, select the whole curve', () => {
    render(<Timeline />)
    const empty = (param: string, x: number): void => {
      fireEvent.contextMenu(el(`[data-lane="T1:${param}"]`), { clientX: x, clientY: 10 })
    }
    act(() => uiStore.getState().select([{ kind: 'keyframe', id: 'K1' }]))
    act(() => void copySelection(projectStore, uiStore))
    empty('color', 24 * 2)
    expect((screen.getByRole('menuitem', { name: 'Coller ici' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('menuitem', { name: 'Sélectionner toute la courbe' })).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    empty('intensity', 24 * 2)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller ici' }))
    expect(lane(0, 'intensity').keyframes.map((k) => k.beat)).toEqual([2, 20])
    empty('intensity', 24 * 2)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sélectionner toute la courbe' }))
    expect(uiStore.getState().selection).toHaveLength(2)
  })

  it('drags a keyframe in time as one undo step', () => {
    render(<Timeline />)
    const kf = el('[data-keyframe-id="K1"]')
    fireEvent.pointerDown(kf, { clientX: 480, clientY: 10, button: 0, pointerId: 1 })
    fireEvent.pointerMove(kf, { clientX: 480 + 24 * 2.2, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(kf, { clientX: 480 + 24 * 2.2, clientY: 10, pointerId: 1 })
    const k = projectStore.getState().project.program.tracks[0].lanes[0].keyframes[0]
    expect(k.beat).toBe(22)
    expect(k.value).toBe(0.5)
    expect(projectStore.getState().past).toHaveLength(1)
  })

  it('section context menu: Couper ici, Section sans tempo', () => {
    render(<Timeline />)
    const section = el('[data-section-id="S2"]')
    fireEvent.contextMenu(section, { clientX: 24 * 32, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Couper ici' }))
    let sections = projectStore.getState().project.song!.sections
    expect(sections.map((s) => [s.start, s.end])).toEqual([[0, 16], [16, 32], [32, 48]])
    fireEvent.contextMenu(el('[data-section-id="S1"]'), { clientX: 24 * 4, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Section sans tempo' }))
    sections = projectStore.getState().project.song!.sections
    expect(sections[0].free).toBe(true)
  })

  it('section context menu: copy its lighting, put it on another section', () => {
    render(<Timeline />)
    const item = (id: string, name: string): HTMLButtonElement => {
      fireEvent.contextMenu(el(`[data-section-id="${id}"]`), { clientX: 24 * 4, clientY: 5 })
      return screen.getByRole('menuitem', { name }) as HTMLButtonElement
    }
    expect(item('S2', "Remplacer par l'éclairage copié").disabled).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(item('S1', "Copier l'éclairage"))
    fireEvent.click(item('S2', "Remplacer par l'éclairage copié"))
    // S1 lasts 16 beats, S2 32: twice.
    expect(lane(0, 'intensity').clips.map((c) => [c.start, c.length])).toEqual([[4, 4], [20, 4], [36, 4]])
  })

  it('drags a section boundary with snapping', () => {
    render(<Timeline />)
    const handle = el('[data-boundary="S2"]')
    fireEvent.pointerDown(handle, { clientX: 384, button: 0, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 384 + 24 * 3.7, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientX: 384 + 24 * 3.7, pointerId: 1 })
    const sections = projectStore.getState().project.song!.sections
    expect(sections[0].end).toBe(20)
    expect(sections[1].start).toBe(20)
  })

  it('clicking the ruler moves the playhead; Shift+drag sets the loop', () => {
    render(<Timeline />)
    const ruler = el('[data-ruler]')
    fireEvent.pointerDown(ruler, { clientX: 24 * 9.2, button: 0, pointerId: 1 })
    fireEvent.pointerUp(ruler, { clientX: 24 * 9.2, pointerId: 1 })
    expect(uiStore.getState().playheadBeat).toBe(9)
    fireEvent.pointerDown(ruler, { clientX: 24 * 3.9, shiftKey: true, button: 0, pointerId: 1 })
    fireEvent.pointerMove(ruler, { clientX: 24 * 12.2, shiftKey: true, pointerId: 1 })
    fireEvent.pointerUp(ruler, { clientX: 24 * 12.2, shiftKey: true, pointerId: 1 })
    expect(uiStore.getState().loop).toEqual({ start: 4, end: 12 })
  })

  it('snap toolbar switches the snap mode', () => {
    render(<Timeline />)
    fireEvent.click(screen.getByRole('radio', { name: 'Mesure' }))
    expect(uiStore.getState().snap).toBe('bar')
    fireEvent.click(screen.getByRole('radio', { name: '½ temps' }))
    expect(uiStore.getState().snap).toBe('half')
    expect(screen.getAllByRole('radio').map((r) => r.parentElement!.textContent))
      .toEqual(['Off', 'Mesure', 'Temps', '½ temps', '¼ temps', '⅛ temps'])
    fireEvent.click(screen.getByRole('radio', { name: '⅛ temps' }))
    expect(uiStore.getState().snap).toBe('eighth')
    fireEvent.click(screen.getByRole('radio', { name: '¼ temps' }))
    expect(uiStore.getState().snap).toBe('quarter')
  })

  it('tempo lane menu adds a ×2 felt tempo marker and changes the meter', async () => {
    render(<Timeline />)
    const lane = el('[data-tempo-lane]')
    fireEvent.contextMenu(lane, { clientX: 24 * 8.3, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Marqueur de tempo…' }))
    fireEvent.click(screen.getByRole('button', { name: '×2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() =>
      expect(projectStore.getState().project.song!.grid.tempoMarkers).toMatchObject([{ atBeat: 8, ratio: 2, kind: 'feel' }]))

    fireEvent.contextMenu(lane, { clientX: 24 * 8.3, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Changer la mesure ici…' }))
    fireEvent.change(screen.getByLabelText('Temps par mesure'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Unité'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(projectStore.getState().project.song!.grid.meters).toEqual([
      { atBeat: 0, beatsPerBar: 4, denominator: 4 },
      { atBeat: 8, beatsPerBar: 6, denominator: 8 }
    ])
  })

  it('a false 1/4 bar is changed by double-clicking it, or removed by right-clicking it', () => {
    const odd = (): void => {
      projectStore.getState().setMeter(8, 1, 4)
      projectStore.getState().setMeter(9, 4, 4)
    }
    const meters = (): unknown => projectStore.getState().project.song!.grid.meters
    const fourFour = [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }]
    act(odd)
    render(<Timeline />)
    fireEvent.doubleClick(screen.getByText('1/4'))
    fireEvent.change(screen.getByLabelText('Temps par mesure'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(meters()).toEqual(fourFour)

    act(odd)
    fireEvent.contextMenu(screen.getByText('1/4'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer ce changement de mesure' }))
    expect(meters()).toEqual(fourFour)
    // The song's own meter can be changed, not removed.
    fireEvent.contextMenu(screen.getByText('4/4'))
    expect(screen.queryByRole('menuitem', { name: 'Supprimer ce changement de mesure' })).toBeNull()
  })

  it('tempo correction dialog clamps, doubles and asks for confirmation', () => {
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-tempo-lane]'), { clientX: 10, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Corriger le tempo…' }))
    const input = screen.getByLabelText('Tempo (BPM)') as HTMLInputElement
    expect(input.value).toBe('120')
    fireEvent.click(screen.getByRole('button', { name: '×2' }))
    expect(input.value).toBe('240')
    fireEvent.click(screen.getByRole('button', { name: '×2' }))
    expect(input.value).toBe('300')
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(screen.getByText("La grille et les sections seront recalculées et l'éclairage régénéré.")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByLabelText('Tempo (BPM)')).toBeNull()
  })

  it('a trackpad gesture, many small moves, zooms little by little', () => {
    render(<Timeline />)
    const before = uiStore.getState().timelineZoom
    for (let i = 0; i < 10; i++) fireEvent.wheel(el('.tl-ruler'), { deltaY: -2, ctrlKey: true })
    const zoomed = uiStore.getState().timelineZoom / before
    expect(zoomed).toBeGreaterThan(1.1)
    expect(zoomed).toBeLessThan(1.5)
    fireEvent.wheel(el('.tl-ruler'), { deltaY: 20, metaKey: true })
    expect(uiStore.getState().timelineZoom).toBeLessThan(before * 1.1)
  })

  it('⌘ adds a section to the selection, as on a clip', () => {
    render(<Timeline />)
    fireEvent.pointerDown(el('[data-section-id="S1"]'), { button: 0 })
    fireEvent.pointerDown(el('[data-section-id="S2"]'), { button: 0, metaKey: true })
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual(['S1', 'S2'])
  })

  it('Ctrl+wheel zooms the timeline and prevents the page zoom', () => {
    render(<Timeline />)
    const body = el('.tl-body')
    expect(fireEvent.wheel(body, { deltaY: -100, ctrlKey: true, clientX: 240 })).toBe(false)
    expect(uiStore.getState().timelineZoom).toBeCloseTo(24 * 1.15)
  })

  it('shortcuts are ignored while an app modal is open, and Space ignores key repeat', () => {
    const toggle = vi.spyOn(getTransport(), 'toggle')
    render(<Timeline />)
    fireEvent.keyDown(window, { key: ' ', code: 'Space', repeat: true })
    expect(toggle).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    expect(toggle).toHaveBeenCalledTimes(1)

    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    const modal = document.createElement('div')
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    modal.remove()
    expect(clipOf('C1')).toBeDefined()
    expect(toggle).toHaveBeenCalledTimes(1)
  })

  it('the tempo dialogs are app modals: Suppr does nothing while one is open', () => {
    render(<Timeline />)
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    fireEvent.contextMenu(el('[data-tempo-lane]'), { clientX: 10, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Corriger le tempo…' }))
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(clipOf('C1')).toBeDefined()
  })

  it('Play is disabled until the audio is ready and an undecodable audio is reported', () => {
    render(<Timeline />)
    const play = screen.getByRole('button', { name: 'Lecture' }) as HTMLButtonElement
    expect(play.disabled).toBe(true)
    act(() => uiStore.getState().setAudioStatus('ready'))
    expect(play.disabled).toBe(false)
    act(() => uiStore.getState().setAudioStatus('error'))
    expect(play.disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe('Lecture impossible : audio illisible')
  })

  it('an undecodable audio shows the status in the waveform row instead of throwing', async () => {
    projectStore.getState().loadFrom(testProject(), { name: 'a.wav', bytes: new Uint8Array([1, 2, 3]) }, null)
    render(<Timeline />)
    await waitFor(() => expect(document.querySelector('[data-wave-error]')).not.toBeNull())
    expect(el('[data-wave-error]').textContent).toBe('Lecture impossible : audio illisible')
  })

  it('a collapsed track shows its clips as labelled full-height blocks', () => {
    render(<Timeline />)
    fireEvent.click(screen.getByRole('button', { name: 'Replier la piste' }))
    expect(document.querySelector('[data-lane="T1:intensity"]')).toBeNull()
    const block = el('[data-block="4:4"]')
    expect(block.className).toContain('tl-block')
    expect(block.textContent).toBe('Niveau')
    fireEvent.pointerDown(block, { button: 0, pointerId: 1 })
    expect(uiStore.getState().selection).toEqual([{ kind: 'clip', id: 'C1' }])
  })
})

describe('Timeline: final review fixes', () => {

  it('« Supprimer » on a clip of a multi-selection deletes the whole selection, one undo step (I2)', () => {
    act(() => {
      projectStore.getState().addClip('T1', 'intensity', { id: 'C2', effectId: 'flash', start: 10, length: 2, params: {} })
      projectStore.getState().addClip('T1', 'intensity', { id: 'C3', effectId: 'flash', start: 30, length: 2, params: {} })
    })
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }, { kind: 'clip', id: 'C2' }])
    const past = projectStore.getState().past.length
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="C2"]'), { clientX: 24 * 10.5, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    expect(lane(0, 'intensity').clips.map((c) => c.id)).toEqual(['C3'])
    expect(uiStore.getState().selection).toEqual([])
    expect(projectStore.getState().past).toHaveLength(past + 1)
  })

  it('« Supprimer » on a clip outside the selection deletes only that clip (I2)', () => {
    act(() => projectStore.getState().addClip('T1', 'intensity', { id: 'C2', effectId: 'flash', start: 10, length: 2, params: {} }))
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="C2"]'), { clientX: 24 * 10.5, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    expect(lane(0, 'intensity').clips.map((c) => c.id)).toEqual(['C1'])
  })

  it('« Coller » on a clip of another track with the same param pastes on that lane, after the clip (M4)', () => {
    act(() => {
      projectStore.getState().addTrackFor({ kind: 'fixture', id: 'F1' })
    })
    const t2 = projectStore.getState().project.program.tracks[1].id
    act(() => projectStore.getState().addClip(t2, 'intensity', { id: 'D1', effectId: 'flash', start: 30, length: 2, params: {} }))
    uiStore.setState({
      timelineClipboard: board([{ trackId: 'T1', param: 'intensity', clip: { id: 'C1', effectId: 'niveau', start: 4, length: 4, params: { level: 1 } } }])
    })
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="D1"]'), { clientX: 24 * 31, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller' }))
    expect(lane(0, 'intensity').clips.map((c) => c.id)).toEqual(['C1'])
    expect(lane(1, 'intensity').clips.map((c) => [c.effectId, c.start, c.length]))
      .toEqual([['flash', 30, 2], ['niveau', 32, 4]])
  })

  it('« Coller » on a clip of another param pastes on the copied lanes, after the clicked clip (M4)', () => {
    act(() => projectStore.getState().addClip('T1', 'color', {
      id: 'P1', effectId: 'couleur-fixe', start: 0, length: 2, params: { color: { r: 1, g: 0, b: 0 } }
    }))
    uiStore.setState({
      timelineClipboard: board([{ trackId: 'T1', param: 'color', clip: { id: 'P1', effectId: 'couleur-fixe', start: 0, length: 2, params: { color: { r: 1, g: 0, b: 0 } } } }])
    })
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-clip-id="C1"]'), { clientX: 24 * 5, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller' }))
    expect(lane(0, 'intensity').clips.map((c) => c.id)).toEqual(['C1'])
    expect(lane(0, 'color').clips.map((c) => c.start)).toEqual([0, 8])
  })

  it('a clip under 12 px has no handles: its body always moves, and Alt+drag copies it (M1)', () => {
    act(() => projectStore.getState().addClip('T1', 'intensity', { id: 'C2', effectId: 'flash', start: 10, length: 0.25, params: {} }))
    render(<Timeline />)
    const tiny = el('[data-clip-id="C2"]')
    expect(tiny.querySelectorAll('[data-handle]')).toHaveLength(0)
    fireEvent.pointerDown(tiny, { clientX: 241, button: 0, pointerId: 1 })
    fireEvent.pointerMove(tiny, { clientX: 241 + 24 * 3, pointerId: 1 })
    fireEvent.pointerUp(tiny, { clientX: 241 + 24 * 3, pointerId: 1 })
    expect(clipOf('C2')).toMatchObject({ start: 13, length: 0.25 })

    fireEvent.pointerDown(el('[data-clip-id="C2"]'), { clientX: 313, altKey: true, button: 0, pointerId: 1 })
    fireEvent.pointerMove(el('[data-clip-id="C2"]'), { clientX: 313 + 24 * 2, pointerId: 1 })
    fireEvent.pointerUp(el('[data-clip-id="C2"]'), { clientX: 313 + 24 * 2, pointerId: 1 })
    expect(lane(0, 'intensity').clips.map((c) => [c.start, c.length])).toEqual([[4, 4], [13, 0.25], [15, 0.25]])
  })

  it('handles shrink with the clip: at most a quarter of its width, 6 px on a wide clip (M1)', () => {
    act(() => projectStore.getState().addClip('T1', 'intensity', { id: 'C2', effectId: 'flash', start: 10, length: 0.75, params: {} }))
    render(<Timeline />)
    const widths = (id: string): string[] =>
      [...document.querySelectorAll(`[data-clip-id="${id}"] [data-handle]`)].map((h) => (h as HTMLElement).style.width)
    expect(widths('C2')).toEqual(['4.5px', '4.5px']) // 18 px wide
    expect(widths('C1')).toEqual(['6px', '6px']) // 96 px wide
    // A clip of exactly 12 px keeps its handles (3 px each).
    act(() => projectStore.getState().updateClip('C2', { length: 0.5 }))
    expect(widths('C2')).toEqual(['3px', '3px'])
  })

  it('keyframe menu: « Copier / Coller la couleur » on a colour keyframe, one undo step (M5)', () => {
    act(() => projectStore.getState().addKeyframe('T1', 'color', { id: 'KC', beat: 24, value: { r: 1, g: 0, b: 0 }, curve: 'linear' }))
    uiStore.setState({ colorClipboard: null })
    render(<Timeline />)

    // An intensity keyframe has no colour entries.
    fireEvent.contextMenu(el('[data-keyframe-id="K1"]'), { clientX: 24 * 20, clientY: 10 })
    expect(screen.queryByRole('menuitem', { name: 'Copier la couleur' })).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })

    fireEvent.contextMenu(el('[data-keyframe-id="KC"]'), { clientX: 24 * 24, clientY: 10 })
    expect((screen.getByRole('menuitem', { name: 'Coller la couleur' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copier la couleur' }))
    expect(uiStore.getState().colorClipboard).toEqual({ r: 1, g: 0, b: 0 })

    // Pasting the same colour changes nothing.
    const past = projectStore.getState().past.length
    fireEvent.contextMenu(el('[data-keyframe-id="KC"]'), { clientX: 24 * 24, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller la couleur' }))
    expect(projectStore.getState().past).toHaveLength(past)

    act(() => uiStore.getState().setColorClipboard({ r: 0, g: 0, b: 1 }))
    fireEvent.contextMenu(el('[data-keyframe-id="KC"]'), { clientX: 24 * 24, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller la couleur' }))
    expect(lane(0, 'color').keyframes[0]).toMatchObject({ id: 'KC', value: { r: 0, g: 0, b: 1 } })
    expect(projectStore.getState().past).toHaveLength(past + 1)
    projectStore.getState().undo()
    expect(lane(0, 'color').keyframes[0].value).toEqual({ r: 1, g: 0, b: 0 })
  })
})
