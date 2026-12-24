import type { Fixture, FixtureTypeId, Member, PanTilt, Vec3 } from '../model/types'

/** Height aimed at on a singer: about head height, in metres above the stage. */
export const DOUCHE_AIM_HEIGHT = 1.7
/** Same, for a seated musician (a drummer): about seated head height. */
export const SEATED_AIM_HEIGHT = 1.15
/** Height aimed at for a spot on a guitarist: about the guitar body. */
export const SOLO_AIM_HEIGHT = 1.3

/**
 * Where a light aims at a musician: the face, or the instrument of who only plays it. `at`: where
 * they stand when not at their own place.
 */
export function memberTarget({ position, instrument, sings }: Member, at?: Vec3): Vec3 {
  const strings = instrument === 'guitare' || instrument === 'basse'
  const height =
    instrument === 'batterie' && !at
      ? SEATED_AIM_HEIGHT
      : strings && !sings
        ? SOLO_AIM_HEIGHT
        : DOUCHE_AIM_HEIGHT
  const { x, y, z } = at ?? position
  return { x, y: y + height, z }
}

/**
 * Height of the tilt axis above the floor for a floor-mounted fixture: the 3D model raises its
 * base onto the floor (arm + base height, see LOOKS in three/FixtureModel.tsx), so the beam
 * starts there and not at `position.y`. Hanging fixtures start at `position`.
 */
const FLOOR_PIVOT_HEIGHT: Record<FixtureTypeId, number> = {
  'par-led': 0.22,
  'wash-led': 0.25,
  'lyre-wash': 0.44,
  'lyre-spot': 0.44,
  'lyre-beam': 0.4,
  strobe: 0.19,
  blinder: 0.22,
  'barre-led': 0.13,
  // Special effects: no beam; top of their floor box.
  flammes: 0.15,
  etincelles: 0.15,
  co2: 0.15,
  confettis: 0.15
}

/** Where the beam of a fixture starts, taking its mount into account. */
export function beamOrigin(fixture: Fixture): Vec3 {
  const p = fixture.position
  if (fixture.mount !== 'sol') return { ...p }
  return { x: p.x, y: Math.max(p.y, FLOOR_PIVOT_HEIGHT[fixture.typeId] ?? 0), z: p.z }
}

/**
 * Absolute pan / tilt (degrees) pointing the fixture's beam at `target`. Phase 1 convention:
 * pan 0 toward -z, tilt -90 straight down, direction = (sin p·cos t, sin t, -cos p·cos t).
 * Among the equivalent pans, the one nearest the fixture's rest pan is chosen, so the movement
 * offset stays small; straight up or down, the rest pan is kept.
 */
export function aimAt(fixture: Fixture, target: Vec3): PanTilt {
  const o = beamOrigin(fixture)
  const dx = target.x - o.x
  const dy = target.y - o.y
  const dz = target.z - o.z
  const horizontal = Math.hypot(dx, dz)
  const tilt = (Math.atan2(dy, horizontal) * 180) / Math.PI
  if (horizontal < 1e-9) return { pan: fixture.aim.pan, tilt }
  const raw = (Math.atan2(dx, -dz) * 180) / Math.PI
  const pan = raw + 360 * Math.round((fixture.aim.pan - raw) / 360)
  return { pan, tilt }
}
