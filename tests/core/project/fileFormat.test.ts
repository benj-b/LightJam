import { describe, it, expect } from 'vitest'
import { lookFromId } from '@core/model/memberLook'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { createEmptyProject } from '@core/model/defaults'
import type { Project } from '@core/model/types'
import {
  CURRENT_SCHEMA_VERSION,
  ShowFileError,
  serializeShow,
  parseShow,
  migrate
} from '@core/project/fileFormat'
import { newSongProjectFromRig } from '@core/project/reuseRig'

function sampleProject(): Project {
  const p = createEmptyProject('Démo')
  p.members = [{ id: 'm1', name: 'Chanteuse', sings: false, second: null, look: lookFromId('m1') } as never]
  p.fixtures = [{ id: 'f1', name: 'Par 1' } as never]
  p.groups = [{ id: 'g1', name: 'Face', fixtureIds: ['f1'] } as never]
  return p
}

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(ShowFileError)
    expect((e as ShowFileError).code).toBe(code)
    return
  }
  throw new Error('expected ShowFileError')
}

describe('fileFormat', () => {
  it('round-trips project and audio bytes', () => {
    const p = sampleProject()
    const audio = { name: 'demo.wav', bytes: new Uint8Array([1, 2, 3, 250, 0, 7]) }
    const out = parseShow(serializeShow(p, audio))
    expect(out.project).toEqual(p)
    expect(Array.from(out.audio!.bytes)).toEqual(Array.from(audio.bytes))
    expect(out.audio!.name).toBe('demo.wav')
  })

  it('round-trips without audio', () => {
    const p = sampleProject()
    const out = parseShow(serializeShow(p, null))
    expect(out.project).toEqual(p)
    expect(out.audio).toBeNull()
  })

  it('keeps accented audio names', () => {
    const name = 'Démo – répét.wav'
    const out = parseShow(serializeShow(sampleProject(), { name, bytes: new Uint8Array([9]) }))
    expect(out.audio!.name).toBe(name)
  })

  it('rejects random bytes as corrompu', () => {
    const junk = new Uint8Array(200).map((_, i) => (i * 37 + 11) % 256)
    expectCode(() => parseShow(junk), 'corrompu')
  })

  it('rejects a half-truncated zip as corrompu', () => {
    const bytes = serializeShow(sampleProject(), { name: 'a.wav', bytes: new Uint8Array(500).fill(5) })
    expectCode(() => parseShow(bytes.slice(0, Math.floor(bytes.length / 2))), 'corrompu')
  })

  it('rejects a missing project.json or invalid JSON as corrompu', () => {
    expectCode(() => parseShow(zipSync({ 'x.txt': strToU8('hi') })), 'corrompu')
    expectCode(() => parseShow(zipSync({ 'project.json': strToU8('{nope') })), 'corrompu')
    expectCode(() => parseShow(zipSync({ 'project.json': strToU8('{"a":1}') })), 'corrompu')
  })

  it('rejects schemaVersion 5 as version-future', () => {
    const raw = { ...sampleProject(), schemaVersion: 5 }
    expectCode(() => parseShow(zipSync({ 'project.json': strToU8(JSON.stringify(raw)) })), 'version-future')
  })

  it('rejects a non-numeric schemaVersion as corrompu', () => {
    const raw = { ...sampleProject(), schemaVersion: 'x' }
    expectCode(() => migrate(raw), 'corrompu')
  })

  it('treats a missing schemaVersion as 1', () => {
    const { schemaVersion: _omit, ...raw } = sampleProject()
    expect(migrate(raw).schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
  })

  it('rejects a song without audio as audio-manquant', () => {
    const p = sampleProject()
    p.song = { name: 'x' } as never
    expectCode(() => parseShow(serializeShow(p, null)), 'audio-manquant')
  })

  it('uses the French messages', () => {
    expectCode(() => parseShow(new Uint8Array([1, 2, 3])), 'corrompu')
    try {
      parseShow(new Uint8Array([1, 2, 3]))
    } catch (e) {
      expect((e as Error).message).toBe("Ce fichier est endommagé ou n'est pas un projet LightJam.")
    }
  })
})

describe('newSongProjectFromRig', () => {
  it('keeps the rig, drops song and program, and renews the project id', () => {
    const src = sampleProject()
    src.ui.quality = 'haute'
    src.ui.lastTab = 'musique' as never
    src.song = { name: 's' } as never
    src.program = { tracks: [{ id: 't' } as never] }
    const next = newSongProjectFromRig(src, 'Nouveau')
    expect(next.name).toBe('Nouveau')
    expect(next.id).not.toBe(src.id)
    expect(next.members).toEqual(src.members)
    expect(next.fixtures).toEqual(src.fixtures)
    expect(next.groups).toEqual(src.groups)
    expect(next.stage).toEqual(src.stage)
    expect(next.song).toBeNull()
    expect(next.program.tracks).toEqual([])
    expect(next.ui).toEqual({ lastTab: 'scene', quality: 'haute' })
    expect(next.fixtures).not.toBe(src.fixtures)
    expect(next.fixtures[0]).not.toBe(src.fixtures[0])
    expect(next.stage).not.toBe(src.stage)
  })
})

describe('migrate: shape validation and defaults (final review I5)', () => {
  function raw(): Record<string, unknown> {
    return JSON.parse(JSON.stringify(createEmptyProject('Démo')))
  }
  function song(): Record<string, unknown> {
    return {
      kind: 'compo', title: 'T', artist: null, mood: 'sombre', audioFileName: 'a.wav', durationSec: 2,
      grid: { beatTimes: [0, 0.5, 1, 1.5], meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }], tempoMarkers: [] },
      sections: [{ id: 'S', name: 'Intro', start: 0, end: 4, free: false }],
      energyPerBeat: [1, 1, 1, 1], kicks: [0], mode: 'mineur'
    }
  }

  it('a file missing members, groups or ui loads with defaults', () => {
    const r = raw()
    delete r.members
    delete r.groups
    delete r.ui
    const p = migrate(r)
    expect(p.members).toEqual([])
    expect(p.groups).toEqual([])
    expect(p.ui).toEqual({ lastTab: 'scene', quality: 'moyenne' })
  })

  it('invalid ui values fall back to the defaults', () => {
    const r = raw()
    r.ui = { lastTab: 'ailleurs', quality: 'ultra' }
    expect(migrate(r).ui).toEqual({ lastTab: 'scene', quality: 'moyenne' })
  })

  it('fills the song lists, the grid lists and the track lanes, clips and keyframes', () => {
    const r = raw()
    const s = song()
    delete s.sections
    delete s.energyPerBeat
    delete s.kicks
    s.grid = { beatTimes: [0, 0.5, 1, 1.5] }
    r.song = s
    r.groups = [{ id: 'g', name: 'G' }]
    r.program = {
      tracks: [
        { id: 't1', target: { kind: 'group', id: 'g' } },
        { id: 't2', target: { kind: 'group', id: 'g' }, expanded: true, lanes: [{ param: 'intensity' }] }
      ]
    }
    const p = migrate(r)
    expect(p.song!.grid.meters).toEqual([{ atBeat: 0, beatsPerBar: 4, denominator: 4 }])
    expect(p.song!.grid.tempoMarkers).toEqual([])
    expect(p.song!.sections).toHaveLength(1)
    expect(p.song!.sections[0]).toMatchObject({ start: 0, end: 4, free: false })
    expect(p.song!.energyPerBeat).toEqual([])
    expect(p.song!.kicks).toEqual([])
    expect(p.groups[0].fixtureIds).toEqual([])
    expect(p.program.tracks[0].lanes).toEqual([])
    expect(p.program.tracks[0].expanded).toBe(false)
    expect(p.program.tracks[1].lanes[0]).toEqual({ param: 'intensity', clips: [], keyframes: [] })
  })

  it('keeps a complete song as is', () => {
    const r = raw()
    r.song = song()
    const s = migrate(r).song!
    // Only the v2 fields are added by the v1 → v2 migration.
    expect(s).toMatchObject(song())
    expect(s.sections[0].kind).toBe('intro')
  })

  it('keeps a known « Foule » choice and drops an unknown one (automatic)', () => {
    const r = raw()
    const s = song()
    const sec = (id: string, crowd: unknown): object => ({ id, name: 'Pont', kind: 'pont', start: 0, end: 4, free: false, crowd })
    s.sections = [sec('a', 'calme'), sec('b', 'x'), sec('c', null)]
    r.song = s
    const out = migrate(r).song!.sections
    expect(out[0].crowd).toBe('calme')
    expect('crowd' in out[1] || 'crowd' in out[2]).toBe(false)
  })

  it('keeps the framing of a section and drops a damaged one (automatic)', () => {
    const r = raw()
    const s = song()
    const from = { position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 1, z: 0 } }
    const sec = (id: string, shot: unknown): object => ({ id, name: 'Pont', kind: 'pont', start: 0, end: 4, free: false, shot })
    s.sections = [sec('a', { from, to: from }), sec('b', { from: { position: 'x' } }), sec('c', null)]
    r.song = s
    const out = migrate(r).song!.sections
    expect(out[0].shot).toEqual({ from, to: from })
    expect('shot' in out[1] || 'shot' in out[2]).toBe(false)
  })

  it('keeps the known refused effects, once each; nothing refused: no list', () => {
    const open = (autoExcluded: unknown): unknown => {
      const r = raw()
      r.song = { ...song(), autoExcluded }
      return migrate(r).song!.autoExcluded
    }
    expect(open(['flash', 'x', 'flammes', 'flash', 3, 'niveau'])).toEqual(['flash', 'flammes'])
    for (const none of [undefined, null, [], ['x'], 'flash', { 0: 'flash' }]) {
      const r = raw()
      r.song = { ...song(), autoExcluded: none }
      expect('autoExcluded' in migrate(r).song!, JSON.stringify(none)).toBe(false)
    }
  })

  it('invalid shapes give a ShowFileError, never a crash', () => {
    const cases: ((r: Record<string, unknown>) => void)[] = [
      (r) => { r.members = 'x' },
      (r) => { r.members = [1] },
      (r) => { r.groups = [null] },
      (r) => { r.song = 'x' },
      (r) => { r.song = { ...song(), grid: null } },
      (r) => { r.song = { ...song(), grid: { beatTimes: 'x' } } },
      (r) => { r.song = { ...song(), sections: [7] } },
      (r) => { r.program = { tracks: [{ id: 't', target: null }] } },
      (r) => { r.program = { tracks: [{ id: 't', target: { kind: 'x', id: 'g' } }] } },
      (r) => { r.program = { tracks: [{ id: 't', target: { kind: 'group', id: 'g' }, lanes: [{ param: 'intensity', clips: 3 }] }] } },
      (r) => { r.ui = 5 }
    ]
    for (const mutate of cases) {
      const r = raw()
      mutate(r)
      expectCode(() => migrate(r), 'corrompu')
    }
  })

  it('reports a newer version before a missing audio', () => {
    const r = { ...raw(), schemaVersion: 5, song: song() }
    expectCode(() => parseShow(zipSync({ 'project.json': strToU8(JSON.stringify(r)) })), 'version-future')
  })
})

