import type { Instrument } from '../model/types'

/**
 * Pure spots of a musician's figure shared by the 3D figure and the pose engine. Figure frame:
 * facing +z, the musician's left toward +x, metres, floor at y = 0.
 */

export type Vec = [number, number, number]
export type Side = 'gauche' | 'droite'

/** Shoulder height of a standing / seated (drummer) figure. */
export const shoulderHeight = (seated: boolean): number => (seated ? 1.0 : 1.42)

/** Hand positions per instrument (rest pose: hands on the instrument). */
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
