import { describe, expect, it } from 'vitest'
import { moveAt } from '@core/stage/moves'
import { generateProgram, sectionPhrases } from '@core/autoprog/generate'
import { sectionEnergyClasses } from '@core/autoprog/energy'
import { aimAt, SOLO_AIM_HEIGHT, DOUCHE_AIM_HEIGHT } from '@core/autoprog/aim'
import { EFFECTS } from '@core/effects/registry'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { constantGrid, setMeterFrom } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import type {
  Clip, Fixture, FixtureRole, GenreId, Instrument, Member, ParamId, Program, Project, RGB, Section,
  SectionKind, Song, Vec3
} from '@core/model/types'

const WHITE: RGB = { r: 1, g: 1, b: 1 }
const VIOLET: RGB = { r: 0.55, g: 0.1, b: 1 }
const ORANGE: RGB = { r: 1, g: 0.5, b: 0 }
const DEG = Math.PI / 180

// ---------------------------------------------------------------------------------------------
// Phase 1 song: 4 sections of 16 beats of kind 'autre' (energy rules), named Intro..Outro.

function makeSong(freeCouplet = false): Song {
  const energy = [
    ...Array(16).fill(0.1),
    ...Array(16).fill(0.4),
    ...Array(16).fill(0.9),
    ...Array(16).fill(0.1)
  ]
  return {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 32, grid: constantGrid(120, 32),
    sections: [
      { id: 's1', name: 'Intro', kind: 'autre', start: 0, end: 16, free: false },
      { id: 's2', name: 'Couplet', kind: 'autre', start: 16, end: 32, free: freeCouplet },
      { id: 's3', name: 'Refrain', kind: 'autre', start: 32, end: 48, free: false },
      { id: 's4', name: 'Outro', kind: 'autre', start: 48, end: 64, free: false }
    ],
    energyPerBeat: energy, kicks: [0, 1, 2, 17, 33, 34, 35, 49], mode: 'majeur',
    genre: 'autre', mainColor: ORANGE, mainColorCustom: false, programSeed: 7, baseBpm: 120
  }
}

function makeProject(freeCouplet = false): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.song = makeSong(freeCouplet)
  return p
}

// ---------------------------------------------------------------------------------------------
// Typed songs: 4/4 at 120 BPM, sections given as [kind, bars].

function typedSong(spec: [SectionKind, number][], genre: GenreId = 'autre', mainColor: RGB = ORANGE): Song {
  const sections: Section[] = []
  let at = 0
  spec.forEach(([kind, bars], i) => {
    sections.push({ id: `s${i}`, name: kind, kind, start: at, end: at + bars * 4, free: false })
    at += bars * 4
  })
  const kicks: number[] = []
  for (let b = 0; b < at; b += 2) kicks.push(b)
  return {
    kind: 'compo', title: 't', artist: null, mood: 'agressif', audioFileName: 'a.wav',
    durationSec: at * 0.5, grid: constantGrid(120, at * 0.5), sections,
    energyPerBeat: Array(at).fill(0.5), kicks, mode: 'mineur',
    genre, mainColor, mainColorCustom: true, programSeed: 1234, baseBpm: 120
  }
}

function member(name: string, instrument: Instrument, position: Vec3): Member {
  return { id: name, name, instrument, position, rotationY: 0, sings: false, second: null, look: lookFromId('x') }
}

const SINGER = member('Chant', 'chant', { x: 0.5, y: 0, z: -2.1 })
const GUITARIST = member('Guitare', 'guitare', { x: -3, y: 0, z: -2.1 })
const BASSIST = member('Basse', 'basse', { x: 3, y: 0, z: -2.5 })

