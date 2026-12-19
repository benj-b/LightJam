import type { GenreId, MoodId, RGB } from '../model/types'
import { MOODS } from '../analysis/mood'

export const GENRES: { id: GenreId; label: string }[] = [
  { id: 'metal', label: 'Métal / Metalcore' },
  { id: 'rock', label: 'Rock / Punk' },
  { id: 'pop', label: 'Pop' },
  { id: 'electro', label: 'Électro' },
  { id: 'hiphop', label: 'Hip-hop / R&B' },
  { id: 'jazz', label: 'Jazz / Blues / Soul' },
  { id: 'folk', label: 'Folk / Acoustique' },
  { id: 'autre', label: 'Autre' }
]

const GENRE_IDS: ReadonlySet<string> = new Set(GENRES.map((g) => g.id))

export function isGenreId(v: unknown): v is GenreId {
  return typeof v === 'string' && GENRE_IDS.has(v)
}

const c = (r: number, g: number, b: number): RGB => ({ r, g, b })

const RED = c(1, 0, 0)
const CRIMSON = c(0.8, 0.05, 0.12)
const DEEP_RED = c(0.55, 0, 0.05)
const BURGUNDY = c(0.45, 0.02, 0.15)
const COLD_WHITE = c(0.8, 0.9, 1)
const WARM_WHITE = c(1, 0.85, 0.65)
const AMBER = c(1, 0.65, 0)
const DIM_AMBER = c(0.85, 0.5, 0.1)
const ORANGE = c(1, 0.5, 0)
const GOLD = c(1, 0.8, 0.2)
const VIOLET = c(0.55, 0.1, 1)
const DEEP_VIOLET = c(0.4, 0.05, 0.8)
const UV = c(0.45, 0, 1)
const BLUE = c(0.1, 0.25, 1)
const ICE_BLUE = c(0.4, 0.7, 1)
const CYAN = c(0, 1, 1)
const TURQUOISE = c(0.1, 0.9, 0.8)
const MAGENTA = c(1, 0, 1)
const PINK = c(1, 0.4, 0.7)
const ROSE = c(0.95, 0.35, 0.5)
const GREEN = c(0.3, 0.85, 0.3)

/** Main colour proposed for each genre and mood (the genre gives the style, the mood the emotion). */
const TABLE: Record<Exclude<GenreId, 'autre'>, Record<MoodId, RGB>> = {
  metal: {
    energique: RED, sombre: DEEP_VIOLET, melancolique: ICE_BLUE, joyeux: AMBER,
    planant: COLD_WHITE, agressif: CRIMSON, romantique: BURGUNDY
  },
  rock: {
    energique: ORANGE, sombre: DEEP_RED, melancolique: BLUE, joyeux: GOLD,
    planant: ICE_BLUE, agressif: RED, romantique: AMBER
  },
  pop: {
    energique: PINK, sombre: VIOLET, melancolique: ICE_BLUE, joyeux: CYAN,
    planant: TURQUOISE, agressif: MAGENTA, romantique: ROSE
  },
  electro: {
    energique: MAGENTA, sombre: UV, melancolique: BLUE, joyeux: CYAN,
    planant: TURQUOISE, agressif: UV, romantique: PINK
  },
  hiphop: {
    energique: AMBER, sombre: DEEP_VIOLET, melancolique: BLUE, joyeux: GOLD,
    planant: VIOLET, agressif: DEEP_RED, romantique: BURGUNDY
  },
  jazz: {
    energique: DIM_AMBER, sombre: BURGUNDY, melancolique: BLUE, joyeux: GOLD,
    planant: DIM_AMBER, agressif: DEEP_RED, romantique: ROSE
  },
  folk: {
    energique: GOLD, sombre: DIM_AMBER, melancolique: WARM_WHITE, joyeux: AMBER,
    planant: GREEN, agressif: ORANGE, romantique: WARM_WHITE
  }
}

/** Main colour proposed for a genre and a mood. `'autre'` imposes no style: the mood's base colour. */
export function suggestedMainColor(genre: GenreId, mood: MoodId): RGB {
  const rgb = genre === 'autre' ? MOODS[mood].palette.base : TABLE[genre][mood]
  return { ...rgb }
}
