// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Timeline } from '../../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../../src/renderer/src/store/projectStore'
import { uiStore } from '../../../src/renderer/src/store/uiStore'
import { getTransport } from '../../../src/renderer/src/audio/transport'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Project } from '@core/model/types'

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
    clipClipboard: []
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
      .toEqual(['Copier', 'Coller', 'Dupliquer', '—', 'Supprimer'])
    expect((screen.getByRole('menuitem', { name: 'Coller' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copier' }))
    expect(uiStore.getState().clipClipboard.map((c) => c.clip.id)).toEqual(['C1'])

    // An empty spot of the lane: one entry, pasting on this lane at the snapped beat.
    fireEvent.contextMenu(el('[data-lane="T1:intensity"]'), { clientX: 24 * 20.4, clientY: 10 })
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Coller ici'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller ici' }))
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips.map((c) => c.start)).toEqual([4, 20])
    expect(projectStore.getState().past).toHaveLength(1)

    // « Coller » on a clip pastes at its start.
    fireEvent.contextMenu(el(`[data-clip-id="${clips[1].id}"]`), { clientX: 24 * 21, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coller' }))
    expect(projectStore.getState().project.program.tracks[0].lanes[0].clips.map((c) => c.start))
      .toEqual([4, 20, 20])
  })

  it('« Coller ici » is disabled for clips of another param', () => {
    uiStore.setState({
      clipClipboard: [{ trackId: 'T1', param: 'color', clip: { id: 'X', effectId: 'couleur-fixe', start: 0, length: 1, params: {} } }]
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

  it('right-click on a keyframe changes its curve', () => {
    render(<Timeline />)
    fireEvent.contextMenu(el('[data-keyframe-id="K1"]'), { clientX: 480, clientY: 10 })
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Palier' }))
    expect(projectStore.getState().project.program.tracks[0].lanes[0].keyframes[0].curve).toBe('step')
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
