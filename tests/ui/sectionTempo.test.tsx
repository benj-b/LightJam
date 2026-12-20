// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { setSectionTempo, setSectionTempoLikeSong } from '../../src/renderer/src/ui/timeline/sectionTempo'
import { createProjectStore, projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { beatToSeconds, bpmAt, constantGrid } from '@core/time/beatGrid'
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

/** Beats every `period` seconds from 0, stopping before `endSec`. */
function beatsEvery(period: number, endSec: number): number[] {
  const out: number[] = []
  for (let t = 0; t < endSec - 1e-9; t += period) out.push(t)
  return out
}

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
      { id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Couplet', kind: 'couplet', start: 16, end: 48, free: false },
      { id: 'S3', name: 'Libre', kind: 'autre', start: 48, end: 64, free: true }
    ],
    energyPerBeat: [], kicks: [], mode: 'majeur',
    genre: 'autre', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  p.program = {
    tracks: [{
      id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: true,
      lanes: [{
        param: 'intensity',
        clips: [{ id: 'C1', effectId: 'niveau', start: 20, length: 4, params: {} }],
        keyframes: [{ id: 'K1', beat: 6, value: 0.5, curve: 'linear' }]
      }]
    }]
  }
  return p
}

function loadAndSelect(sectionId: string): void {
  projectStore.getState().loadFrom(testProject(), { name: 'a.wav', bytes: new Uint8Array(4) }, null)
  uiStore.getState().select([{ kind: 'section', id: sectionId }])
}

