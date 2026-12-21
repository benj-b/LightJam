import { describe, expect, it } from 'vitest'
import { generateProgram } from '@core/autoprog/generate'
import { chorusRank } from '@core/autoprog/signatures'
import { EFFECTS } from '@core/effects/registry'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import { createEmptyProject } from '@core/model/defaults'
import type { Clip, EffectId, FixtureRole, GenreId, MoodId, Project, Section, SectionKind } from '@core/model/types'

const NEW: ReadonlySet<EffectId> = new Set<EffectId>([
  'descente', 'vague', 'scintillement', 'pair-impair', 'respiration', 'arc-en-ciel',
  'chenillard-couleurs', 'alternance-couleurs', 'huit', 'ballyhoo', 'eventail', 'vague-tilt'
])
const GENRES: GenreId[] = ['metal', 'rock', 'pop', 'electro', 'hiphop', 'jazz', 'folk', 'autre']
const SONG: SectionKind[] = ['intro', 'couplet', 'refrain', 'couplet', 'refrain', 'pont', 'breakdown', 'refrain', 'outro']
const BARS = 8
const LEN = BARS * 4

interface Opts { ungroup?: FixtureRole[]; only?: FixtureRole[]; mood?: MoodId; seed?: number; kit?: KitLevel; custom?: boolean; free?: boolean; kinds?: SectionKind[]; bpm?: number; color?: { r: number; g: number; b: number } }

function project(genre: GenreId, o: Opts = {}): Project {
  const kinds = o.kinds ?? SONG
  const p = createEmptyProject('t')
  const kit = buildKit(o.kit ?? 'pro', p.stage)
  p.fixtures = kit.fixtures.filter((f) => !o.only || o.only.includes(f.role))
  p.groups = kit.groups.filter((g) => {
    const f = p.fixtures.find((x) => x.id === g.fixtureIds[0])
    return f !== undefined && !o.ungroup?.includes(f.role)
  })
  const beats = kinds.length * LEN
  const bpm = o.bpm ?? 120
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: o.mood ?? 'energique', audioFileName: 'a.wav',
    durationSec: (beats * 60) / bpm, grid: constantGrid(bpm, (beats * 60) / bpm),
    sections: kinds.map((kind, i) => ({ id: `s${i}`, name: kind, kind, start: i * LEN, end: (i + 1) * LEN, free: o.free ?? false })),
    energyPerBeat: Array(beats).fill(0.5), kicks: [], mode: 'majeur', genre,
    mainColor: o.color ?? { r: 1, g: 0.3, b: 0 }, mainColorCustom: o.custom ?? false, programSeed: o.seed ?? 1, baseBpm: bpm
  }
  p.program = generateProgram(p)
  return p
}

interface Placed extends Clip { role: FixtureRole; param: string }
/** Clips starting in section `i`, with the role and the lane they are on. */
function clips(p: Project, i: number): Placed[] {
  const s = p.song!.sections[i]
  return p.program.tracks.flatMap((t) => {
    const id = t.target.kind === 'group' ? p.groups.find((g) => g.id === t.target.id)!.fixtureIds[0] : t.target.id
    const role = p.fixtures.find((f) => f.id === id)!.role
    return t.lanes.flatMap((l) => l.clips.filter((c) => c.start >= s.start && c.start < s.end).map((c) => ({ ...c, role, param: l.param })))
  })
}
const fresh = (cs: Placed[]): Set<EffectId> => new Set(cs.map((c) => c.effectId).filter((e) => NEW.has(e)))
const seeds = Array.from({ length: 12 }, (_, i) => i + 1)

describe('chorusRank', () => {
  const rank = (kinds: SectionKind[]): (string | undefined)[] => {
    const s = kinds.map((kind, i) => ({ id: `s${i}`, name: '', kind, start: i, end: i + 1, free: false }))
    const r = chorusRank(s)
    return s.map((x) => r.get(x.id))
  }
  it('first, next ones, last; a single chorus counts as a next one', () => {
    expect(rank(['refrain', 'couplet', 'refrain', 'refrain', 'refrain'])).toEqual(['premier', undefined, 'suivant', 'suivant', 'dernier'])
    expect(rank(['refrain', 'refrain'])).toEqual(['premier', 'dernier'])
    expect(rank(['couplet', 'refrain'])).toEqual([undefined, 'suivant'])
    expect(rank(['couplet'])).toEqual([undefined])
  })
})

