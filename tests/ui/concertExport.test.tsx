// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { setlistStore } from '../../src/renderer/src/store/setlistStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import type { ConcertResult, RenderConcertOptions } from '../../src/renderer/src/export/renderConcert'
import { showBytes, showProject } from '../helpers/shows'

const h = vi.hoisted(() => ({
  run: null as null | { opts: RenderConcertOptions; resolve(r: ConcertResult): void; reject(e: unknown): void }
}))
vi.mock('../../src/renderer/src/three/StageView', () => ({ StageView: () => <div /> }))
vi.mock('../../src/renderer/src/export/encoder', () => ({
  EXPORT_CANCELLED: 'Export annulé', checkEncodable: vi.fn(async () => null), createVideoEncoder: vi.fn()
}))
vi.mock('../../src/renderer/src/export/renderConcert', () => ({
  renderConcert: vi.fn((opts: RenderConcertOptions) =>
    new Promise<ConcertResult>((resolve, reject) => (h.run = { opts, resolve, reject })))
}))
import App from '../../src/renderer/src/App'

const files = new Map<string, Uint8Array>()
let closeRequested = (): void => {}
let abortExport = (): void => {}
const api = {
  setDirty: vi.fn(), setExporting: vi.fn(),
  keepCopy: vi.fn(async () => {}), dropCopy: vi.fn(), findCopy: vi.fn(async () => null),
  recentShows: vi.fn(async () => []), takeAskedShow: vi.fn(async () => null), onShowAsked: vi.fn(() => () => {}),
  writeTimelineClipboard: vi.fn(async () => {}), readTimelineClipboard: vi.fn(async () => null),
  onAbortExport: vi.fn((cb: () => void) => ((abortExport = cb), () => {})),
  onCloseRequested: vi.fn((cb: () => void) => ((closeRequested = cb), () => {})),
  confirmClose: vi.fn(), askSaveChanges: vi.fn(async () => 'ignorer'),
  pickShows: vi.fn(async (): Promise<string[]> => []),
  readSetlistShow: vi.fn(async (p: string) => (files.has(p) ? { status: 'ok', bytes: files.get(p)! } : { status: 'absent' })),
  openSetlist: vi.fn(async () => null), saveSetlist: vi.fn(async () => 'C:\\Olympia.setlist'),
  openDroppedShow: vi.fn(),
  exportChooseFile: vi.fn(async (): Promise<unknown> => ({ id: 4, fileName: 'x.mp4' })),
  exportAbort: vi.fn(async () => {}), exportReveal: vi.fn(async () => {})
}
const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement
const tab = (name: string): HTMLElement =>
  within(screen.getByRole('tablist', { name: 'Espaces de travail' })).getByRole('tab', { name })
const key = (k: string, more: object = {}): boolean => fireEvent.keyDown(document.body, { key: k, ...more })

async function withSongs(...names: string[]): Promise<void> {
  api.pickShows.mockResolvedValueOnce(names.map((n) => `C:\\${n}.show`))
  fireEvent.click(button('Ajouter des morceaux…'))
  await waitFor(() => expect(Object.keys(setlistStore.getState().infos)).toHaveLength(names.length))
}
async function start(): Promise<NonNullable<typeof h.run>> {
  fireEvent.click(button('Exporter le concert…'))
  fireEvent.click(button('Exporter la vidéo…'))
  await waitFor(() => expect(h.run).not.toBeNull())
  return h.run!
}

beforeEach(() => {
  vi.clearAllMocks()
  h.run = null
  files.clear()
  files.set('C:\\Alpha.show', showBytes({ title: 'Alpha', durationSec: 60 }))
  files.set('C:\\Beta.show', showBytes({ title: 'Beta', durationSec: 60 }))
  Object.assign(window, { api })
  setlistStore.getState().reset()
  projectStore.getState().loadFrom(showProject({ title: 'Ouvert' }), { name: 'o.wav', bytes: new Uint8Array([9]) }, 'C:\\Ouvert.show')
  uiStore.setState({ exporting: false, exportSettings: { format: 'horizontal', resolution: 720, fps: 30, camera: 'realisateur', range: 'song' } })
  render(<App />)
  fireEvent.click(tab('Setlist'))
})
afterEach(() => {
  cleanup()
  uiStore.getState().setTab('scene')
})

