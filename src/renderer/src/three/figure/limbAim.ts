import * as THREE from 'three'

/** A point of the parent's local frame (the pose engine's `V3`). */
export type Point = readonly [number, number, number]

const UP = new THREE.Vector3(0, 1, 0)
const dir = new THREE.Vector3()
/** Below this length a segment has no direction: the orientation is kept. */
const EPS = 1e-9

/**
 * Re-aims a limb modelled along its local +y and `baseLength` long (centred on its origin):
 * puts it at the midpoint of `from` → `to` (parent frame), turns its +y toward `to`, and
 * stretches it along y to the segment's length. Writes the object's own position, quaternion
 * and scale; allocates nothing (per-frame use).
 */
export function aimLimb(o: THREE.Object3D, from: Point, to: Point, baseLength: number): void {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
  o.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)
  if (length > EPS) {
    // setFromUnitVectors handles the opposite direction (−y) itself.
    o.quaternion.setFromUnitVectors(UP, dir.set(dx / length, dy / length, dz / length))
  }
  o.scale.y = Math.max(length, EPS) / baseLength
}