function typedProject(song: Song, opts: { kit?: KitLevel; members?: Member[] } = {}): Project {
  const p = createEmptyProject('t')
  const kit = buildKit(opts.kit ?? 'pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = opts.members ?? [BASSIST, SINGER, GUITARIST]
  p.song = song
  return p
}

function withProgram(p: Project): Project {
  return { ...p, program: generateProgram(p) }
}

function groupOfRole(p: Project, role: FixtureRole): string {
  const g = p.groups.find((x) => p.fixtures.find((f) => f.id === x.fixtureIds[0])!.role === role)
  return g!.id
}

/** Clips of the group track of `role` on lane `param`, starting inside [from, to). */
function groupClips(p: Project, prog: Program, role: FixtureRole, param: ParamId, from: number, to: number): Clip[] {
  const id = groupOfRole(p, role)
  const track = prog.tracks.find((t) => t.target.kind === 'group' && t.target.id === id)!
  const lane = track.lanes.find((l) => l.param === param)
  return (lane?.clips ?? []).filter((c) => c.start >= from && c.start < to)
}

function withoutIds(prog: Program): unknown {
  return JSON.parse(JSON.stringify(prog, (k, v) => (k === 'id' ? undefined : v)))
}

const allClips = (prog: Program): Clip[] => prog.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips))

function lit(p: Project, beat: number): Fixture[] {
  return p.fixtures.filter((f) => evaluateFixtureState(p, f.id, beat).intensity > 0)
}

function dir(pan: number, tilt: number): Vec3 {
  const c = Math.cos(tilt * DEG)
  return { x: Math.sin(pan * DEG) * c, y: Math.sin(tilt * DEG), z: -Math.cos(pan * DEG) * c }
}

/** Angle in degrees between the beam (pan, tilt) from `origin` and the direction to `target`. */
function aimError(pan: number, tilt: number, origin: Vec3, target: Vec3): number {
  const d = dir(pan, tilt)
  const v = { x: target.x - origin.x, y: target.y - origin.y, z: target.z - origin.z }
  const n = Math.hypot(v.x, v.y, v.z)
  const cos = (d.x * v.x + d.y * v.y + d.z * v.z) / n
  return Math.acos(Math.min(1, Math.max(-1, cos))) / DEG
}

/** The light of a role nearest to `x`, from side to side. */
function nearestOf(p: Project, role: FixtureRole, x: number): Fixture {
  const far = (f: Fixture): number => Math.abs(f.position.x - x)
  return p.fixtures.filter((f) => f.role === role).reduce((a, b) => (far(b) < far(a) ? b : a))
}

function hangingSpot(position: Vec3, aim = { pan: 0, tilt: -45 }): Fixture {
  return {
    id: 'f', typeId: 'lyre-spot', name: 'f', role: 'mobile-spot', position, aim, mount: 'pont',
    dmx: { universe: 1, address: 1, modeId: '16ch' }
  }
}

// ---------------------------------------------------------------------------------------------

describe('sectionEnergyClasses', () => {
  it('forces intro and outro kinds to basse and ranks the loudest section haute', () => {
    const song = makeSong()
    song.sections[0].kind = 'intro'
    song.sections[3].kind = 'outro'
    song.energyPerBeat = [...Array(16).fill(0.9), ...Array(16).fill(0.4), ...Array(16).fill(0.95), ...Array(16).fill(0.8)]
    const c = sectionEnergyClasses(song)
    expect(c.s1).toBe('basse')
    expect(c.s4).toBe('basse')
    expect(c.s3).toBe('haute')
  })
  it('gives moyenne to everything when energies are all equal', () => {
    const song = makeSong()
    song.energyPerBeat = Array(64).fill(0.5)
    expect(Object.values(sectionEnergyClasses(song))).toEqual(['moyenne', 'moyenne', 'moyenne', 'moyenne'])
  })
})

