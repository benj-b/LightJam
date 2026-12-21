import type { RefObject } from 'react'
import type * as THREE from 'three'

/**
 * Drum kit layout in the drummer's frame (facing +z, its left toward +x, metres, floor at
 * y = 0), shared by the kit model, the sticks and the kick pedal. Drums: centre and radius
 * (`h`: shell height); cymbals: centre of the disc. The pose engine's stroke grips
 * (`DRUM_GRIPS`) sit about a stick's reach from where the tips land.
 */

export interface Disc {
  x: number
  y: number
  z: number
  r: number
}

export const KIT = {
  kick: { x: 0, y: 0.28, z: 0.75, r: 0.28, length: 0.4 },
  snare: { x: 0.26, y: 0.63, z: 0.5, r: 0.17, h: 0.13 },
  rackToms: [
    { x: 0.15, y: 0.82, z: 0.7, r: 0.12 },
    { x: -0.15, y: 0.82, z: 0.7, r: 0.13 }
  ],
  floorTom: { x: -0.42, y: 0.45, z: 0.38, r: 0.19 },
  hihat: { x: 0.48, y: 0.92, z: 0.42, r: 0.18 },
  crash: { x: 0.36, y: 1.3, z: 0.68, r: 0.24 },
  ride: { x: -0.55, y: 1.0, z: 0.72, r: 0.27 },
  /** Cymbals lean toward the drummer (rotation about x, radians). */
  cymbalTilt: -0.15,
  /** Toms lean toward the drummer. */
  tomTilt: 0.25
} as const

/**
 * Kick pedal under the right foot. The footboard turns about the heel (`heel`); `up` / `down`
 * are its pitch (radians, toe up) at rest and pressed. The beater turns about its axle, back
 * by `beaterBack` at rest, upright (on the kick's head) when pressed.
 */
export const PEDAL = {
  heel: [-0.14, 0.035, 0.31] as const,
  board: 0.25,
  up: 0.3,
  down: 0.08,
  axle: [-0.07, 0.15, 0.52] as const,
  beater: 0.18,
  beaterBack: 0.35,
  /** Ankle in the foot's frame (pivot at the heel, toes toward +z). */
  ankle: [0, 0.07, 0.05] as const
} as const

/** Moving parts of the kick pedal (`DrumKit`), turned every frame by the figure. */
export interface PedalRefs {
  board: RefObject<THREE.Group | null>
  beater: RefObject<THREE.Group | null>
}

/** Sets the pedal for `down` (0 up … 1 pressed). */
export function posePedal(pedal: PedalRefs, down: number): void {
  const board = pedal.board.current
  const beater = pedal.beater.current
  if (board) board.rotation.x = -(PEDAL.up + (PEDAL.down - PEDAL.up) * down)
  if (beater) beater.rotation.x = -PEDAL.beaterBack * (1 - down)
}
