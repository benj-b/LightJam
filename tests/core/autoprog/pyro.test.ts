import { describe, expect, it } from 'vitest'
import { rankedEnergyClasses, type EnergyClass } from '@core/autoprog/energy'
import { generateProgram } from '@core/autoprog/generate'
import { isAutoSalvo, pyroClips, type PyroClipSpec } from '@core/autoprog/pyro'
import { EFFECTS } from '@core/effects/registry'
import { isPyro, type PyroKind } from '@core/effects/pyro'
import { buildKit } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import { constantGrid } from '@core/time/beatGrid'
import type {
  Clip, GenreId, Id, Instrument, Member, MoodId, Program, Project, Section, SectionKind, Song, Track, Vec3
} from '@core/model/types'

// ---------------------------------------------------------------------------------------------
// Songs: 4/4 at 120 BPM, sections given as [kind, bars, energy, free?].

type Part = [SectionKind, number, number, boolean?]

function song(parts: Part[], genre: GenreId, mood: MoodId = 'energique'): Song {
  const sections: Section[] = []
  const energy: number[] = []
  let at = 0
  parts.forEach(([kind, bars, e, free], i) => {
    sections.push({ id: `s${i}`, name: kind, kind, start: at, end: at + bars * 4, free: free ?? false })
    for (let b = 0; b < bars * 4; b++) energy.push(e)
    at += bars * 4
  })
  const kicks: number[] = []
  for (let b = 0; b < at; b += 2) kicks.push(b)
  return {
    kind: 'compo', title: 't', artist: null, mood, audioFileName: 'a.wav',
    durationSec: at * 0.5, grid: constantGrid(120, at * 0.5), sections,
    energyPerBeat: energy, kicks, mode: 'mineur',
    genre, mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 4321, baseBpm: 120
  }
}

function member(name: string, instrument: Instrument, position: Vec3): Member {
  return { id: name, name, instrument, position, rotationY: 0, sings: false, second: null, look: lookFromId('x') }
}

const MEMBERS = [
  member('Chant', 'chant', { x: 0.5, y: 0, z: -2.1 }),
  member('Guitare', 'guitare', { x: -3, y: 0, z: -2.1 }),
  member('Basse', 'basse', { x: 3, y: 0, z: -2.5 })
]

/** A pro kit (with its special effects) playing `s`. */
function proProject(s: Song): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = MEMBERS
  p.song = s
  return p
}

/** The same project without any special effect (fixtures and their groups removed). */
function withoutPyro(p: Project): Project {
  const fixtures = p.fixtures.filter((f) => !isPyro(f.typeId))
  const kept = new Set(fixtures.map((f) => f.id))
  const groups = p.groups
    .map((g) => ({ ...g, fixtureIds: g.fixtureIds.filter((id) => kept.has(id)) }))
    .filter((g) => g.fixtureIds.length > 0)
  return { ...p, fixtures, groups }
}

/**
 * Program without ids, one line per lane and per clip: target (group name / fixture type and
 * place), lane, clip effect / start / length / params.
 */
function normalised(p: Project, prog: Program): string[] {
  const lines: string[] = []
  for (const t of prog.tracks) {
    let target: string
    if (t.target.kind === 'group') target = `group:${p.groups.find((g) => g.id === t.target.id)!.name}`
    else {
      const f = p.fixtures.find((x) => x.id === t.target.id)!
      target = `fixture:${f.typeId}@${f.position.x.toFixed(3)},${f.position.z.toFixed(3)}`
    }
    for (const l of t.lanes) {
      lines.push(`${target} ${l.param} keyframes=${l.keyframes.length}`)
      for (const c of l.clips) lines.push(`  ${c.effectId} ${c.start}+${c.length} ${JSON.stringify(c.params)}`)
    }
  }
  return lines
}

// Rock: intro 0-16, couplet 16-48, refrain 48-80, couplet 80-112, refrain 112-144, solo 144-176,
// refrain 176-208, outro 208-240.
const ROCK: Part[] = [
  ['intro', 4, 0.1], ['couplet', 8, 0.4], ['refrain', 8, 0.9], ['couplet', 8, 0.4],
  ['refrain', 8, 0.9], ['solo', 8, 0.6], ['refrain', 8, 0.9], ['outro', 8, 0.9]
]
// Électro: intro, couplet, breakdown, refrain, couplet, breakdown, refrain, silence, free, autre, outro.
const ELECTRO: Part[] = [
  ['intro', 4, 0.1], ['couplet', 8, 0.4], ['breakdown', 4, 0.3], ['refrain', 8, 0.9],
  ['couplet', 8, 0.4], ['breakdown', 4, 0.3], ['refrain', 8, 0.9], ['silence', 2, 0],
  ['pont', 4, 0.5, true], ['autre', 4, 0.6], ['outro', 4, 0.2]
]

