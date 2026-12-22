// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { setlistStore } from '../../src/renderer/src/store/setlistStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { getSetlistRunner } from '../../src/renderer/src/setlist/setlistRunner'
import { serializeShow } from '@core/project/fileFormat'
import type { Fixture } from '@core/model/types'
import { showBytes, showProject } from '../helpers/shows'

vi.mock('../../src/renderer/src/three/StageView', () => ({ StageView: () => <div /> }))
import App from '../../src/renderer/src/App'

class FakeContext {
  state = 'running'
  currentTime = 0
  destination = {}
  decodeAudioData = async (): Promise<object> => ({ duration: 16 })
  createBufferSource = (): object => ({ connect() {}, start() {}, stop() {}, disconnect() {} })
}

const files = new Map<string, Uint8Array>()
let closeRequested = (): void => {}
const api = {
  openShow: vi.fn(), saveShow: vi.fn(), pickAudio: vi.fn(async () => null),
  openDroppedShow: vi.fn(async (f: File) => ({ path: `C:\\${f.name}`, bytes: new Uint8Array() })),
  setDirty: vi.fn(), setExporting: vi.fn(),
  writeTimelineClipboard: vi.fn(async () => {}), readTimelineClipboard: vi.fn(async () => null),
  onAbortExport: vi.fn(() => () => {}),
  onCloseRequested: vi.fn((cb: () => void) => ((closeRequested = cb), () => {})),
  confirmClose: vi.fn(), askSaveChanges: vi.fn(async (_what?: string) => 'ignorer'),
  pickShows: vi.fn(async (): Promise<string[]> => []),
  readSetlistShow: vi.fn(async (p: string) => (files.has(p) ? { status: 'ok', bytes: files.get(p)! } : { status: 'absent' })),
  openSetlist: vi.fn(async (): Promise<unknown> => null),
  saveSetlist: vi.fn(async () => 'C:\\Concert.setlist')
}
const par = (address: number): Fixture => ({
  id: 'F1', typeId: 'par-led', name: 'PAR 1', role: 'face', position: { x: 0, y: 6, z: 0 }, aim: { pan: 0, tilt: 0 },
  mount: 'pont', dmx: { universe: 1, address, modeId: '7ch' }
})
const show = (title: string, address = 1): Uint8Array => {
  const p = showProject({ title, durationSec: 60 })
  p.fixtures = [par(address)]
  return serializeShow(p, { name: 'a.wav', bytes: new Uint8Array([1]) })
}

const tab = (name: string): HTMLElement =>
  within(screen.getByRole('tablist', { name: 'Espaces de travail' })).getByRole('tab', { name })
const button = (name: string): HTMLElement => screen.getByRole('button', { name })
const rows = (): HTMLElement[] => within(screen.getByRole('list', { name: 'Morceaux de la setlist' })).getAllByRole('listitem')
const titles = (): string[] => setlistStore.getState().songs.map((s) => s.title)
const key = (k: string, more: object = {}): boolean => fireEvent.keyDown(document.body, { key: k, ...more })

async function withSongs(...names: string[]): Promise<void> {
  api.pickShows.mockResolvedValueOnce(names.map((n) => `C:\\${n}.show`))
  fireEvent.click(button('Ajouter des morceaux…'))
  await waitFor(() => expect(Object.keys(setlistStore.getState().infos)).toHaveLength(names.length))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('AudioContext', FakeContext)
  files.clear()
  files.set('C:\\Alpha.show', show('Alpha'))
  files.set('C:\\Beta.show', show('Beta', 30))
  files.set('C:\\Rien.show', showBytes(null))
  Object.assign(window, { api })
  setlistStore.getState().reset()
  projectStore.getState().loadFrom(showProject({ title: 'Ouvert' }), { name: 'o.wav', bytes: new Uint8Array([9]) }, 'C:\\Ouvert.show')
  render(<App />)
  fireEvent.click(tab('Setlist'))
})
afterEach(() => {
  act(() => getSetlistRunner().stop())
  cleanup()
  uiStore.getState().setTab('scene')
  vi.unstubAllGlobals()
})

