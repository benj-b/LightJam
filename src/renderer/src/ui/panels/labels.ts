import type {
  BassShape,
  Beard,
  BodyShape,
  Decor,
  Finish,
  FixtureRole,
  GuitarShape,
  HairColor,
  HairStyle,
  Instrument,
  Member,
  Mount,
  VenueKind
} from '@core/model/types'
import { memberInstruments } from '@core/model/memberLook'

export const VENUE_LABELS: Record<VenueKind, string> = {
  club: 'Club',
  salle: 'Salle',
  'plein-air': 'Plein air'
}

export const DECOR_LABELS: Record<Decor, string> = {
  noir: 'Fond noir',
  briques: 'Mur de briques',
  rideau: 'Rideau'
}

export const INSTRUMENT_LABELS: Record<Instrument, string> = {
  chant: 'Chant',
  guitare: 'Guitare',
  basse: 'Basse',
  batterie: 'Batterie',
  clavier: 'Clavier',
  autre: 'Autre'
}

/** Short tag drawn on the plan view. */
export const INSTRUMENT_TAGS: Record<Instrument, string> = {
  chant: 'Ch',
  guitare: 'Gt',
  basse: 'Bs',
  batterie: 'Bt',
  clavier: 'Cl',
  autre: '?'
}

export const ROLE_LABELS: Record<FixtureRole, string> = {
  face: 'Face',
  'contre-jour': 'Contre-jour',
  'mobile-wash': 'Mobile (wash)',
  'mobile-spot': 'Mobile (spot)',
  'mobile-beam': 'Mobile (beam)',
  strobe: 'Strobe',
  blinder: 'Blinder',
  decor: 'Décor',
  pyro: 'Effet spécial'
}

/** Roles a light can take (« Effet spécial » is for special effects only). */
export const LIGHT_ROLES = (Object.entries(ROLE_LABELS) as [FixtureRole, string][]).filter(
  ([role]) => role !== 'pyro'
)

export const MOUNT_LABELS: Record<Mount, string> = {
  sol: 'Au sol',
  pont: 'Au pont',
  perche: 'Sur perche'
}

/** Tag of a member on the plan and in the band list: « Gt », or « Gt+Cl » with a second instrument. */
export function memberTag(m: Pick<Member, 'instrument' | 'second'>): string {
  return memberInstruments(m)
    .map((i) => INSTRUMENT_TAGS[i])
    .join('+')
}

export const BODY_LABELS: Record<BodyShape, string> = { homme: 'Homme', femme: 'Femme' }
export const HAIR_LABELS: Record<HairStyle, string> = {
  rase: 'Rasés',
  court: 'Courts',
  'mi-long': 'Mi-longs',
  long: 'Longs',
  queue: 'Queue de cheval'
}
export const HAIR_COLOR_LABELS: Record<HairColor, string> = {
  noir: 'Noir',
  brun: 'Brun',
  chatain: 'Châtain',
  blond: 'Blond',
  roux: 'Roux',
  gris: 'Gris'
}
export const BEARD_LABELS: Record<Beard, string> = {
  aucune: 'Aucune',
  moustache: 'Moustache',
  courte: 'Courte',
  longue: 'Longue'
}
export const GUITAR_SHAPE_LABELS: Record<GuitarShape, string> = {
  strat: 'Strat',
  lespaul: 'Les Paul',
  sg: 'SG',
  explorer: 'Explorer'
}
export const BASS_SHAPE_LABELS: Record<BassShape, string> = {
  precision: 'Precision',
  thunderbird: 'Thunderbird'
}
export const FINISH_LABELS: Record<Finish, string> = {
  sunburst: 'Sunburst',
  noir: 'Noir',
  blanc: 'Blanc',
  rouge: 'Rouge',
  naturel: 'Naturel',
  bleu: 'Bleu'
}