describe('generateProgram — autre sections keep the energy rules', () => {
  it('throws without a song', () => {
    const p = makeProject()
    p.song = null
    expect(() => generateProgram(p)).toThrow()
  })

  it('creates one track per group and does not mutate the project', () => {
    const p = makeProject()
    const before = JSON.stringify(p)
    const prog = generateProgram(p)
    expect(prog.tracks).toHaveLength(p.groups.length)
    expect(JSON.stringify(p)).toBe(before)
  })

  it('gives a fixture outside any group its own track', () => {
    const p = makeProject()
    p.groups = p.groups.slice(1)
    const orphans = p.fixtures.length - p.groups.reduce((n, g) => n + g.fixtureIds.length, 0)
    expect(generateProgram(p).tracks).toHaveLength(p.groups.length + orphans)
  })

  it('places strobe-kicks only in the high section', () => {
    const prog = generateProgram(makeProject())
    const strobes = allClips(prog).filter((c) => c.effectId === 'strobe-kicks')
    expect(strobes.length).toBeGreaterThan(0)
    for (const c of strobes) expect(c.start).toBe(32)
  })

  it('places no rhythmic clip in a free section', () => {
    const prog = generateProgram(makeProject(true))
    const inFree = allClips(prog).filter((c) => c.start >= 16 && c.start < 32)
    expect(inFree.length).toBeGreaterThan(0)
    for (const c of inFree) expect(EFFECTS[c.effectId].rhythmic).toBe(false)
  })

  it('has no overlapping clips on a lane and stays within the song', () => {
    const prog = generateProgram(makeProject())
    for (const t of prog.tracks) {
      for (const l of t.lanes) {
        const sorted = [...l.clips].sort((a, b) => a.start - b.start)
        sorted.forEach((c, i) => {
          expect(c.start).toBeGreaterThanOrEqual(0)
          expect(c.start + c.length).toBeLessThanOrEqual(64)
          expect(EFFECTS[c.effectId].param).toBe(l.param)
          if (i > 0) expect(c.start).toBeGreaterThanOrEqual(sorted[i - 1].start + sorted[i - 1].length)
        })
      }
    }
  })

  it('uses the palette peak (white) on contre-jour color lanes in the high section', () => {
    const p = makeProject()
    const clip = groupClips(p, generateProgram(p), 'contre-jour', 'color', 32, 33)[0]
    expect(clip.params.color).toEqual(WHITE)
  })

  it('actually lights the fixtures during the high section', () => {
    const p = withProgram(makeProject())
    expect(lit(p, 40).length).toBeGreaterThan(0)
  })
})