describe('the Setlist tab', () => {
  it('lists the songs with their length, what differs in the rig and what is wrong with a file', async () => {
    expect(button('Lancer')).toHaveProperty('disabled', true)
    await withSongs('Alpha', 'Beta', 'Rien', 'Perdu')
    const text = rows().map((r) => r.textContent)
    expect(text[0]).toContain('Alpha')
    expect(text[0]).toContain('1:00')
    expect(text[0]).not.toContain('projecteur')
    expect(text[1]).toContain('1 projecteur à une autre adresse DMX')
    expect(text[2]).toContain('Pas de morceau')
    expect(text[3]).toContain('introuvable')
    expect(within(rows()[3]).getByRole('button', { name: 'Retrouver…' })).toBeTruthy()
    // Two songs of 60 s and the 4 s after the first.
    expect(screen.getByText(/2:04/)).toBeTruthy()
    // The tab is not the project's.
    expect(projectStore.getState().project.ui.lastTab).toBe('scene')
    expect(projectStore.getState().dirty).toBe(false)
  })

  it('orders, removes, and sets the time in the dark', async () => {
    await withSongs('Alpha', 'Beta')
    expect(button('Monter Alpha')).toHaveProperty('disabled', true)
    fireEvent.click(button('Monter Beta'))
    expect(titles()).toEqual(['Beta', 'Alpha'])
    const drop = { dataTransfer: { types: [], files: [], setData: () => {}, effectAllowed: '' } }
    fireEvent.dragStart(rows()[1], drop)
    fireEvent.dragOver(rows()[0], drop)
    fireEvent.drop(rows()[0], drop)
    expect(titles()).toEqual(['Alpha', 'Beta'])
    const field = screen.getByLabelText('Noir après Alpha (secondes)')
    fireEvent.change(field, { target: { value: '7,5' } })
    fireEvent.blur(field)
    expect(setlistStore.getState().songs[0].transition.sec).toBe(7.5)
    expect(screen.queryByLabelText('Noir après Beta (secondes)')).toBeNull()
    fireEvent.click(button('Retirer Alpha'))
    expect(titles()).toEqual(['Beta'])
  })

  it('a .show dropped here joins the list; the open project stays', async () => {
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'Alpha.show')] } })
    await waitFor(() => expect(titles()).toEqual(['Alpha']))
    expect(projectStore.getState().filePath).toBe('C:\\Ouvert.show')
  })

  it('Ctrl+S, Ctrl+O and Ctrl+N are for the setlist; Ctrl+Z leaves the project alone', async () => {
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    key('z', { ctrlKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.9)
    expect(button('Annuler')).toHaveProperty('disabled', true)
    await withSongs('Alpha')
    key('s', { ctrlKey: true })
    await waitFor(() => expect(setlistStore.getState().dirty).toBe(false))
    expect([api.saveSetlist.mock.calls.length, api.saveShow.mock.calls.length]).toEqual([1, 0])
    expect(screen.getByText('Concert.setlist')).toBeTruthy()
    key('o', { ctrlKey: true })
    await waitFor(() => expect(api.openSetlist).toHaveBeenCalled())
    expect(api.openShow).not.toHaveBeenCalled()
    key('n', { ctrlKey: true })
    await waitFor(() => expect(titles()).toEqual([]))
    expect(projectStore.getState().filePath).toBe('C:\\Ouvert.show')
  })

  it('plays: the rest of the app is blocked, Espace pauses, Échap gives the project back', async () => {
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    await withSongs('Alpha', 'Beta')
    fireEvent.click(button('Lancer Beta'))
    await waitFor(() => expect(uiStore.getState().playing).toBe(true), { timeout: 3000 })
    expect(projectStore.getState().project.song?.title).toBe('Beta')
    for (const b of [tab('Scène'), button('Fichier'), button('Monter Beta'), button('Ajouter des morceaux…'), button('Enregistrer')])
      expect(b).toHaveProperty('disabled', true)
    expect(rows()[1].getAttribute('aria-current')).toBe('true')
    key(' ')
    expect(uiStore.getState().playing).toBe(false)
    expect(button('Reprendre')).toBeTruthy()
    key(' ')
    expect(uiStore.getState().playing).toBe(true)
    key('Escape')
    expect(projectStore.getState().project.song?.title).toBe('Ouvert')
    expect(projectStore.getState().dirty).toBe(true)
    expect(tab('Scène')).toHaveProperty('disabled', false)
  })

  it('says that the open song is played as last saved', async () => {
    files.set('C:\\Ouvert.show', show('Ouvert'))
    await withSongs('Ouvert')
    expect(screen.queryByText(/version enregistrée/)).toBeNull()
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    expect(screen.getByText(/version enregistrée/)).toBeTruthy()
  })
})

describe('closing the window', () => {
  it('while the setlist plays: the project comes back, then both are asked about', async () => {
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    await withSongs('Alpha')
    expect(api.setDirty).toHaveBeenLastCalledWith(true)
    fireEvent.click(button('Lancer'))
    await waitFor(() => expect(uiStore.getState().playing).toBe(true), { timeout: 3000 })
    act(() => closeRequested())
    await waitFor(() => expect(api.confirmClose).toHaveBeenCalled())
    expect(projectStore.getState().project.song?.title).toBe('Ouvert')
    expect(api.askSaveChanges.mock.calls.map((c) => c[0])).toEqual([undefined, 'setlist'])
  })

  it('an unsaved setlist alone is enough to be asked', async () => {
    expect(api.setDirty).toHaveBeenLastCalledWith(false)
    await withSongs('Alpha')
    expect(api.setDirty).toHaveBeenLastCalledWith(true)
    api.askSaveChanges.mockResolvedValueOnce('annuler')
    act(() => closeRequested())
    await waitFor(() => expect(api.askSaveChanges).toHaveBeenCalledWith('setlist'))
    await act(async () => {})
    expect(api.confirmClose).not.toHaveBeenCalled()
  })
})
