// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { bpmAt, feltRatioAt } from '@core/time/beatGrid'
import type { Project } from '@core/model/types'

const mono = { samples: new Float32Array(10), sampleRate: 100 }
const retrackInWorker = vi.fn()
vi.mock('../../src/renderer/src/audio/analyzeInWorker', () => ({
  retrackInWorker: (...args: unknown[]) => retrackInWorker(...args),
  analyzeInWorker: vi.fn()
}))
vi.mock('../../src/renderer/src/audio/decode', async (orig) => ({
  ...(await orig<object>()),
  decodedMono: vi.fn(async () => ({ ...mono }))
}))

const TOOLTIP = 'Glisser pour déplacer · double-clic pour modifier · Suppr pour effacer'

/** Beats every `period` seconds from `from`, stopping before `endSec`. */
function beatsEvery(period: number, endSec: number, from = 0): number[] {
  const out: number[] = []
  for (let t = from; t < endSec - 1e-9; t += period) out.push(t)
  return out
}

/** 120 BPM up to beat 16 (8 s), then 100 BPM; a tempo marker at beat 16, a felt x0.5 marker at beat 4. */
function testProject(): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [{
    id: 'F1', typeId: 'par-led', name: 'PAR 1', role: 'face', position: { x: 0, y: 3, z: 0 },
    aim: { pan: 0, tilt: -90 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '7ch' }
  }]
  p.groups = [{ id: 'G1', name: 'Face', fixtureIds: ['F1'] }]
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60,
    grid: {
      beatTimes: [...beatsEvery(0.5, 8), ...beatsEvery(0.6, 60.01, 8)],
      meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }],
      tempoMarkers: [
        { id: 'MF', atBeat: 4, ratio: 0.5, kind: 'feel' },
        { id: 'MT', atBeat: 16, ratio: 100 / 120, kind: 'tempo' }
      ]
    },
    sections: [
      { id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Couplet', kind: 'couplet', start: 16, end: 60, free: false }
    ],
    energyPerBeat: [], kicks: [], mode: 'majeur',
    genre: 'autre', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  p.program = {
    tracks: [{
      id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: true,
      lanes: [{
        param: 'intensity',
        clips: [{ id: 'C1', effectId: 'niveau', start: 30, length: 4, params: { level: 1 } }],
        keyframes: []
      }]
    }]
  }
  return p
}

/** Tempo of the grid at `beat`, the felt ratio (x0.5 from beat 4 in the test project) divided out. */
const gridBpm = (beat: number): number => {
  const g = projectStore.getState().project.song!.grid
  return bpmAt(g, beat) / feltRatioAt(g, beat)
}
const marker = (id: string) => projectStore.getState().project.song!.grid.tempoMarkers.find((m) => m.id === id)
function markerEl(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`.tl-tempo-marker[data-marker-id="${id}"]`)
  if (!found) throw new Error(`no marker ${id}`)
  return found
}

beforeEach(() => {
  retrackInWorker.mockReset()
  retrackInWorker.mockImplementation(async (_a: unknown, bpm: number, startSec: number, endSec: number) =>
    beatsEvery(60 / bpm, endSec, startSec))
  projectStore.getState().loadFrom(testProject(), { name: 'a.wav', bytes: new Uint8Array(4) }, null)
  uiStore.getState().clearSelection()
  uiStore.getState().setRetracking(false)
  uiStore.getState().setPlayhead(0)
})
afterEach(cleanup)

