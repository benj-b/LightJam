import type * as THREE from 'three'
import { FOREARM, UPPER_ARM, type ArmRefs } from './armPose'

const HAND_RADIUS = 0.045
/** Forearm radius relative to the upper arm's. */
const FORE_SCALE = 0.88

/**
 * Articulated arm: upper arm and forearm capsules (their rounded ends centred on the joints, so
 * the elbow stays round at any angle) and the hand. Drawn at the origin until `poseArm` places
 * them (in the figure's `useFrame`, before the first frame is rendered).
 */
export function Arm({
  upperRef,
  foreRef,
  handRef,
  radius,
  sleeve,
  skin
}: {
  upperRef: ArmRefs['upper']
  foreRef: ArmRefs['fore']
  handRef: ArmRefs['hand']
  radius: number
  sleeve: THREE.Material
  skin: THREE.Material
}): React.JSX.Element {
  return (
    <>
      <mesh ref={upperRef} material={sleeve} castShadow>
        <capsuleGeometry args={[radius, UPPER_ARM, 3, 8]} />
      </mesh>
      <mesh ref={foreRef} material={sleeve} castShadow>
        <capsuleGeometry args={[radius * FORE_SCALE, FOREARM, 3, 8]} />
      </mesh>
      <mesh ref={handRef} material={skin}>
        <icosahedronGeometry args={[HAND_RADIUS, 0]} />
      </mesh>
    </>
  )
}