describe('autoprog without special effects (Review Focus 2)', () => {
  // Snapshot first captured before the special-effects pass existed, then again when the genre
  // signatures changed the rules (`signatures.ts`): the pass itself must not change it.
  it('a project without any special effect gets the program of the generator before them', () => {
    for (const [name, s] of [
      ['rock', song(ROCK, 'rock')],
      ['electro', song(ELECTRO, 'electro', 'joyeux')],
      ['jazz', song(ROCK, 'jazz', 'melancolique')]
    ] as const) {
      const p = withoutPyro(proProject(s))
      expect(normalised(p, generateProgram(p))).toMatchSnapshot(name)
    }
  })
})

// ---------------------------------------------------------------------------------------------
// The rules (spec « Éclairage automatique »), with explicit energy classes.

type Classed = [SectionKind, number, EnergyClass, boolean?]

/** Song of `parts` and the energy classes they state. */
function classedSong(parts: Classed[], genre: GenreId, mood: MoodId = 'energique'): [Song, Record<Id, EnergyClass>] {
  const s = song(parts.map(([kind, bars, , free]) => [kind, bars, 0.5, free]), genre, mood)
  const classes: Record<Id, EnergyClass> = {}
  parts.forEach(([, , cls], i) => (classes[`s${i}`] = cls))
  return [s, classes]
}

/** Shots as `kind start+length [alternance]`, sorted by kind then start. */
function summary(clips: PyroClipSpec[]): string[] {
  const order: PyroKind[] = ['flammes', 'co2', 'etincelles', 'confettis']
  return [...clips]
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.start - b.start)
    .map((c) => `${c.kind} ${c.start}+${c.length}${c.params.mode === 'alternance' ? ' alternance' : ''}`)
}

function plan(parts: Classed[], genre: GenreId, mood: MoodId = 'energique'): string[] {
  const [s, classes] = classedSong(parts, genre, mood)
  return summary(pyroClips(s, classes))
}

// intro 0-16, couplet 16-48, refrain 48-80, couplet 80-112, refrain 112-144, solo 144-176,
// refrain 176-208, outro 208-240.
const ROCK_CLASSED: Classed[] = [
  ['intro', 4, 'basse'], ['couplet', 8, 'moyenne'], ['refrain', 8, 'haute'], ['couplet', 8, 'moyenne'],
  ['refrain', 8, 'haute'], ['solo', 8, 'moyenne'], ['refrain', 8, 'haute'], ['outro', 8, 'haute']
]
// intro 0-16, couplet 16-48, pré-refrain 48-64, refrain 64-96, couplet 96-128, breakdown 128-144,
// refrain 144-176, solo 176-208, refrain 208-240, outro 240-272.
const BUILT_UP: Classed[] = [
  ['intro', 4, 'basse'], ['couplet', 8, 'moyenne'], ['pre-refrain', 4, 'moyenne'], ['refrain', 8, 'haute'],
  ['couplet', 8, 'moyenne'], ['breakdown', 4, 'moyenne'], ['refrain', 8, 'haute'], ['solo', 8, 'moyenne'],
  ['refrain', 8, 'haute'], ['outro', 8, 'haute']
]

