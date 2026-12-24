import { describe, expect, it } from 'vitest'
import { blackoutStart, generateProgram } from '@core/autoprog/generate'
import { GENRE_STYLES } from '@core/autoprog/styles'
import { generateSection, sectionWriteRange } from '@core/autoprog/generateSection'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type {
  Clip, Fixture, GenreId, Instrument, Member, ParamId, Program, Project, Section, SectionKind, Song, Track, Vec3
} from '@core/model/types'
import { SECTION_KINDS } from '@core/model/sectionKinds'
import { lookFromId } from '@core/model/memberLook'

function typedSong(spec: [SectionKind, number][], genre: GenreId = 'metal'): Song {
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
    genre, mainColor: { r: 0.55, g: 0.1, b: 1 }, mainColorCustom: true, programSeed: 1234, baseBpm: 120
  }
}

function member(name: string, instrument: Instrument, position: Vec3): Member {
  return { id: name, name, instrument, position, rotationY: 0, sings: false, second: null, look: lookFromId('x') }
}

function project(spec: [SectionKind, number][], genre: GenreId = 'metal'): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = [
    member('Chant', 'chant', { x: 0.5, y: 0, z: -2.1 }),
    member('Guitare', 'guitare', { x: -3, y: 0, z: -2.1 })
  ]
  p.song = typedSong(spec, genre)
  return p
}

const SPEC: [SectionKind, number][] = [
  ['intro', 4], ['couplet', 8], ['refrain', 8], ['pont', 4], ['couplet', 4], ['refrain', 8], ['outro', 4]
]
// s2 = first refrain: beats 48..80.

const sameTarget = (a: Track, b: Track): boolean => a.target.kind === b.target.kind && a.target.id === b.target.id

/**
 * Clips of every lane (or of the lanes `only` keeps) overlapping [from, to), cut to it, ids
 * removed, keyed by track target and lane.
 */
function clipsIn(prog: Program, from: number, to: number, only?: (p: ParamId) => boolean): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {}
  for (const t of prog.tracks) {
    for (const l of t.lanes) {
      if (only && !only(l.param)) continue
      const list = l.clips
        .filter((c) => c.start + c.length > from + 1e-9 && c.start < to - 1e-9)
        .map((c) => {
          const start = Math.max(c.start, from)
          const end = Math.min(c.start + c.length, to)
          return { effectId: c.effectId, start, length: end - start, params: c.params }
        })
        .sort((a, b) => a.start - b.start || a.effectId.localeCompare(b.effectId))
      if (list.length) out[`${t.target.kind}:${t.target.id}:${l.param}`] = list
    }
  }
  return out
}

function lit(p: Project, beat: number): Fixture[] {
  return p.fixtures.filter((f) => evaluateFixtureState(p, f.id, beat).intensity > 0)
}

/** A hand-made program on the first group: clips across the refrain bounds, keyframes in and out. */
function handProgram(p: Project): Program {
  const g = p.groups[0]
  const clip = (id: string, start: number, length: number): Clip => ({
    id, effectId: 'niveau', start, length, params: { level: 0.3 }
  })
  return {
    tracks: [{
      id: 'T1', target: { kind: 'group', id: g.id }, expanded: true,
      lanes: [{
        param: 'intensity',
        clips: [clip('before', 0, 40), clip('across-start', 40, 16), clip('inside', 60, 4), clip('across-end', 76, 8), clip('after', 84, 8)],
        keyframes: [
          { id: 'k-out', beat: 20, value: 0.5, curve: 'linear' },
          { id: 'k-in', beat: 50, value: 0.5, curve: 'linear' },
          { id: 'k-end', beat: 80, value: 0.5, curve: 'linear' }
        ]
      }]
    }]
  }
}

