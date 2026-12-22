import { describe, expect, it } from 'vitest'
import { copyPart, pastePart, sectionTarget } from '@core/project/partLighting'
import { clipboardText, parseClipboard } from '@core/project/timelineClipboard'
import { generateProgram } from '@core/autoprog/generate'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import { constantGrid } from '@core/time/beatGrid'
import type { Beat, GenreId, Instrument, Keyframe, Lane, Member, Project, Section, SectionKind } from '@core/model/types'

type Part = [SectionKind, number]
/** A lit song, its sections given with their length in beats. */
function show(parts: Part[], o: { genre?: GenreId; kit?: KitLevel; seed?: number } = {}): Project {
  const p = createEmptyProject('t')
  Object.assign(p, buildKit(o.kit ?? 'pro', p.stage))
  const member = (instrument: Instrument, x: number): Member => ({
    id: instrument, name: instrument, instrument, position: { x, y: 0, z: -2 }, rotationY: 0, sings: false, second: null, look: lookFromId(instrument)
  })
  p.members = [member('guitare', 2), member('chant', 0)]
  const total = parts.reduce((a, [, n]) => a + n, 0)
  let at = 0
  const sections: Section[] = parts.map(([kind, n], i) => ({ id: `s${i}`, name: kind, kind, start: at, end: (at += n), free: false }))
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: total / 2,
    grid: constantGrid(120, total / 2), sections, energyPerBeat: Array.from({ length: total }, () => 0.6), kicks: [], mode: 'majeur',
    genre: o.genre ?? 'rock', mainColor: { r: 1, g: 0.3, b: 0 }, mainColorCustom: false, programSeed: o.seed ?? 1, baseBpm: 120
  }
  p.program = generateProgram(p)
  return p
}
/** Every light, to a millionth: the same effect elsewhere in the song differs by its roundings. */
const rounded = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x)))
const lightAt = (p: Project, beat: Beat): unknown => rounded(p.fixtures.map((f) => evaluateFixtureState(p, f.id, beat)))
/** Copies section `from` of `a` on section `to` of `b`. */
function transfer(a: Project, from: string, b: Project, to: string): Project {
  const board = parseClipboard(clipboardText(copyPart(a, from)))!
  return { ...b, program: pastePart(b, board, sectionTarget(b, to)).program! }
}
const sectionOf = (p: Project, id: string): Section => p.song!.sections.find((s) => s.id === id)!
const STEP = 0.43
function expectSame(a: Project, from: Beat, b: Project, to: Beat, length: Beat): void {
  for (let t = 0.01; t < length; t += STEP) expect(lightAt(b, to + t), `à ${t}`).toEqual(lightAt(a, from + t))
}
const SONG: Part[] = [['intro', 16], ['couplet', 32], ['refrain', 32], ['solo', 32], ['silence', 16], ['refrain', 32], ['outro', 16]]

