import { hashString } from '../anim/dance'
import type {
  BassShape, Beard, BodyShape, Finish, GenreId, GuitarShape, HairColor, HairStyle, Instrument, Member,
  MemberLook, SecondInstrument, SkinTone
} from './types'

/** First 6 entries are the clothes colours used before members had an editable look. */
export const TOP_COLORS: readonly string[] = [
  '#2b2f3a', '#3a2328', '#1f3340', '#33302a', '#2a3a2c', '#402c3c', '#6b2a2a', '#d8d4c8'
]
export const BOTTOM_COLORS: readonly string[] = ['#1b1e26', '#2c3340', '#3b2f26', '#4a4f57', '#1f3326', '#5a5246']
export const HAIR_COLORS: Record<HairColor, string> = {
  noir: '#15120f', brun: '#3a2616', chatain: '#6a4426', blond: '#c9a45c', roux: '#9a4a22', gris: '#a8a8a8'
}
/** Tone 3 is the skin colour used before the look was editable. */
export const SKIN_COLORS: Record<SkinTone, string> = {
  1: '#f0cfb8', 2: '#d9a98a', 3: '#b48b73', 4: '#8a5e44', 5: '#5a3a2a'
}
export const FINISH_COLORS: Record<Finish, { body: string; edge: string }> = {
  sunburst: { body: '#d49a3a', edge: '#4a1a0a' },
  noir: { body: '#17171a', edge: '#17171a' },
  blanc: { body: '#ece8dc', edge: '#ece8dc' },
  rouge: { body: '#a3201f', edge: '#a3201f' },
  naturel: { body: '#c8955a', edge: '#c8955a' },
  bleu: { body: '#1f4a8a', edge: '#1f4a8a' }
}

export const BODIES: readonly BodyShape[] = ['homme', 'femme']
export const HAIR_STYLES: readonly HairStyle[] = ['rase', 'court', 'mi-long', 'long', 'queue']
export const HAIR_COLOR_IDS: readonly HairColor[] = ['noir', 'brun', 'chatain', 'blond', 'roux', 'gris']
export const BEARDS: readonly Beard[] = ['aucune', 'moustache', 'courte', 'longue']
export const SKIN_TONES: readonly SkinTone[] = [1, 2, 3, 4, 5]
export const GUITAR_SHAPES: readonly GuitarShape[] = ['strat', 'lespaul', 'sg', 'explorer']
export const BASS_SHAPES: readonly BassShape[] = ['precision', 'thunderbird']
export const FINISHES: readonly Finish[] = ['sunburst', 'noir', 'blanc', 'rouge', 'naturel', 'bleu']
export const SECOND_INSTRUMENTS: readonly SecondInstrument[] = ['guitare', 'basse', 'clavier']

function pick<T>(list: readonly T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]
}

/** Deterministic look from a member id (also the migration default). */
export function lookFromId(id: string): MemberLook {
  const h = hashString(id)
  return {
    body: 'homme',
    hair: 'court',
    hairColor: 'brun',
    beard: 'aucune',
    skin: 3,
    top: TOP_COLORS[h % 6],
    bottom: BOTTOM_COLORS[0],
    guitar: { shape: 'strat', finish: 'sunburst' },
    bass: { shape: 'precision', finish: 'sunburst' }
  }
}

/** A random look; metal favours Explorer / SG shapes and the black finish (at least one chance in two). */
export function randomLook(rng: () => number, genre: GenreId | null): MemberLook {
  const metal = genre === 'metal'
  const guitarShape = metal && rng() < 0.6 ? pick<GuitarShape>(['explorer', 'sg'], rng) : pick(GUITAR_SHAPES, rng)
  const guitarFinish = metal && rng() < 0.6 ? 'noir' : pick(FINISHES, rng)
  const bassShape = pick(BASS_SHAPES, rng)
  const bassFinish = metal && rng() < 0.6 ? 'noir' : pick(FINISHES, rng)
  const body = pick(BODIES, rng)
  const hair = pick(HAIR_STYLES, rng)
  const hairColor = pick(HAIR_COLOR_IDS, rng)
  const drawnBeard = pick(BEARDS, rng)
  return {
    body,
    hair,
    hairColor,
    // A random femme has no beard (the user can still pick one by hand).
    beard: body === 'femme' ? 'aucune' : drawnBeard,
    skin: pick(SKIN_TONES, rng),
    top: pick(TOP_COLORS, rng),
    bottom: pick(BOTTOM_COLORS, rng),
    guitar: { shape: guitarShape, finish: guitarFinish },
    bass: { shape: bassShape, finish: bassFinish }
  }
}

function isOne<T>(list: readonly T[], v: unknown): v is T {
  return (list as readonly unknown[]).includes(v)
}

function rec(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

/** Keeps each valid field of a raw look; any other field falls back to `lookFromId(id)`. */
export function sanitizeLook(raw: unknown, id: string): MemberLook {
  const d = lookFromId(id)
  const r = rec(raw)
  const g = rec(r.guitar)
  const b = rec(r.bass)
  return {
    body: isOne(BODIES, r.body) ? r.body : d.body,
    hair: isOne(HAIR_STYLES, r.hair) ? r.hair : d.hair,
    hairColor: isOne(HAIR_COLOR_IDS, r.hairColor) ? r.hairColor : d.hairColor,
    beard: isOne(BEARDS, r.beard) ? r.beard : d.beard,
    skin: isOne(SKIN_TONES, r.skin) ? r.skin : d.skin,
    top: isOne(TOP_COLORS, r.top) ? r.top : d.top,
    bottom: isOne(BOTTOM_COLORS, r.bottom) ? r.bottom : d.bottom,
    guitar: {
      shape: isOne(GUITAR_SHAPES, g.shape) ? g.shape : d.guitar.shape,
      finish: isOne(FINISHES, g.finish) ? g.finish : d.guitar.finish
    },
    bass: {
      shape: isOne(BASS_SHAPES, b.shape) ? b.shape : d.bass.shape,
      finish: isOne(FINISHES, b.finish) ? b.finish : d.bass.finish
    }
  }
}

/**
 * A valid second instrument (different from `main`) or null. Its `sections` keep the string ids
 * (deduplicated), `[]` when missing: the member then plays the main instrument everywhere.
 */
export function sanitizeSecond(raw: unknown, main: unknown): Member['second'] {
  const r = rec(raw)
  if (!isOne(SECOND_INSTRUMENTS, r.instrument) || r.instrument === main) return null
  if (r.side !== 'gauche' && r.side !== 'droite') return null
  const ids = Array.isArray(r.sections)
    ? r.sections.filter((s): s is string => typeof s === 'string')
    : []
  return { instrument: r.instrument, side: r.side, sections: [...new Set(ids)] }
}

export function memberInstruments(m: Pick<Member, 'instrument' | 'second'>): Instrument[] {
  return m.second ? [m.instrument, m.second.instrument] : [m.instrument]
}
export function hasGuitar(m: Pick<Member, 'instrument' | 'second'>): boolean {
  return memberInstruments(m).includes('guitare')
}
export function hasBass(m: Pick<Member, 'instrument' | 'second'>): boolean {
  return memberInstruments(m).includes('basse')
}

export function leadSinger(members: Member[]): Member | undefined {
  return members.find((m) => m.instrument === 'chant') ?? members.find((m) => m.sings)
}
export function leadGuitarist(members: Member[]): Member | undefined {
  return members.find((m) => m.instrument === 'guitare') ?? members.find((m) => m.second?.instrument === 'guitare')
}
