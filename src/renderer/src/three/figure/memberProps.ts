import type { BodyShape, Instrument } from '@core/model/types'

/**
 * Pure placement helpers of a musician's figure. Figure frame: facing +z, the musician's left
 * toward +x, metres, floor at y = 0.
 */

export type Vec = [number, number, number]
export type Side = 'gauche' | 'droite'

/** Shoulder height of a standing / seated (drummer) figure. */
export const shoulderHeight = (seated: boolean): number => (seated ? 1.0 : 1.42)
/** Hip height of a standing / seated figure. */
export const hipHeight = (seated: boolean): number => (seated ? 0.36 : 0.92)
/** Head centre above the neck pivot (the head group sits 0.02 m above the shoulders). */
export const HEAD_CENTER_Y = 0.2
export const HEAD_RADIUS = 0.115
/** Mouth: a bit below the head centre, on the face. */
const MOUTH_BELOW_HEAD = 0.08
const MOUTH_FORWARD = 0.12

/** Body proportions per silhouette (« homme » keeps the original figure). */
export interface BodyShapeProps {
  /** Half distance between the shoulder joints. */
  shoulderHalf: number
  /** Torso capsule radius (x); its depth is 0.68 of it. */
  torsoRadius: number
  /** Half distance between the hip joints. */
  legHalf: number
  /** Hip block (femme): radius at the waist and at the hips; null for none. */
  hips: { top: number; bottom: number } | null
  chest: boolean
}

export function bodyShapeProps(body: BodyShape): BodyShapeProps {
  return body === 'femme'
    ? {
        shoulderHalf: 0.19,
        torsoRadius: 0.155,
        legHalf: 0.105,
        hips: { top: 0.15, bottom: 0.205 },
        chest: true
      }
    : { shoulderHalf: 0.22, torsoRadius: 0.18, legHalf: 0.1, hips: null, chest: false }
}

/** Hand positions per instrument. */
export function handTargets(instrument: Instrument, seated: boolean): { left: Vec; right: Vec } {
  const shoulderY = shoulderHeight(seated)
  switch (instrument) {
    case 'guitare':
    case 'basse':
      return { left: [0.36, 1.26, 0.22], right: [-0.12, 1.0, 0.24] }
    case 'clavier':
      return { left: [0.22, 0.98, 0.4], right: [-0.22, 0.98, 0.4] }
    case 'batterie':
      return { left: [0.22, 0.82, 0.42], right: [-0.24, 0.82, 0.4] }
    case 'chant':
      return { left: [0.08, 1.45, 0.3], right: [-0.26, shoulderY - 0.55, 0.06] }
    default:
      return { left: [0.27, shoulderY - 0.62, 0.02], right: [-0.27, shoulderY - 0.62, 0.02] }
  }
}

const SECOND_TURN = (25 * Math.PI) / 180

/**
 * Where the second instrument stands: about 0.9 m on the chosen side (1.3 m for a drummer, past
 * the cymbals), turned ~25° so that its player side (its local -z, as for a keyboard) faces the
 * musician.
 */
export function secondInstrumentPlacement(
  side: Side,
  main?: Instrument
): { x: number; z: number; rotationY: number } {
  const s = side === 'gauche' ? 1 : -1
  const reach = main === 'batterie' ? 1.3 : 0.9
  return { x: s * reach, z: 0.2, rotationY: s * SECOND_TURN }
}

/** Mouth position of the figure. */
export function mouthPosition(seated: boolean): Vec {
  return [0, shoulderHeight(seated) + 0.02 + HEAD_CENTER_Y - MOUTH_BELOW_HEAD, MOUTH_FORWARD]
}

/**
 * « Chante aussi » microphone. A standing guitarist / bassist / other gets a straight stand in
 * front (base at z = 0.4, clear of a strapped guitar). Keyboard and drums get a boom stand from
 * the musician's right (-x), outside the instrument; on the left when `avoid` (the second
 * instrument's side) is the right.
 */
export function micPlacement(
  instrument: Instrument,
  seated: boolean,
  avoid?: Side
): { kind: 'stand' | 'boom'; base: Vec; mouth: Vec } {
  const mouth = mouthPosition(seated)
  if (instrument === 'clavier' || instrument === 'batterie') {
    const s = avoid === 'droite' ? 1 : -1
    const base: Vec = instrument === 'clavier' ? [s * 0.78, 0, 0.3] : [s * 0.88, 0, 0.08]
    return { kind: 'boom', base, mouth }
  }
  return { kind: 'stand', base: [0, 0, 0.4], mouth }
}