describe('the lighting of a whole part', () => {
  it.each(['rock', 'metal', 'electro', 'jazz'] as GenreId[])('%s: the same light on another part, nothing else changes', (genre) => {
    const p = show(SONG, { genre })
    const before = structuredClone(p)
    // Up to the last bar: its rise ends one beat earlier or later, with the blackout of the next part.
    for (const [from, to] of [['s2', 's5'], ['s3', 's2'], ['s1', 's3']]) {
      const after = transfer(p, from, p, to)
      const [a, b] = [sectionOf(p, from), sectionOf(p, to)]
      expectSame(p, a.start, after, b.start, 28)
      for (let t = 0.01; t < 176; t += 0.77) if (t < b.start || t >= b.end) expect(lightAt(after, t), `${from} → ${to} à ${t}`).toEqual(lightAt(p, t))
    }
    expect(p).toEqual(before)
  })

  it('to another song with the same kit', () => {
    const a = show(SONG)
    const b = show([['couplet', 32], ['refrain', 32], ['couplet', 32]], { genre: 'metal', seed: 7 })
    for (const from of ['s2', 's3']) expectSame(a, sectionOf(a, from).start, transfer(a, from, b, 's1'), 32, 31)
  })

  it('a shorter part is repeated to the end, a longer one is cut', () => {
    const p = show([['couplet', 16], ['refrain', 40], ['couplet', 8], ['outro', 16]])
    const longer = transfer(p, 's0', p, 's1')
    expectSame(p, 0, longer, 16, 15)
    expectSame(p, 0, longer, 32, 15)
    expectSame(p, 0, longer, 48, 7)
    const shorter = transfer(p, 's1', p, 's2')
    expectSame(p, 16, shorter, 56, 7)
    expect(lightAt(shorter, 65)).toEqual(lightAt(p, 65))
  })

  it('the blackout before the next part stays, and is not copied', () => {
    const p = show([['refrain', 16], ['breakdown', 16], ['refrain', 16], ['couplet', 16]], { genre: 'metal' })
    const dark = (x: Project, t: Beat): boolean => x.fixtures.every((f) => evaluateFixtureState(x, f.id, t).intensity === 0)
    expect(dark(p, 15.5)).toBe(true)
    expect(dark(p, 47.5)).toBe(false)
    expect(dark(transfer(p, 's2', p, 's0'), 15.5)).toBe(true)
    expect(dark(transfer(p, 's0', p, 's2'), 47.5)).toBe(false)
  })

  it('blocks across the bounds are cut, on both sides', () => {
    const p = show([['couplet', 16], ['couplet', 16], ['couplet', 16]])
    const track = p.program.tracks[0]
    const lane = (x: Project): Lane => x.program.tracks[0].lanes[0]
    p.program.tracks = [{ ...track, lanes: [{ param: 'intensity', keyframes: [], clips: [
      { id: 'a', effectId: 'niveau', start: 4, length: 20, params: { level: 0.3 } },
      { id: 'b', effectId: 'niveau', start: 28, length: 16, params: { level: 0.8 } }
    ] }] }]
    const got = lane(transfer(p, 's1', p, 's2')).clips
    const spans = got.map((c) => [c.start, c.start + c.length, c.params.level]).sort((x, y) => (x[0] as number) - (y[0] as number))
    expect(spans).toEqual([[4, 24, 0.3], [28, 32, 0.8], [32, 40, 0.3], [44, 48, 0.8]])
    expect(new Set(got.map((c) => c.id)).size).toBe(4)
  })

  it('a curve keeps its shape inside the part, and outside it', () => {
    const p = show([['couplet', 16], ['couplet', 16], ['couplet', 16], ['couplet', 16]])
    const k = (beat: Beat, value: number): Keyframe => ({ id: `k${beat}`, beat, value, curve: 'linear' })
    const at = (x: Project, beat: Beat): number => evaluateFixtureState(x, x.groups[0].fixtureIds[0], beat).intensity
    const track = { ...p.program.tracks[0], target: { kind: 'group' as const, id: p.groups[0].id } }
    p.program.tracks = [{ ...track, lanes: [{ param: 'intensity', clips: [], keyframes: [k(0, 0), k(32, 1), k(64, 0)] }] }]
    const after = transfer(p, 's1', p, 's2')
    for (const t of [0, 3, 8, 15]) expect(at(after, 32 + t)).toBeCloseTo(at(p, 16 + t), 5)
    for (const t of [2, 16, 25, 31, 48, 50, 60]) expect(at(after, t), `${t}`).toBeCloseTo(at(p, t), 5)
  })

  it('an unlit part puts the lights out, there and nowhere else', () => {
    const p = show([['couplet', 16], ['refrain', 16], ['couplet', 16]])
    for (const t of p.program.tracks) for (const l of t.lanes) l.clips = l.clips.filter((c) => c.start >= 16)
    const after = transfer(p, 's0', p, 's1')
    expect(after.fixtures.every((f) => evaluateFixtureState(after, f.id, 20).intensity === 0)).toBe(true)
    expect(lightAt(after, 40)).toEqual(lightAt(p, 40))
  })

  it('to a rig that has more lights: the others keep their own lighting; fewer: counted as left out', () => {
    const small = show([['couplet', 16], ['refrain', 16]], { kit: 'debutant' })
    const big = show([['couplet', 16], ['refrain', 16]])
    const after = transfer(small, 's0', big, 's1')
    const beam = big.fixtures.find((f) => f.typeId === 'lyre-beam')!
    const par = big.fixtures.find((f) => f.typeId === 'par-led')!
    const smallPar = small.fixtures.find((f) => f.typeId === 'par-led')!
    for (const t of [16.5, 20, 27]) {
      expect(evaluateFixtureState(after, beam.id, t)).toEqual(evaluateFixtureState(big, beam.id, t))
      expect(rounded(evaluateFixtureState(after, par.id, t))).toEqual(rounded(evaluateFixtureState(small, smallPar.id, t - 16)))
    }
    const board = copyPart(big, 's1')
    const r = pastePart(small, board, sectionTarget(small, 's0'))
    expect(r.pasted).toBeGreaterThan(0)
    expect(r.pasted).toBeLessThan(board.clips.length + board.keyframes.length)
  })

  it('no light in common: nothing changes', () => {
    const a = show([['couplet', 16]])
    const b = { ...show([['couplet', 16]]), fixtures: [], groups: [], program: { tracks: [] } }
    expect(pastePart(b, copyPart(a, 's0'), sectionTarget(b, 's0'))).toEqual({ program: null, pasted: 0 })
  })

  it('a confetti shot that began before the part is not fired again', () => {
    const p = show([['couplet', 16], ['refrain', 16], ['couplet', 16]])
    const cannon = p.fixtures.find((f) => f.typeId === 'confettis')!
    p.program.tracks = [{ id: 't', target: { kind: 'fixture', id: cannon.id }, expanded: false, lanes: [{ param: 'tir', keyframes: [], clips: [
      { id: 'a', effectId: 'tir', start: 15, length: 4, params: {} }, { id: 'b', effectId: 'tir', start: 31, length: 4, params: {} }
    ] }] }]
    const clips = transfer(p, 's1', p, 's2').program.tracks[0].lanes[0].clips.map((c) => [c.start, c.length])
    expect(clips).toEqual([[15, 4], [31, 4], [47, 4]])
  })

  it('damaged sizes are refused', () => {
    const raw = JSON.parse(clipboardText(copyPart(show([['couplet', 16]]), 's0')))
    for (const part of [{ start: 0, length: 0 }, { start: 0, length: 1e-9 }, { start: -4, length: 16 }, { start: 0 }, 'x', { start: 0, length: 1e12 }])
      expect(parseClipboard(JSON.stringify({ ...raw, part }))).toBeNull()
  })
})
