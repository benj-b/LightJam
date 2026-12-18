import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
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
  p.members = [{ id: 'm1', name: 'Chanteuse' } as never]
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

  it('rejects schemaVersion 2 as version-future', () => {
    const raw = { ...sampleProject(), schemaVersion: 2 }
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
