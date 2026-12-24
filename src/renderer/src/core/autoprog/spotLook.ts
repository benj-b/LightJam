import { MOODS } from '../analysis/mood'
import type { Member, Section, SectionKind, Song, SpotColor, SpotEffect } from '../model/types'
import { sectionEnergyClasses } from './energy'
import { sectionMoods } from './moods'
import { hashString, mixSeeds, seeded } from './random'
import { color, GENRE_STYLES, level, type ClipSpec } from './styles'

export const SPOT_COLORS: { id: Extract<SpotColor, string>; label: string }[] = [
  { id: 'blanc', label: 'Blanc' },
  { id: 'morceau', label: 'Couleur du morceau' },
  { id: 'deux', label: 'Deux couleurs en alternance' }
]
export const SPOT_EFFECTS: { id: SpotEffect; label: string }[] = [
  { id: 'fixe', label: 'Fixe' },
  { id: 'pulsation', label: 'Pulsation sur les temps' },
  { id: 'clignotement', label: 'Clignotement' },
  { id: 'strobe', label: 'Strobe sur les kicks' }
]
export const isSpotColorId = (v: unknown): v is Extract<SpotColor, string> =>
  SPOT_COLORS.some((c) => c.id === v)
export const isSpotEffect = (v: unknown): v is SpotEffect => SPOT_EFFECTS.some((e) => e.id === v)

export interface SpotLook {
  color: SpotColor
  effect: SpotEffect
}

/** Effects of the timeline each choice is made of: refused for the song, it is not proposed. */
const EFFECT_OF: Record<SpotEffect, string | null> = {
  fixe: null,
  pulsation: 'pulsation-temps',
  clignotement: 'pair-impair',
  strobe: 'strobe-kicks'
}

/** Looks the song draws from. White is one choice among others, except in a silence. */
const LOOKS: Record<Exclude<SectionKind, 'autre'>, [SpotLook, ...SpotLook[]]> = {
  intro: [{ color: 'morceau', effect: 'fixe' }],
  couplet: [
    { color: 'morceau', effect: 'fixe' },
    { color: 'blanc', effect: 'fixe' }
  ],
  'pre-refrain': [{ color: 'morceau', effect: 'pulsation' }],
  refrain: [
    { color: 'deux', effect: 'fixe' },
    { color: 'deux', effect: 'pulsation' },
    { color: 'morceau', effect: 'pulsation' }
  ],
  pont: [{ color: 'morceau', effect: 'fixe' }],
  breakdown: [
    { color: 'blanc', effect: 'strobe' },
    { color: 'morceau', effect: 'clignotement' }
  ],
  solo: [
    { color: 'blanc', effect: 'pulsation' },
    { color: 'deux', effect: 'pulsation' },
    { color: 'deux', effect: 'fixe' }
  ],
  silence: [{ color: 'blanc', effect: 'fixe' }],
  outro: [{ color: 'morceau', effect: 'fixe' }]
}
const ENERGY_KINDS = { basse: 'couplet', moyenne: 'pre-refrain', haute: 'refrain' } as const
/** Up to this energy, a mood keeps its spots still. */
const CALM = 0.4

/**
 * The light of the spots on a musician when the user says nothing: drawn once for each type of
 * part, so that all the choruses are alike. Still in the calm moods and genres.
 */
export function autoSpotLook(song: Song, section: Section): SpotLook {
  const kind =
    section.kind === 'autre' ? ENERGY_KINDS[sectionEnergyClasses(song)[section.id]] : section.kind
  const looks = LOOKS[kind]
  const draw = seeded(mixSeeds(song.programSeed, hashString(`spots ${kind}`)))()
  const { color, effect } = looks[Math.floor(draw * looks.length)]
  const calm =
    GENRE_STYLES[song.genre].strobes === 'aucun' ||
    MOODS[sectionMoods(song)[section.id]].crowdEnergy <= CALM
  const refused = (id: string | null): boolean =>
    (song.autoExcluded as string[] | undefined)?.includes(id ?? '') ?? false
  return {
    color: color === 'deux' && (calm || refused('alternance-couleurs')) ? 'morceau' : color,
    effect: calm || refused(EFFECT_OF[effect]) ? 'fixe' : effect
  }
}

/** The light of the spots in a section: what the user chose, else what the song gives. */
export function spotLook(song: Song, section: Section): SpotLook {
  const auto = autoSpotLook(song, section)
  return { color: section.spotColor ?? auto.color, effect: section.spotEffect ?? auto.effect }
}

/** Colours in turn: long enough on each to be seen as a colour, not as a blink. */
const BEATS_PER_COLOR = 2

/**
 * A light on a musician. `still`: in a section without tempo, nothing follows the beats. The
 * musician never ends up in the dark: a pulse and a blink keep some light.
 */
export function spotClips(member: Member, look: SpotLook, still: boolean): ClipSpec[] {
  return [
    intensity(still ? 'fixe' : look.effect),
    ...(!still && look.effect === 'strobe'
      ? [{ effectId: 'strobe-kicks' as const, params: () => ({}) }]
      : []),
    colorClip(look.color, still),
    { effectId: 'viser', params: () => ({ membre: member.id }) }
  ]
}

function intensity(effect: SpotEffect): ClipSpec {
  if (effect === 'pulsation') return { effectId: 'pulsation-temps', params: () => ({ depth: 0.6 }) }
  if (effect === 'clignotement')
    return { effectId: 'pair-impair', params: () => ({ beatsPerStep: 0.5, fond: 0.15 }) }
  return level(1)
}

function colorClip(chosen: SpotColor, still: boolean): ClipSpec {
  if (typeof chosen !== 'string')
    return { effectId: 'couleur-fixe', params: () => ({ color: { ...chosen } }) }
  if (chosen === 'blanc') return color('peak')
  // The paler variant: a face lit in a deep blue would hardly show.
  if (chosen === 'morceau' || still) return color('near2')
  return {
    effectId: 'alternance-couleurs',
    params: ({ palette }) => ({
      color: palette.near[2],
      color2: palette.accent,
      beatsPerStep: BEATS_PER_COLOR
    })
  }
}
