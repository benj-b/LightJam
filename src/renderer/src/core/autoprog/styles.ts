import type { Clip, EffectId, FixtureRole, GenreId, SectionKind } from '../model/types'
import type { Palette } from './palette'

// ---------------------------------------------------------------------------------------------
// Genre styles (spec §5.2): the mood gives the emotion, the genre the style.

export interface GenreStyle {
  /** Colour of the accents: white, or the complementary of the main colour. */
  accent: 'blanc' | 'complementaire'
  /** Movement and chase speed multiplier (1 = phase 1 speed); below 1 is a slow genre. */
  speed: number
  /** 'kicks': strobes on the kicks and blinders on every phrase; 'rare': only in breakdowns. */
  strobes: 'aucun' | 'rare' | 'kicks'
  movement: 'lent' | 'fluide' | 'sec'
  blackoutBeforeBreakdown: boolean
}

export const GENRE_STYLES: Record<GenreId, GenreStyle> = {
  metal: { accent: 'blanc', speed: 2, strobes: 'kicks', movement: 'sec', blackoutBeforeBreakdown: true },
  rock: { accent: 'blanc', speed: 2, strobes: 'rare', movement: 'sec', blackoutBeforeBreakdown: true },
  pop: { accent: 'complementaire', speed: 1, strobes: 'rare', movement: 'fluide', blackoutBeforeBreakdown: false },
  electro: { accent: 'complementaire', speed: 2, strobes: 'kicks', movement: 'fluide', blackoutBeforeBreakdown: true },
  hiphop: { accent: 'complementaire', speed: 1, strobes: 'rare', movement: 'fluide', blackoutBeforeBreakdown: true },
  jazz: { accent: 'blanc', speed: 0.5, strobes: 'aucun', movement: 'lent', blackoutBeforeBreakdown: false },
  folk: { accent: 'blanc', speed: 0.5, strobes: 'aucun', movement: 'lent', blackoutBeforeBreakdown: false },
  autre: { accent: 'blanc', speed: 1, strobes: 'rare', movement: 'fluide', blackoutBeforeBreakdown: true }
}

/** Phrase length in felt bars: 4, or 8 in refrains and breakdowns of a slow genre. */
export function phraseBars(kind: SectionKind, style: GenreStyle): number {
  return (kind === 'refrain' || kind === 'breakdown') && style.speed < 1 ? 8 : 4
}

/** Accent given to the last bar of a section, according to the kind of the next one. */
export type Accent = 'montee' | 'flash' | 'coupure'

export function accentBefore(next: SectionKind, style: GenreStyle): Accent | null {
  switch (next) {
    case 'autre':
      return null
    case 'refrain':
      return style.strobes === 'kicks' ? 'flash' : 'montee'
    case 'pre-refrain':
    case 'solo':
      return 'montee'
    case 'breakdown':
      return style.blackoutBeforeBreakdown ? 'coupure' : 'flash'
    case 'silence':
    case 'outro':
      return 'coupure'
    default:
      return 'flash'
  }
}

// ---------------------------------------------------------------------------------------------
// Clip specifications.

export interface SpecCtx {
  palette: Palette
  style: GenreStyle
  /** Rank of the phrase in the section, and number of phrases. */
  phrase: number
  phrases: number
}

/** One effect to place; its lane is given by the effect itself. */
export interface ClipSpec {
  effectId: EffectId
  params: (c: SpecCtx) => Clip['params']
  /** 'all' (default) covers its whole slot (section or phrase); 'first-beat' only its first beat. */
  span?: 'all' | 'first-beat'
}

/** Treatment of one fixture role in one kind of section. */
export interface KindCell {
  /** Clips covering the whole section. */
  section: ClipSpec[]
  /** Each phrase picks one of these motifs with the seed (never the same twice in a row). */
  motifs: ClipSpec[][]
  /** When set, the first phrase picks among the first `lead` motifs only. */
  lead?: number
}

export type ColorKey = 'base' | 'near0' | 'near1' | 'near2' | 'accent' | 'peak'

export function pick(p: Palette, key: ColorKey): Clip['params'][string] {
  switch (key) {
    case 'near0': return p.near[0 % p.near.length]
    case 'near1': return p.near[1 % p.near.length]
    case 'near2': return p.near[2 % p.near.length]
    default: return p[key]
  }
}

export const level = (v: number): ClipSpec => ({ effectId: 'niveau', params: () => ({ level: v }) })
export const ramp = (from: number, to: number): ClipSpec => ({
  effectId: to < from ? 'descente' : 'montee',
  params: () => ({ from, to })
})
export const color = (key: ColorKey): ClipSpec => ({
  effectId: 'couleur-fixe',
  params: (c) => ({ color: pick(c.palette, key) })
})
const fade = (from: ColorKey, to: ColorKey): ClipSpec => ({
  effectId: 'fondu-couleur',
  params: (c) => ({ from: pick(c.palette, from), to: pick(c.palette, to) })
})
const pulse = (depth: number): ClipSpec => ({ effectId: 'pulsation-temps', params: () => ({ depth }) })
const flashFirstBeat: ClipSpec = { effectId: 'flash', params: () => ({}), span: 'first-beat' }
const strobeKicks: ClipSpec = { effectId: 'strobe-kicks', params: () => ({}) }