describe('generateProgram — typed sections', () => {
  const FULL: [SectionKind, number][] = [
    ['intro', 4], ['couplet', 16], ['pre-refrain', 4], ['refrain', 8], ['pont', 4], ['breakdown', 8],
    ['solo', 8], ['silence', 2], ['outro', 4]
  ]

  it('same project and seed give equal programs, ids aside', () => {
    const p = typedProject(typedSong(FULL, 'metal', VIOLET))
    expect(withoutIds(generateProgram(p))).toEqual(withoutIds(generateProgram(p)))
  })

  it('two different seeds give at least one different clip', () => {
    const p = typedProject(typedSong(FULL, 'metal', VIOLET))
    const q = structuredClone(p)
    q.song!.programSeed = 99
    expect(withoutIds(generateProgram(p))).not.toEqual(withoutIds(generateProgram(q)))
  })

  it('a 16-bar couplet uses at least 2 different motifs on each moving-head movement lane', () => {
    for (const genre of ['autre', 'metal', 'pop', 'jazz'] as GenreId[]) {
      const p = typedProject(typedSong([['couplet', 16], ['refrain', 4]], genre))
      const prog = generateProgram(p)
      for (const role of ['mobile-wash', 'mobile-spot', 'mobile-beam'] as FixtureRole[]) {
        const clips = groupClips(p, prog, role, 'movement', 0, 64)
        const motifs = new Set(clips.map((c) => JSON.stringify([c.effectId, c.params])))
        expect(motifs.size, `${genre} ${role}`).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('the refrain plays the main colour on the washes', () => {
    const p = typedProject(typedSong([['couplet', 4], ['refrain', 8]], 'pop', VIOLET))
    const prog = generateProgram(p)
    for (const role of ['mobile-wash', 'contre-jour'] as FixtureRole[]) {
      const clips = groupClips(p, prog, role, 'color', 16, 48)
      expect(clips.length).toBeGreaterThan(0)
      for (const c of clips) expect(c.params.color).toEqual(VIOLET)
    }
  })

  it('metal in custom violet: violet washes, white accents', () => {
    const p = withProgram(typedProject(typedSong([['couplet', 4], ['refrain', 8]], 'metal', VIOLET)))
    const wash = p.fixtures.find((f) => f.role === 'mobile-wash')!
    const beam = p.fixtures.find((f) => f.role === 'mobile-beam')!
    expect(evaluateFixtureState(p, wash.id, 24).color).toEqual(VIOLET)
    expect(evaluateFixtureState(p, beam.id, 24).color).toEqual(WHITE)
  })

  it('metal and pop with the same mood and colour look different', () => {
    const metal = typedProject(typedSong(FULL, 'metal', VIOLET))
    const pop = typedProject(typedSong(FULL, 'pop', VIOLET))
    const effects = (p: Project): string[] => allClips(generateProgram(p)).map((c) => c.effectId).sort()
    expect(effects(metal)).not.toEqual(effects(pop))
    expect(effects(metal)).toContain('strobe-kicks')
  })

  it('a metal breakdown is preceded by one beat at intensity 0 on every fixture', () => {
    const p = withProgram(typedProject(typedSong([['couplet', 8], ['breakdown', 8]], 'metal', VIOLET)))
    expect(lit(p, 31.5)).toHaveLength(0)
    expect(lit(p, 29.5).length).toBeGreaterThan(0)
    expect(lit(p, 32.5).length).toBeGreaterThan(0)
  })

  it('silence with a singer: only the douche is lit, aimed at the singer', () => {
    const p = withProgram(typedProject(typedSong([['refrain', 4], ['silence', 4], ['refrain', 4]], 'metal')))
    const on = lit(p, 24)
    expect(on).toHaveLength(1)
    const spot = nearestOf(p, 'mobile-spot', SINGER.position.x)
    expect(on[0].id).toBe(spot.id)
    const s = evaluateFixtureState(p, spot.id, 24)
    const head = { x: SINGER.position.x, y: DOUCHE_AIM_HEIGHT, z: SINGER.position.z }
    expect(aimError(s.pan, s.tilt, spot.position, head)).toBeLessThan(2)
    expect(DOUCHE_AIM_HEIGHT).toBeCloseTo(1.7, 1)
  })

  it('silence: a member who sings also gets the douche when no member is « Chant »', () => {
    const keys = { ...member('Clavier', 'clavier', { x: 1, y: 0, z: -3 }), sings: true }
    const p = withProgram(typedProject(typedSong([['refrain', 4], ['silence', 4], ['refrain', 4]], 'metal'), { members: [GUITARIST, keys] }))
    const on = lit(p, 24)
    expect(on).toHaveLength(1)
    const spot = nearestOf(p, 'mobile-spot', 1)
    const s = evaluateFixtureState(p, spot.id, 24)
    expect(aimError(s.pan, s.tilt, spot.position, { x: 1, y: DOUCHE_AIM_HEIGHT, z: -3 })).toBeLessThan(2)
  })

  it('silence: a seated singer (drummer who sings) is lit at seated head height, about 1.15 m', () => {
    const drums = { ...member('Batterie', 'batterie', { x: 1, y: 0, z: -3 }), sings: true }
    const p = withProgram(typedProject(typedSong([['refrain', 4], ['silence', 4], ['refrain', 4]], 'metal'), { members: [GUITARIST, drums] }))
    const spot = nearestOf(p, 'mobile-spot', 1)
    const s = evaluateFixtureState(p, spot.id, 24)
    expect(aimError(s.pan, s.tilt, spot.position, { x: 1, y: 1.15, z: -3 })).toBeLessThan(2)
  })

  it('silence without a singer, or without a moving head, is a full blackout', () => {
    const song = typedSong([['refrain', 4], ['silence', 4], ['refrain', 4]], 'metal')
    expect(lit(withProgram(typedProject(song, { members: [GUITARIST] })), 24)).toHaveLength(0)
    expect(lit(withProgram(typedProject(song, { kit: 'debutant' })), 24)).toHaveLength(0)
  })

  it('silence falls back to the nearest mobile-wash when there is no spot', () => {
    const p = withProgram(typedProject(typedSong([['refrain', 4], ['silence', 4]], 'rock'), { kit: 'intermediaire' }))
    const on = lit(p, 24)
    expect(on).toHaveLength(1)
    expect(on[0].id).toBe(nearestOf(p, 'mobile-wash', SINGER.position.x).id)
  })

  it('solo: every spot moving head points at the guitarist, within 2°', () => {
    const p = withProgram(typedProject(typedSong([['couplet', 4], ['solo', 8]], 'metal')))
    const spots = p.fixtures.filter((f) => f.role === 'mobile-spot')
    expect(spots.length).toBeGreaterThan(0)
    for (const beat of [17, 30, 45]) {
      // Wherever the solo takes them.
      const { x, z } = moveAt(p, GUITARIST.id, beat) ?? GUITARIST.position
      const target = { x, y: SOLO_AIM_HEIGHT, z }
      for (const f of spots) {
        const s = evaluateFixtureState(p, f.id, beat)
        expect(s.intensity).toBeGreaterThan(0)
        expect(aimError(s.pan, s.tilt, f.position, target)).toBeLessThan(2)
        const a = aimAt(f, target)
        expect(Math.abs(s.pan - a.pan)).toBeLessThan(2)
        expect(Math.abs(s.tilt - a.tilt)).toBeLessThan(2)
      }
    }
  })

  it('solo: a bassist whose second instrument is a guitar is the soloist', () => {
    const bass = { ...member('Basse2', 'basse', { x: 2, y: 0, z: -2.5 }), second: { instrument: 'guitare' as const, side: 'gauche' as const } }
    const p = withProgram(typedProject(typedSong([['couplet', 4], ['solo', 8]], 'metal'), { members: [SINGER, bass] }))
    const { x, z } = moveAt(p, bass.id, 30)!
    expect(z).toBeGreaterThan(-2.5)
    const target = { x, y: SOLO_AIM_HEIGHT, z }
    for (const f of p.fixtures.filter((x) => x.role === 'mobile-spot')) {
      const s = evaluateFixtureState(p, f.id, 30)
      expect(s.intensity).toBeGreaterThan(0)
      expect(aimError(s.pan, s.tilt, f.position, target)).toBeLessThan(2)
    }
  })

  it('solo without a guitarist: the spots follow the normal solo rule', () => {
    const p = typedProject(typedSong([['couplet', 4], ['solo', 8]], 'metal'), { members: [SINGER] })
    const prog = generateProgram(p)
    // Only the spots on the singer in the verse have their own line, silent in the solo.
    const own = prog.tracks.filter((t) => t.target.kind === 'fixture').flatMap((t) => t.lanes.flatMap((l) => l.clips))
    expect(own.length).toBeGreaterThan(0)
    expect(own.filter((c) => c.start >= 16)).toEqual([])
    expect(groupClips(p, prog, 'mobile-spot', 'movement', 16, 48).length).toBeGreaterThan(0)
  })

  it('the last bar before a new kind of section gets an accent', () => {
    const p = typedProject(typedSong([['couplet', 8], ['refrain', 8]], 'pop'))
    const prog = generateProgram(p)
    const accents = prog.tracks
      .flatMap((t) => t.lanes.filter((l) => l.param === 'intensity').flatMap((l) => l.clips))
      .filter((c) => c.start >= 28 && c.start < 32)
    expect(accents.length).toBeGreaterThan(0)
  })

  it('a free typed section has no rhythmic effect and no phrase cut', () => {
    const song = typedSong([['couplet', 4], ['refrain', 16], ['breakdown', 4]], 'metal')
    song.sections[1].free = true
    const p = typedProject(song)
    const prog = generateProgram(p)
    const inFree = allClips(prog).filter((c) => c.start >= 16 && c.start < 80)
    expect(inFree.length).toBeGreaterThan(0)
    for (const c of inFree) expect(EFFECTS[c.effectId].rhythmic, c.effectId).toBe(false)
    expect(groupClips(p, prog, 'mobile-wash', 'movement', 16, 80)).toHaveLength(1)
  })

  it('has no overlapping clips on a lane and stays within the song, for every genre', () => {
    for (const genre of ['metal', 'rock', 'pop', 'electro', 'hiphop', 'jazz', 'folk', 'autre'] as GenreId[]) {
      const song = typedSong(FULL, genre)
      const end = song.sections[song.sections.length - 1].end
      const prog = generateProgram(typedProject(song))
      for (const t of prog.tracks) {
        for (const l of t.lanes) {
          const sorted = [...l.clips].sort((a, b) => a.start - b.start)
          sorted.forEach((c, i) => {
            expect(c.length).toBeGreaterThan(0)
            expect(c.start).toBeGreaterThanOrEqual(0)
            expect(c.start + c.length).toBeLessThanOrEqual(end + 1e-9)
            expect(EFFECTS[c.effectId].param).toBe(l.param)
            if (i > 0) expect(c.start).toBeGreaterThanOrEqual(sorted[i - 1].start + sorted[i - 1].length - 1e-9)
          })
        }
      }
    }
  })
})

describe('sectionPhrases', () => {
  const sec = (start: number, end: number): Section => ({ id: 'x', name: 'x', kind: 'couplet', start, end, free: false })

  it('cuts 4-bar phrases in 4/4', () => {
    expect(sectionPhrases(constantGrid(120, 60), sec(16, 80), 4)).toEqual([[16, 32], [32, 48], [48, 64], [64, 80]])
  })

  it('follows the grid meter (3/4) and keeps a short last phrase', () => {
    const grid = setMeterFrom(constantGrid(120, 60), 0, 3, 4)
    expect(sectionPhrases(grid, sec(0, 30), 4)).toEqual([[0, 12], [12, 24], [24, 30]])
  })

  it('counts felt bars in a half-time section', () => {
    const grid = { ...constantGrid(120, 60), tempoMarkers: [{ id: 'm', atBeat: 16, ratio: 0.5, kind: 'feel' as const }] }
    expect(sectionPhrases(grid, sec(16, 80), 4)).toEqual([[16, 48], [48, 80]])
  })

  it('a short realignment bar stays inside its phrase', () => {
    // 4/4, then a 2-beat bar at 16, then 4/4 again from 18.
    const grid = setMeterFrom(setMeterFrom(constantGrid(120, 60), 16, 2, 4), 18, 4, 4)
    expect(sectionPhrases(grid, sec(0, 34), 4)).toEqual([[0, 18], [18, 34]])
  })
})

describe('aimAt', () => {
  const origin = { x: 0, y: 5, z: 0 }
  it('straight down', () => {
    expect(aimAt(hangingSpot(origin), { x: 0, y: 0, z: 0 }).tilt).toBeCloseTo(-90, 6)
  })
  it('toward the back of the stage, level', () => {
    const a = aimAt(hangingSpot(origin), { x: 0, y: 5, z: -3 })
    expect(a.pan).toBeCloseTo(0, 6)
    expect(a.tilt).toBeCloseTo(0, 6)
  })
  it('toward +x, level', () => {
    const a = aimAt(hangingSpot(origin), { x: 3, y: 5, z: 0 })
    expect(a.pan).toBeCloseTo(90, 6)
    expect(a.tilt).toBeCloseTo(0, 6)
  })
  it('toward the audience, 45° down, with the pan nearest the rest aim', () => {
    const a = aimAt(hangingSpot(origin, { pan: 170, tilt: -45 }), { x: 0, y: 2, z: 3 })
    expect(a.pan).toBeCloseTo(180, 6)
    expect(a.tilt).toBeCloseTo(-45, 6)
    const b = aimAt(hangingSpot(origin, { pan: -170, tilt: -45 }), { x: 0, y: 2, z: 3 })
    expect(b.pan).toBeCloseTo(-180, 6)
  })
  it('a floor moving head aims from its raised pivot, not from the floor', () => {
    const f: Fixture = { ...hangingSpot({ x: 0, y: 0.2, z: 0 }), typeId: 'lyre-beam', role: 'mobile-beam', mount: 'sol' }
    expect(aimAt(f, { x: 0, y: 0.2, z: -10 }).tilt).toBeLessThan(-0.5)
  })
})
