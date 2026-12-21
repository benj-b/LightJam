import { describe, it, expect } from 'vitest'
import { serializeShow, parseShow, migrate } from '@core/project/fileFormat'
import { kindFromName } from '@core/model/sectionKinds'
import { suggestedMainColor } from '@core/autoprog/genres'
import { estimateBpm, constantGrid } from '@core/time/beatGrid'
import type { Project } from '@core/model/types'

/** A phase 1 project (schema v1), as an old file holds it. */
function v1(): Record<string, unknown> {
  const grid = constantGrid(120, 16)
  return {
    schemaVersion: 1,
    id: 'proj-abc',
    name: 'Ancien',
    stage: { venue: 'salle', width: 10, depth: 7, trussHeight: 6, haze: 0.4, decor: 'noir', crowdEnabled: true },
    members: [],
    fixtures: [],
    groups: [],
    song: {
      kind: 'reprise', title: 'T', artist: 'A', mood: 'sombre', audioFileName: 'a.wav', durationSec: 16,
      grid: {
        beatTimes: grid.beatTimes,
        meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }],
        tempoMarkers: [
          { id: 'half', atBeat: 8, ratio: 0.5 },
          { id: 'dbl', atBeat: 16, ratio: 2 },
          { id: 'odd', atBeat: 24, ratio: 0.9 }
        ]
      },
      sections: [
        { id: 's1', name: 'Intro', start: 0, end: 8, free: false },
        { id: 's2', name: 'Pré-refrain 2', start: 8, end: 16, free: true },
        { id: 's3', name: 'Partie 3', start: 16, end: 32, free: false }
      ],
      energyPerBeat: [0.5, 1], kicks: [0, 1], mode: 'mineur'
    },
    program: { tracks: [] },
    ui: { lastTab: 'studio', quality: 'haute' }
  }
}

describe('migration v1 → v2', () => {
  it('adds the v2 fields and leaves the rest untouched', () => {
    const raw = v1()
    const p = migrate(structuredClone(raw))
    const song = p.song!
    expect(p.schemaVersion).toBe(3)
    expect(song.genre).toBe('autre')
    expect(song.mainColor).toEqual(suggestedMainColor('autre', 'sombre'))
    expect(song.mainColorCustom).toBe(false)
    expect(Number.isInteger(song.programSeed) && song.programSeed >= 0 && song.programSeed < 2 ** 32).toBe(true)
    expect(song.baseBpm).toBeCloseTo(estimateBpm({ beatTimes: song.grid.beatTimes, meters: [], tempoMarkers: [] }), 9)
    expect(song.baseBpm).toBeCloseTo(120, 6)
    expect(song.sections.map((s) => s.kind)).toEqual(['intro', 'pre-refrain', 'autre'])
    expect(song.grid.tempoMarkers.map((m) => m.kind)).toEqual(['feel', 'feel', 'tempo'])

    // Everything else is as in the v1 file.
    const rawSong = raw.song as Record<string, unknown>
    expect(song).toMatchObject({
      title: 'T', artist: 'A', mood: 'sombre', durationSec: 16, energyPerBeat: [0.5, 1], kicks: [0, 1], mode: 'mineur'
    })
    expect(song.grid.beatTimes).toEqual((rawSong.grid as { beatTimes: number[] }).beatTimes)
    expect(song.sections.map(({ kind: _k, ...s }) => s)).toEqual(rawSong.sections)
    expect(p.ui).toEqual({ lastTab: 'studio', quality: 'haute' })
    expect(p.name).toBe('Ancien')
  })

  it('derives the same seed from the same project id', () => {
    const a = migrate(v1()).song!.programSeed
    expect(migrate(v1()).song!.programSeed).toBe(a)
    const other = { ...v1(), id: 'proj-xyz' }
    expect(migrate(other).song!.programSeed).not.toBe(a)
  })

  it('migrates a project without song', () => {
    const raw = { ...v1(), song: null }
    expect(migrate(raw).song).toBeNull()
  })
})

describe('v2 normalisation and round trip', () => {
  it('serializeShow then parseShow gives an equal project', () => {
    const p: Project = migrate(v1())
    const { project } = parseShow(serializeShow(p, { name: 'a.wav', bytes: new Uint8Array([1, 2, 3]) }))
    expect(project).toEqual(p)
  })

  it('unknown values take their defaults instead of failing', () => {
    const p = migrate(v1())
    const raw = structuredClone(p) as unknown as Record<string, any>
    raw.song.genre = 'zouk'
    raw.song.sections[0].kind = 'chorus'
    raw.song.grid.tempoMarkers[0].kind = 'weird'
    raw.song.mainColor = { r: 2, g: 0, b: 0 }
    raw.song.mainColorCustom = true
    raw.song.programSeed = -4
    const q = migrate(raw)
    expect(q.song!.genre).toBe('autre')
    expect(q.song!.sections[0].kind).toBe(kindFromName('Intro'))
    expect(q.song!.grid.tempoMarkers[0].kind).toBe('feel')
    expect(q.song!.mainColor).toEqual(suggestedMainColor('autre', 'sombre'))
    expect(q.song!.mainColorCustom).toBe(false)
    expect(q.song!.programSeed).toBeGreaterThanOrEqual(0)
    expect(Number.isInteger(q.song!.programSeed)).toBe(true)
  })

  it('keeps a valid custom colour', () => {
    const raw = structuredClone(migrate(v1())) as unknown as Record<string, any>
    raw.song.mainColor = { r: 0.2, g: 0.3, b: 0.4 }
    raw.song.mainColorCustom = true
    const q = migrate(raw)
    expect(q.song!.mainColor).toEqual({ r: 0.2, g: 0.3, b: 0.4 })
    expect(q.song!.mainColorCustom).toBe(true)
  })
})

describe('kindFromName', () => {
  it('reads the start of the name, ignoring case and accents', () => {
    expect(kindFromName('Pré-refrain 2')).toBe('pre-refrain')
    expect(kindFromName('PRE-REFRAIN')).toBe('pre-refrain')
    expect(kindFromName('Refrain')).toBe('refrain')
    expect(kindFromName('couplet 1')).toBe('couplet')
    expect(kindFromName('Breakdown')).toBe('breakdown')
    expect(kindFromName('Partie 3')).toBe('autre')
    expect(kindFromName('')).toBe('autre')
  })
})