/** Period in bars (or beats) scaled by the genre speed, never below half a unit. */
export const per = (units: number, s: GenreStyle): number => Math.max(0.5, units / s.speed)
export const amp = (degrees: number, s: GenreStyle): number =>
  Math.round(degrees * (s.movement === 'lent' ? 0.5 : s.movement === 'sec' ? 1.2 : 1))

/** Chase; `beats` per step at speed 1, halved at every phrase when `accelerate`. */
const chase = (direction: 'g-d' | 'd-g', beats: number, accelerate = false): ClipSpec => ({
  effectId: 'chenillard',
  params: (c) => ({
    direction,
    beatsPerStep: Math.max(0.25, beats / (accelerate ? 2 ** c.phrase : 1) / c.style.speed)
  })
})
const fixed: ClipSpec = { effectId: 'position-fixe', params: () => ({ pan: 0, tilt: 0 }) }
const sweep = (bars: number, degrees: number, accelerate = false): ClipSpec => ({
  effectId: 'balayage',
  params: (c) => ({
    barsPerSweep: per(bars / (accelerate ? 2 ** c.phrase : 1), c.style),
    amplitude: amp(degrees, c.style)
  })
})
const circle = (bars: number, degrees: number, accelerate = false): ClipSpec => ({
  effectId: 'cercle',
  params: (c) => ({
    barsPerTurn: per(bars / (accelerate ? 2 ** c.phrase : 1), c.style),
    amplitude: amp(degrees, c.style)
  })
})
const cross = (bars: number, degrees: number): ClipSpec => ({
  effectId: 'croises',
  params: (c) => ({ bars: per(bars, c.style), amplitude: amp(degrees, c.style) })
})

// Movement motifs, by genre movement style.
const calmMoves = (s: GenreStyle): ClipSpec[][] =>
  s.movement === 'lent'
    ? [[fixed], [sweep(8, 10)]]
    : s.movement === 'fluide'
      ? [[sweep(4, 20)], [circle(4, 15)], [fixed]]
      : [[cross(2, 15)], [sweep(4, 20)], [fixed]]
const fullMoves = (s: GenreStyle): ClipSpec[][] =>
  s.movement === 'lent'
    ? [[sweep(4, 20)], [circle(4, 15)]]
    : s.movement === 'fluide'
      ? [[circle(2, 30)], [sweep(2, 35)], [cross(2, 25)]]
      : [[cross(1, 35)], [sweep(1, 40)], [circle(1, 30)]]
const hardMoves = (s: GenreStyle): ClipSpec[][] =>
  s.movement === 'lent' ? [[fixed], [sweep(4, 15)]] : [[cross(1, 40)], [cross(2, 30)]]
/** Pre-chorus: the period halves at every phrase, toward the chorus. */
const acceleratingMoves = (): ClipSpec[][] => [[sweep(4, 25, true)], [circle(4, 20, true)]]

/** Each movement motif with its own colour, cycling through `keys`. */
const withColors = (moves: ClipSpec[][], keys: ColorKey[]): ClipSpec[][] =>
  moves.map((m, i) => [...m, color(keys[i % keys.length])])

const cell = (section: ClipSpec[], motifs: ClipSpec[][] = []): KindCell => ({ section, motifs })
const NONE = cell([])

type RoleTable = Record<FixtureRole, (s: GenreStyle) => KindCell>

