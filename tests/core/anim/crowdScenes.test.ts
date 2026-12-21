import { describe, expect, it } from 'vitest'
import { CROWD_MODES, isCrowdMode, sectionScenes, type SectionScene } from '@core/anim/crowdScenes'
import { DanceContextTracker } from '@core/anim/dance'
import { constantGrid } from '@core/time/beatGrid'
import type { CrowdMode, GenreId, MoodId, SectionKind, Song } from '@core/model/types'

type Part = [kind: SectionKind, beats: number, energy: number, more?: { free?: boolean; crowd?: CrowdMode }]

function song(genre: GenreId, mood: MoodId, parts: Part[], bpm = 120): Song {
  const energyPerBeat: number[] = []
  let at = 0
  const sections = parts.map(([kind, beats, energy, more], i) => {
    const s = { id: `s${i}`, name: kind, kind, start: at, end: at + beats, free: false, ...more }
    at += beats
    for (let b = 0; b < beats; b++) energyPerBeat.push(energy)
    return s
  })
  return {
    kind: 'compo', title: 't', artist: null, mood, audioFileName: 'a.wav',
    durationSec: (at * 60) / bpm, grid: constantGrid(bpm, (at * 60) / bpm), sections, energyPerBeat,
    kicks: [], mode: 'mineur', genre, mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false,
    programSeed: 1, baseBpm: bpm
  }
}
const scenes = (s: Song): SectionScene[] => s.sections.map((x) => sectionScenes(s)[x.id])

/** Low verse, medium bridge, loud refrain: the energy classes are basse, moyenne, haute. */
const LOW: Part = ['couplet', 16, 0.1]
const MID: Part = ['pont', 16, 0.5]
const LOUD: Part = ['refrain', 16, 0.9]

