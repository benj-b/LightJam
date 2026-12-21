import type { FixtureRole, FixtureTypeId, ParamId } from '../model/types'

export interface DmxMode {
  id: string
  channels: { name: string; offset: number }[]
}

export interface FixtureType {
  id: FixtureTypeId
  label: string
  defaultRole: FixtureRole
  params: ParamId[]
  /** Angle de faisceau en degrés (min = max si fixe). */
  beamAngle: { min: number; max: number }
  /** Débattement total en degrés (0 = appareil fixe). */
  panRange: number
  tiltRange: number
  dmxModes: DmxMode[]
}

function mode(id: string, names: string[]): DmxMode {
  return { id, channels: names.map((name, offset) => ({ name, offset })) }
}

/** A special effect: no beam, no movement, one `tir` lane. */
function pyro(id: FixtureTypeId, label: string, dmx: DmxMode): FixtureType {
  return {
    id,
    label,
    defaultRole: 'pyro',
    params: ['tir'],
    beamAngle: { min: 0, max: 0 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [dmx]
  }
}

const ALL_PARAMS: ParamId[] = ['intensity', 'color', 'colorTemp', 'movement', 'zoom', 'strobe']

export const FIXTURE_TYPES: Record<FixtureTypeId, FixtureType> = {
  'par-led': {
    id: 'par-led',
    label: 'PAR LED',
    defaultRole: 'face',
    params: ['intensity', 'color', 'strobe'],
    beamAngle: { min: 25, max: 25 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [mode('7ch', ['dimmer', 'r', 'g', 'b', 'strobe', 'macro', 'vitesse'])]
  },
  'wash-led': {
    id: 'wash-led',
    label: 'Wash LED',
    defaultRole: 'contre-jour',
    params: ['intensity', 'color', 'colorTemp'],
    beamAngle: { min: 40, max: 40 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [mode('6ch', ['dimmer', 'r', 'g', 'b', 'blanc', 'temperature'])]
  },
  'lyre-wash': {
    id: 'lyre-wash',
    label: 'Lyre wash',
    defaultRole: 'mobile-wash',
    params: ALL_PARAMS,
    beamAngle: { min: 10, max: 50 },
    panRange: 540,
    tiltRange: 270,
    dmxModes: [
      mode('14ch', [
        'pan', 'pan fine', 'tilt', 'tilt fine', 'vitesse pan/tilt', 'dimmer', 'strobe',
        'r', 'g', 'b', 'blanc', 'temperature', 'zoom', 'reset'
      ])
    ]
  },
  'lyre-spot': {
    id: 'lyre-spot',
    label: 'Lyre spot',
    defaultRole: 'mobile-spot',
    params: ALL_PARAMS,
    beamAngle: { min: 12, max: 30 },
    panRange: 540,
    tiltRange: 270,
    dmxModes: [
      mode('16ch', [
        'pan', 'pan fine', 'tilt', 'tilt fine', 'vitesse pan/tilt', 'dimmer', 'strobe',
        'roue couleurs', 'temperature', 'gobo', 'rotation gobo', 'prisme', 'focus', 'zoom',
        'iris', 'reset'
      ])
    ]
  },
  'lyre-beam': {
    id: 'lyre-beam',
    label: 'Lyre beam',
    defaultRole: 'mobile-beam',
    params: ['intensity', 'color', 'movement', 'strobe'],
    beamAngle: { min: 2, max: 4 },
    panRange: 540,
    tiltRange: 270,
    dmxModes: [
      mode('12ch', [
        'pan', 'pan fine', 'tilt', 'tilt fine', 'vitesse pan/tilt', 'dimmer', 'strobe',
        'roue couleurs', 'gobo', 'prisme', 'focus', 'reset'
      ])
    ]
  },
  strobe: {
    id: 'strobe',
    label: 'Strobe',
    defaultRole: 'strobe',
    params: ['intensity', 'strobe'],
    beamAngle: { min: 90, max: 90 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [mode('2ch', ['dimmer', 'strobe'])]
  },
  blinder: {
    id: 'blinder',
    label: 'Blinder',
    defaultRole: 'blinder',
    params: ['intensity', 'colorTemp'],
    beamAngle: { min: 60, max: 60 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [mode('2ch', ['dimmer', 'temperature'])]
  },
  'barre-led': {
    id: 'barre-led',
    label: 'Barre LED',
    defaultRole: 'decor',
    params: ['intensity', 'color', 'strobe'],
    beamAngle: { min: 30, max: 30 },
    panRange: 0,
    tiltRange: 0,
    dmxModes: [mode('5ch', ['dimmer', 'r', 'g', 'b', 'strobe'])]
  },
  // Special effects (pyrotechnics): floor units shooting upward, driven by the « Tir » lane only.
  flammes: pyro('flammes', 'Flammes', mode('2ch', ['sécurité', 'tir'])),
  etincelles: pyro('etincelles', 'Étincelles froides', mode('2ch', ['tir', 'hauteur'])),
  co2: pyro('co2', 'CO₂', mode('1ch', ['tir'])),
  confettis: pyro('confettis', 'Canon à confettis', mode('1ch', ['tir']))
}