describe('special effects of the automatic lighting', () => {
  it('rock: flames at each high refrain and alternating at the end of the last, sparks, one salvo, no CO2', () => {
    expect(plan(ROCK_CLASSED, 'rock')).toEqual([
      'flammes 48+1', 'flammes 112+1', 'flammes 176+1', 'flammes 200+8 alternance',
      'etincelles 160+16', 'etincelles 192+16', 'etincelles 208+16',
      'confettis 176+1'
    ])
  })

  it('every shot of the table has its default settings, and the salvo the « auto » marker', () => {
    const [s, classes] = classedSong(ROCK_CLASSED, 'rock')
    for (const c of pyroClips(s, classes)) {
      const keys = Object.keys(EFFECTS.tir.defaults)
      expect(Object.keys(c.params).sort()).toEqual((c.kind === 'confettis' ? [...keys, 'auto'] : keys).sort())
      expect(isAutoSalvo({ id: 'x', effectId: 'tir', start: c.start, length: c.length, params: c.params })).toBe(
        c.kind === 'confettis'
      )
      expect(c.params.hauteur).toBe(3)
      expect(c.params.couleurs).toBe('morceau')
    }
  })

  it('électro: CO2 of 2 beats at every refrain after a breakdown, flames only at the start of the last refrain', () => {
    // intro 0-16, couplet 16-48, breakdown 48-64, refrain 64-96, couplet 96-128, breakdown 128-144,
    // refrain 144-176, outro 176-192.
    const parts: Classed[] = [
      ['intro', 4, 'basse'], ['couplet', 8, 'moyenne'], ['breakdown', 4, 'moyenne'], ['refrain', 8, 'haute'],
      ['couplet', 8, 'moyenne'], ['breakdown', 4, 'moyenne'], ['refrain', 8, 'haute'], ['outro', 4, 'basse']
    ]
    expect(plan(parts, 'electro')).toEqual([
      'flammes 144+1', 'co2 64+2', 'co2 144+2', 'etincelles 160+16', 'confettis 144+1'
    ])
  })

  it('CO2 after a pré-refrain or a breakdown: every time in pop / hip-hop, only the last time in metal / rock / autre', () => {
    for (const genre of ['pop', 'hiphop'] as GenreId[]) {
      expect(plan(BUILT_UP, genre).filter((l) => l.startsWith('co2')), genre).toEqual(['co2 64+2', 'co2 144+2'])
    }
    for (const genre of ['metal', 'rock', 'autre'] as GenreId[]) {
      expect(plan(BUILT_UP, genre).filter((l) => l.startsWith('co2')), genre).toEqual(['co2 144+2'])
    }
  })

  it('metal and hip-hop get every flame; pop and autre only the first beat of the last refrain', () => {
    const all = ['flammes 64+1', 'flammes 144+1', 'flammes 208+1', 'flammes 232+8 alternance']
    for (const genre of ['metal', 'hiphop'] as GenreId[]) {
      expect(plan(BUILT_UP, genre).filter((l) => l.startsWith('flammes')), genre).toEqual(all)
    }
    for (const genre of ['pop', 'autre'] as GenreId[]) {
      expect(plan(BUILT_UP, genre).filter((l) => l.startsWith('flammes')), genre).toEqual(['flammes 208+1'])
    }
  })

  it('jazz and folk: no flames, no CO2, sparks only on the last refrain, confettis once', () => {
    for (const genre of ['jazz', 'folk'] as GenreId[]) {
      expect(plan(BUILT_UP, genre), genre).toEqual(['etincelles 224+16', 'confettis 208+1'])
    }
  })

  it('dark, melancholic, floating or romantic moods: no flames, no CO2, sparks only on the last refrain', () => {
    for (const mood of ['sombre', 'melancolique', 'planant', 'romantique'] as MoodId[]) {
      expect(plan(BUILT_UP, 'metal', mood), mood).toEqual(['etincelles 224+16', 'confettis 208+1'])
    }
    // The other moods keep everything.
    for (const mood of ['energique', 'joyeux', 'agressif'] as MoodId[]) {
      expect(plan(BUILT_UP, 'metal', mood).some((l) => l.startsWith('flammes')), mood).toBe(true)
    }
  })

  it('never a shot in a low-energy, free or silent section', () => {
    // intro 0-16, couplet 16-48, refrain 48-80 (free), solo 80-112 (free), silence 112-120,
    // breakdown 120-136, refrain 136-168 (basse), outro 168-200 (haute, free).
    const parts: Classed[] = [
      ['intro', 4, 'haute'], ['couplet', 8, 'haute'], ['refrain', 8, 'haute', true], ['solo', 8, 'haute', true],
      ['silence', 2, 'haute'], ['breakdown', 4, 'haute'], ['refrain', 8, 'basse'], ['outro', 8, 'haute', true]
    ]
    for (const genre of ['metal', 'electro'] as GenreId[]) expect(plan(parts, genre), genre).toEqual([])
  })

  it('a low-energy part of the last refrain gets no shot, its high part keeps them', () => {
    // refrain cut in two: 48-64 (basse) and 64-80 (haute).
    const parts: Classed[] = [
      ['couplet', 8, 'moyenne'], ['breakdown', 4, 'moyenne'], ['refrain', 4, 'basse'], ['refrain', 4, 'haute']
    ]
    expect(plan(parts, 'metal')).toEqual(['flammes 72+8 alternance', 'etincelles 64+16'])
  })

  it('confettis: at the start of the outro without a refrain, none without both', () => {
    expect(plan([['intro', 4, 'basse'], ['couplet', 8, 'moyenne'], ['outro', 4, 'moyenne']], 'rock')).toEqual([
      'confettis 48+1'
    ])
    expect(plan([['intro', 4, 'basse'], ['couplet', 8, 'moyenne'], ['solo', 4, 'basse']], 'rock')).toEqual([])
  })

  it('a section shorter than the bars of a rule uses all of it', () => {
    // solo of 2 bars (16-24), last refrain of 1 bar (24-28), outro of 3 bars (28-40).
    const parts: Classed[] = [
      ['couplet', 4, 'moyenne'], ['solo', 2, 'moyenne'], ['refrain', 1, 'haute'], ['outro', 3, 'haute']
    ]
    expect(plan(parts, 'rock')).toEqual([
      'flammes 24+1', 'flammes 25+3 alternance',
      'etincelles 16+8', 'etincelles 24+4', 'etincelles 28+12',
      'confettis 24+1'
    ])
  })

  it('shots start on felt beats of the grid, and last felt beats', () => {
    // Half-time feel from beat 48: a felt beat is two grid beats in the last refrain.
    const [s, classes] = classedSong(
      [['couplet', 8, 'moyenne'], ['breakdown', 4, 'moyenne'], ['refrain', 8, 'haute']],
      'electro'
    )
    s.grid = { ...s.grid, tempoMarkers: [{ id: 'm', atBeat: 48, ratio: 0.5, kind: 'feel' }] }
    expect(summary(pyroClips(s, classes))).toEqual([
      'flammes 48+2', 'co2 48+4', 'etincelles 64+16', 'confettis 48+2'
    ])
  })

  it('the shots come in time order, a solo after the last refrain included', () => {
    const [s, classes] = classedSong(
      [['couplet', 4, 'moyenne'], ['refrain', 8, 'haute'], ['solo', 8, 'moyenne'], ['outro', 4, 'haute']],
      'rock'
    )
    const starts = pyroClips(s, classes).map((c) => c.start)
    expect(starts).toEqual([...starts].sort((x, y) => x - y))
    expect(summary(pyroClips(s, classes))).toContain('etincelles 64+16')
  })

  it('a song without sections, or without a refrain, an outro or a solo, gets no shot', () => {
    expect(plan([], 'rock')).toEqual([])
    expect(plan([['couplet', 8, 'haute'], ['pont', 8, 'haute']], 'metal')).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------
// In the generated program.

const pyroKindOf = (p: Project, t: Track): PyroKind | null => {
  const id = t.target.kind === 'group' ? p.groups.find((g) => g.id === t.target.id)!.fixtureIds[0] : t.target.id
  const f = p.fixtures.find((x) => x.id === id)!
  return isPyro(f.typeId) ? f.typeId : null
}

const tirClips = (prog: Program): Clip[] =>
  prog.tracks.flatMap((t) => t.lanes.filter((l) => l.param === 'tir').flatMap((l) => l.clips))

// Energies giving: last refrain and outro high, the other refrains and the solo medium.
const ROCK_RANKED: Part[] = [
  ['intro', 4, 0.1], ['couplet', 8, 0.3], ['refrain', 8, 0.7], ['couplet', 8, 0.3],
  ['refrain', 8, 0.8], ['solo', 8, 0.5], ['refrain', 8, 0.9], ['outro', 8, 0.85]
]

describe('special effects in the generated program', () => {
  it('energy classes of the special effects rank the intro and the outro like the other sections', () => {
    const s = song(ROCK_RANKED, 'rock')
    const classes = rankedEnergyClasses(s)
    expect(classes.s0).toBe('basse')
    expect(classes.s7).toBe('haute')
    expect(classes.s6).toBe('haute')
    expect(classes.s5).toBe('moyenne')
  })

  it('each special-effect track gets the shots of its kind on its « Tir » lane, and only those', () => {
    const p = proProject(song(ROCK_RANKED, 'rock'))
    const prog = generateProgram(p)
    const expected = pyroClips(p.song!)
    const seen = new Set<PyroKind>()
    for (const t of prog.tracks) {
      const kind = pyroKindOf(p, t)
      if (!kind) {
        expect(t.lanes.find((l) => l.param === 'tir')?.clips ?? []).toEqual([])
        continue
      }
      seen.add(kind)
      expect(t.lanes.map((l) => l.param)).toEqual(['tir'])
      const got = t.lanes[0].clips.map((c) => ({ effectId: c.effectId, start: c.start, length: c.length, params: c.params }))
      const want = expected
        .filter((c) => c.kind === kind)
        .map((c) => ({ effectId: 'tir', start: c.start, length: c.length, params: c.params }))
      expect(got, kind).toEqual(want)
    }
    expect([...seen].sort()).toEqual(['co2', 'confettis', 'etincelles', 'flammes'])
    // This song: flames at the last refrain (high), sparks, one salvo; no CO2 (no build-up).
    expect(summary(expected)).toEqual([
      'flammes 176+1', 'flammes 200+8 alternance',
      'etincelles 160+16', 'etincelles 192+16', 'etincelles 208+16',
      'confettis 176+1'
    ])
  })

  it('only the special effects on the stage are used', () => {
    const p = proProject(song(ROCK_RANKED, 'rock'))
    p.fixtures = p.fixtures.filter((f) => f.typeId !== 'flammes')
    p.groups = p.groups.filter((g) => g.fixtureIds.every((id) => p.fixtures.some((f) => f.id === id)))
    const prog = generateProgram(p)
    const kinds = new Set(prog.tracks.map((t) => pyroKindOf(p, t)).filter((k) => k !== null))
    expect([...kinds].sort()).toEqual(['co2', 'confettis', 'etincelles'])
    // A rig without any special effect gets no « Tir » clip.
    expect(tirClips(generateProgram(withoutPyro(p)))).toEqual([])
  })

  it('a special effect outside any group gets its shots on its own track', () => {
    const p = proProject(song(ROCK_RANKED, 'rock'))
    const confettis = p.fixtures.find((f) => f.typeId === 'confettis')!
    p.groups = p.groups.filter((g) => !g.fixtureIds.includes(confettis.id))
    const track = generateProgram(p).tracks.find((t) => t.target.kind === 'fixture' && t.target.id === confettis.id)!
    expect(track.lanes[0].clips.map((c) => `${c.effectId} ${c.start}+${c.length}`)).toEqual(['tir 176+1'])
  })

  it('a rig with special effects gets the same lights on its other fixtures as the same rig without them', () => {
    for (const s of [song(ROCK_RANKED, 'rock'), song(ELECTRO, 'electro', 'joyeux')]) {
      const p = proProject(s)
      // Special-effect groups first, and one special effect outside any group.
      const isPyroGroup = (g: Project['groups'][number]): boolean =>
        isPyro(p.fixtures.find((f) => f.id === g.fixtureIds[0])!.typeId)
      const confettis = p.fixtures.find((f) => f.typeId === 'confettis')!
      p.groups = [...p.groups.filter(isPyroGroup), ...p.groups.filter((g) => !isPyroGroup(g))].filter(
        (g) => !g.fixtureIds.includes(confettis.id)
      )
      const prog = generateProgram(p)
      const lights = { ...prog, tracks: prog.tracks.filter((t) => pyroKindOf(p, t) === null) }
      const bare = withoutPyro(p)
      expect(normalised(p, lights)).toEqual(normalised(bare, generateProgram(bare)))
    }
  })

  it('a last refrain cut in two gets one confetti salvo, at the start of its first half (Review Focus 3)', () => {
    const parts: Part[] = [...ROCK_RANKED]
    parts.splice(6, 1, ['refrain', 4, 0.9], ['refrain', 4, 0.9])
    const s = song(parts, 'rock')
    expect(s.sections[6]).toMatchObject({ kind: 'refrain', start: 176, end: 192 })
    expect(s.sections[7]).toMatchObject({ kind: 'refrain', start: 192, end: 208 })
    const p = proProject(s)
    const salvos = generateProgram(p).tracks
      .filter((t) => pyroKindOf(p, t) === 'confettis')
      .flatMap((t) => t.lanes.flatMap((l) => l.clips))
    expect(salvos.map((c) => `${c.start}+${c.length}`)).toEqual(['176+1'])
  })
})