describe('genre signatures', () => {
  const CHORUS: Record<GenreId, EffectId[]> = {
    metal: ['pair-impair', 'ballyhoo'], rock: ['ballyhoo', 'vague'], pop: ['vague-tilt', 'chenillard-couleurs'],
    electro: ['chenillard-couleurs', 'ballyhoo'], hiphop: ['alternance-couleurs', 'vague'],
    jazz: ['vague', 'eventail'], folk: ['vague', 'eventail'], autre: ['vague', 'huit']
  }
  const BREAKDOWN: Record<GenreId, EffectId[]> = {
    metal: ['alternance-couleurs', 'pair-impair'], rock: ['pair-impair'], pop: ['alternance-couleurs'],
    electro: ['scintillement', 'pair-impair'], hiphop: ['pair-impair'], jazz: [], folk: [], autre: []
  }
  const VERSE: Record<GenreId, EffectId[]> = {
    metal: ['eventail'], rock: ['eventail', 'vague'], pop: ['vague', 'huit'], electro: ['respiration', 'vague-tilt'],
    hiphop: ['respiration', 'huit'], jazz: ['respiration', 'huit'], folk: ['respiration', 'huit'], autre: ['vague', 'eventail']
  }

  it('choruses build up: today’s rules, then the signature, everywhere in the last one', () => {
    for (const g of GENRES) for (const seed of seeds) {
      const p = project(g, { seed })
      expect(fresh(clips(p, 2)), g).toEqual(new Set())
      expect(fresh(clips(p, 4)).size, g).toBeGreaterThan(0)
      expect(fresh(clips(p, 7)), g).toEqual(new Set(CHORUS[g]))
      const roles = (i: number): number => new Set(clips(p, i).filter((c) => NEW.has(c.effectId)).map((c) => c.role)).size
      expect(roles(7), g).toBeGreaterThan(roles(4))
    }
  })

  it('verses, bridges and breakdowns take only the effects of their genre, and take them', () => {
    for (const g of GENRES) {
      const seen = { verse: new Set<EffectId>(), breakdown: new Set<EffectId>() }
      for (const seed of seeds) {
        const p = project(g, { seed })
        for (const i of [1, 3, 5]) fresh(clips(p, i)).forEach((e) => seen.verse.add(e))
        fresh(clips(p, 6)).forEach((e) => seen.breakdown.add(e))
      }
      expect(seen.verse, g).toEqual(new Set(VERSE[g]))
      expect(seen.breakdown, g).toEqual(new Set(BREAKDOWN[g]))
    }
  })

  it('« Variante » changes every chorus and breakdown nearly every time', () => {
    for (const g of GENRES) for (const mood of ['energique', 'planant'] as const) for (const i of [2, 4, 6, 7]) {
      const looks = Array.from({ length: 30 }, (_, seed) =>
        JSON.stringify(clips(project(g, { mood, seed }), i).map(({ id: _id, ...c }) => c)))
      const same = looks.filter((l, k) => k > 0 && l === looks[k - 1]).length
      expect(same, `${g} ${mood} ${SONG[i]} ${i}`).toBeLessThanOrEqual(3)
    }
  })

  it('a calm mood breathes and sparkles whatever the genre, without the hard moves', () => {
    for (const g of GENRES) for (const mood of ['planant', 'melancolique', 'romantique'] as const) {
      const p = project(g, { mood })
      const last = clips(p, 7)
      expect(last.some((c) => c.role === 'contre-jour' && c.effectId === 'respiration')).toBe(true)
      expect(last.some((c) => c.role === 'decor' && c.effectId === 'scintillement')).toBe(true)
      expect(fresh(last).has('ballyhoo') || fresh(last).has('pair-impair')).toBe(false)
    }
  })

  it('the rainbow: last chorus of a joyful pop or electro song, never over a chosen colour', () => {
    const has = (p: Project): number[] => SONG.map((_, i) => i).filter((i) => fresh(clips(p, i)).has('arc-en-ciel'))
    for (const g of GENRES) for (const mood of ['joyeux', 'energique'] as const) {
      expect(has(project(g, { mood })), `${g} ${mood}`).toEqual(mood === 'joyeux' && (g === 'pop' || g === 'electro') ? [7] : [])
      expect(has(project(g, { mood, custom: true }))).toEqual([])
    }
  })

  it('an outro fades with « Descente », an intro still rises', () => {
    const p = project('rock')
    const intensity = (i: number): Set<EffectId> => new Set(clips(p, i).filter((c) => c.param === 'intensity').map((c) => c.effectId))
    expect(intensity(8)).toEqual(new Set(['descente']))
    expect(intensity(0).has('montee')).toBe(true)
    expect(intensity(0).has('vague')).toBe(false)
  })
})