describe('generateSection', () => {
  it('gives for the section exactly the clips of the full generation, ids aside', () => {
    const p = project(SPEC)
    p.program = handProgram(p)
    const out = generateSection(p, 's2')
    expect(clipsIn(out, 48, 80)).toEqual(clipsIn(generateProgram(p), 48, 80))
    // Also from an empty program, and from a full one with another seed.
    p.program = { tracks: [] }
    expect(clipsIn(generateSection(p, 's2'), 48, 80)).toEqual(clipsIn(generateProgram(p), 48, 80))
    const q = structuredClone(p)
    q.song!.programSeed = 99
    p.program = generateProgram(q)
    expect(clipsIn(generateSection(p, 's2'), 48, 80)).toEqual(clipsIn(generateProgram(p), 48, 80))
  })

  it('leaves everything outside the range untouched, cuts the clips across its bounds, drops keyframes inside', () => {
    const p = project(SPEC)
    p.program = handProgram(p)
    const before = p.program.tracks[0]
    const out = generateSection(p, 's2')
    const track = out.tracks.find((t) => sameTarget(t, before))!
    const lane = track.lanes.find((l) => l.param === 'intensity')!
    const byId = new Map(lane.clips.map((c) => [c.id, c]))
    expect(byId.get('before')).toEqual(before.lanes[0].clips[0])
    expect(byId.get('after')).toEqual(before.lanes[0].clips[4])
    expect(byId.get('across-start')).toEqual({ ...before.lanes[0].clips[1], length: 8 })
    expect(byId.has('inside')).toBe(false)
    const tail = lane.clips.find((c) => c.start === 80 && c.params.level === 0.3)!
    expect(tail).toMatchObject({ effectId: 'niveau', length: 4 })
    expect(lane.keyframes.map((k) => k.id)).toEqual(['k-out', 'k-end'])
    // Nothing outside [48, 80) differs, on any lane.
    expect(clipsIn(out, 0, 48)).toEqual(clipsIn(p.program, 0, 48))
    expect(clipsIn(out, 80, 112)).toEqual(clipsIn(p.program, 80, 112))
    // No overlap on any lane.
    for (const t of out.tracks) for (const l of t.lanes) {
      const sorted = [...l.clips].sort((a, b) => a.start - b.start)
      sorted.forEach((c, i) => {
        if (i > 0) expect(c.start).toBeGreaterThanOrEqual(sorted[i - 1].start + sorted[i - 1].length - 1e-9)
      })
    }
    // The project is not mutated.
    expect(p.program.tracks[0]).toBe(before)
    expect(before.lanes[0].clips).toHaveLength(5)
  })

  it('another seed gives other lights for the section', () => {
    const p = project(SPEC)
    const q = structuredClone(p)
    q.song!.programSeed = 99
    expect(clipsIn(generateSection(p, 's2'), 48, 80)).not.toEqual(clipsIn(generateSection(q, 's2'), 48, 80))
  })

  it('the lights of a section do not depend on the sections before it', () => {
    const p = project(SPEC)
    const q = structuredClone(p)
    // Cut the intro in two: one more section before the refrains.
    const intro = q.song!.sections[0]
    q.song!.sections.splice(1, 0, { ...intro, id: 'extra', start: 8 })
    intro.end = 8
    for (const [from, to] of [[48, 80], [96, 128]]) {
      expect(clipsIn(generateProgram(q), from, to)).toEqual(clipsIn(generateProgram(p), from, to))
    }
  })

  it('a breakdown owns the blackout beat before it, on the intensity lanes, when the style asks for it', () => {
    const p = project([['couplet', 8], ['refrain', 8], ['couplet', 8]], 'metal')
    expect(sectionWriteRange(p, 's1')).toEqual({ start: 32, end: 64, intensity: { start: 32, end: 64 } })
    p.program = generateProgram(p)
    // The refrain becomes a breakdown: regenerating it darkens the beat before it.
    p.song!.sections[1].kind = 'breakdown'
    expect(sectionWriteRange(p, 's1')).toEqual({ start: 32, end: 64, intensity: { start: 31, end: 64 } })
    expect(sectionWriteRange(p, 's0')).toEqual({ start: 0, end: 32, intensity: { start: 0, end: 31 } })
    expect(lit(p, 31.5).length).toBeGreaterThan(0)
    const before = structuredClone(p.program)
    p.program = generateSection(p, 's1')
    expect(lit(p, 31.5)).toHaveLength(0)
    expect(lit(p, 30.5).length).toBeGreaterThan(0)
    expect(clipsIn(p.program, 0, 31)).toEqual(clipsIn(before, 0, 31))
    // Pop has no blackout before a breakdown.
    p.song!.genre = 'pop'
    expect(sectionWriteRange(p, 's1')).toEqual({ start: 32, end: 64, intensity: { start: 32, end: 64 } })
  })

  it('regenerating a breakdown leaves the colour and movement clips of the section before it unchanged', () => {
    const p = project([['couplet', 8], ['refrain', 8], ['couplet', 8]], 'metal')
    p.program = generateProgram(p)
    p.song!.sections[1].kind = 'breakdown'
    const before = p.program
    const out = generateSection(p, 's1')
    const notIntensity = (param: ParamId): boolean => param !== 'intensity'
    expect(clipsIn(out, 0, 32, notIntensity)).toEqual(clipsIn(before, 0, 32, notIntensity))
    // Bit for bit: same clips, same ids, same order, up to the section start.
    for (const t of before.tracks) {
      const o = out.tracks.find((x) => sameTarget(x, t))!
      for (const l of t.lanes.filter((x) => x.param !== 'intensity')) {
        const kept = (c: Clip): boolean => c.start + c.length <= 32 + 1e-9
        expect(o.lanes.find((x) => x.param === l.param)!.clips.filter(kept)).toEqual(l.clips.filter(kept))
      }
    }
    // And still the full generation inside its ranges.
    const full = generateProgram(p)
    expect(clipsIn(out, 32, 64, notIntensity)).toEqual(clipsIn(full, 32, 64, notIntensity))
    const intensity = (param: ParamId): boolean => param === 'intensity'
    expect(clipsIn(out, 31, 64, intensity)).toEqual(clipsIn(full, 31, 64, intensity))
  })

  it('the write range and the generator share one blackout rule, for every genre and pair of kinds', () => {
    for (const genre of Object.keys(GENRE_STYLES) as GenreId[]) {
      for (const a of ['couplet', 'silence', 'breakdown', 'autre'] as SectionKind[]) {
        for (const { id: b } of SECTION_KINDS) {
          const p = project([[a, 4], ['couplet', 4]], genre)
          p.program = generateProgram(p)
          const old = p.program
          p.song!.sections[1].kind = b
          const [s0, s1] = p.song!.sections
          const owns = blackoutStart(s0, s1, GENRE_STYLES[genre]) !== null
          const label = `${genre} ${a} -> ${b}`
          expect(sectionWriteRange(p, 's1').intensity.start, label).toBe(owns ? 15 : 16)
          expect(sectionWriteRange(p, 's0').intensity.end, label).toBe(owns ? 15 : 16)
          // The blackout beat after regenerating: the full generation's when owned, else untouched.
          const out = generateSection(p, 's1')
          const intensity = (param: ParamId): boolean => param === 'intensity'
          const want = owns ? generateProgram(p) : old
          expect(clipsIn(out, 15, 16, intensity), label).toEqual(clipsIn(want, 15, 16, intensity))
          if (owns) expect(lit({ ...p, program: out }, 15.5), label).toHaveLength(0)
        }
      }
    }
  })

  it('a new seed changes the lights of every section of the song', () => {
    const p = project(SPEC)
    const q = structuredClone(p)
    q.song!.programSeed = 99
    const a = generateProgram(p)
    const b = generateProgram(q)
    for (const s of p.song!.sections) {
      expect(clipsIn(a, s.start, s.end), s.id).not.toEqual(clipsIn(b, s.start, s.end))
    }
  })

  it('keeps the order of the clips outside the range, even when it is not sorted', () => {
    const p = project(SPEC)
    p.program = handProgram(p)
    const lane = p.program.tracks[0].lanes[0]
    lane.clips = [lane.clips[4], lane.clips[0]] // 'after' (84) before 'before' (0)
    const out = generateSection(p, 's2')
    const ids = out.tracks.find((t) => sameTarget(t, p.program.tracks[0]))!.lanes[0].clips.map((c) => c.id)
    expect(ids.indexOf('after')).toBeLessThan(ids.indexOf('before'))
  })

  it('adds the own track a silence needs (the douche) when the program lacks it', () => {
    const p = project([['refrain', 4], ['couplet', 4], ['refrain', 4]])
    p.program = generateProgram(p)
    p.program.tracks = p.program.tracks.filter((t) => t.target.kind === 'group')
    const tracks = p.program.tracks.length
    p.song!.sections[1].kind = 'silence'
    p.program = generateSection(p, 's1')
    expect(p.program.tracks.length).toBe(tracks + 1)
    const on = lit(p, 24)
    expect(on).toHaveLength(1)
    expect(on[0].role).toBe('mobile-spot')
  })
})

