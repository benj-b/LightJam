// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid, secondsToBeat } from '@core/time/beatGrid'
import type { CameraPose, Project, SectionShot } from '@core/model/types'
import type {
  RenderProgress,
  RenderResult,
  RenderVideoOptions
} from '../../src/renderer/src/export/renderVideo'

vi.mock('../../src/renderer/src/three/StageView', () => ({
  StageView: () => <div data-testid="stage-view" />
}))

/** The preview scene (no WebGL in jsdom): records the times it renders. */
const h = vi.hoisted(() => ({
  previewRendered: [] as number[],
  /** Camera of the preview, as last given. */
  camera: null as null | ((t: number) => CameraPose),
  checkResult: null as string | null,
  /** Main's « stop the export » request (window closing), as the panel subscribed it. */
  abortExport: null as null | (() => void),
  /** The export in progress: its options, and how to end it. */
  run: null as null | {
    opts: RenderVideoOptions
    resolve(r: RenderResult): void
    reject(e: unknown): void
  }
}))

vi.mock('../../src/renderer/src/three/ExportStage', async () => {
  const React = await import('react')
  return {
    ExportStage: (props: {
      width: number
      height: number
      camera: (t: number) => CameraPose
      onReady: (api: { canvas: HTMLCanvasElement; renderAt(t: number): void }) => void
    }) => {
      React.useEffect(() => {
        h.camera = props.camera
      })
      React.useEffect(() => {
        props.onReady({
          canvas: document.createElement('canvas'),
          renderAt: (t) => {
            h.previewRendered.push(t)
            // As the real one: the playhead follows the time drawn.
            const song = projectStore.getState().project.song
            if (song) uiStore.getState().setPlayhead(secondsToBeat(song.grid, t))
          }
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return <div data-testid="preview-stage" data-size={`${props.width}x${props.height}`} />
    }
  }
})

vi.mock('../../src/renderer/src/export/encoder', () => ({
  EXPORT_CANCELLED: 'Export annulé',
  checkEncodable: vi.fn(async () => h.checkResult)
}))

vi.mock('../../src/renderer/src/export/renderVideo', () => ({
  defaultDeps: {},
  renderVideo: vi.fn(
    (opts: RenderVideoOptions) =>
      new Promise<RenderResult>((resolve, reject) => {
        h.run = { opts, resolve, reject }
      })
  )
}))

import App from '../../src/renderer/src/App'
import { renderVideo } from '../../src/renderer/src/export/renderVideo'
import { checkEncodable } from '../../src/renderer/src/export/encoder'

const api = {
  openShow: vi.fn(),
  saveShow: vi.fn(),
  pickAudio: vi.fn(),
  setDirty: vi.fn(),
  keepCopy: vi.fn(async () => {}),
  dropCopy: vi.fn(),
  findCopy: vi.fn(async () => null),
  recentShows: vi.fn(async () => []), takeAskedShow: vi.fn(async () => null), onShowAsked: vi.fn(() => () => {}),
  setExporting: vi.fn(),
  writeTimelineClipboard: vi.fn(async () => {}),
  readTimelineClipboard: vi.fn(async () => null),
  onAbortExport: vi.fn((cb: () => void) => {
    h.abortExport = cb
    return () => {
      if (h.abortExport === cb) h.abortExport = null
    }
  }),
  onCloseRequested: vi.fn(() => () => {}),
  confirmClose: vi.fn(),
  askSaveChanges: vi.fn(),
  openDroppedShow: vi.fn(),
  exportChooseFile: vi.fn(
    async () => ({ id: 7, fileName: 'Mon morceau.mp4' }) as { id: number; fileName: string } | null
  ),
  exportAbort: vi.fn(async () => {}),
  exportReveal: vi.fn(async () => {})
}

/** A 60 s song at 120 BPM. */
function songProject(): Project {
  const p = createEmptyProject('Projet test')
  p.song = {
    kind: 'compo',
    title: 'Mon morceau',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 60,
    grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'autre',
    mainColor: { r: 1, g: 1, b: 1 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  } as Project['song']
  return p
}

function tab(name: string): HTMLButtonElement {
  const bar = screen.getByRole('tablist', { name: 'Espaces de travail' })
  return within(bar).getByRole('tab', { name }) as HTMLButtonElement
}

const exportButton = (): HTMLButtonElement =>
  screen.getByRole('button', { name: 'Exporter la vidéo…' }) as HTMLButtonElement

const select = (label: string): HTMLSelectElement =>
  screen.getByLabelText(label) as HTMLSelectElement

/** App with the song loaded, on the Rendu tab. */
function openRenderTab(): void {
  render(<App />)
  act(() => projectStore.getState().loadFrom(songProject(), null, null))
  fireEvent.click(tab('Rendu'))
}

/** Clicks « Exporter la vidéo… » and waits for the export to start. */
async function startExport(): Promise<NonNullable<typeof h.run>> {
  fireEvent.click(exportButton())
  await waitFor(() => expect(h.run).not.toBeNull())
  return h.run!
}

const DONE: RenderResult = { status: 'done', fileName: 'Mon morceau.mp4' }

/** A promise with its resolve function. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const progress = (p: Partial<RenderProgress>): RenderProgress => ({
  frame: 1,
  total: 60,
  elapsedSec: 0,
  remainingSec: 0,
  ...p
})

beforeEach(() => {
  ;(window as unknown as { api: typeof api }).api = api
  Object.values(api).forEach((f) => f.mockClear())
  api.onCloseRequested.mockImplementation(() => () => {})
  api.onAbortExport.mockImplementation((cb: () => void) => {
    h.abortExport = cb
    return () => {
      if (h.abortExport === cb) h.abortExport = null
    }
  })
  api.exportChooseFile.mockImplementation(async () => ({ id: 7, fileName: 'Mon morceau.mp4' }))
  vi.mocked(renderVideo).mockClear()
  vi.mocked(checkEncodable).mockClear()
  vi.mocked(checkEncodable).mockImplementation(async () => h.checkResult)
  h.previewRendered = []
  h.checkResult = null
  h.run = null
  h.abortExport = null
  projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null)
  uiStore.setState({
    activeTab: 'scene',
    selection: [],
    playheadBeat: 0,
    playing: false,
    loop: null,
    exporting: false,
    exportSettings: {
      format: 'horizontal',
      resolution: 1080,
      fps: 30,
      camera: 'realisateur',
      range: 'song'
    }
  })
})
afterEach(() => {
  cleanup()
})

describe('Rendu tab', () => {
  it('the tab is disabled without a song', () => {
    render(<App />)
    expect(tab('Rendu').disabled).toBe(true)
    act(() => projectStore.getState().loadFrom(songProject(), null, null))
    expect(tab('Rendu').disabled).toBe(false)
    fireEvent.click(tab('Rendu'))
    expect(document.querySelector('main[role="tabpanel"]')?.getAttribute('data-tab')).toBe('rendu')
  })

  it('leaves the Rendu tab when the song goes away', () => {
    openRenderTab()
    act(() => projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null))
    expect(uiStore.getState().activeTab).toBe('scene')
  })

  it('leaves the Rendu tab when an undo removes the song', () => {
    render(<App />)
    act(() => projectStore.getState().setSong(songProject().song, null))
    fireEvent.click(tab('Rendu'))
    expect(uiStore.getState().activeTab).toBe('rendu')
    act(() => projectStore.getState().undo())
    expect(projectStore.getState().project.song).toBeNull()
    expect(uiStore.getState().activeTab).toBe('scene')
    expect(tab('Rendu').disabled).toBe(true)
  })

  it('a loop past the song end counts as no loop; one across the end is clipped', () => {
    openRenderTab()
    const loopOption = (): HTMLOptionElement =>
      within(select('Durée')).getByRole('option', {
        name: 'Boucle sélectionnée'
      }) as HTMLOptionElement
    // The song lasts 120 beats (60 s).
    act(() => uiStore.getState().setLoop({ start: 130, end: 140 }))
    fireEvent.change(select('Durée'), { target: { value: 'loop' } })
    expect(loopOption().disabled).toBe(true)
    expect(select('Durée').value).toBe('song')
    expect(screen.getByText('Vidéo de 1:00, 1920×1080, 30 images/s')).toBeTruthy()
    // 116..124 beats is 58..62 s: clipped to 58..60 s.
    act(() => uiStore.getState().setLoop({ start: 116, end: 124 }))
    expect(loopOption().disabled).toBe(false)
    expect(select('Durée').value).toBe('loop')
    expect(screen.getByText('Vidéo de 0:02, 1920×1080, 30 images/s')).toBeTruthy()
  })

  it('« Boucle sélectionnée » is disabled without a loop', () => {
    openRenderTab()
    const loopOption = (): HTMLOptionElement =>
      within(select('Durée')).getByRole('option', {
        name: 'Boucle sélectionnée'
      }) as HTMLOptionElement
    expect(loopOption().disabled).toBe(true)
    act(() => uiStore.getState().setLoop({ start: 8, end: 16 }))
    expect(loopOption().disabled).toBe(false)
    fireEvent.change(select('Durée'), { target: { value: 'loop' } })
    // 8 beats at 120 BPM.
    expect(screen.getByText('Vidéo de 0:04, 1920×1080, 30 images/s')).toBeTruthy()
  })

  it('shows the defaults and the size line, « 1080×1920 » for vertical 1080p', () => {
    openRenderTab()
    expect(select('Format').value).toBe('horizontal')
    expect(select('Résolution').value).toBe('1080')
    expect(select('Images par seconde').value).toBe('30')
    expect(select('Caméra').value).toBe('realisateur')
    expect(select('Durée').value).toBe('song')
    expect(screen.getByText('Vidéo de 1:00, 1920×1080, 30 images/s')).toBeTruthy()
    fireEvent.change(select('Format'), { target: { value: 'vertical' } })
    expect(screen.getByText('Vidéo de 1:00, 1080×1920, 30 images/s')).toBeTruthy()
    fireEvent.change(select('Résolution'), { target: { value: '2160' } })
    fireEvent.change(select('Images par seconde'), { target: { value: '60' } })
    expect(screen.getByText('Vidéo de 1:00, 2160×3840, 60 images/s')).toBeTruthy()
    // Remembered for the session.
    expect(uiStore.getState().exportSettings).toMatchObject({
      format: 'vertical',
      resolution: 2160,
      fps: 60
    })
  })

  it('the preview renders the frame at the playhead, at a small size of the chosen aspect', async () => {
    openRenderTab()
    act(() => uiStore.getState().setPlayhead(8))
    await waitFor(() => expect(h.previewRendered).toContain(4))
    const [w, ht] = screen
      .getByTestId('preview-stage')
      .getAttribute('data-size')!
      .split('x')
      .map(Number)
    expect(w / ht).toBeCloseTo(16 / 9, 1)
    expect(w).toBeLessThan(1920)
  })

  it('the export button is disabled while exporting, and the rest of the app is blocked', async () => {
    openRenderTab()
    const run = await startExport()
    expect(run.opts).toMatchObject({
      width: 1920,
      height: 1080,
      fps: 30,
      start: 0,
      end: 60,
      camera: 'realisateur',
      sinkId: 7
    })
    expect(api.exportChooseFile).toHaveBeenCalledWith('Mon morceau')
    expect(checkEncodable).toHaveBeenCalledWith(1920, 1080, 30)
    expect(exportButton().disabled).toBe(true)
    expect(select('Format').disabled).toBe(true)
    expect(uiStore.getState().exporting).toBe(true)
    expect(tab('Scène').disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Lecture' })).toHaveProperty('disabled', true)
    // Ctrl shortcuts are off.
    act(() => projectStore.getState().setStage({ haze: 0.3 }))
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.3)

    act(() =>
      run.opts.onProgress(progress({ frame: 30, total: 60, elapsedSec: 5, remainingSec: 65 }))
    )
    expect(screen.getByText('Image 30 / 60 — 50 % — écoulé 0:05 — reste environ 1:05')).toBeTruthy()

    await act(async () => run.resolve(DONE))
    expect(screen.getByText('Vidéo enregistrée : Mon morceau.mp4')).toBeTruthy()
    expect(uiStore.getState().exporting).toBe(false)
    expect(exportButton().disabled).toBe(false)
    expect(tab('Scène').disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Afficher dans le dossier' }))
    expect(api.exportReveal).toHaveBeenCalledWith(7)
  })

  it('Ctrl+O, Ctrl+N, Ctrl+S and a dropped file do nothing during an export', async () => {
    openRenderTab()
    act(() => projectStore.getState().setStage({ haze: 0.3 }))
    await startExport()
    const generation = projectStore.getState().loadGeneration
    fireEvent.keyDown(window, { key: 'o', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'S', ctrlKey: true, shiftKey: true })
    const file = new File([new Uint8Array([1, 2, 3])], 'autre.show')
    fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } })
    // Let any started command run.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(api.askSaveChanges).not.toHaveBeenCalled()
    expect(api.openShow).not.toHaveBeenCalled()
    expect(api.saveShow).not.toHaveBeenCalled()
    expect(api.openDroppedShow).not.toHaveBeenCalled()
    expect(projectStore.getState().loadGeneration).toBe(generation)
    expect(uiStore.getState().exporting).toBe(true)
  })

  it('a failed « Afficher dans le dossier » keeps the done state and shows a hint', async () => {
    api.exportReveal.mockImplementationOnce(async () => {
      throw new Error("Error invoking remote method 'export:reveal': Error: introuvable")
    })
    openRenderTab()
    const run = await startExport()
    await act(async () => run.resolve(DONE))
    fireEvent.click(screen.getByRole('button', { name: 'Afficher dans le dossier' }))
    await screen.findByText("Impossible d'ouvrir le dossier.")
    expect(screen.getByText('Vidéo enregistrée : Mon morceau.mp4')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Afficher dans le dossier' })).toBeTruthy()
    expect(screen.queryByText(/L'export a échoué/)).toBeNull()
  })

  it('« Annuler » aborts the export and shows « Export annulé »', async () => {
    openRenderTab()
    const run = await startExport()
    const panel = screen.getByRole('complementary', { name: 'Réglages de la vidéo' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Annuler' }))
    expect(run.opts.signal.aborted).toBe(true)
    await act(async () => run.resolve({ status: 'cancelled' }))
    expect(screen.getByText('Export annulé')).toBeTruthy()
    expect(uiStore.getState().exporting).toBe(false)
  })

  it('a finish rejected with EXPORT_CANCELLED is a cancel, not an error', async () => {
    openRenderTab()
    const run = await startExport()
    await act(async () => run.reject(new Error('Export annulé')))
    expect(screen.getByText('Export annulé')).toBeTruthy()
    expect(screen.queryByText(/L'export a échoué/)).toBeNull()
  })

  it("an error shows « L'export a échoué : … » without the IPC prefix", async () => {
    openRenderTab()
    const run = await startExport()
    await act(async () =>
      run.reject(
        new Error("Error invoking remote method 'export:write': Error: Le disque est plein")
      )
    )
    expect(screen.getByText("L'export a échoué : Le disque est plein")).toBeTruthy()
    expect(uiStore.getState().exporting).toBe(false)
  })

  it('an unencodable size shows its message and opens no file', async () => {
    h.checkResult = 'Cette machine ne sait pas encoder une vidéo de cette taille.'
    openRenderTab()
    fireEvent.click(exportButton())
    await screen.findByText('Cette machine ne sait pas encoder une vidéo de cette taille.')
    expect(api.exportChooseFile).not.toHaveBeenCalled()
    expect(renderVideo).not.toHaveBeenCalled()
    expect(uiStore.getState().exporting).toBe(false)
    expect(tab('Scène').disabled).toBe(false)
  })

  it('cancelling the save dialog does nothing', async () => {
    api.exportChooseFile.mockImplementation(async () => null)
    openRenderTab()
    fireEvent.click(exportButton())
    await waitFor(() => expect(api.exportChooseFile).toHaveBeenCalled())
    await waitFor(() => expect(exportButton().disabled).toBe(false))
    expect(renderVideo).not.toHaveBeenCalled()
    expect(uiStore.getState().exporting).toBe(false)
  })

  it('exports the selected loop with the chosen camera', async () => {
    openRenderTab()
    act(() => uiStore.getState().setLoop({ start: 8, end: 12 }))
    fireEvent.change(select('Durée'), { target: { value: 'loop' } })
    fireEvent.change(select('Caméra'), { target: { value: 'face' } })
    fireEvent.change(select('Résolution'), { target: { value: '720' } })
    const run = await startExport()
    expect(run.opts).toMatchObject({ width: 1280, height: 720, start: 4, end: 6, camera: 'face' })
  })

  it('shows the name main saved the video under, and reveals that file', async () => {
    openRenderTab()
    const run = await startExport()
    await act(async () => run.resolve({ status: 'done', fileName: 'Mon morceau (2).mp4' }))
    expect(screen.getByText('Vidéo enregistrée : Mon morceau (2).mp4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Afficher dans le dossier' }))
    expect(api.exportReveal).toHaveBeenCalledWith(7)
  })

  it('the app is blocked from the click on: while the size is checked and the dialog is open', async () => {
    const check = deferred<string | null>()
    vi.mocked(checkEncodable).mockImplementationOnce(() => check.promise)
    const dialog = deferred<{ id: number; fileName: string } | null>()
    api.exportChooseFile.mockImplementationOnce(() => dialog.promise)
    openRenderTab()
    act(() => projectStore.getState().setStage({ haze: 0.3 }))
    fireEvent.click(exportButton())
    expect(uiStore.getState().exporting).toBe(true)
    expect(tab('Scène').disabled).toBe(true)
    fireEvent.click(tab('Scène'))
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(uiStore.getState().activeTab).toBe('rendu')
    expect(projectStore.getState().project.stage.haze).toBe(0.3)

    await act(async () => check.resolve(null))
    await waitFor(() => expect(api.exportChooseFile).toHaveBeenCalled())
    // The save dialog is open (it is modal in the app, the store still blocks everything).
    expect(uiStore.getState().exporting).toBe(true)
    expect(tab('Scène').disabled).toBe(true)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.3)
    expect(screen.getByRole('button', { name: 'Fichier' })).toHaveProperty('disabled', true)

    await act(async () => dialog.resolve({ id: 7, fileName: 'Mon morceau.mp4' }))
    await waitFor(() => expect(h.run).not.toBeNull())
    // The export runs on screen, with its « Annuler ».
    const panel = screen.getByRole('complementary', { name: 'Réglages de la vidéo' })
    expect(within(panel).getByRole('button', { name: 'Annuler' })).toBeTruthy()
    await act(async () => h.run!.resolve(DONE))
    expect(uiStore.getState().exporting).toBe(false)
  })

  it('a failed save dialog unblocks the app', async () => {
    api.exportChooseFile.mockImplementationOnce(async () => {
      throw new Error("Error invoking remote method 'export:choose-file': Error: Impossible")
    })
    openRenderTab()
    fireEvent.click(exportButton())
    await screen.findByText("L'export a échoué : Impossible")
    expect(uiStore.getState().exporting).toBe(false)
    expect(tab('Scène').disabled).toBe(false)
  })

  it('tells main when an export runs, from the click to its end', async () => {
    openRenderTab()
    await waitFor(() => expect(api.setExporting).toHaveBeenCalledWith(false))
    api.setExporting.mockClear()
    const run = await startExport()
    expect(api.setExporting.mock.calls).toEqual([[true]])
    await act(async () => run.resolve(DONE))
    expect(api.setExporting.mock.calls).toEqual([[true], [false]])
  })

  it("main's request (the window closing) cancels the export", async () => {
    openRenderTab()
    const run = await startExport()
    act(() => h.abortExport!())
    expect(run.opts.signal.aborted).toBe(true)
    // A write rejected because main deleted the file meanwhile is part of the cancel.
    await act(async () =>
      run.reject(new Error("Error invoking remote method 'export:write': Error: inconnu"))
    )
    expect(screen.getByText('Export annulé')).toBeTruthy()
    expect(screen.queryByText(/L'export a échoué/)).toBeNull()
    expect(uiStore.getState().exporting).toBe(false)
  })

  it("main's request while the size is checked cancels before the save dialog", async () => {
    const check = deferred<string | null>()
    vi.mocked(checkEncodable).mockImplementationOnce(() => check.promise)
    openRenderTab()
    fireEvent.click(exportButton())
    act(() => h.abortExport!())
    await act(async () => check.resolve(null))
    expect(screen.getByText('Export annulé')).toBeTruthy()
    expect(api.exportChooseFile).not.toHaveBeenCalled()
    expect(renderVideo).not.toHaveBeenCalled()
    expect(uiStore.getState().exporting).toBe(false)
  })
})

describe('« Mes plans »', () => {
  /** Intro (0 to 16 s), Solo (16 to 32 s) and Fin (32 to 60 s), on the Rendu tab. */
  function openPlans(shots: (SectionShot | undefined)[] = [], lead = 0): void {
    render(<App />)
    const p = songProject()
    p.song!.sections = (['Intro', 'Solo', 'Fin'] as const).map((name, i) => ({
      id: `S${i + 1}`, name, kind: 'autre', start: i * 32, end: i === 2 ? 120 : (i + 1) * 32, free: false, ...(shots[i] ? { shot: shots[i] } : {})
    }))
    // The analysis puts the first beat before 0 s when the song starts with a pickup.
    p.song!.grid.beatTimes = p.song!.grid.beatTimes.map((t) => t - lead)
    act(() => projectStore.getState().loadFrom(p, null, null))
    fireEvent.click(tab('Rendu'))
    if (select('Caméra').value !== 'plans') fireEvent.change(select('Caméra'), { target: { value: 'plans' } })
  }
  const parts = (): HTMLButtonElement[] => within(screen.getByRole('list', { name: 'Plans par partie' })).getAllByRole('button') as HTMLButtonElement[]
  const labels = (): (string | null)[] => parts().map((b) => b.textContent)
  const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement
  const layer = (): HTMLElement => screen.getByLabelText(/^Cadrage/)
  const drag = (dx: number, dy = 0, init: object = {}): void => {
    fireEvent.pointerDown(layer(), { button: 0, pointerId: 1, clientX: 100, clientY: 100, ...init })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 100 + dx / 2, clientY: 100 + dy / 2 })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy })
    fireEvent.pointerUp(layer(), { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy })
  }
  const shot = (i: number): SectionShot | undefined => projectStore.getState().project.song!.sections[i].shot
  const steps = (): number => projectStore.getState().past.length
  const pose = (x: number): CameraPose => ({ position: { x, y: 3, z: 9 }, target: { x: 0, y: 1, z: -3 } })

  it('lists the parts only with that camera; choosing one goes to its start', () => {
    openPlans([undefined, { from: pose(1) }, { from: pose(1), to: pose(2) }])
    expect(labels()).toEqual(['Intro0:00Auto', 'Solo0:16Mon plan, fixe', 'Fin0:32Mon plan, début → fin'])
    expect(screen.queryByLabelText(/^Cadrage/)).toBeNull()
    fireEvent.click(parts()[1])
    expect(uiStore.getState().playheadBeat).toBe(32)
    expect(layer().getAttribute('aria-label')).toBe('Cadrage de Solo, début')
    expect(h.camera!(16)).toEqual(pose(1))
    fireEvent.change(select('Caméra'), { target: { value: 'face' } })
    expect(screen.queryByRole('list', { name: 'Plans par partie' })).toBeNull()
    expect(screen.queryByLabelText(/^Cadrage/)).toBeNull()
  })

  it('a drag frames the part, shown at once and saved in one undo step', () => {
    openPlans()
    fireEvent.click(parts()[1])
    const auto = h.camera!(16)
    const before = steps()
    fireEvent.pointerDown(layer(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 160, clientY: 100 })
    expect(shot(1)).toBeUndefined()
    const during = h.camera!(16)
    expect(during).not.toEqual(auto)
    fireEvent.pointerUp(layer(), { pointerId: 1, clientX: 160, clientY: 100 })
    expect(shot(1)).toEqual({ from: during })
    expect(h.camera!(16)).toEqual(during)
    expect(steps()).toBe(before + 1)
    expect(labels()[1]).toBe('Solo0:16Mon plan, fixe')
    act(() => projectStore.getState().undo())
    expect(labels()[1]).toBe('Solo0:16Auto')
    expect(h.camera!(16)).toEqual(auto)
  })

  it('a click, or a drag that is cancelled, changes nothing', () => {
    openPlans()
    fireEvent.click(parts()[1])
    const before = steps()
    const auto = h.camera!(16)
    drag(1)
    fireEvent.pointerDown(layer(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 190, clientY: 100 })
    fireEvent.pointerCancel(layer(), { pointerId: 1 })
    expect(steps()).toBe(before)
    expect(h.camera!(16)).toEqual(auto)
  })

  it('the right button, or Shift, shifts the image: the target moves too', () => {
    openPlans([undefined, { from: pose(1) }])
    fireEvent.click(parts()[1])
    drag(50, 0, { button: 2 })
    const moved = shot(1)!.from
    expect(moved.target.x).toBeLessThan(0)
    expect(moved.position.x - moved.target.x).toBeCloseTo(1, 6)
    act(() => projectStore.getState().undo())
    drag(50, 0, { shiftKey: true })
    expect(shot(1)!.from.target.x).toBeCloseTo(moved.target.x, 6)
  })

  it('a burst of wheel turns is one undo step, kept when another part is chosen right after', () => {
    openPlans([undefined, { from: pose(1) }])
    fireEvent.click(parts()[1])
    const before = steps()
    for (let i = 0; i < 5; i++) fireEvent.wheel(layer(), { deltaY: -100 })
    expect(shot(1)).toEqual({ from: pose(1) })
    fireEvent.click(parts()[2])
    expect(steps()).toBe(before + 1)
    expect(shot(1)!.from.position.z).toBeLessThan(9)
    expect(shot(2)).toBeUndefined()
  })

  it('framing the end makes the camera move, from the automatic framing when the part had none', () => {
    openPlans()
    fireEvent.click(parts()[1])
    const auto = h.camera!(16)
    fireEvent.click(button('Cadrer la fin'))
    expect(layer().getAttribute('aria-label')).toBe('Cadrage de Solo, fin')
    expect(uiStore.getState().playheadBeat).toBeGreaterThan(63)
    expect(uiStore.getState().playheadBeat).toBeLessThan(64)
    drag(80)
    expect(shot(1)!.from).toEqual(auto)
    expect(shot(1)!.to).toBeDefined()
    expect(labels()[1]).toBe('Solo0:16Mon plan, début → fin')
    fireEvent.click(button('Cadrer le début'))
    drag(-30)
    expect(shot(1)!.from).not.toEqual(auto)
    expect(shot(1)!.to).toBeDefined()
    fireEvent.click(button('Enlever le mouvement'))
    expect('to' in shot(1)!).toBe(false)
  })

  it('back to automatic, and the same shot everywhere', () => {
    openPlans([undefined, { from: pose(1), to: pose(4) }])
    fireEvent.click(parts()[0])
    expect(button('Remettre en auto').disabled).toBe(true)
    expect(button('Même plan partout').disabled).toBe(true)
    fireEvent.click(parts()[1])
    fireEvent.click(button('Même plan partout'))
    expect([shot(0), shot(1), shot(2)]).toEqual(Array(3).fill({ from: pose(1), to: pose(4) }))
    fireEvent.click(button('Remettre en auto'))
    expect([shot(0) !== undefined, shot(1), shot(2) !== undefined]).toEqual([true, undefined, true])
  })

  it('a song whose first beat is before 0 s: the first part can be framed', async () => {
    openPlans([], 1.3)
    h.previewRendered = []
    fireEvent.click(parts()[0])
    await waitFor(() => expect(h.previewRendered).toContain(0))
    expect(layer().getAttribute('aria-label')).toBe('Cadrage de Intro, début')
    expect(labels()[0]).toBe('Intro0:00Auto')
    drag(60)
    expect(shot(0)).toBeDefined()
    expect(h.camera!(0)).toEqual(shot(0)!.from)
  })

  it('a drag right after the wheel goes on from the zoomed framing, in one undo step', () => {
    openPlans([undefined, { from: pose(1) }])
    fireEvent.click(parts()[1])
    const before = steps()
    const distance = (p: CameraPose): number => Math.hypot(p.position.x - p.target.x, p.position.y - p.target.y, p.position.z - p.target.z)
    for (let i = 0; i < 5; i++) fireEvent.wheel(layer(), { deltaY: -100 })
    const zoomed = distance(h.camera!(16))
    expect(zoomed).toBeLessThan(distance(pose(1)) * 0.7)
    drag(60)
    expect(distance(shot(1)!.from)).toBeCloseTo(zoomed, 6)
    expect(steps()).toBe(before + 1)
    // A cancelled drag drops only the drag.
    fireEvent.wheel(layer(), { deltaY: 200 })
    const wider = h.camera!(16)
    fireEvent.pointerDown(layer(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 190, clientY: 100 })
    fireEvent.pointerCancel(layer(), { pointerId: 1 })
    expect(shot(1)!.from).toEqual(wider)
  })

  it('Ctrl+Z during a gesture cancels the gesture, not the edit before it', () => {
    openPlans([undefined, { from: pose(1) }])
    act(() => projectStore.getState().setSectionShots(['S3'], { from: pose(7) }))
    fireEvent.click(parts()[1])
    const before = steps()
    fireEvent.wheel(layer(), { deltaY: -100 })
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(h.camera!(16)).toEqual(pose(1))
    fireEvent.pointerDown(layer(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(layer(), { pointerId: 1, clientX: 190, clientY: 100 })
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    fireEvent.pointerUp(layer(), { pointerId: 1, clientX: 190, clientY: 100 })
    expect(steps()).toBe(before)
    expect([shot(1), shot(2)]).toEqual([{ from: pose(1) }, { from: pose(7) }])
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(shot(2)).toBeUndefined()
  })

  it('a button pressed right after the wheel acts after the zoom', () => {
    vi.useFakeTimers()
    try {
      openPlans([undefined, { from: pose(1) }])
      fireEvent.click(parts()[1])
      fireEvent.wheel(layer(), { deltaY: -100 })
      fireEvent.pointerDown(button('Remettre en auto'))
      fireEvent.click(button('Remettre en auto'))
      act(() => void vi.advanceTimersByTime(2000))
      expect(shot(1)).toBeUndefined()
      act(() => projectStore.getState().undo())
      expect(shot(1)!.from.position.z).toBeLessThan(9)
    } finally {
      vi.useRealTimers()
    }
  })

  it('playing while the end is framed starts from the beginning of the part', () => {
    openPlans([undefined, { from: pose(1), to: pose(4) }])
    fireEvent.click(parts()[1])
    fireEvent.click(button('Cadrer la fin'))
    act(() => uiStore.getState().setPlaying(true))
    expect(uiStore.getState().playheadBeat).toBe(32)
    act(() => uiStore.getState().setPlaying(false))
  })

  it('moving the playhead ends the framing: the preview shows the film', () => {
    openPlans([undefined, { from: pose(1), to: pose(4) }])
    fireEvent.click(parts()[1])
    act(() => uiStore.getState().setPlayhead(48))
    expect(screen.queryByLabelText(/^Cadrage/)).toBeNull()
    expect(h.camera!(24)).not.toEqual(pose(1))
    fireEvent.click(button('Cadrer le début'))
    expect(uiStore.getState().playheadBeat).toBe(32)
    expect(layer()).toBeTruthy()
  })

  it('nothing can be framed during an export, which films the shots', async () => {
    openPlans([undefined, { from: pose(1) }])
    fireEvent.click(parts()[1])
    const run = await startExport()
    expect(run.opts.camera).toBe('plans')
    expect(parts().every((b) => b.disabled)).toBe(true)
    expect(screen.queryByLabelText(/^Cadrage/)).toBeNull()
    await act(async () => run.resolve(DONE))
  })

  it('a project with shots opens on that camera, the next one without any on « Réalisateur »', () => {
    render(<App />)
    const p = songProject()
    p.song!.sections[0].shot = { from: pose(1) }
    act(() => projectStore.getState().loadFrom(p, null, null))
    expect(uiStore.getState().exportSettings.camera).toBe('plans')
    act(() => projectStore.getState().loadFrom(songProject(), null, null))
    expect(uiStore.getState().exportSettings.camera).toBe('realisateur')
    act(() => uiStore.getState().setExportSettings({ camera: 'face' }))
    act(() => projectStore.getState().loadFrom(songProject(), null, null))
    expect(uiStore.getState().exportSettings.camera).toBe('face')
  })
})