describe('tempo markers on the timeline', () => {
  it('has the hint tooltip', () => {
    render(<Timeline />)
    const titles = [...document.querySelectorAll('.tl-tempo-marker')].map((m) => m.getAttribute('title'))
    expect(titles).toEqual([TOOLTIP, TOOLTIP])
  })

  it('a click selects the marker without moving it (3 px threshold)', () => {
    render(<Timeline />)
    const m = markerEl('MF')
    const past = projectStore.getState().past.length
    fireEvent.pointerDown(m, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(m, { clientX: 102, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 102, pointerId: 1 })
    expect(uiStore.getState().selection).toEqual([{ kind: 'tempoMarker', id: 'MF' }])
    expect(markerEl('MF').getAttribute('data-selected')).toBe('true')
    expect(marker('MF')!.atBeat).toBe(4)
    expect(projectStore.getState().past).toHaveLength(past)
  })

  it('dragging moves only the marker, snapped, in one undo step; undo puts it back', () => {
    render(<Timeline />)
    const m = markerEl('MF')
    const before = projectStore.getState().project
    const past = projectStore.getState().past.length
    fireEvent.pointerDown(m, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(m, { clientX: 140, pointerId: 1 })
    // Preview only: the store is not touched during the drag.
    expect(marker('MF')!.atBeat).toBe(4)
    fireEvent.pointerMove(m, { clientX: 100 + 24 * 3.4, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 100 + 24 * 3.4, pointerId: 1 })
    expect(marker('MF')!.atBeat).toBe(7)
    expect(projectStore.getState().project.song!.grid.beatTimes).toEqual(before.song!.grid.beatTimes)
    expect(projectStore.getState().past).toHaveLength(past + 1)
    projectStore.getState().undo()
    expect(marker('MF')!.atBeat).toBe(4)
  })

  it('never goes below beat 0', () => {
    render(<Timeline />)
    const m = markerEl('MF')
    fireEvent.pointerDown(m, { clientX: 300, button: 0, pointerId: 1 })
    fireEvent.pointerMove(m, { clientX: 0, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 0, pointerId: 1 })
    expect(marker('MF')!.atBeat).toBe(0)
  })

  it('is not draggable while a re-tracking runs', () => {
    render(<Timeline />)
    act(() => uiStore.getState().setRetracking(true))
    const m = markerEl('MF')
    fireEvent.pointerDown(m, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(m, { clientX: 200, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 200, pointerId: 1 })
    expect(marker('MF')!.atBeat).toBe(4)
  })

  it('double-click on a felt marker opens the prefilled dialog; ×2 updates the ratio', () => {
    render(<Timeline />)
    fireEvent.doubleClick(markerEl('MF'))
    expect(screen.getByRole('dialog', { name: 'Marqueur de tempo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '×0,5' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '×2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(marker('MF')).toMatchObject({ ratio: 2, kind: 'feel', atBeat: 4 })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('double-click on a tempo marker then typing 100 re-tracks its span, « Recalage… » meanwhile', async () => {
    render(<Timeline />)
    let release: (v: number[]) => void = () => {}
    retrackInWorker.mockImplementationOnce(() => new Promise<number[]>((r) => { release = r }))
    fireEvent.doubleClick(markerEl('MT'))
    const input = screen.getByLabelText('Tempo (BPM)') as HTMLInputElement
    expect(input.value).toBe('100')  // measured on the grid, felt ratio excluded
    fireEvent.change(input, { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.getAllByText('Recalage…').length).toBeGreaterThan(0))
    expect(uiStore.getState().retracking).toBe(true)
    const [, bpm, startSec] = retrackInWorker.mock.calls[0]
    expect([bpm, startSec]).toEqual([90, 8])
    await act(async () => { release(beatsEvery(60 / 90, 60, 8)) })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(uiStore.getState().retracking).toBe(false)
    expect(gridBpm(30)).toBeCloseTo(90, 0)
  })

  it('Suppr on a selected tempo marker re-tracks its span at the previous tempo and removes it; one undo restores all', async () => {
    render(<Timeline />)
    const before = projectStore.getState().project
    const past = projectStore.getState().past.length
    const m = markerEl('MT')
    fireEvent.pointerDown(m, { clientX: 400, button: 0, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 400, pointerId: 1 })
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => expect(marker('MT')).toBeUndefined())
    expect(retrackInWorker.mock.calls[0].slice(1, 3)).toEqual([120, 8])
    const grid = projectStore.getState().project.song!.grid
    expect(gridBpm(30)).toBeCloseTo(120, 0)
    expect(grid.tempoMarkers.map((x) => x.id)).toEqual(['MF'])
    expect(projectStore.getState().past).toHaveLength(past + 1)
    expect(uiStore.getState().selection).toEqual([])
    projectStore.getState().undo()
    expect(projectStore.getState().project).toEqual(before)
  })

  it('Suppr on a selected felt marker just removes it', async () => {
    render(<Timeline />)
    const m = markerEl('MF')
    fireEvent.pointerDown(m, { clientX: 100, button: 0, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 100, pointerId: 1 })
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => expect(marker('MF')).toBeUndefined())
    expect(retrackInWorker).not.toHaveBeenCalled()
    expect(feltRatioAt(projectStore.getState().project.song!.grid, 10)).toBe(1)
  })

  it('Suppr on a selected marker does not delete a selected clip', async () => {
    render(<Timeline />)
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }, { kind: 'tempoMarker', id: 'MF' }])
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => expect(marker('MF')).toBeUndefined())
    const clips = projectStore.getState().project.program.tracks[0].lanes[0].clips
    expect(clips.map((c) => c.id)).toEqual(['C1'])
  })

  it('shows an error and keeps the project when the re-tracking for Suppr fails', async () => {
    render(<Timeline />)
    const before = projectStore.getState().project
    retrackInWorker.mockRejectedValueOnce(new Error("Échec de l'analyse"))
    uiStore.getState().select([{ kind: 'tempoMarker', id: 'MT' }])
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain("Échec de l'analyse"))
    expect(projectStore.getState().project).toBe(before)
    expect(uiStore.getState().retracking).toBe(false)
  })
})

describe('« + Changement de tempo » (final review I2)', () => {
  const field = (): HTMLInputElement => screen.getByLabelText('Tempo (BPM)') as HTMLInputElement
  const markers = () => projectStore.getState().project.song!.grid.tempoMarkers
  const openAt = (beat: number): void => {
    uiStore.getState().setPlayhead(beat)
    render(<Timeline />)
    fireEvent.click(screen.getByRole('button', { name: '+ Changement de tempo' }))
  }

  it('opens the marker dialog prefilled with the felt tempo; validating it unchanged adds nothing', async () => {
    const before = projectStore.getState().project
    openAt(8.3) // in the x0.5 zone of a 120 grid: felt 60
    expect(screen.getByRole('dialog', { name: 'Marqueur de tempo' })).toBeTruthy()
    expect(field().value).toBe('60')
    expect(screen.queryByLabelText('Valeur libre')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(projectStore.getState().project).toBe(before)
    expect(retrackInWorker).not.toHaveBeenCalled()
  })

  it('×0,5 adds a felt marker at the playhead, on a whole beat', async () => {
    openAt(2.3)
    expect(field().value).toBe('120')
    fireEvent.click(screen.getByRole('button', { name: '×0,5' }))
    expect(field().value).toBe('60')
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(markers().some((m) => m.kind === 'feel' && m.ratio === 0.5 && m.atBeat === 2)).toBe(true))
    expect(retrackInWorker).not.toHaveBeenCalled()
    expect(feltRatioAt(projectStore.getState().project.song!.grid, 3)).toBe(0.5)
  })

  it('×1 inside a x0.5 zone resets the felt tempo from the playhead', async () => {
    openAt(8)
    fireEvent.click(screen.getByRole('button', { name: '×1' }))
    expect(field().value).toBe('120')
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(feltRatioAt(projectStore.getState().project.song!.grid, 9)).toBe(1))
    expect(feltRatioAt(projectStore.getState().project.song!.grid, 5)).toBe(0.5)
    expect(retrackInWorker).not.toHaveBeenCalled()
  })

  it('typing 100 re-tracks from the playhead to the next tempo marker, in one undo step', async () => {
    const past = projectStore.getState().past.length
    openAt(0)
    fireEvent.change(field(), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(retrackInWorker.mock.calls[0].slice(1, 4)).toEqual([100, 0, 8])
    const tempo = markers().filter((m) => m.kind === 'tempo')
    expect(tempo[0]).toMatchObject({ atBeat: 0 })
    expect(tempo[0].ratio).toBeCloseTo(100 / 120, 6)
    expect(gridBpm(5)).toBeCloseTo(100, 0)
    expect(projectStore.getState().past).toHaveLength(past + 1)
  })

  it('the tempo lane menu entry opens the same dialog at the clicked beat', () => {
    render(<Timeline />)
    fireEvent.contextMenu(document.querySelector('[data-tempo-lane]')!, { clientX: 24 * 2.3, clientY: 5 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Marqueur de tempo…' }))
    expect(screen.getByRole('dialog', { name: 'Marqueur de tempo' })).toBeTruthy()
    expect(field().value).toBe('120')
    for (const name of ['×0,5', '×1', '×2']) expect(screen.getByRole('button', { name })).toBeTruthy()
  })
})

describe('marker selection after a BPM edit (final review, Task 9)', () => {
  it('the selection follows the replacing marker: Suppr then deletes it without an error', async () => {
    render(<Timeline />)
    const m = markerEl('MT')
    fireEvent.pointerDown(m, { clientX: 400, button: 0, pointerId: 1 })
    fireEvent.pointerUp(m, { clientX: 400, pointerId: 1 })
    fireEvent.doubleClick(markerEl('MT'))
    fireEvent.change(screen.getByLabelText('Tempo (BPM)'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const replacing = projectStore.getState().project.song!.grid.tempoMarkers.find((x) => x.kind === 'tempo')!
    expect(uiStore.getState().selection).toEqual([{ kind: 'tempoMarker', id: replacing.id }])
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() => expect(marker(replacing.id)).toBeUndefined())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(uiStore.getState().selection).toEqual([])
  })

  it('a BPM edit back to the previous tempo removes the marker and clears the selection', async () => {
    render(<Timeline />)
    uiStore.getState().select([{ kind: 'tempoMarker', id: 'MT' }])
    fireEvent.doubleClick(markerEl('MT'))
    fireEvent.change(screen.getByLabelText('Tempo (BPM)'), { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(projectStore.getState().project.song!.grid.tempoMarkers.filter((x) => x.kind === 'tempo')).toEqual([])
    expect(uiStore.getState().selection).toEqual([])
  })
})
