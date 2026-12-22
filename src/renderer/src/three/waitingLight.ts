import type { Fixture, FixtureState, FixtureTypeId, RGB } from '@core/model/types'
import type { TransitionKind } from '@core/setlist/setlist'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { kelvinToRgb } from './beamProps'

export interface Waiting {
  kind: TransitionKind
  /** Main colour of the next song, null until it is known. */
  color: RGB | null
}

const WARM: RGB = { r: 1, g: 0.6, b: 0.28 }
/** Level of the rig, and of the blinders: they face the audience. */
const LEVELS: Record<TransitionKind, { rig: number; blinders: number }> = {
  noir: { rig: 0, blinders: 0 },
  tamisee: { rig: 0.22, blinders: 0 },
  couleur: { rig: 0.5, blinders: 0 },
  public: { rig: 0.1, blinders: 0.4 }
}

function level(kind: TransitionKind, typeId: FixtureTypeId): number {
  if (typeId === 'strobe') return 0
  return typeId === 'blinder' ? LEVELS[kind].blinders : LEVELS[kind].rig
}

/** Share `k` of the waiting light in the state a song gives a fixture (changed in place). */
export function mixWaiting(
  s: FixtureState,
  { typeId, aim }: Pick<Fixture, 'typeId' | 'aim'>,
  { kind, color }: Waiting,
  k: number
): FixtureState {
  if (k <= 0) return s
  const to = kind === 'couleur' && color ? color : WARM
  const show = Math.min(1, Math.max(0, s.intensity)) * (1 - k)
  const wait = level(kind, typeId) * k
  if (s.colorTemp !== null) {
    s.color = kelvinToRgb(s.colorTemp)
    s.colorTemp = null
  }
  // By the light each gives: a dark lamp does not lend its colour.
  const share = show + wait > 0 ? wait / (show + wait) : 1
  s.color = {
    r: s.color.r + (to.r - s.color.r) * share,
    g: s.color.g + (to.g - s.color.g) * share,
    b: s.color.b + (to.b - s.color.b) * share
  }
  s.intensity = show + wait
  s.pan += (aim.pan - s.pan) * k
  s.tilt += (aim.tilt - s.tilt) * k
  const { min, max } = FIXTURE_TYPES[typeId].beamAngle
  s.zoom += ((min + max) / 2 - s.zoom) * k
  if (k >= 0.5) s.strobeHz = 0
  return s
}