/** Mean intensity of section `i` (without face, strobes, blinders and special effects), over the seeds. */
function mean(genre: GenreId, o: Opts, i: number): number {
  let sum = 0
  let n = 0
  for (const seed of seeds.slice(0, 6)) {
    const p = project(genre, { ...o, seed })
    const { start } = p.song!.sections[i]
    const lights = p.fixtures.filter((f) => ['contre-jour', 'mobile-wash', 'mobile-spot', 'mobile-beam', 'decor'].includes(f.role))
    // Without the last bar, which may carry the accent before the next section.
    for (let b = start; b < start + LEN - 5; b += 0.61) for (const f of lights) {
      sum += evaluateFixtureState(p, f.id, b).intensity
      n++
    }
  }
  return sum / n
}

describe('choruses build up in light too', () => {
  it('the last chorus is about as bright as the first or brighter, in every genre and mood', () => {
    for (const g of GENRES) for (const mood of ['energique', 'planant'] as const) {
      const [first, last, verse] = [mean(g, { mood }, 2), mean(g, { mood }, 7), mean(g, { mood }, 1)]
      expect(last, `${g} ${mood}`).toBeGreaterThan(first - 0.03)
      expect(last - verse, `${g} ${mood}`).toBeGreaterThan(0.15)
    }
  })

  it('so are the LED bars in a ballad, and with the beginner kit', () => {
    for (const g of GENRES) {
      expect(mean(g, { mood: 'planant', only: ['decor'] }, 7), g).toBeGreaterThan(mean(g, { mood: 'planant', only: ['decor'] }, 2))
      expect(mean(g, { kit: 'debutant' }, 7), g).toBeGreaterThan(0.85 * mean(g, { kit: 'debutant' }, 2))
    }
  })

  it('a ballad ends on wide moves, not on still heads', () => {
    for (const g of GENRES) {
      const last = clips(project(g, { mood: 'planant' }), 7).filter((c) => c.param === 'movement')
      expect(last.some((c) => c.effectId === 'huit' && (c.params.amplitude as number) >= 14), g).toBe(true)
      expect(last.some((c) => c.effectId === 'eventail'), g).toBe(false)
    }
  })

  it('an only chorus shows the signature on every kit; a chorus without tempo has no rank', () => {
    for (const g of GENRES) for (const kit of ['debutant', 'pro'] as const) for (const seed of seeds) {
      expect(fresh(clips(project(g, { kit, seed, kinds: ['couplet', 'refrain', 'couplet'] }), 1)).size, `${g} ${kit}`).toBeGreaterThan(0)
    }
    const s = (id: string, free: boolean): Section => ({ id, name: '', kind: 'refrain', start: 0, end: 1, free })
    expect([...chorusRank([s('a', false), s('b', false), s('c', true)])]).toEqual([['a', 'premier'], ['b', 'dernier']])
  })
})

