import type { PyroKind } from '../effects/pyro'
import { EFFECTS } from '../effects/registry'
import type { AutoEffectId, Clip, EffectId, FixtureRole } from '../model/types'
import type { Palette } from './palette'
import {
  color,
  level,
  pick,
  type ClipSpec,
  type GenreStyle,
  type KindCell,
  type SpecCtx
} from './styles'

// Which effects the automatic lighting may use, song by song: a refused one is replaced by the
// nearest effect still allowed, or by a still light.

interface AutoEffectGroup {
  label: string
  effects: { id: AutoEffectId; label: string }[]
}

const named = (...ids: Exclude<AutoEffectId, PyroKind>[]): AutoEffectGroup['effects'] =>
  ids.map((id) => ({ id, label: EFFECTS[id].label }))

/** The choices offered. The levels, ramps, plain colours and still heads are always allowed. */
export const AUTO_EFFECT_GROUPS: readonly AutoEffectGroup[] = [
  { label: 'Flashs', effects: named('strobe-kicks', 'flash') },
  {
    label: 'Intensité',
    effects: named(
      'pulsation-temps',
      'chenillard',
      'vague',
      'respiration',
      'scintillement',
      'pair-impair'
    )
  },
  { label: 'Couleur', effects: named('chenillard-couleurs', 'alternance-couleurs', 'arc-en-ciel') },
  {
    label: 'Mouvement',
    effects: named('cercle', 'croises', 'balayage', 'huit', 'ballyhoo', 'eventail', 'vague-tilt')
  },
  {
    label: 'Effets spéciaux',
    effects: [
      { id: 'flammes', label: 'Flammes' },
      { id: 'etincelles', label: 'Étincelles froides' },
      { id: 'co2', label: 'CO₂' },
      { id: 'confettis', label: 'Confettis' }
    ]
  }
]

const KNOWN: ReadonlySet<unknown> = new Set(
  AUTO_EFFECT_GROUPS.flatMap((g) => g.effects.map((e) => e.id))
)
export function isAutoEffectId(v: unknown): v is AutoEffectId {
  return KNOWN.has(v)
}

/** What refused effects are replaced in: the light must do something good with the new one. */
export interface AllowCtx {
  /** Refused effects. */
  refused: ReadonlySet<string>
  palette: Palette
  style: GenreStyle
  role: FixtureRole
  /** The track drives a single fixture. */
  alone: boolean
  /** In a chorus: a light that stays still must stay bright. */
  chorus: boolean
}

/** Effects that need several fixtures: alone, a light would just go off (all of them together). */
const GROUP_ONLY: ReadonlySet<EffectId> = new Set<EffectId>(['pair-impair', 'scintillement'])

/** False for an effect that would do nothing good here. */
export function fits(
  s: ClipSpec,
  { palette, style, alone }: Pick<AllowCtx, 'palette' | 'style' | 'alone'>
): boolean {
  if (alone && GROUP_ONLY.has(s.effectId)) return false
  if (s.effectId !== 'alternance-couleurs' && s.effectId !== 'chenillard-couleurs') return true
  // A white main colour gives the same white everywhere: nothing would change.
  const p = s.params({ palette, style, phrase: 0, phrases: 1 })
  return JSON.stringify(p.color) !== JSON.stringify(p.color2)
}

/** Nearest effects first. No flash nor strobe among them: they never come uninvited. */
const STAND_INS: Partial<Record<EffectId, EffectId[]>> = {
  'pulsation-temps': ['pair-impair', 'vague', 'chenillard', 'scintillement', 'respiration'],
  chenillard: ['vague', 'pair-impair', 'scintillement', 'pulsation-temps', 'respiration'],
  vague: ['respiration', 'scintillement', 'pair-impair', 'pulsation-temps', 'chenillard'],
  // Soft ones for a calm song: a still light is better than a pulse on each beat.
  respiration: ['vague', 'scintillement'],
  scintillement: ['vague', 'respiration', 'pair-impair', 'pulsation-temps', 'chenillard'],
  'pair-impair': ['chenillard', 'vague', 'pulsation-temps', 'scintillement', 'respiration'],
  'arc-en-ciel': ['chenillard-couleurs', 'alternance-couleurs'],
  'chenillard-couleurs': ['alternance-couleurs'],
  'alternance-couleurs': ['chenillard-couleurs'],
  cercle: ['huit', 'balayage', 'vague-tilt', 'ballyhoo', 'croises', 'eventail'],
  croises: ['balayage', 'ballyhoo', 'cercle', 'huit', 'vague-tilt', 'eventail'],
  balayage: ['cercle', 'huit', 'vague-tilt', 'croises', 'ballyhoo', 'eventail'],
  huit: ['cercle', 'balayage', 'vague-tilt', 'ballyhoo', 'croises', 'eventail'],
  ballyhoo: ['huit', 'cercle', 'balayage', 'croises', 'vague-tilt', 'eventail'],
  'vague-tilt': ['huit', 'cercle', 'balayage', 'ballyhoo', 'croises', 'eventail'],
  // Still or slow: « Croisés », whose heads snap, comes last.
  eventail: ['balayage', 'huit', 'cercle', 'vague-tilt', 'ballyhoo', 'croises']
}