describe('a shortened song', () => {
  const audio = { name: 'a.wav', bytes: new Uint8Array([1, 2]), trim: { start: 1.5, end: 9 } }
  const written = (bytes: Uint8Array): Record<string, unknown> =>
    JSON.parse(strFromU8(unzipSync(bytes)['project.json']))

  it('keeps the whole file and the two points', () => {
    const project = sampleProject()
    const back = parseShow(serializeShow(project, audio))
    expect(back.audio).toEqual(audio)
    expect(back.project).toEqual(parseShow(serializeShow(project, null)).project)
  })

  it('an older LightJam, which would play it whole, refuses it; the others it still opens', () => {
    expect(written(serializeShow(sampleProject(), audio)).schemaVersion).toBe(4)
    const { trim: _none, ...whole } = audio
    expect(written(serializeShow(sampleProject(), whole)).schemaVersion).toBe(3)
  })

  it('damaged points are corrompu: the lights would no longer match the sound', () => {
    for (const trim of [{ start: 5, end: 2 }, { start: -1, end: 2 }, { start: 0 }, 'x']) {
      expectCode(() => parseShow(serializeShow(sampleProject(), { ...audio, trim: trim as never })), 'corrompu')
    }
  })
})

describe('serializeShow audio entry (final review M4)', () => {
  it('stores the audio uncompressed (its bytes appear as is in the file)', () => {
    const audio = { name: 'a.wav', bytes: new Uint8Array(4000).fill(7) }
    const bytes = serializeShow(sampleProject(), audio)
    // Deflate would shrink 4000 identical bytes to a few: stored, the file holds them all.
    expect(bytes.length).toBeGreaterThan(4000)
    const needle = audio.bytes
    let found = false
    for (let i = 0; i + needle.length <= bytes.length && !found; i++) {
      if (bytes[i] === 7 && bytes.subarray(i, i + needle.length).every((b) => b === 7)) found = true
    }
    expect(found).toBe(true)
    expect(Array.from(parseShow(bytes).audio!.bytes)).toEqual(Array.from(audio.bytes))
  })
})

describe('special effects are always on the floor', () => {
  it('a file with a pyro unit hung on the truss reopens with mount « sol »; lights keep theirs', () => {
    const raw = JSON.parse(JSON.stringify(createEmptyProject('x')))
    raw.fixtures = [
      { id: 'p', typeId: 'flammes', name: 'F', role: 'pyro', position: { x: 0, y: 6, z: 0 }, aim: { pan: 0, tilt: 90 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '2ch' } },
      { id: 'l', typeId: 'lyre-spot', name: 'L', role: 'mobile-spot', position: { x: 0, y: 6, z: 0 }, aim: { pan: 0, tilt: -90 }, mount: 'pont', dmx: { universe: 1, address: 10, modeId: '16ch' } }
    ]
    const out = migrate(raw)
    expect(out.fixtures.map((f) => f.mount)).toEqual(['sol', 'pont'])
  })
})
