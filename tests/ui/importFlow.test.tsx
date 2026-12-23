// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { Project } from '@core/model/types'
import { serializeShow } from '@core/project/fileFormat'

vi.mock('../../src/renderer/src/three/StageView', () => ({
  StageView: () => <div data-testid="stage-view" />
}))

const analysis: AnalysisResult = {
  durationSec: 16,
  grid: constantGrid(120, 16),
  sections: [{ id: 'N', name: 'Partie 1', kind: 'autre', start: 0, end: 32, free: false }],
  energyPerBeat: Array(32).fill(0.5),
  kicks: [0, 4, 8],
  mode: 'majeur',
  suggestedMood: 'energique',
  bpm: 120,
  // Distinct from bpm: the song's base tempo must come from baseBpm.
  baseBpm: 118,
  tempoMarkers: [],
  usedFallback: false
}

const SOUND = {
  durationSec: 100,
  peaks: { bucketsPerSec: 1, min: new Float32Array(100), max: new Float32Array(100) }
}

const importSong = vi.hoisted(() => vi.fn())
vi.mock('../../src/renderer/src/audio/importSong', async (orig) => ({
  ...(await orig<typeof import('../../src/renderer/src/audio/importSong')>()),
  importSong
}))

const analyzeInWorker = vi.hoisted(() => vi.fn())
vi.mock('../../src/renderer/src/audio/analyzeInWorker', () => ({
  analyzeInWorker,
  retrackInWorker: vi.fn()
}))
vi.mock('../../src/renderer/src/audio/decode', async (orig) => ({
  ...(await orig<typeof import('../../src/renderer/src/audio/decode')>()),
  decodedMono: vi.fn(async () => ({ samples: new Float32Array(1), sampleRate: 44100 }))
}))

import App from '../../src/renderer/src/App'
import { decodedMono } from '../../src/renderer/src/audio/decode'

const api = {
  openShow: vi.fn(),
  openDroppedShow: vi.fn(),
  saveShow: vi.fn(),
  pickAudio: vi.fn(),
  setDirty: vi.fn(),
  keepCopy: vi.fn(async () => {}),
  dropCopy: vi.fn(),
  findCopy: vi.fn(async () => null),
  recentShows: vi.fn(async () => []), takeAskedShow: vi.fn(async () => null), onShowAsked: vi.fn(() => () => {}),
  takeCopy: vi.fn(),
  forgetCopy: vi.fn(async () => {}),
  setExporting: vi.fn(),
  writeTimelineClipboard: vi.fn(async () => {}),
  readTimelineClipboard: vi.fn(async () => null),
  onAbortExport: vi.fn(() => () => {}),
  onCloseRequested: vi.fn(() => () => {}),
  confirmClose: vi.fn(),
  askSaveChanges: vi.fn()
}

const OLD_AUDIO = { name: 'old.wav', bytes: new Uint8Array([1]) }
const NEW_AUDIO = { name: 'new.wav', bytes: new Uint8Array([2]) }

/** A rig (one fixture in one group) with a song and its program. */
function songProject(): Project {
  const p = createEmptyProject('Concert')
  p.fixtures = [
    {
      id: 'F1',
      typeId: 'par-led',
      name: 'PAR 1',
      role: 'face',
      position: { x: 0, y: 6, z: 0.5 },
      aim: { pan: 0, tilt: -35 },
      mount: 'pont',
      dmx: { universe: 1, address: 1, modeId: '7ch' }
    }
  ]
  p.groups = [{ id: 'G1', name: 'Face', fixtureIds: ['F1'] }]
  p.song = {
    kind: 'compo',
    title: 'Ancien',
    artist: null,
    mood: 'sombre',
    audioFileName: 'old.wav',
    durationSec: 16,
    grid: constantGrid(120, 16),
    sections: [{ id: 'S1', name: 'Intro', start: 0, end: 32, free: false }],
    energyPerBeat: [],
    kicks: [],
    mode: 'mineur'
  }
  p.program = {
    tracks: [
      {
        id: 'T1',
        target: { kind: 'group', id: 'G1' },
        expanded: false,
        lanes: [
          {
            param: 'intensity',
            clips: [{ id: 'C1', effectId: 'niveau', start: 0, length: 4, params: {} }],
            keyframes: []
          }
        ]
      }
    ]
  }
  return p
}

