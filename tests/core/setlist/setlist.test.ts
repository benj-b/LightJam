import { describe, expect, it } from 'vitest'
import { newSetlistSong, parseSetlist, serializeSetlist, SetlistFileError, TRANSITION_KINDS } from '@core/setlist/setlist'
import { compareRigs, rigSummary } from '@core/setlist/compat'
import type { Fixture } from '@core/model/types'

const file = (songs: unknown, version: unknown = 1): string =>
  JSON.stringify({ format: 'lightjam-setlist', version, songs })

describe('a .setlist file', () => {
  it('comes back as saved', () => {
    const a = { ...newSetlistSong('C:\\Shows\\A.show'), title: 'Été' }
    a.transition.sec = 8
    const songs = [a, newSetlistSong('C:\\Shows\\B.show'), newSetlistSong('C:\\Shows\\A.show')]
    expect(parseSetlist(serializeSetlist({ songs, entrance: false, exit: true }))).toEqual({
      songs, entrance: false, exit: true
    })
    for (const kind of TRANSITION_KINDS) {
      const lit = [{ ...a, transition: { kind, sec: 9, leave: true } }]
      expect(parseSetlist(serializeSetlist({ songs: lit, entrance: true, exit: true })).songs).toEqual(lit)
    }
    expect(songs[1]).toMatchObject({ title: 'B', transition: { kind: 'noir', sec: 4 } })
  })

  it('one made before the musicians walked on and off: they do', () => {
    expect(parseSetlist(file([]))).toEqual({ songs: [], entrance: true, exit: true })
  })

  it('keeps what can be read of a damaged one', () => {
    const { songs } = parseSetlist(
      file([
        { id: 'x', path: 'A.show', title: 3, transition: { kind: 'laser', sec: 900 } },
        { id: 'x', path: 'B.show', transition: { sec: -1 } },
        { id: 'y', path: '' },
        null,
        { path: 'C.show', title: 'C', transition: { kind: 'noir', sec: 'NaN' } }
      ])
    )
    expect(songs.map((s) => [s.path, s.title, s.transition])).toEqual([
      ['A.show', 'A', { kind: 'noir', sec: 60 }],
      ['B.show', 'B', { kind: 'noir', sec: 1 }],
      ['C.show', 'C', { kind: 'noir', sec: 4 }]
    ])
    expect(new Set(songs.map((s) => s.id)).size).toBe(3)
  })

  it('refuses what is not a setlist, and says when it is a newer one', () => {
    for (const text of ['', '{', 'null', '[]', '{}', file('x'), JSON.stringify({ format: 'autre', songs: [] })])
      expect(() => parseSetlist(text), text).toThrow(SetlistFileError)
    expect(() => parseSetlist(file([], 2))).toThrow(/version plus récente/)
  })
})

describe('comparing rigs', () => {
  const fx = (id: string, over: Partial<Fixture> = {}): Fixture => ({
    id, typeId: 'par-led', name: `PAR ${id}`, role: 'face', position: { x: 0, y: 6, z: 0 },
    aim: { pan: 0, tilt: 0 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '7ch' }, ...over
  })

  it('the same rig, moved or not, has no difference', () => {
    expect(compareRigs([fx('1'), fx('2')], [fx('2', { position: { x: 4, y: 1, z: 0 } }), fx('1')])).toEqual([])
    expect(rigSummary([])).toBe('')
  })

  it('tells missing, added, other type and other address apart', () => {
    const ref = [fx('1'), fx('2'), fx('3'), fx('4'), fx('5')]
    const other = [
      fx('1', { typeId: 'lyre-spot', dmx: { universe: 2, address: 9, modeId: 'x' } }),
      fx('2', { dmx: { universe: 1, address: 30, modeId: '7ch' } }),
      fx('3', { dmx: { universe: 1, address: 1, modeId: '3ch' } }),
      fx('9')
    ]
    const diffs = compareRigs(ref, other)
    expect(diffs.map((d) => [d.kind, d.name])).toEqual([
      ['type', 'PAR 1'], ['dmx', 'PAR 2'], ['dmx', 'PAR 3'],
      ['manquant', 'PAR 4'], ['manquant', 'PAR 5'], ['en-plus', 'PAR 9']
    ])
    expect(rigSummary(diffs)).toBe("2 projecteurs manquants, 1 en plus, 1 d'un autre type, 2 à une autre adresse DMX")
  })

  it('a rig built apart (other ids) is matched by name', () => {
    const a = [fx('1', { name: 'Face' }), fx('2', { name: 'Face' }), fx('3', { name: 'Dos' })]
    const b = [fx('a', { name: 'dos ' }), fx('b', { name: 'Face' }), fx('c', { name: 'Face' })]
    expect(compareRigs(a, b)).toEqual([])
    expect(rigSummary(compareRigs(a, b.slice(0, 2)))).toBe('1 projecteur manquant')
  })
})
