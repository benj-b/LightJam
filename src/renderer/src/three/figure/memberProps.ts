import type { BodyShape, Instrument } from '@core/model/types'
import { shoulderHeight, type Side, type Vec } from '@core/stage/memberSpots'

/**
 * Pure placement helpers of a musician's figure. Figure frame: facing +z, the musician's left
 * toward +x, metres, floor at y = 0. The spots shared with the pose engine (hand targets,
 * shoulder height, second instrument) live in `@core/stage/memberSpots`.
 */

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