async function menu(item: RegExp): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Fichier' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name: item }))
  })
}

async function click(name: string | RegExp, within_: HTMLElement = document.body): Promise<void> {
  await act(async () => {
    fireEvent.click(within(within_).getByRole('button', { name }))
  })
}

function dialog(name: string): HTMLElement {
  return screen.getByRole('dialog', { name })
}

beforeEach(() => {
  ;(window as unknown as { api: typeof api }).api = api
  Object.values(api).forEach((f) => f.mockReset())
  api.onCloseRequested.mockImplementation(() => () => {})
  importSong.mockReset()
  analyzeInWorker.mockReset()
  importSong.mockImplementation(async (file: { name: string; bytes: Uint8Array }) => ({
    analysis,
    audio: file,
    sound: SOUND
  }))
  projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null)
  uiStore.setState({ activeTab: 'scene', selection: [], loop: null, audioStatus: 'none' })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('importing over an existing song (final review C1)', () => {
  it('« Importer un morceau… » asks first; « Annuler » keeps everything', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show'))
    const before = projectStore.getState().project
    await menu(/Importer un morceau/)
    const ask = dialog('Remplacer le morceau actuel ?')
    await click('Annuler', ask)
    expect(api.pickAudio).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    const st = projectStore.getState()
    expect(st.project).toBe(before)
    expect(st.audio).toBe(OLD_AUDIO)
    expect(st.filePath).toBe('C:/shows/a.show')
  })

  it('confirming gives a fresh project with the same rig, no file path and one undo step', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show'))
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
    await click('Remplacer', dialog('Remplacer le morceau actuel ?'))
    expect(api.pickAudio).toHaveBeenCalledTimes(1)
    // Nothing is replaced before the questions are answered.
    expect(projectStore.getState().filePath).toBe('C:/shows/a.show')
    await click("Générer l'éclairage", dialog('Le morceau'))

    const st = projectStore.getState()
    expect(st.project.song!.title).toBe('new')
    expect(st.audio).toEqual(NEW_AUDIO)
    expect(st.filePath).toBeNull()
    expect(st.project.fixtures.map((f) => f.id)).toEqual(['F1'])
    expect(st.project.groups.map((g) => g.id)).toEqual(['G1'])
    expect(st.project.program.tracks.flatMap((t) => t.lanes).flatMap((l) => l.clips).map((c) => c.id)).not.toContain('C1')
    expect(st.past).toHaveLength(1)
    expect(api.askSaveChanges).not.toHaveBeenCalled()

    // Undo goes back to the rig alone, never to the old song with the new audio.
    act(() => projectStore.getState().undo())
    expect(projectStore.getState().project.song).toBeNull()
    expect(projectStore.getState().audio).toBeNull()
    expect(projectStore.getState().project.fixtures.map((f) => f.id)).toEqual(['F1'])
  })

  it('a dirty project shows the unsaved prompt only, never both prompts', async () => {
    render(<App />)
    act(() => {
      projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show')
      projectStore.getState().setStage({ haze: 0.9 })
    })
    api.askSaveChanges.mockResolvedValue('annuler')
    await menu(/Importer un morceau/)
    expect(api.askSaveChanges).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.pickAudio).not.toHaveBeenCalled()

    api.askSaveChanges.mockResolvedValue('ignorer')
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
    expect(api.askSaveChanges).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog', { name: 'Remplacer le morceau actuel ?' })).toBeNull()
    expect(api.pickAudio).toHaveBeenCalledTimes(1)
    await click("Générer l'éclairage", dialog('Le morceau'))
    expect(projectStore.getState().filePath).toBeNull()
    expect(projectStore.getState().project.stage.haze).toBe(0.9)
  })

  it('« Annuler » in the song questions leaves the project untouched', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show'))
    const before = projectStore.getState().project
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
    await click('Remplacer', dialog('Remplacer le morceau actuel ?'))
    await click('Annuler', dialog('Le morceau'))
    expect(screen.queryByRole('dialog')).toBeNull()
    const st = projectStore.getState()
    expect(st.project).toBe(before)
    expect(st.audio).toBe(OLD_AUDIO)
    expect(st.filePath).toBe('C:/shows/a.show')
    expect(st.dirty).toBe(false)
  })

  it('the StepRail « Morceau » step goes through the same single prompt', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show'))
    await click(/Morceau/, document.querySelector('nav[aria-label="Étapes"]') as HTMLElement)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await click('Annuler', dialog('Remplacer le morceau actuel ?'))
    expect(api.pickAudio).not.toHaveBeenCalled()
  })

  it('a dropped WAV over a song asks first too', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(songProject(), OLD_AUDIO, 'C:/shows/a.show'))
    const file = new File([new Uint8Array([3])], 'drop.wav')
    await act(async () => {
      fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } })
    })
    await click('Annuler', dialog('Remplacer le morceau actuel ?'))
    expect(importSong).not.toHaveBeenCalled()
    expect(projectStore.getState().project.song!.title).toBe('Ancien')
  })
})

