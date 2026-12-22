import path from 'path'
import { describe, expect, it } from 'vitest'
import { createShareGuard, packSetlist, unpackSetlist } from '../../src/main/setlistFiles'

const dir = path.resolve('/concert')
const at = (...p: string[]): string => path.join(dir, ...p)
const text = (...songs: object[]): string => JSON.stringify({ format: 'lightjam-setlist', version: 1, songs })
const paths = (t: string): string[] => JSON.parse(t).songs.map((s: { path: string }) => s.path)

describe('the songs of a setlist file', () => {
  it('are found again when the whole folder has moved', async () => {
    const saved = packSetlist(text({ path: at('shows', 'A.show') }, { path: at('..', 'B.show') }), at('x.setlist'))
    const moved = path.resolve('/ailleurs')
    const here = new Set([path.join(moved, 'shows', 'A.show')])
    const out = await unpackSetlist(saved, path.join(moved, 'x.setlist'), createShareGuard(), async (p) => here.has(p))
    // B did not follow: its old place is kept, to be shown.
    expect(paths(out)).toEqual([path.join(moved, 'shows', 'A.show'), at('..', 'B.show')])
  })

  it('go from a system to the other, accents included', async () => {
    const saved = JSON.parse(packSetlist(text({ path: at('shows', 'été', 'A.show') }), at('x.setlist')))
    expect(saved.songs[0].relative).toBe('shows/été/A.show')
    const here = at('shows', 'été', 'A.show')
    const open = (relative: string, there = here): Promise<string> =>
      unpackSetlist(text({ path: 'Z:\\vieux\\A.show', relative }), at('x.setlist'), createShareGuard(), async (p) => p === there)
    // Written by the first version on Windows; by a Mac, which may take accents apart.
    for (const r of ['shows/été/A.show', 'shows\\été\\A.show', 'shows/été/A.show'.normalize('NFD')])
      expect(paths(await open(r)), r).toEqual([here])
    const apart = here.normalize('NFD')
    expect(paths(await open('shows/été/A.show', apart))).toEqual([apart])
  })

  it('a song still missing keeps the place it was expected at, once saved again', async () => {
    const file = text({ path: 'Z:\\vieux\\A.show', relative: 'shows\\A.show' }, { path: 'Z:\\B.show', relative: 'B.show' })
    const places = new Map<string, string>()
    // B is not beside the setlist, but still at its old place: that is where it is.
    const open = await unpackSetlist(file, at('x.setlist'), createShareGuard(), async (p) => p === 'Z:\\B.show', places)
    expect(paths(open)).toEqual(['Z:\\vieux\\A.show', 'Z:\\B.show'])
    const saved = JSON.parse(packSetlist(open, at('x.setlist'), places))
    expect(saved.songs[0].relative).toBe('shows/A.show')
    expect(saved.songs[1].relative).not.toBe('B.show')
    expect(places.size).toBe(1)
  })

  it('a damaged file is passed on as it is', async () => {
    const read = (t: string): Promise<string> => unpackSetlist(t, at('x.setlist'), createShareGuard(), async () => true)
    for (const bad of ['{', 'null', '{"songs":3}']) expect(await read(bad)).toBe(bad)
    const songs = [null, { path: 4 }]
    expect(JSON.parse(await read(JSON.stringify({ songs })))).toEqual({ songs })
  })
})

describe.runIf(process.platform === 'win32')('network paths', () => {
  it('are only allowed on a share the user picked something from', () => {
    const g = createShareGuard()
    expect(g.allows('C:\\Shows\\A.show')).toBe(true)
    for (const p of ['\\\\nas\\zik\\A.show', '//nas/zik/A.show', '\\\\?\\UNC\\nas\\zik\\A.show']) expect(g.allows(p), p).toBe(false)
    g.grant('\\\\NAS\\zik\\sous\\B.show')
    expect(g.allows('//nas/Zik/A.show')).toBe(true)
    expect(g.allows('\\\\nas\\autre\\A.show')).toBe(false)
  })

  it('are never even looked for when they come from the file', async () => {
    const asked: string[] = []
    const file = text({ path: '\\\\mal\\x\\A.show', relative: '\\\\mal\\x\\A.show' })
    await unpackSetlist(file, 'C:\\x.setlist', createShareGuard(), async (p) => (asked.push(p), true))
    expect(asked).toEqual([])
  })
})