describe('generateSection and the special effects (Review Focus 5)', () => {
  /** SPEC with both refrains high (flames in metal) and the other sections low. */
  function pyroProject(): Project {
    const p = project(SPEC)
    p.song!.energyPerBeat = p.song!.energyPerBeat.map((_, b) =>
      b >= 48 && b < 80 ? 0.9 : b >= 112 && b < 144 ? 0.95 : 0.5
    )
    return p
  }
  const tir = (param: ParamId): boolean => param === 'tir'

  /** « Tir » clips of the confetti cannon's tracks. */
  function salvos(p: Project, prog: Program): Clip[] {
    const cannon = p.fixtures.find((f) => f.typeId === 'confettis')!.id
    return prog.tracks
      .filter((t) =>
        t.target.kind === 'fixture'
          ? t.target.id === cannon
          : p.groups.find((g) => g.id === t.target.id)!.fixtureIds.includes(cannon)
      )
      .flatMap((t) => t.lanes.filter((l) => l.param === 'tir').flatMap((l) => l.clips))
  }

  it('regenerating the last refrain gives it the shots of the full generation', () => {
    const p = pyroProject()
    const full = generateProgram(p)
    const shots = clipsIn(full, 112, 144, tir)
    // Flames (start + alternance), sparks, confettis.
    expect(Object.values(shots).flat()).toHaveLength(4)
    for (const program of [{ tracks: [] }, handProgram(p), full]) {
      p.program = program
      expect(clipsIn(generateSection(p, 's5'), 112, 144, tir)).toEqual(shots)
    }
  })

  it('regenerating another refrain never adds a confetti salvo', () => {
    const p = pyroProject()
    const full = generateProgram(p)
    expect(salvos(p, full).map((c) => c.start)).toEqual([112])
    p.program = { tracks: [] }
    expect(salvos(p, generateSection(p, 's2'))).toEqual([])
    p.program = full
    const out = generateSection(p, 's2')
    expect(salvos(p, out).map((c) => c.start)).toEqual([112])
    // The first refrain still gets its own shots (flames at its start).
    expect(clipsIn(out, 48, 80, tir)).toEqual(clipsIn(full, 48, 80, tir))
    expect(Object.values(clipsIn(full, 48, 80, tir)).flat()).toHaveLength(1)
  })
})

