// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Project } from '@core/model/types'
import type { RenderProgress, RenderVideoOptions } from '../../src/renderer/src/export/renderVideo'

vi.mock('../../src/renderer/src/three/StageView', () => ({
  StageView: () => <div data-testid="stage-view" />
}))

/** The preview scene (no WebGL in jsdom): records the times it renders. */
const h = vi.hoisted(() => ({
  previewRendered: [] as number[],
  checkResult: null as string | null,
  /** The export in progress: its options, and how to end it. */
  run: null as null | {
    opts: RenderVideoOptions
    resolve(r: 'done' | 'cancelled'): void
    reject(e: unknown): void
  }
}))

vi.mock('../../src/renderer/src/three/ExportStage', async () => {
  const React = await import('react')
  return {
    ExportStage: (props: {
      width: number
      height: number
      onReady: (api: { canvas: HTMLCanvasElement; renderAt(t: number): void }) => void
    }) => {
      React.useEffect(() => {
        props.onReady({
          canvas: document.createElement('canvas'),
          renderAt: (t) => {
            h.previewRendered.push(t)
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
  renderVideo: vi.fn(
    (opts: RenderVideoOptions) =>
      new Promise<'done' | 'cancelled'>((resolve, reject) => {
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
  onCloseRequested: vi.fn(() => () => {}),
  confirmClose: vi.fn(),
  askSaveChanges: vi.fn(),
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
  api.exportChooseFile.mockImplementation(async () => ({ id: 7, fileName: 'Mon morceau.mp4' }))
  vi.mocked(renderVideo).mockClear()
  vi.mocked(checkEncodable).mockClear()
  h.previewRendered = []
  h.checkResult = null
  h.run = null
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

    await act(async () => run.resolve('done'))
    expect(screen.getByText('Vidéo enregistrée : Mon morceau.mp4')).toBeTruthy()
    expect(uiStore.getState().exporting).toBe(false)
    expect(exportButton().disabled).toBe(false)
    expect(tab('Scène').disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Afficher dans le dossier' }))
    expect(api.exportReveal).toHaveBeenCalledWith(7)
  })

  it('« Annuler » aborts the export and shows « Export annulé »', async () => {
    openRenderTab()
    const run = await startExport()
    const panel = screen.getByRole('complementary', { name: 'Réglages de la vidéo' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Annuler' }))
    expect(run.opts.signal.aborted).toBe(true)
    await act(async () => run.resolve('cancelled'))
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
})