/** Treatment of each role per kind of section (spec §7). `autre` uses the energy rules, `silence` the douche. */
export const KIND_RULES: Record<Exclude<SectionKind, 'autre' | 'silence'>, RoleTable> = {
  // Sober, progressive rise.
  intro: {
    face: () => cell([ramp(0.1, 0.6), color('base')]),
    'contre-jour': () => cell([ramp(0, 0.6)], [[color('base')], [color('near0')]]),
    'mobile-wash': (s) => cell([ramp(0, 0.6)], withColors(calmMoves(s), ['base', 'near0', 'near1'])),
    'mobile-spot': (s) => cell([ramp(0, 0.5), color('peak')], calmMoves(s)),
    'mobile-beam': () => NONE,
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () => cell([ramp(0, 0.4), color('base')])
  },
  // Sober, on the musicians, slow movements; colours and motifs change with the phrases.
  couplet: {
    face: () => cell([level(0.7)], [[color('base')], [color('near1')]]),
    'contre-jour': (s) =>
      cell([], [
        [level(0.5), color('base')],
        [level(0.4), color('near0')],
        [pulse(0.3), s.movement === 'fluide' ? fade('base', 'near1') : color('near1')]
      ]),
    'mobile-wash': (s) => cell([level(0.6)], withColors(calmMoves(s), ['base', 'near0', 'near1'])),
    'mobile-spot': (s) => cell([level(0.6), color('peak')], calmMoves(s)),
    'mobile-beam': (s) => cell([level(0.4), color('base')], calmMoves(s)),
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () =>
      cell([], [
        [level(0.3), color('base')],
        [chase('g-d', 2), color('near0')],
        [level(0.4), color('near1')]
      ])
  },
  // Continuous rise that speeds up toward the chorus.
  'pre-refrain': {
    face: () => cell([ramp(0.6, 0.9), color('base')]),
    'contre-jour': () => cell([ramp(0.4, 1)], [[color('base')], [color('near0')]]),
    'mobile-wash': () => cell([ramp(0.5, 1)], withColors(acceleratingMoves(), ['base', 'near0'])),
    'mobile-spot': () => cell([ramp(0.5, 1), color('peak')], acceleratingMoves()),
    'mobile-beam': () => cell([ramp(0.2, 1), color('accent')], acceleratingMoves()),
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () => cell([color('base')], [[chase('g-d', 2, true)], [pulse(0.6)]])
  },
  // Full, main colour, movements and chases.
  refrain: {
    face: () => cell([level(0.9), color('base')]),
    'contre-jour': () => cell([color('base')], [[level(1)], [pulse(0.5)]]),
    'mobile-wash': (s) => cell([level(1), color('base')], fullMoves(s)),
    'mobile-spot': (s) => cell([level(1), color('peak')], fullMoves(s)),
    'mobile-beam': (s) => cell([level(1), color('accent')], fullMoves(s)),
    strobe: (s) => (s.strobes === 'kicks' ? cell([strobeKicks, pulse(1)]) : NONE),
    blinder: (s) =>
      s.strobes === 'kicks' ? cell([], [[flashFirstBeat]]) : s.strobes === 'rare' ? cell([flashFirstBeat]) : NONE,
    pyro: () => NONE,
    decor: () =>
      cell([], [
        [chase('g-d', 1), color('base')],
        [chase('d-g', 1), color('near0')],
        [pulse(0.7), color('base')]
      ])
  },
  // Change of colour or of point of view.
  pont: {
    face: () => cell([level(0.5), color('near1')]),
    'contre-jour': () => cell([level(0.7)], [[color('base')], [color('near2')]]),
    'mobile-wash': (s) => cell([level(0.7), color('accent')], calmMoves(s)),
    'mobile-spot': (s) => cell([level(0.8), color('accent')], calmMoves(s)),
    'mobile-beam': (s) => cell([level(0.6), color('base')], calmMoves(s)),
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () => cell([level(0.6), color('accent')])
  },
  // Violent contrasts: strobes or blinders, dry movements (at the felt tempo when half-time).
  breakdown: {
    face: () => cell([level(0.2), color('base')]),
    'contre-jour': () => cell([], [[pulse(0.9), color('base')], [pulse(0.9), color('peak')]]),
    'mobile-wash': (s) => cell([level(0.8), color('base')], hardMoves(s)),
    'mobile-spot': (s) => cell([level(1), color('peak')], hardMoves(s)),
    'mobile-beam': (s) => cell([level(1), color('peak')], hardMoves(s)),
    strobe: (s) => (s.strobes === 'aucun' ? NONE : cell([strobeKicks, pulse(1)])),
    blinder: (s) =>
      s.strobes === 'kicks' ? cell([], [[flashFirstBeat]]) : s.strobes === 'rare' ? cell([flashFirstBeat]) : NONE,
    pyro: () => NONE,
    decor: () => cell([], [[pulse(1), color('peak')], [pulse(0.8), color('base')]])
  },
  // Spot on the guitarist (aimed by the generator); the movement motifs apply without guitarist.
  solo: {
    face: () => cell([level(0.4), color('base')]),
    'contre-jour': () => cell([level(0.8)], [[color('base')], [color('near0')]]),
    'mobile-wash': (s) => cell([level(0.6)], withColors(calmMoves(s), ['base', 'near0', 'near1'])),
    'mobile-spot': (s) => cell([level(1), color('peak')], calmMoves(s)),
    'mobile-beam': (s) => cell([level(0.7), color('accent')], fullMoves(s)),
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () => cell([level(0.5), color('base')])
  },
  // Fading out.
  outro: {
    face: () => cell([ramp(0.7, 0), color('base')]),
    'contre-jour': () => cell([ramp(0.6, 0)], [[color('base')], [color('near0')]]),
    'mobile-wash': (s) => cell([ramp(0.6, 0)], withColors(calmMoves(s), ['base', 'near0', 'near1'])),
    'mobile-spot': (s) => cell([ramp(0.5, 0), color('peak')], calmMoves(s)),
    'mobile-beam': () => NONE,
    strobe: () => NONE,
    blinder: () => NONE,
    pyro: () => NONE,
    decor: () => cell([ramp(0.4, 0), color('base')])
  }
}
