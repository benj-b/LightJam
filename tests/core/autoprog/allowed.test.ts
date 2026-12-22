import { describe, expect, it } from 'vitest'
import { generateProgram } from '@core/autoprog/generate'
import { generateSection } from '@core/autoprog/generateSection'
import { AUTO_EFFECT_GROUPS } from '@core/autoprog/allowed'
import { EFFECTS } from '@core/effects/registry'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type { AutoEffectId, Clip, FixtureRole, GenreId, MoodId, Project, SectionKind } from '@core/model/types'

const GENRES: GenreId[] = ['metal', 'rock', 'pop', 'electro', 'hiphop', 'jazz', 'folk', 'autre']
const KINDS: SectionKind[] = ['intro', 'couplet', 'pre-refrain', 'refrain', 'couplet', 'refrain', 'solo', 'autre', 'breakdown', 'refrain', 'outro']
// A breakdown right before the last chorus: CO₂.
const LEN = 32
const ALL = AUTO_EFFECT_GROUPS.flatMap((g) => g.effects.map((e) => e.id))
const LIGHTS: FixtureRole[] = ['contre-jour', 'mobile-wash', 'mobile-spot', 'mobile-beam', 'decor']

interface Opts { mood?: MoodId; seed?: number; ungroup?: boolean; white?: boolean; kit?: KitLevel; free?: boolean }
function project(genre: GenreId, autoExcluded: AutoEffectId[], o: Opts = {}): Project {
  const p = createEmptyProject('t')
  const kit = buildKit(o.kit ?? 'pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = o.ungroup ? [] : kit.groups
  const beats = KINDS.length * LEN
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: o.mood ?? 'energique', audioFileName: 'a.wav',
    durationSec: beats / 2, grid: constantGrid(120, beats / 2),
    sections: KINDS.map((kind, i) => ({ id: `s${i}`, name: kind, kind, start: i * LEN, end: (i + 1) * LEN, free: o.free ?? false })),
    energyPerBeat: Array.from({ length: beats }, (_, b) => ({ couplet: 0.3, refrain: 0.9 } as Record<string, number>)[KINDS[Math.floor(b / LEN)]] ?? 0.6),
    kicks: Array.from({ length: beats }, (_, b) => b), mode: 'majeur', genre,
    mainColor: o.white ? { r: 1, g: 1, b: 1 } : { r: 1, g: 0.3, b: 0 }, mainColorCustom: false,
    programSeed: o.seed ?? 1, baseBpm: 120, ...(autoExcluded.length ? { autoExcluded } : {})
  }
  p.program = generateProgram(p)
  return p
}
interface Placed extends Clip { role: FixtureRole; param: string; what: AutoEffectId | string }
function placed(p: Project): Placed[] {
  return p.program.tracks.flatMap((t) => {
    const id = t.target.kind === 'group' ? p.groups.find((g) => g.id === t.target.id)!.fixtureIds[0] : t.target.id
    const f = p.fixtures.find((x) => x.id === id)!
    return t.lanes.flatMap((l) => l.clips.map((c) => ({ ...c, role: f.role, param: l.param, what: c.effectId === 'tir' ? f.typeId : c.effectId })))
  })
}
const used = (p: Project, keep: (c: Placed) => boolean = () => true): Set<string> => new Set(placed(p).filter(keep).map((c) => c.what))
const bare = (p: Project): string => JSON.stringify(placed(p).map(({ id: _id, ...c }) => c))
const group = (label: string): AutoEffectId[] => AUTO_EFFECT_GROUPS.find((g) => g.label === label)!.effects.map((e) => e.id)
/** Mean intensity of the regular lights in section `i`, but for its last bar. */
function mean(p: Project, i: number, role?: FixtureRole, step = 0.61): number {
  const lights = p.fixtures.filter((f) => (role ? f.role === role : LIGHTS.includes(f.role)))
  let [sum, n] = [0, 0]
  for (let b = i * LEN; b < (i + 1) * LEN - 5; b += step) for (const f of lights) {
    sum += evaluateFixtureState(p, f.id, b).intensity
    n++
  }
  return sum / n
}

