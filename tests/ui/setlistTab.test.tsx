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
  addEventListener(): void {}
  state = 'running'
  currentTime = 0
  destination = {}
  decodeAudioData = async (): Promise<object> => ({ duration: 16 })
  createBufferSource = (): object => ({ connect() {}, start() {}, stop() {}, disconnect() {} })
  createGain = (): object => ({ gain: { value: 1, setTargetAtTime() {} }, connect() {} })
}

const files = new Map<string, Uint8Array>()
let closeRequested = (): void => {}
const api = {
  openShow: vi.fn(), saveShow: vi.fn(), pickAudio: vi.fn(async () => null),
  openDroppedShow: vi.fn(async (f: File) => ({ path: `C:\\${f.name}`, bytes: new Uint8Array() })),
  setDirty: vi.fn(), setExporting: vi.fn(),
  keepCopy: vi.fn(async () => {}), dropCopy: vi.fn(), findCopy: vi.fn(async () => null),
  recentShows: vi.fn(async () => []), takeAskedShow: vi.fn(async () => null), onShowAsked: vi.fn(() => () => {}),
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
    const field = within(rows()[0]).getByLabelText('Durée (secondes)')
    fireEvent.change(field, { target: { value: '7,5' } })
    fireEvent.blur(field)
    expect(setlistStore.getState().songs[0].transition.sec).toBe(7.5)
    expect(within(rows().at(-1)!).queryByLabelText('Durée (secondes)')).toBeNull()
    fireEvent.click(button('Retirer Alpha'))
    expect(titles()).toEqual(['Beta'])
  })

  it('each gap has its light; those who move are named, and told when they cannot be seen', async () => {
    const band = (x: number) => (p: ReturnType<typeof showProject>): void => {
      p.members = [{
        id: 'lea', name: 'Léa', instrument: 'guitare', sings: false, second: null, rotationY: 0,
        position: { x, y: 0, z: -3 }, look: {}
      } as never]
    }
    for (const [name, x] of [['Alpha', -2], ['Beta', 2]] as const) {
      const p = showProject({ title: name })
      band(x)(p)
      files.set(`C:\\${name}.show`, serializeShow(p, { name: 'a.wav', bytes: new Uint8Array([1]) }))
    }
    await withSongs('Alpha', 'Beta')
    const row = rows()[0]
    expect(within(row).getByText('Change de place : Léa (dans le noir)')).toBeTruthy()
    fireEvent.change(within(row).getByLabelText('Après Alpha'), { target: { value: 'tamisee' } })
    expect(setlistStore.getState()).toMatchObject({ dirty: true, songs: [{ transition: { kind: 'tamisee', sec: 4 } }, {}] })
    expect(within(row).getByText('Change de place : Léa')).toBeTruthy()
    act(() => setlistStore.getState().setTransition(setlistStore.getState().songs[0].id, { sec: 1 }))
    expect(within(row).getByText('Change de place : Léa (trop court pour les voir marcher)')).toBeTruthy()
  })

  it('the musicians walk on and off: at the ends, and between two songs when asked', async () => {
    await withSongs('Alpha', 'Beta')
    fireEvent.click(screen.getByLabelText('Les musiciens entrent en scène au début'))
    fireEvent.click(screen.getByLabelText('Les musiciens sortent de scène à la fin'))
    expect(setlistStore.getState()).toMatchObject({ entrance: false, exit: false, dirty: true })
    const row = within(rows()[0])
    const leave = (): HTMLElement =>
      row.getByLabelText('Les musiciens sortent de scène, puis reviennent')
    fireEvent.click(leave())
    expect(setlistStore.getState().songs[0].transition).toEqual({ kind: 'noir', sec: 12, leave: true })
    expect(row.getByText('Dans le noir : on ne les voit pas marcher.')).toBeTruthy()
    fireEvent.change(row.getByLabelText('Après Alpha'), { target: { value: 'public' } })
    expect(row.queryByText(/Dans le noir/)).toBeNull()
    const { id } = setlistStore.getState().songs[0]
    act(() => setlistStore.getState().setTransition(id, { sec: 5 }))
    expect(row.getByText('Trop court pour les voir sortir et revenir.')).toBeTruthy()
    fireEvent.click(leave())
    expect(setlistStore.getState().songs[0].transition).toEqual({ kind: 'public', sec: 5 })
  })

  it('a .show dropped here joins the list; the open project stays', async () => {
    const dropped = ['Alpha.show', 'Beta.show'].map((n) => new File(['x'], n))
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: dropped } })
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Beta']))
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

  it('damaged songs are said unreadable, and passed over; the rest is checked and played', async () => {
    const damaged = (change: (p: ReturnType<typeof showProject>) => void): Uint8Array => {
      const p = showProject({ title: 'X' })
      p.fixtures = [par(1)]
      change(p)
      return serializeShow(p, { name: 'a.wav', bytes: new Uint8Array([1]) })
    }
    const cut = (o: object, k: string): boolean => Reflect.deleteProperty(o, k)
    files.set('C:\\D0.show', damaged((p) => cut(p.song!, 'title')))
    files.set('C:\\D1.show', damaged((p) => cut(p.song!, 'durationSec')))
    files.set('C:\\D2.show', damaged((p) => cut(p.fixtures[0], 'dmx')))
    files.set('C:\\D3.show', damaged((p) => cut(p.fixtures[0], 'name')))
    files.set('C:\\D4.show', damaged((p) => p.fixtures.push(null as never)))
    await withSongs('D0', 'D1', 'D2', 'D3', 'D4', 'Alpha')
    const text = rows().map((r) => r.textContent)
    for (const t of text.slice(0, 5)) expect(t).toContain('endommagé')
    expect(text[5]).toContain('1:00')
    fireEvent.click(button('Lancer'))
    await waitFor(() => expect(uiStore.getState().playing).toBe(true), { timeout: 3000 })
    expect(projectStore.getState().project.song?.title).toBe('Alpha')
  })

  it('does not start while a project file is being saved, opened or imported', async () => {
    await withSongs('Alpha')
    const start = (): boolean => {
      key(' ')
      return uiStore.getState().setlist
    }
    let finish = (_: unknown): void => {}
    const slow = (): Promise<never> => new Promise((r) => (finish = r as never))
    const menu = async (item: string): Promise<void> => {
      fireEvent.click(button('Fichier'))
      fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(`^${item}`) }))
      await act(async () => {})
    }
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    api.saveShow.mockImplementationOnce(slow)
    await menu('Enregistrer sous…')
    expect(start()).toBe(false)
    expect(button('Lancer')).toHaveProperty('disabled', true)
    expect(button('Lancer Alpha')).toHaveProperty('disabled', true)
    await act(async () => finish('C:\\Nouveau.show'))
    expect(projectStore.getState()).toMatchObject({ filePath: 'C:\\Nouveau.show', dirty: false })
    api.openShow.mockImplementationOnce(slow)
    await menu('Ouvrir…')
    expect(start()).toBe(false)
    await act(async () => finish(null))
    api.pickAudio.mockImplementationOnce(slow)
    await menu('Importer un morceau…')
    fireEvent.click(button('Remplacer'))
    await act(async () => {})
    expect(start()).toBe(false)
    await act(async () => finish(null))
    expect(start()).toBe(true)
  })

  it('Ctrl+S on an empty setlist asks for nothing', async () => {
    key('s', { ctrlKey: true })
    await act(async () => {})
    expect(api.saveSetlist).not.toHaveBeenCalled()
  })

  it('at the end of the last song, says that it is over', async () => {
    await withSongs('Alpha')
    fireEvent.click(button('Lancer'))
    await waitFor(() => expect(uiStore.getState().playing).toBe(true), { timeout: 3000 })
    act(() => uiStore.getState().setPlaying(false))
    expect(screen.getByText('Fin du concert')).toBeTruthy()
    expect(screen.queryByText(/Va commencer/)).toBeNull()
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