describe('« Exporter le concert… »', () => {
  it('opens the video settings in place of the stage, with the length of the concert', async () => {
    expect(button('Exporter le concert…').disabled).toBe(true)
    await withSongs('Perdu')
    expect(button('Exporter le concert…').disabled).toBe(true)
    api.pickShows.mockResolvedValueOnce(['C:\\Alpha.show', 'C:\\Beta.show'])
    fireEvent.click(button('Ajouter des morceaux…'))
    await waitFor(() => expect(Object.keys(setlistStore.getState().infos)).toHaveLength(3))
    fireEvent.click(button('Exporter le concert…'))
    // 60 + 4 (the time between two songs) + 60, and the lights go out.
    expect(screen.getByText('Vidéo de 2:05, 1280×720, 30 images/s')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lancer' })).toBeNull()
    for (const l of ['Format', 'Résolution', 'Images par seconde', 'Caméra']) expect(screen.getByLabelText(l)).toBeTruthy()
    key('Escape')
    expect(button('Lancer')).toBeTruthy()
    fireEvent.click(button('Exporter le concert…'))
    fireEvent.click(button('Retour'))
    expect(button('Lancer')).toBeTruthy()
  })

  it('films the list with the settings; the app waits, and says what was passed over', async () => {
    await withSongs('Alpha', 'Perdu', 'Beta')
    const { opts, resolve } = await start()
    expect(api.exportChooseFile).toHaveBeenCalledWith('Concert')
    expect(opts).toMatchObject({ width: 1280, height: 720, fps: 30, camera: 'realisateur', sinkId: 4 })
    expect(opts.songs.map((s) => s.title)).toEqual(['Alpha', 'Perdu', 'Beta'])
    expect(uiStore.getState().exporting).toBe(true)
    for (const b of [tab('Scène'), button('Retour'), button('Monter Beta'), button('Lancer Alpha'), button('Ajouter des morceaux…'), button('Enregistrer')])
      expect(b).toHaveProperty('disabled', true)
    // Neither the keys nor a dropped file.
    key(' ')
    key('Escape')
    key('s', { ctrlKey: true })
    expect(uiStore.getState().setlist).toBe(false)
    expect(opts.signal.aborted).toBe(false)
    expect(api.saveSetlist).not.toHaveBeenCalled()
    act(() => opts.onProgress({ frame: 50, total: 100, elapsedSec: 5, remainingSec: 5 }))
    expect(screen.getByText(/Image 50 \/ 100 — 50 %/)).toBeTruthy()
    await act(async () => resolve({ status: 'done', fileName: 'Olympia.mp4', skipped: ['Perdu : fichier introuvable'] }))
    // Espace does not send the result away.
    key(' ')
    expect(uiStore.getState().setlist).toBe(false)
    expect(screen.getByText('Vidéo enregistrée : Olympia.mp4')).toBeTruthy()
    expect(screen.getByText('Passé : Perdu : fichier introuvable')).toBeTruthy()
    fireEvent.click(button('Afficher dans le dossier'))
    expect(api.exportReveal).toHaveBeenCalledWith(4)
    expect(uiStore.getState().exporting).toBe(false)
  })

  it('takes its name from the setlist; can be cancelled; tells its errors', async () => {
    await withSongs('Alpha')
    fireEvent.click(button('Enregistrer sous…'))
    await waitFor(() => expect(setlistStore.getState().filePath).toBe('C:\\Olympia.setlist'))
    const first = await start()
    expect(api.exportChooseFile).toHaveBeenCalledWith('Olympia')
    fireEvent.click(within(screen.getByRole('region', { name: 'Exporter le concert' })).getByRole('button', { name: 'Annuler' }))
    expect(first.opts.signal.aborted).toBe(true)
    await act(async () => first.resolve({ status: 'cancelled' }))
    expect(screen.getByText('Export annulé')).toBeTruthy()
    h.run = null
    fireEvent.click(button('Exporter la vidéo…'))
    await waitFor(() => expect(h.run).not.toBeNull())
    await act(async () => h.run!.reject(new Error('disque plein')))
    expect(screen.getByText("L'export a échoué : disque plein")).toBeTruthy()
  })

  it('closing the window: the open project is back before it is asked about', async () => {
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    const open = projectStore.getState().project
    await withSongs('Alpha')
    const { opts, resolve } = await start()
    act(() => projectStore.setState({ project: showProject({ title: 'Alpha' }) }))
    act(() => abortExport())
    expect(opts.signal.aborted).toBe(true)
    await act(async () => closeRequested())
    expect(api.askSaveChanges).not.toHaveBeenCalled()
    api.askSaveChanges.mockImplementation(async () => {
      expect(projectStore.getState().project).toBe(open)
      return 'ignorer'
    })
    await act(async () => {
      projectStore.setState({ project: open })
      resolve({ status: 'cancelled' })
    })
    await waitFor(() => expect(api.confirmClose).toHaveBeenCalled())
    expect(api.askSaveChanges).toHaveBeenCalled()
  })
})