describe('sectionScenes', () => {
  it('metal: loud sections headbang with slams, the others dance', () => {
    const [low, mid, loud] = scenes(song('metal', 'agressif', [LOW, MID, LOUD]))
    expect(low).toMatchObject({ crowd: 'danse', slams: false, band: 0 })
    expect(mid).toMatchObject({ crowd: 'danse', slams: false, band: 0 })
    expect(loud).toMatchObject({ crowd: 'headbang', slams: true, band: 0.75 })
  })

  it('metal breakdowns: wall of death, then circle pit and mosh pit in turn, at any energy', () => {
    const b: Part = ['breakdown', 16, 0.3]
    const all = scenes(song('metal', 'agressif', [LOW, b, MID, b, LOUD, b, LOW, b]))
    expect([1, 3, 5, 7].map((i) => all[i].crowd)).toEqual([
      'wall-of-death', 'circle-pit', 'mosh-pit', 'circle-pit'
    ])
    expect(all[1]).toMatchObject({ band: 1, slams: false, wallLead: 8 })
  })

  it('rock: loud refrains headbang then jump in turn, breakdowns are mosh pits', () => {
    const b: Part = ['breakdown', 16, 0.3]
    const all = scenes(song('rock', 'energique', [LOW, LOUD, LOW, ['refrain', 16, 0.95], b, MID]))
    expect(all[1]).toMatchObject({ crowd: 'headbang', slams: true, band: 0.45 })
    expect(all[3]).toMatchObject({ crowd: 'danse', slams: true, band: 0.45 })
    expect(all[4]).toMatchObject({ crowd: 'mosh-pit', slams: false, band: 0.75 })
  })

  it('slow moods wave lights in quiet sections, whatever the genre, not in loud ones', () => {
    for (const mood of ['planant', 'melancolique', 'romantique'] as const) {
      const all = scenes(song('pop', mood, [LOW, MID, LOUD]))
      expect(all.map((s) => s.crowd)).toEqual(['lumieres', 'lumieres', 'danse'])
    }
    expect(scenes(song('pop', 'sombre', [LOW, MID, LOUD]))[0].crowd).toBe('danse')
    expect(scenes(song('folk', 'planant', [['intro', 16, 0.1, { free: true }], MID, LOUD]))[0].crowd).toBe('lumieres')
  })

  it('the other genres keep dancing', () => {
    for (const genre of ['pop', 'electro', 'hiphop', 'jazz', 'folk', 'autre'] as const) {
      const all = scenes(song(genre, 'energique', [LOW, ['breakdown', 16, 0.5], LOUD]))
      for (const s of all) expect(s).toMatchObject({ crowd: 'danse', slams: false, band: 0 })
    }
  })

  it('a free section neither headbangs nor opens a pit', () => {
    const all = scenes(song('metal', 'agressif', [LOW, ['breakdown', 16, 0.9, { free: true }], MID]))
    expect(all[1]).toMatchObject({ crowd: 'danse', slams: false, band: 0 })
  })

  it('a chosen mode wins for the crowd only, and the automatic one is still known', () => {
    const all = scenes(song('metal', 'agressif', [LOW, ['breakdown', 16, 0.5, { crowd: 'calme' }], LOUD]))
    expect(all[1]).toMatchObject({ crowd: 'calme', auto: 'wall-of-death', band: 1 })
    const pop = scenes(song('pop', 'joyeux', [LOW, ['pont', 16, 0.5, { crowd: 'wall-of-death' }], LOUD]))
    expect(pop[1]).toMatchObject({ crowd: 'wall-of-death', auto: 'danse', band: 0, wallLead: 8 })
  })

  it('slams need a dancing or headbanging crowd', () => {
    const all = scenes(song('metal', 'agressif', [LOW, MID, ['refrain', 16, 0.9, { crowd: 'circle-pit' }]]))
    expect(all[2]).toMatchObject({ crowd: 'circle-pit', slams: false })
  })

  it('a wall of death needs 4 beats before it, else it is a mosh pit', () => {
    const b: Part = ['breakdown', 16, 0.3]
    const first = (parts: Part[]): SectionScene =>
      scenes(song('metal', 'agressif', parts)).find((s) => s.auto !== 'danse' && s.band === 1)!
    expect(first([['pont', 6, 0.4], b, LOUD])).toMatchObject({ crowd: 'wall-of-death', wallLead: 6 })
    expect(first([['pont', 3, 0.4], b, LOUD])).toMatchObject({ crowd: 'mosh-pit', wallLead: 0 })
    expect(first([b, MID, LOUD])).toMatchObject({ crowd: 'mosh-pit', auto: 'mosh-pit', wallLead: 0 })
  })

  it('nods every other beat above 150 felt BPM', () => {
    const nod = (s: Song): number => scenes(s)[2].nodBeats
    expect(nod(song('metal', 'agressif', [LOW, MID, LOUD], 120))).toBe(1)
    expect(nod(song('metal', 'agressif', [LOW, MID, LOUD], 180))).toBe(2)
    const half = song('metal', 'agressif', [LOW, MID, LOUD], 180)
    half.grid.tempoMarkers.push({ id: 'm', atBeat: 32, ratio: 0.5, kind: 'feel' })
    expect(nod(half)).toBe(1)
  })
})

describe('CROWD_MODES', () => {
  it('lists the French labels, and recognises its ids only', () => {
    expect(CROWD_MODES.map((m) => m.label)).toEqual([
      'Danse', 'Headbang', 'Mosh pit', 'Circle pit', 'Wall of death', 'Lumières', 'Calme'
    ])
    expect(isCrowdMode('mosh-pit')).toBe(true)
    expect(isCrowdMode('auto')).toBe(false)
    expect(isCrowdMode(3)).toBe(false)
  })
})

describe('DanceContextTracker scenes', () => {
  it('gives the scene of the section at the playhead and of its neighbours', () => {
    const s = song('metal', 'agressif', [LOW, ['breakdown', 16, 0.5], LOUD])
    const t = new DanceContextTracker()
    expect(t.at(s, 20)).toMatchObject({
      scene: { crowd: 'wall-of-death' }, prevScene: { crowd: 'danse' }, nextScene: { crowd: 'headbang' }
    })
    expect(t.at(s, 2).prevScene).toBeNull()
    expect(t.at(s, 40).nextScene).toBeNull()
    expect(t.at(null, 2)).toMatchObject({ scene: { crowd: 'danse', band: 0 }, prevScene: null, nextScene: null })
  })
})