type Params = Clip['params']
/** What two effects have in common: one full turn in bars, and how low or how wide it goes. */
interface Motion {
  cycle: number
  floor: number
  /** Mean level. */
  mean: number
  amplitude: number
}

const n = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback)
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

function motionOf(id: EffectId, given: Params): Motion {
  const p: Params = { ...EFFECTS[id].defaults, ...given }
  const cycle = ((): number => {
    switch (id) {
      case 'pulsation-temps':
        return 0.25
      case 'pair-impair':
      case 'alternance-couleurs':
        return n(p.beatsPerStep, 1) / 2
      case 'chenillard':
      case 'chenillard-couleurs':
        return n(p.beatsPerStep, 1)
      case 'scintillement':
        return n(p.density, 1) < SPARSE ? 4 : n(p.beatsPerStep, 1)
      case 'croises':
        return 2 * n(p.bars, 1)
      case 'eventail':
        return 8
      default:
        return n(p.barsPerCycle ?? p.barsPerTurn ?? p.barsPerSweep, 2)
    }
  })()
  const floor = id === 'chenillard' ? 0 : n(p.fond, 1 - n(p.depth, 1))
  const mean = floor + (1 - floor) * shareOf(id)
  return { cycle, floor, mean, amplitude: n(p.amplitude, 20) }
}

const bars = (v: number, min = 0.5): number => clamp(v, min, 8)
const steps = (v: number, min: number): number => clamp(v, min, 4)

/** Share of its range an effect gives on average (a pulse is short, a wave is half up). */
const SHARE: Partial<Record<EffectId, number>> = {
  'pulsation-temps': 0.25,
  chenillard: 0.2,
  scintillement: 0.08
}
const shareOf = (id: EffectId): number => SHARE[id] ?? 0.5

/** A sparkle this sparse is a discreet one, not a flicker. */
const SPARSE = 0.4

/** Settings of `id` giving about the motion `m`. */
function paramsFor(id: EffectId, m: Motion, palette: Palette): Params {
  // As much light on average as the effect it replaces, without going much lower at times.
  const share = shareOf(id)
  const fond = clamp((m.mean - share) / (1 - share), m.floor / 2, 1)
  const depth = 1 - fond
  switch (id) {
    case 'pulsation-temps':
      return { depth }
    case 'pair-impair':
      return { beatsPerStep: steps(2 * m.cycle, 1), fond }
    case 'chenillard':
      return { beatsPerStep: steps(m.cycle, 0.5) }
    case 'scintillement':
      return { density: 0.5, beatsPerStep: clamp(m.cycle, 0.5, 1), fond }
    case 'vague':
      return { barsPerCycle: bars(m.cycle, 1), depth }
    case 'respiration':
      return { barsPerCycle: bars(m.cycle, 2), depth }
    case 'alternance-couleurs':
      return {
        color: pick(palette, 'base'),
        color2: pick(palette, 'accent'),
        beatsPerStep: steps(2 * m.cycle, 1)
      }
    case 'chenillard-couleurs':
      return {
        color: pick(palette, 'base'),
        color2: pick(palette, 'near0'),
        color3: pick(palette, 'accent'),
        beatsPerStep: steps(m.cycle, 1)
      }
    case 'croises':
      return { bars: bars(m.cycle / 2), amplitude: m.amplitude }
    case 'balayage':
    case 'vague-tilt':
      return { barsPerSweep: bars(m.cycle), amplitude: m.amplitude }
    case 'cercle':
    case 'huit':
    case 'ballyhoo':
      return { barsPerTurn: bars(m.cycle), amplitude: m.amplitude }
    case 'eventail':
      return { amplitude: m.amplitude }
    default:
      return {}
  }
}

