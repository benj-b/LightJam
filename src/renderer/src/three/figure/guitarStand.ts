import * as THREE from 'three'

/** Guitar on its floor stand (`StringInstrumentOnStand`): body centre height, depth and lean. */
export const STAND_BODY_Y = 0.44
export const STAND_BODY_Z = 0.04
export const STAND_LEAN = 0.14

/**
 * Pose of a guitar resting on its stand, in the stand's frame (see `StringInstrumentOnStand`):
 * the matrix of its `StringInstrument` group. Fills and returns `out`.
 */
export function guitarOnStandMatrix(faceYaw: number, out: THREE.Matrix4): THREE.Matrix4 {
  const m = new THREE.Matrix4()
  out.makeRotationY(faceYaw)
  out.multiply(m.makeTranslation(0, STAND_BODY_Y, STAND_BODY_Z))
  out.multiply(m.makeRotationX(-STAND_LEAN))
  out.multiply(m.makeRotationZ(Math.PI / 2))
  return out
}
