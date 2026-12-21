import * as THREE from 'three'
import type { Vec } from '@core/stage/memberSpots'

/** Capsule between two points of the figure's local frame (limbs, ponytail, mic arms). */
export function Limb({
  from,
  to,
  radius,
  material,
  castShadow,
  radial = 8
}: {
  from: Vec
  to: Vec
  radius: number
  material: THREE.Material
  castShadow?: boolean
  radial?: number
}): React.JSX.Element {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const d = b.clone().sub(a)
  const length = Math.max(0.001, d.length() - radius * 2)
  const position = a.add(b).multiplyScalar(0.5)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    d.normalize()
  )
  return (
    <mesh position={position} quaternion={quaternion} material={material} castShadow={castShadow}>
      <capsuleGeometry args={[radius, length, 3, radial]} />
    </mesh>
  )
}

/** Thin rod between two points (stands, booms): a cylinder, not rounded. */
export function Rod({
  from,
  to,
  radius,
  material
}: {
  from: Vec
  to: Vec
  radius: number
  material: THREE.Material
}): React.JSX.Element {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const d = b.clone().sub(a)
  const position = a.add(b).multiplyScalar(0.5)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    d.clone().normalize()
  )
  return (
    <mesh position={position} quaternion={quaternion} material={material}>
      <cylinderGeometry args={[radius, radius, d.length(), 6]} />
    </mesh>
  )
}