describe('importing into a project without a song (final review I7)', () => {
  it('asks nothing, and song + kit + program are one undo step', async () => {
    render(<App />)
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
    expect(screen.queryByRole('dialog', { name: 'Remplacer le morceau actuel ?' })).toBeNull()
    await click("Générer l'éclairage", dialog('Le morceau'))
    // Nothing is committed until the kit is chosen.
    expect(projectStore.getState().project.song).toBeNull()
    await click('Utiliser ce kit', dialog("Kit d'éclairage"))
    const st = projectStore.getState()
    expect(st.project.song!.title).toBe('new')
    expect(st.project.song!.baseBpm).toBe(118)
    expect(st.project.fixtures.length).toBeGreaterThan(0)
    expect(st.project.program.tracks.length).toBeGreaterThan(0)
    expect(st.past).toHaveLength(1)
    act(() => projectStore.getState().undo())
    expect(projectStore.getState().project.song).toBeNull()
    expect(projectStore.getState().project.fixtures).toHaveLength(0)
    expect(projectStore.getState().audio).toBeNull()
  })
})

describe('the tempo chosen at import', () => {
  const start = async (): Promise<void> => {
    render(<App />)
    act(() => projectStore.getState().loadFrom({ ...songProject(), song: null }, null, null))
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
  }
  const pick = (name: string | RegExp): void =>
    void fireEvent.click(within(dialog('Le morceau')).getByRole('radio', { name }))
  const at = (bpm: number): AnalysisResult => ({ ...analysis, bpm, baseBpm: bpm })

  it('one already analysed is used at once', async () => {
    importSong.mockResolvedValue({ analysis: at(93), found: at(186), audio: NEW_AUDIO, sound: SOUND })
    await start()
    pick('186 BPM')
    await click("Générer l'éclairage", dialog('Le morceau'))
    expect(projectStore.getState().project.song!.baseBpm).toBe(186)
    expect(analyzeInWorker).not.toHaveBeenCalled()
  })

  it('another one has the song analysed again at it', async () => {
    analyzeInWorker.mockImplementation(async (_a, o: { forcedBpm: number }) => at(o.forcedBpm))
    await start()
    pick('60 BPM')
    await click("Générer l'éclairage", dialog('Le morceau'))
    expect(projectStore.getState().project.song!.baseBpm).toBe(60)
  })

  it('« Annuler » meanwhile leaves the project untouched', async () => {
    let done = (): void => {}
    analyzeInWorker.mockImplementation(() => new Promise((ok) => (done = () => ok(at(60)))))
    await start()
    pick('60 BPM')
    await click("Générer l'éclairage", dialog('Le morceau'))
    await click('Annuler', dialog('Le morceau'))
    await act(async () => done())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(projectStore.getState().project.song).toBeNull()
  })
})

