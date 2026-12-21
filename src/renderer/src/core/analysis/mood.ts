import type { MoodId, RGB } from '../model/types'

export interface MoodDef {
  id: MoodId
  label: string
  palette: { base: RGB; accent: RGB; peak: RGB }
  /** How hard the crowd dances, 0..1. */
  crowdEnergy: number
}

const rgb = (r: number, g: number, b: number): RGB => ({ r, g, b })

const ORANGE = rgb(1, 0.5, 0)
const WHITE = rgb(1, 1, 1)
const RED = rgb(1, 0, 0)
const NIGHT_BLUE = rgb(0.05, 0.08, 0.35)
const VIOLET = rgb(0.55, 0.1, 1)
const BLOOD_RED = rgb(0.55, 0, 0.03)
const BLUE = rgb(0.1, 0.25, 1)
const PALE_CYAN = rgb(0.6, 0.95, 1)
const WARM_WHITE = rgb(1, 0.85, 0.65)
const YELLOW = rgb(1, 0.9, 0)
const MAGENTA = rgb(1, 0, 1)
const CYAN = rgb(0, 1, 1)
const TURQUOISE = rgb(0.1, 0.9, 0.8)
const AMBER = rgb(1, 0.65, 0)
const PINK = rgb(1, 0.4, 0.7)

/** Moods of slow, gentle songs: lights held up in the crowd, breathing lights on stage. */
export const CALM_MOODS: ReadonlySet<MoodId> = new Set<MoodId>(['planant', 'melancolique', 'romantique'])

export const MOODS: Record<MoodId, MoodDef> = {
  energique: {
    id: 'energique',
    label: 'Énergique',
    palette: { base: ORANGE, accent: WHITE, peak: RED },
    crowdEnergy: 0.9
  },
  sombre: {
    id: 'sombre',
    label: 'Sombre',
    palette: { base: NIGHT_BLUE, accent: VIOLET, peak: BLOOD_RED },
    crowdEnergy: 0.5
  },
  melancolique: {
    id: 'melancolique',
    label: 'Mélancolique',
    palette: { base: BLUE, accent: PALE_CYAN, peak: WARM_WHITE },
    crowdEnergy: 0.3
  },
  joyeux: {
    id: 'joyeux',
    label: 'Joyeux',
    palette: { base: YELLOW, accent: MAGENTA, peak: CYAN },
    crowdEnergy: 0.8
  },
  planant: {
    id: 'planant',
    label: 'Planant',
    palette: { base: VIOLET, accent: BLUE, peak: TURQUOISE },
    crowdEnergy: 0.3
  },
  agressif: {
    id: 'agressif',
    label: 'Agressif',
    palette: { base: RED, accent: WHITE, peak: AMBER },
    crowdEnergy: 1
  },
  romantique: {
    id: 'romantique',
    label: 'Romantique',
    palette: { base: PINK, accent: AMBER, peak: RED },
    crowdEnergy: 0.4
  }
}

const STRONG_ENERGY = 0.5

/** Mood suggestion from the mean normalised energy (0..1, strong if ≥ 0.5), the tempo and the mode. */
export function suggestMood(f: {
  meanEnergy: number
  bpm: number
  mode: 'majeur' | 'mineur'
}): MoodId {
  const strong = f.meanEnergy >= STRONG_ENERGY
  if (strong) {
    if (f.mode === 'mineur') return f.bpm >= 140 ? 'agressif' : 'sombre'
    return f.bpm >= 110 ? 'energique' : 'joyeux'
  }
  if (f.mode === 'mineur') return f.bpm < 100 ? 'melancolique' : 'sombre'
  return f.bpm < 90 ? 'planant' : 'romantique'
}