/** Clips put in place of others: only they can make two motifs the same. */
const replacements = new WeakSet<ClipSpec>()

/** The nearest allowed effect that moves; null when there is none here. */
function moving(s: ClipSpec, ctx: AllowCtx): ClipSpec | null {
  const { palette, style } = ctx
  const motion = (c: SpecCtx): Motion => motionOf(s.effectId, s.params(c))
  const { floor } = motion({ palette, style, phrase: 0, phrases: 1 })
  for (const id of STAND_INS[s.effectId] ?? []) {
    // A chase turns off all the lights but one: only instead of effects that go dark too.
    if (ctx.refused.has(id) || (id === 'chenillard' && floor > 0.1)) continue
    const other: ClipSpec = {
      ...s,
      effectId: id,
      params: (c) => paramsFor(id, motion(c), c.palette)
    }
    if (fits(other, ctx)) return replacement(other)
  }
  return null
}

const replacement = (s: ClipSpec): ClipSpec => {
  replacements.add(s)
  return s
}

/** A light that stays still instead; null for the flashes, which leave nothing behind. */
function still(s: ClipSpec, ctx: AllowCtx): ClipSpec | null {
  if (s.effectId === 'flash') return null
  switch (EFFECTS[s.effectId].param) {
    case 'intensity': {
      const { palette, style } = ctx
      const { floor } = motionOf(s.effectId, s.params({ palette, style, phrase: 0, phrases: 1 }))
      return level(ctx.chorus ? Math.max(0.9, floor) : (1 + floor) / 2)
    }
    case 'color':
      return color('base')
    case 'movement':
      return { effectId: 'position-fixe', params: () => ({ pan: 0, tilt: 0 }) }
    default:
      return null
  }
}

/** A look without the refused effects; null when nothing of what makes it is left. */
export function allowedLook(look: ClipSpec[], ctx: AllowCtx): ClipSpec[] | null {
  const out: ClipSpec[] = []
  for (const s of look) {
    const kept = ctx.refused.has(s.effectId) ? moving(s, ctx) : s
    if (!kept) return null
    out.push(kept)
  }
  return out
}

/** On every beat and off in between, as the pulse of a strobe light. */
const BLINK: ClipSpec = {
  effectId: 'scintillement',
  params: () => ({ density: 1, beatsPerStep: 1, fond: 0 })
}

/**
 * Strobe lights face the audience: between two strobes only a flashing effect turns them off.
 * Without one, or without the strobe effect, they are not used.
 */
function strobeClips(clips: ClipSpec[], { refused }: AllowCtx): ClipSpec[] {
  if (refused.has('strobe-kicks')) return []
  if (!clips.some((s) => refused.has(s.effectId))) return clips
  if (refused.has(BLINK.effectId)) return []
  return clips.map((s) => (refused.has(s.effectId) ? BLINK : s))
}

/** Clips without the refused effects. */
export function allowedClips(clips: ClipSpec[], ctx: AllowCtx): ClipSpec[] {
  if (ctx.role === 'strobe') return strobeClips(clips, ctx)
  return clips.flatMap((s) => {
    if (!ctx.refused.has(s.effectId)) return [s]
    const kept = moving(s, ctx) ?? still(s, ctx)
    return kept ? [replacement(kept)] : []
  })
}

/** Motifs giving different lights: a replaced one may have become the same as another. */
export function distinct(motifs: ClipSpec[][], { palette, style }: AllowCtx): ClipSpec[][] {
  const key = (m: ClipSpec[]): string =>
    JSON.stringify(m.map((s) => [s.effectId, s.params({ palette, style, phrase: 0, phrases: 1 })]))
  const isNew = (m: ClipSpec[]): boolean => m.some((s) => replacements.has(s))
  const out: ClipSpec[][] = []
  for (const m of motifs) {
    if (!out.some((o) => (isNew(m) || isNew(o)) && key(o) === key(m))) out.push(m)
  }
  return out
}

export function allowedCell(cell: KindCell, ctx: AllowCtx): KindCell {
  if (ctx.refused.size === 0) return cell
  return {
    section: allowedClips(cell.section, ctx),
    motifs: distinct(
      cell.motifs.map((m) => allowedClips(m, ctx)),
      ctx
    )
  }
}