describe('what the signatures must not break', () => {
  it('fixtures outside any group never go dark together: no flicker effect drawn for a whole group', () => {
    for (const g of GENRES) for (const mood of ['energique', 'planant'] as const) for (const seed of seeds) {
      const p = project(g, { mood, seed, ungroup: ['decor', 'contre-jour'] })
      SONG.forEach((_, i) => {
        const e = fresh(clips(p, i))
        expect(e.has('pair-impair') || e.has('scintillement'), `${g} ${mood} ${SONG[i]}`).toBe(false)
      })
    }
  })

  it('a white main colour keeps the usual looks where the colours of a chase would all be the same', () => {
    for (const g of GENRES) {
      const p = project(g, { color: { r: 1, g: 1, b: 1 } })
      SONG.forEach((_, i) => clips(p, i).filter((c) => /couleurs$/.test(c.effectId)).forEach((c) => {
        expect(c.params.color, `${g} ${SONG[i]}`).not.toEqual(c.params.color2)
      }))
    }
  })

  it('the face, strobes and blinders never get a new effect but the final fade', () => {
    for (const g of GENRES) for (const seed of seeds) {
      const p = project(g, { seed })
      SONG.forEach((_, i) => {
        const found = fresh(clips(p, i).filter((c) => ['face', 'strobe', 'blinder'].includes(c.role)))
        found.delete('descente')
        expect(found).toEqual(new Set())
      })
    }
  })

  it('no overlap on a lane, and every lane of a lit role stays filled, in every genre and mood', () => {
    for (const g of GENRES) for (const mood of ['joyeux', 'planant'] as const) for (const seed of seeds) {
      const p = project(g, { mood, seed })
      for (const t of p.program.tracks) for (const l of t.lanes) {
        const cs = [...l.clips].sort((a, b) => a.start - b.start)
        for (let i = 1; i < cs.length; i++) expect(cs[i].start).toBeGreaterThanOrEqual(cs[i - 1].start + cs[i - 1].length - 1e-6)
      }
      // The colour never has a hole where there is light.
      for (const i of [1, 2, 4, 5, 6, 7]) for (const role of ['contre-jour', 'mobile-wash', 'mobile-spot', 'mobile-beam', 'decor'] as const) {
        const len = clips(p, i).filter((c) => c.role === role && c.param === 'color').reduce((n, c) => n + c.length, 0)
        expect(len, `${g} ${SONG[i]} ${role}`).toBeCloseTo(LEN, 6)
      }
    }
  })

  it('every setting stays within the limits of the inspector', () => {
    const LIMITS: Record<string, [number, number]> = {
      fond: [0, 1], depth: [0, 1], spread: [0, 1], density: [0, 1], from: [0, 1], to: [0, 1], amplitude: [0, 45],
      barsPerTurn: [0.5, 8], barsPerSweep: [0.5, 8], barsPerCycle: [0.5, 8], beatsPerStep: [0.25, 4]
    }
    for (const g of GENRES) for (const mood of ['joyeux', 'planant'] as const) for (const seed of seeds) {
      const p = project(g, { mood, seed })
      SONG.forEach((_, i) => clips(p, i).filter((c) => NEW.has(c.effectId)).forEach((c) => {
        expect(Object.keys(c.params).sort()).toEqual(Object.keys(EFFECTS[c.effectId].defaults).sort())
        for (const [k, v] of Object.entries(c.params)) if (LIMITS[k]) {
          expect(v as number, `${g} ${c.effectId} ${k}`).toBeGreaterThanOrEqual(LIMITS[k][0])
          expect(v as number, `${g} ${c.effectId} ${k}`).toBeLessThanOrEqual(LIMITS[k][1])
        }
      }))
    }
  })

  it('free sections and unlisted kinds keep today’s rules', () => {
    const kinds: SectionKind[] = ['pre-refrain', 'solo', 'autre', 'silence']
    for (const g of GENRES) {
      const p = project(g, { kinds })
      kinds.forEach((_, i) => expect(fresh(clips(p, i))).toEqual(new Set()))
      const free = project(g, { free: true })
      SONG.forEach((kind, i) => { if (kind !== 'outro') expect(fresh(clips(free, i))).toEqual(new Set()) })
    }
  })

  it('small rigs and a chorus-only song: something is lit at every beat of the choruses', () => {
    for (const g of GENRES) for (const kit of ['debutant', 'intermediaire', 'pro'] as const) {
      const p = project(g, { kit, kinds: ['refrain', 'refrain', 'refrain'], color: { r: 0.5, g: 0.5, b: 0.5 } })
      for (let beat = 0.5; beat < 3 * LEN; beat += 1.75) {
        expect(p.fixtures.some((f) => evaluateFixtureState(p, f.id, beat).intensity > 0.3), `${g} ${kit} ${beat}`).toBe(true)
      }
    }
  })
})