describe('the blanks cut at import', () => {
  const trim = { start: 2, end: 90 }
  const start = async (): Promise<void> => {
    importSong.mockResolvedValue({ analysis, audio: { ...NEW_AUDIO, trim }, sound: SOUND })
    render(<App />)
    act(() => projectStore.getState().loadFrom({ ...songProject(), song: null }, null, null))
    api.pickAudio.mockResolvedValue(NEW_AUDIO)
    await menu(/Importer un morceau/)
  }

  it('those found are kept as they were analysed', async () => {
    await start()
    await click("Générer l'éclairage", dialog('Le morceau'))
    expect(analyzeInWorker).not.toHaveBeenCalled()
    expect(projectStore.getState().audio).toEqual({ ...NEW_AUDIO, trim })
  })

  it('others have the song analysed again, at the tempo chosen', async () => {
    analyzeInWorker.mockResolvedValue({ ...analysis, durationSec: 42 })
    await start()
    await click('Garder tout le morceau', dialog('Le morceau'))
    await click("Générer l'éclairage", dialog('Le morceau'))
    expect(vi.mocked(decodedMono).mock.lastCall![0]).toEqual(NEW_AUDIO)
    expect(analyzeInWorker.mock.lastCall![1]).toEqual({ forcedBpm: 120 })
    expect(projectStore.getState().audio).toEqual(NEW_AUDIO)
    expect(projectStore.getState().project.song!.durationSec).toBe(42)
  })
})

describe('import errors (final review M3)', () => {
  it('a failing file picker shows an error instead of failing silently', async () => {
    render(<App />)
    api.pickAudio.mockRejectedValue(new Error('EBUSY'))
    await menu(/Importer un morceau/)
    expect(screen.getByRole('alert').textContent).toBe('Impossible de lire le fichier audio')
    expect(projectStore.getState().project.song).toBeNull()
  })
})

describe('dropping a .show file (final review M7)', () => {
  function drop(file: File): Promise<void> {
    return act(async () => {
      fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } })
    })
  }

  it('opens it through the unsaved prompt, with its path', async () => {
    render(<App />)
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    const file = new File([new Uint8Array([0])], 'concert.show')
    api.askSaveChanges.mockResolvedValue('annuler')
    await drop(file)
    expect(api.askSaveChanges).toHaveBeenCalledTimes(1)
    expect(api.openDroppedShow).not.toHaveBeenCalled()

    api.askSaveChanges.mockResolvedValue('ignorer')
    api.openDroppedShow.mockResolvedValue({
      path: 'C:/shows/concert.show',
      bytes: serializeShow(songProject(), OLD_AUDIO)
    })
    await drop(file)
    expect(api.openDroppedShow).toHaveBeenCalledWith(file)
    const st = projectStore.getState()
    expect(st.project.song!.title).toBe('Ancien')
    expect(st.filePath).toBe('C:/shows/concert.show')
    expect(screen.queryByText('Format audio non pris en charge ou fichier abîmé')).toBeNull()
  })

  it('shows the file error for an invalid .show', async () => {
    render(<App />)
    api.openDroppedShow.mockResolvedValue({ path: 'C:/x.show', bytes: new Uint8Array([1, 2]) })
    await drop(new File([new Uint8Array([0])], 'x.show'))
    expect(screen.getByRole('alert').textContent).toBe(
      "Ce fichier est endommagé ou n'est pas un projet LightJam."
    )
  })

  it('other files are still refused', async () => {
    render(<App />)
    await drop(new File([new Uint8Array([0])], 'notes.txt'))
    expect(screen.getByRole('alert').textContent).toBe('Format audio non pris en charge ou fichier abîmé')
  })
})

describe('saving without a song (final review I2)', () => {
  it('« Enregistrer » is available and saves a project without a song', async () => {
    render(<App />)
    api.saveShow.mockResolvedValue('C:/shows/scene.show')
    await menu(/^Enregistrer$/)
    expect(api.saveShow).toHaveBeenCalledWith(expect.any(Uint8Array), null, 'Sans titre')
    expect(projectStore.getState().filePath).toBe('C:/shows/scene.show')
  })
})
