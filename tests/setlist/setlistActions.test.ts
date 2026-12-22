// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setlistStore } from '../../src/renderer/src/store/setlistStore'
import { addSongs, checkSongs, confirmDiscardSetlist, locateSong, newSetlist, openSetlist, saveSetlist } from '../../src/renderer/src/setlist/setlistActions'
import { showBytes } from '../helpers/shows'

const files = new Map<string, Uint8Array>()
const api = {
  readSetlistShow: vi.fn(async (p: string) => (files.has(p) ? { status: 'ok', bytes: files.get(p)! } : { status: 'absent' })),
  pickShows: vi.fn(async (): Promise<string[]> => []),
  openSetlist: vi.fn(async (): Promise<{ path: string; text: string } | null> => null),
  saveSetlist: vi.fn(async (_t: string, p: string | null): Promise<string | null> => p ?? 'C:\\new.setlist'),
  askSaveChanges: vi.fn(async () => 'annuler')
}
const st = (): ReturnType<typeof setlistStore.getState> => setlistStore.getState()
const statuses = (): string[] => st().songs.map((s) => st().infos[s.id]?.status ?? '?')

beforeEach(() => {
  vi.clearAllMocks()
  files.clear()
  Object.assign(window, { api })
  st().reset()
})

describe('the songs of the setlist', () => {
  it('adding reads each song: title, duration, or what is wrong', async () => {
    files.set('C:\\s\\A.show', showBytes({ title: 'Alpha', durationSec: 16 }))
    files.set('C:\\s\\B.show', new Uint8Array([1, 2]))
    files.set('C:\\s\\C.show', showBytes(null))
    await addSongs(['C:\\s\\A.show', 'C:\\s\\B.show', 'C:\\s\\C.show', 'C:\\s\\D.show'])
    expect(statuses()).toEqual(['ok', 'illisible', 'sans-morceau', 'absent'])
    expect(st().songs[0].title).toBe('Alpha')
    expect(st().infos[st().songs[0].id]).toMatchObject({ durationSec: 16 })
    expect(st().dirty).toBe(true)
  })

  it('order, removal and transitions; reading a file is not an edit', async () => {
    st().load({ songs: [] }, 'C:\\x.setlist')
    expect(st().dirty).toBe(false)
    st().add(['a.show', 'b.show', 'c.show'])
    const [a, b, c] = st().songs.map((s) => s.id)
    st().move(c, 0)
    expect(st().songs.map((s) => s.id)).toEqual([c, a, b])
    st().move(c, 9)
    expect(st().songs.map((s) => s.id)).toEqual([a, b, c])
    st().remove(b)
    st().setTransition(a, { sec: 90 })
    expect(st().songs.map((s) => s.transition.sec)).toEqual([60, 4])
    await saveSetlist()
    await checkSongs()
    expect(st().dirty).toBe(false)
  })

  it('locating a song also finds the other missing ones beside it', async () => {
    st().add(['C:\\old\\A.show', 'C:\\old\\B.show', 'C:\\old\\Z.show'])
    await checkSongs()
    expect(statuses()).toEqual(['absent', 'absent', 'absent'])
    files.set('D:\\new\\A (2).show', showBytes({ title: 'A' }))
    files.set('D:\\new\\B.show', showBytes({ title: 'B' }))
    api.pickShows.mockResolvedValueOnce(['D:\\new\\A (2).show'])
    await locateSong(st().songs[0].id)
    expect(st().songs.map((s) => s.path)).toEqual(['D:\\new\\A (2).show', 'D:\\new\\B.show', 'C:\\old\\Z.show'])
    expect(statuses()).toEqual(['ok', 'ok', 'absent'])
  })
})

describe('the setlist file', () => {
  it('saves under its name, and asks for one the first time', async () => {
    st().add(['a.show'])
    expect(await saveSetlist()).toBe(true)
    expect(api.saveSetlist).toHaveBeenLastCalledWith(expect.any(String), null)
    expect(st()).toMatchObject({ filePath: 'C:\\new.setlist', dirty: false })
    st().add(['b.show'])
    await saveSetlist()
    expect(api.saveSetlist).toHaveBeenLastCalledWith(expect.any(String), 'C:\\new.setlist')
    await saveSetlist(true)
    expect(api.saveSetlist).toHaveBeenLastCalledWith(expect.any(String), null)
    api.saveSetlist.mockResolvedValueOnce(null)
    st().add(['c.show'])
    expect(await saveSetlist()).toBe(false)
    api.saveSetlist.mockRejectedValueOnce(new Error('disk'))
    const report = vi.fn()
    expect(await saveSetlist(false, report)).toBe(false)
    expect(report).toHaveBeenCalledWith("Échec de l'enregistrement de la setlist")
    expect(st().dirty).toBe(true)
  })

  it('a title read while saving is not an edit', async () => {
    st().add(['a.show'])
    const { id, path } = st().songs[0]
    api.saveSetlist.mockImplementationOnce(async () => {
      st().setInfo(id, path, { status: 'absent' }, 'Alpha')
      return 'C:\\x.setlist'
    })
    await saveSetlist()
    expect(st().songs[0].title).toBe('Alpha')
    expect(st().dirty).toBe(false)
  })

  it('an edit made while saving stays to be saved', async () => {
    st().add(['a.show'])
    api.saveSetlist.mockImplementationOnce(async () => {
      st().add(['b.show'])
      return 'C:\\x.setlist'
    })
    await saveSetlist()
    expect(st().dirty).toBe(true)
  })

  it('opening or starting another one asks about unsaved changes first', async () => {
    st().add(['a.show'])
    await newSetlist()
    await openSetlist()
    expect(st().songs).toHaveLength(1)
    expect(api.askSaveChanges).toHaveBeenCalledWith('setlist')
    expect(api.openSetlist).not.toHaveBeenCalled()
    api.askSaveChanges.mockResolvedValue('ignorer')
    api.openSetlist.mockResolvedValueOnce({ path: 'C:\\y.setlist', text: 'abîmé' })
    const report = vi.fn()
    await openSetlist(report)
    expect(report).toHaveBeenCalledWith(expect.stringContaining('setlist'))
    expect(st().songs).toHaveLength(1)
    await newSetlist()
    expect(st()).toMatchObject({ songs: [], filePath: null, dirty: false })
    expect(await confirmDiscardSetlist()).toBe(true)
    api.askSaveChanges.mockResolvedValue('annuler')
  })
})