function type(label: string, value: string): void {
  const input = screen.getByLabelText(label) as HTMLInputElement
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

beforeEach(() => {
  retrackInWorker.mockReset()
  retrackInWorker.mockImplementation(async (_a: unknown, bpm: number, _s: number, endSec: number) =>
    beatsEvery(60 / bpm, endSec))
})
afterEach(cleanup)

describe('section tempo row', () => {
  it('shows the song tempo by default, and hides the row for a free section', () => {
    loadAndSelect('S1')
    const { unmount } = render(<Inspector />)
    expect((screen.getByLabelText('Tempo (BPM)') as HTMLInputElement).value).toBe('120')
    unmount()
    loadAndSelect('S3')
    render(<Inspector />)
    expect(screen.queryByLabelText('Tempo (BPM)')).toBeNull()
  })

  it('typing 60 in a 120 section sets a felt tempo and does not re-track', async () => {
    loadAndSelect('S1')
    render(<Inspector />)
    type('Tempo (BPM)', '60')
    await waitFor(() => expect(projectStore.getState().project.song!.grid.tempoMarkers).toHaveLength(2))
    expect(projectStore.getState().project.song!.grid.tempoMarkers[0]).toMatchObject({ kind: 'feel', ratio: 0.5, atBeat: 0 })
    expect(retrackInWorker).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Tempo (BPM)') as HTMLInputElement).value).toBe('60')
    expect(screen.getByText('ressenti')).toBeTruthy()
  })

  it('commits on Enter or blur, not on each keystroke', async () => {
    loadAndSelect('S1')
    render(<Inspector />)
    const input = screen.getByLabelText('Tempo (BPM)') as HTMLInputElement
    fireEvent.change(input, { target: { value: '10' } })
    fireEvent.change(input, { target: { value: '100' } })
    expect(retrackInWorker).not.toHaveBeenCalled()
    fireEvent.blur(input)
    await waitFor(() => expect(retrackInWorker).toHaveBeenCalledTimes(1))
  })

  it('typing 100 re-tracks the section then applies it, shows « Recalage… » meanwhile, one undo restores all', async () => {
    loadAndSelect('S1')
    const before = projectStore.getState().project
    const past = projectStore.getState().past.length
    let release: (v: number[]) => void = () => {}
    retrackInWorker.mockImplementationOnce(() => new Promise<number[]>((r) => { release = r }))
    render(<Inspector />)
    type('Tempo (BPM)', '100')
    await waitFor(() => expect(screen.getByText('Recalage…')).toBeTruthy())
    expect((screen.getByLabelText('Tempo (BPM)') as HTMLInputElement).disabled).toBe(true)
    const [, bpm, startSec, endSec] = retrackInWorker.mock.calls[0]
    expect([bpm, startSec, endSec]).toEqual([100, 0, beatToSeconds(before.song!.grid, 16)])
    await act(async () => { release(beatsEvery(0.6, endSec)) })
    await waitFor(() => expect(screen.queryByText('Recalage…')).toBeNull())
    const song = projectStore.getState().project.song!
    expect(bpmAt(song.grid, 6)).toBeCloseTo(100, 1)
    expect(song.grid.tempoMarkers.some((m) => m.kind === 'tempo')).toBe(true)
    expect(projectStore.getState().past).toHaveLength(past + 1)
    projectStore.getState().undo()
    expect(projectStore.getState().project).toEqual(before)
  })

  it('shows an error and leaves the project untouched when the re-tracking fails', async () => {
    loadAndSelect('S1')
    const before = projectStore.getState().project
    retrackInWorker.mockRejectedValueOnce(new Error("Échec de l'analyse"))
    render(<Inspector />)
    type('Tempo (BPM)', '100')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe("Échec de l'analyse"))
    expect(projectStore.getState().project).toBe(before)
  })

  it('×2 and ÷2 buttons set felt tempos; « Même tempo que le morceau » removes the markers', async () => {
    loadAndSelect('S1')
    render(<Inspector />)
    fireEvent.click(screen.getByRole('button', { name: '÷2' }))
    await waitFor(() => expect(projectStore.getState().project.song!.grid.tempoMarkers).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Même tempo que le morceau' }))
    await waitFor(() => expect(projectStore.getState().project.song!.grid.tempoMarkers).toHaveLength(0))
  })

  it('« Même tempo que le morceau » on a re-tracked section re-tracks at the song tempo', async () => {
    loadAndSelect('S1')
    render(<Inspector />)
    type('Tempo (BPM)', '100')
    await waitFor(() => expect(projectStore.getState().project.song!.grid.tempoMarkers.length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('button', { name: 'Même tempo que le morceau' }))
    await waitFor(() => expect(retrackInWorker).toHaveBeenCalledTimes(2))
    expect(retrackInWorker.mock.calls[1][1]).toBe(120)
    await waitFor(() =>
      expect(projectStore.getState().project.song!.grid.tempoMarkers.filter((m) => m.atBeat < 1)).toEqual([]))
  })
})

describe('setSectionTempo (injected deps)', () => {
  it('clamps to 30..300 before re-tracking', async () => {
    const store = createProjectStore(testProject())
    store.getState().setSong(testProject().song, { name: 'a.wav', bytes: new Uint8Array(4) })
    const retrack = vi.fn(async (_a, bpm: number, _s, endSec: number) => beatsEvery(60 / bpm, endSec))
    await setSectionTempo('S1', 1000, { store, retrack, decode: async () => ({ ...mono }) })
    expect(retrack.mock.calls[0][1]).toBe(300)
  })

  it('« Même tempo » without own tempo marker only clears the felt tempo', async () => {
    const store = createProjectStore(testProject())
    store.getState().setSectionFeel('S1', 2)
    const retrack = vi.fn()
    await setSectionTempoLikeSong('S1', { store, retrack })
    expect(retrack).not.toHaveBeenCalled()
    expect(store.getState().project.song!.grid.tempoMarkers).toEqual([])
  })
  it('« Même tempo » re-tracks a section that inherits a non-base tempo without its own marker', async () => {
    const store = createProjectStore(testProject())
    store.getState().setSong(testProject().song, { name: 'a.wav', bytes: new Uint8Array(4) })
    const retrack = vi.fn(async (_a, bpm: number, _s, endSec: number) => beatsEvery(60 / bpm, endSec))
    const deps = { store, retrack, decode: async () => ({ ...mono }) }
    await setSectionTempo('S1', 100, deps)
    // S2 was not touched but now starts on a 100 BPM... re-track it at 100 too: its marker is omitted.
    await setSectionTempo('S2', 100, deps)
    retrack.mockClear()
    await setSectionTempoLikeSong('S2', deps)
    expect(retrack).toHaveBeenCalledTimes(1)
    expect(retrack.mock.calls[0][1]).toBe(120)
  })
})

describe('tempo lane', () => {
  it('labels each marker with its BPM, and « + Changement de tempo » opens the dialog at the playhead', async () => {
    loadAndSelect('S1')
    projectStore.getState().setSectionFeel('S1', 2)
    uiStore.getState().setPlayhead(8)
    render(<Timeline />)
    const labels = [...document.querySelectorAll('.tl-tempo-marker')].map((m) => m.textContent)
    expect(labels).toEqual(['×2 240 BPM', '×1 120 BPM'])
    const markers = projectStore.getState().project.song!.grid.tempoMarkers
    fireEvent.click(screen.getByRole('button', { name: '+ Changement de tempo' }))
    expect(screen.getByRole('dialog', { name: 'Marqueur de tempo' })).toBeTruthy()
    // Prefilled with the felt tempo at the playhead: validating it unchanged adds nothing.
    expect((screen.getByLabelText('Tempo (BPM)') as HTMLInputElement).value).toBe('240')
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(projectStore.getState().project.song!.grid.tempoMarkers).toBe(markers)
  })
})