describe('generateSection keeps one confetti salvo after a structure change', () => {
  // couplet 0-32, refrain 32-64, couplet 64-96, pont 96-128.
  const FOUR: [SectionKind, number][] = [['couplet', 8], ['refrain', 8], ['couplet', 8], ['pont', 8]]

  function cannonTrack(p: Project, prog: Program): Track {
    const cannon = p.fixtures.find((f) => f.typeId === 'confettis')!.id
    return prog.tracks.find((t) =>
      t.target.kind === 'fixture' ? t.target.id === cannon : p.groups.find((g) => g.id === t.target.id)!.fixtureIds.includes(cannon)
    )!
  }
  const salvoStarts = (p: Project, prog: Program): number[] =>
    cannonTrack(p, prog).lanes.find((l) => l.param === 'tir')!.clips.map((c) => c.start).sort((a, b) => a - b)

  it('a later section turned into the last refrain takes the generated salvo, the old one goes', () => {
    const p = project(FOUR, 'rock')
    p.program = generateProgram(p)
    expect(salvoStarts(p, p.program)).toEqual([32])
    p.song!.sections[3].kind = 'refrain'
    expect(salvoStarts(p, generateSection(p, 's3'))).toEqual([96])
  })

  it('a hand-placed confetti clip survives, and a section without the salvo removes nothing', () => {
    const p = project(FOUR, 'rock')
    p.program = generateProgram(p)
    const lane = cannonTrack(p, p.program).lanes.find((l) => l.param === 'tir')!
    // In the second couplet, outside the ranges regenerated below.
    lane.clips.push({ id: 'hand', effectId: 'tir', start: 72, length: 1, params: { hauteur: 3, couleurs: 'multi', mode: 'ensemble' } })
    // Regenerating a section that gets no salvo leaves the salvo of the last refrain alone.
    expect(salvoStarts(p, generateSection(p, 's0'))).toEqual([32, 72])
    p.song!.sections[3].kind = 'refrain'
    const out = generateSection(p, 's3')
    expect(salvoStarts(p, out)).toEqual([72, 96])
    expect(cannonTrack(p, out).lanes.find((l) => l.param === 'tir')!.clips.find((c) => c.id === 'hand')).toEqual(
      lane.clips.find((c) => c.id === 'hand')
    )
  })

  it('generated salvos carry the « auto » marker, the other shots do not', () => {
    const p = project(FOUR, 'rock')
    const prog = generateProgram(p)
    const cannon = cannonTrack(p, prog)
    expect(cannon.lanes.find((l) => l.param === 'tir')!.clips.map((c) => c.params.auto)).toEqual([1])
    // The other special effects carry no marker.
    const others = prog.tracks
      .filter((t) => t !== cannon)
      .flatMap((t) => t.lanes.filter((l) => l.param === 'tir').flatMap((l) => l.clips))
    expect(others.length).toBeGreaterThan(0)
    for (const c of others) expect(c.params.auto).toBeUndefined()
  })

  it('regenerating a section never splits a hand-placed confetti clip across its bound', () => {
    const p = project(FOUR, 'rock')
    p.program = generateProgram(p)
    const lane = cannonTrack(p, p.program).lanes.find((l) => l.param === 'tir')!
    // Starts in the first couplet (0-32) and sticks out into the refrain; one starts before, one inside.
    lane.clips.push({ id: 'cross', effectId: 'tir', start: 30, length: 4, params: { hauteur: 3, couleurs: 'multi', mode: 'ensemble' } })
    lane.clips.push({ id: 'inside', effectId: 'tir', start: 10, length: 1, params: { hauteur: 3, couleurs: 'multi', mode: 'ensemble' } })
    const out = generateSection(p, 's0')
    const clips = cannonTrack(p, out).lanes.find((l) => l.param === 'tir')!.clips
    // A clip starting inside the range goes with the range; no new clip starts at the bound.
    expect(clips.find((c) => c.id === 'inside')).toBeUndefined()
    expect(clips.find((c) => c.id === 'cross')).toBeUndefined()
    expect(clips.map((c) => c.start).filter((s) => s >= 32 - 1e-6 && s < 33)).toEqual([32])
    // A clip starting before the range and ending inside it is kept whole.
    const q = project(FOUR, 'rock')
    q.program = generateProgram(q)
    const l2 = cannonTrack(q, q.program).lanes.find((l) => l.param === 'tir')!
    l2.clips.push({ id: 'before', effectId: 'tir', start: 31, length: 3, params: { hauteur: 3, couleurs: 'multi', mode: 'ensemble' } })
    const kept = cannonTrack(q, generateSection(q, 's1')).lanes.find((l) => l.param === 'tir')!.clips
    expect(kept.find((c) => c.id === 'before')).toEqual(l2.clips.find((c) => c.id === 'before'))
    expect(kept.filter((c) => c.start > 32 && c.start < 34)).toHaveLength(0)
  })
})