describe('automatic lighting without the refused effects', () => {
  it('offers every effect the automatic lighting uses, but the basic ones', () => {
    const seen = new Set<string>()
    for (const g of GENRES) for (const mood of ['joyeux', 'planant'] as const) for (const seed of [1, 2, 3]) used(project(g, [], { mood, seed })).forEach((e) => seen.add(e))
    for (const base of ['niveau', 'montee', 'descente', 'couleur-fixe', 'fondu-couleur', 'position-fixe']) {
      seen.delete(base)
      expect(ALL).not.toContain(base)
    }
    expect([ALL.filter((e) => !seen.has(e)), [...seen].filter((e) => !(ALL as string[]).includes(e))]).toEqual([[], []])
  })

  it('never uses a refused effect, whatever is refused', () => {
    const sets: AutoEffectId[][] = [ALL, ...ALL.map((e) => [e]), ...ALL.map((e) => ALL.filter((x) => x !== e)), ...AUTO_EFFECT_GROUPS.map((g) => g.effects.map((e) => e.id))]
    for (const g of GENRES) for (const mood of ['joyeux', 'planant'] as const) for (const set of sets) {
      const found = used(project(g, set, { mood }))
      expect(set.filter((e) => found.has(e)), `${g} ${mood} sans ${set}`).toEqual([])
    }
  })

  it('leaves no hole: colour, level and aim stay covered, without overlap', () => {
    for (const g of GENRES) for (const o of [{}, { ungroup: true }, { white: true }, { mood: 'planant' as const }]) for (const set of [ALL, group('Intensité'), group('Couleur'), group('Mouvement')]) {
      const [p, full] = [project(g, set, o), project(g, [], o)]
      const cover = (x: Project): Record<string, number> => {
        const out: Record<string, number> = {}
        for (const c of placed(x)) if (LIGHTS.includes(c.role) && c.param !== 'strobe' && c.start >= LEN /* beams move unlit in the intro */) out[`${c.role} ${c.param}`] = (out[`${c.role} ${c.param}`] ?? 0) + c.length
        return out
      }
      const [a, b] = [cover(p), cover(full)]
      for (const k of Object.keys(b)) expect(a[k], `${g} ${k}`).toBeGreaterThan(b[k] - 1e-4)
      for (const t of p.program.tracks) for (const l of t.lanes) {
        const cs = [...l.clips].sort((x, y) => x.start - y.start)
        for (let i = 1; i < cs.length; i++) expect(cs[i].start).toBeGreaterThanOrEqual(cs[i - 1].start + cs[i - 1].length - 1e-6)
      }
    }
  })

  it('keeps moving heads moving in the choruses while one movement is allowed', () => {
    for (const g of GENRES) for (const keep of group('Mouvement')) {
      const p = project(g, group('Mouvement').filter((e) => e !== keep))
      for (const i of [3, 5, 9]) {
        const moves = placed(p).filter((c) => c.param === 'movement' && c.start >= i * LEN && c.start < (i + 1) * LEN)
        expect(new Set(moves.map((c) => c.effectId)), `${g} ${keep} ${i}`).toEqual(new Set([keep]))
      }
    }
  })

  it('a chorus stays brighter than a verse, the last one at least as bright as the first', () => {
    for (const g of GENRES) for (const mood of ['energique', 'planant'] as const) for (const set of [ALL, group('Intensité'), ...group('Intensité').map((e) => [e])]) {
      const p = project(g, set, { mood })
      const [verse, first, last] = [mean(p, 1), mean(p, 3), mean(p, 9)]
      expect(last - verse, `${g} ${mood} sans ${set}`).toBeGreaterThan(0.12)
      expect(last, `${g} ${mood} sans ${set}`).toBeGreaterThan(first - 0.05)
    }
  })

  it('a light outside any group is never turned off by a replacement', () => {
    for (const g of GENRES) for (const e of group('Intensité')) {
      const found = used(project(g, [e], { ungroup: true }), (c) => c.role !== 'strobe')
      expect(found.has('pair-impair') || found.has('scintillement'), `${g} sans ${e}`).toBe(false)
    }
  })

  it('a white main colour: no replacement between two identical colours', () => {
    for (const g of GENRES) for (const e of group('Couleur')) {
      for (const c of placed(project(g, [e], { white: true, mood: 'joyeux' }))) {
        if (/couleurs$/.test(c.effectId)) expect(c.params.color, `${g} sans ${e}`).not.toEqual(c.params.color2)
      }
    }
  })

  it('without the strobe, the strobe lights stay off; without the flash, no blinder but a rise before the choruses', () => {
    for (const g of GENRES) {
      const p = project(g, ['strobe-kicks'])
      expect(placed(p).filter((c) => c.role === 'strobe' && c.param === 'intensity').every((c) => c.params.level === 0), g).toBe(true)
      expect(placed(project(g, ['flash'])).filter((c) => c.role === 'blinder' && c.params.level !== 0), g).toEqual([])
    }
    const last = (set: AutoEffectId[]): Set<string> => new Set(placed(project('metal', set)).filter((c) => c.role === 'contre-jour' && c.param === 'intensity' && c.start >= 5 * LEN - 4 && c.start < 5 * LEN).map((c) => c.effectId))
    expect(last([])).toEqual(new Set(['flash']))
    expect(last(['flash'])).toEqual(new Set(['montee']))
  })

  it('a strobe light never stays lit, whatever is refused', () => {
    for (const g of GENRES) for (const set of [['pulsation-temps'], group('Intensité'), group('Intensité').filter((e) => e !== 'scintillement'), ALL.filter((e) => e !== 'strobe-kicks')] as AutoEffectId[][]) for (const ungroup of [true, false]) {
      const p = project(g, set, { ungroup })
      for (const f of p.fixtures.filter((x) => x.role === 'strobe')) for (const i of [3, 5, 8, 9]) for (let bar = 0; bar < 7; bar++) {
        const lit = Array.from({ length: 40 }, (_, k) => evaluateFixtureState(p, f.id, i * LEN + bar * 4 + k / 10).intensity)
        expect(lit.reduce((a, b) => a + b, 0) / 40, `${g} sans ${set}`).toBeLessThan(0.3)
        expect(Math.min(...lit), `${g} sans ${set}`).toBeLessThan(0.1)
      }
    }
    // The strobe is still there when another flashing light can carry it.
    expect(placed(project('metal', ['pulsation-temps'])).some((c) => c.what === 'strobe-kicks')).toBe(true)
  })

  it('white, grey or coloured, refusing what a light does not use leaves it alone', () => {
    const rest = (p: Project): string => JSON.stringify(placed(p).filter((c) => c.role !== 'pyro').map(({ id: _id, ...c }) => c))
    for (const g of GENRES) for (const seed of [1, 2, 3]) for (const white of [true, false]) {
      expect(rest(project(g, group('Effets spéciaux'), { seed, white })), `${g} ${white}`).toBe(rest(project(g, [], { seed, white })))
    }
  })

  it('a refused fan is replaced by a slow move, never by heads that snap', () => {
    for (const g of GENRES) for (const seed of [1, 2, 3]) {
      const p = project(g, ['eventail'], { seed })
      const usual = project(g, [], { seed })
      const snaps = (x: Project): number => placed(x).filter((c) => c.effectId === 'croises').reduce((sum, c) => sum + c.length, 0)
      expect(snaps(p), g).toBeLessThanOrEqual(snaps(usual))
      const count = (x: Project, e: string): number => placed(x).filter((c) => c.effectId === e).length
      if (count(usual, 'eventail') > 0) expect(count(p, 'balayage'), g).toBeGreaterThan(0)
    }
  })

  it('a calm song keeps slow LED bars without the sparkle', () => {
    for (const g of GENRES) {
      const bars = placed(project(g, ['scintillement'], { mood: 'planant' })).filter((c) => c.role === 'decor' && c.effectId === 'vague' && Math.floor(c.start / LEN) !== 8 /* the breakdown flickers */)
      expect(bars.length, g).toBeGreaterThan(0)
      expect(Math.min(...bars.map((c) => c.params.barsPerCycle as number)), g).toBeGreaterThanOrEqual(4)
    }
  })

  it('without any chase nor pulse, the LED bars of a chorus stay brighter than those of a bridge or a verse', () => {
    for (const g of GENRES) {
      const p = project(g, ALL)
      for (const i of [3, 5, 9]) expect(mean(p, i, 'decor'), `${g} ${i}`).toBeGreaterThan(Math.max(0.8, mean(p, 1, 'decor')))
    }
  })

  it('with a single effect left, the last chorus is not darker than the first, on every kit', () => {
    for (const g of GENRES) for (const kit of ['debutant', 'intermediaire', 'pro'] as const) for (const keep of group('Intensité')) {
      // Over several draws: one chorus may by chance get the brightest of its motifs.
      const drop = (set: AutoEffectId[]): number => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((sum, seed) => {
        const p = project(g, set, { kit, seed })
        return sum + (mean(p, 3, undefined, 2.37) - mean(p, 9, undefined, 2.37)) / 12
      }, 0)
      const d = drop(group('Intensité').filter((e) => e !== keep))
      if (d >= 0.1) expect(d, `${g} ${kit} ${keep}`).toBeLessThan(drop([]) + 0.05)
    }
  }, 30_000)

  it('refusing an effect leaves the lights that did not use it as they were', () => {
    const face = (p: Project): string => JSON.stringify(placed(p).filter((c) => c.role === 'face').map(({ id: _id, ...c }) => c))
    const moves = (p: Project): string => JSON.stringify(placed(p).filter((c) => c.param === 'movement').map(({ id: _id, ...c }) => c))
    for (const g of GENRES) {
      expect(face(project(g, ALL))).toBe(face(project(g, [])))
      expect(moves(project(g, group('Effets spéciaux'))), g).toBe(moves(project(g, [])))
    }
  })

  it('« Variante » still changes the choruses, and no phrase repeats the same thing twice', () => {
    for (const g of GENRES) for (const e of ALL) {
      const looks = new Set([1, 2, 3, 4, 5, 6].map((seed) => bare(project(g, [e], { seed }))))
      expect(looks.size, `${g} sans ${e}`).toBeGreaterThan(2)
    }
  })

  it('every replaced setting is known and within the limits of the inspector', () => {
    const LIMITS: Record<string, [number, number]> = {
      fond: [0, 1], depth: [0, 1], spread: [0, 1], density: [0, 1], level: [0, 1], from: [0, 1], to: [0, 1], amplitude: [0, 60],
      bars: [0.25, 8], barsPerTurn: [0.25, 8], barsPerSweep: [0.25, 16], /* the usual slow sweep of jazz and folk */ barsPerCycle: [0.25, 8], beatsPerStep: [0.25, 4]
    }
    const wrong = new Set<string>()
    for (const g of GENRES) for (const mood of ['joyeux', 'planant'] as const) for (const e of ALL) for (const keep of [true, false]) {
      for (const c of placed(project(g, keep ? ALL.filter((x) => x !== e) : [e], { mood }))) {
        if (c.effectId === 'tir') continue
        // One check at the end: thousands of clips.
        if (Object.keys(c.params).sort().join() !== Object.keys(EFFECTS[c.effectId].defaults).sort().join()) wrong.add(`${g} ${c.effectId} ${Object.keys(c.params)}`)
        for (const [k, v] of Object.entries(c.params)) {
          if (LIMITS[k] && !((v as number) >= LIMITS[k][0] && (v as number) <= LIMITS[k][1])) wrong.add(`${g} ${c.effectId} ${k} ${v}`)
        }
      }
    }
    expect([...wrong]).toEqual([])
  })

  it('a section without tempo and an « autre » section respect the choices too', () => {
    for (const g of GENRES) {
      expect(ALL.filter((e) => used(project(g, ALL, { free: true })).has(e))).toEqual([])
      expect(used(project(g, ['chenillard', 'pulsation-temps'], { free: true })).has('chenillard')).toBe(false)
    }
  })

  it('regenerating one section applies the choices there only', () => {
    const p = project('metal', [])
    p.song!.autoExcluded = ['strobe-kicks', 'pulsation-temps', 'flammes', 'confettis']
    const next = { ...p, program: generateSection(p, 's9') }
    const at = (x: Project, inside: boolean): Placed[] => placed(x).filter((c) => (c.start >= 9 * LEN && c.start < 10 * LEN) === inside)
    expect(at(p, true).some((c) => c.what === 'strobe-kicks' || c.what === 'flammes')).toBe(true)
    expect(at(next, true).filter((c) => p.song!.autoExcluded!.includes(c.what as AutoEffectId))).toEqual([])
    const strip = (cs: Placed[]): string[] => cs.map(({ id: _id, ...c }) => JSON.stringify(c)).sort()
    expect(strip(at(next, false).filter((c) => c.start < 9 * LEN - 1))).toEqual(strip(at(p, false).filter((c) => c.start < 9 * LEN - 1)))
  })
})
