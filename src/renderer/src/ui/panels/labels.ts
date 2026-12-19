import type { Decor, FixtureRole, Instrument, Mount, VenueKind } from '@core/model/types'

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
  decor: 'Décor'
}

export const MOUNT_LABELS: Record<Mount, string> = {
  sol: 'Au sol',
  pont: 'Au pont',
  perche: 'Sur perche'
}
