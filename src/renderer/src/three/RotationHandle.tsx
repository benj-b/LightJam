import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { Member } from '@core/model/types'
import { SELECTION_COLOR } from './FixtureModel'
import { rotationKnobName } from './stageDrag'

/** Radius of the ring, and distance of the knob from the member's centre, m. */
const RING_RADIUS = 0.55
const RING_WIDTH = 0.03
const KNOB_RADIUS = 0.07
/** Above the floor under the member (no z-fighting with the stage deck). */
const LIFT = 0.02

const material = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, toneMapped: false })
const noRaycast = (): void => {}

interface Props {
  /** Shown member (with the preview rotation during a gesture). */
  member: Member
  /** Left button pressed on the knob. */
  onPress(e: ThreeEvent<PointerEvent>): void
}

/**
 * Ring handle to turn a member: a thin ring on the floor around it and a knob on the ring, on
 * the side it faces. Only the knob catches the pointer.
 */
export function RotationHandle({ member, onPress }: Props): React.JSX.Element {
  const { x, y, z } = member.position
  const a = member.rotationY
  return (
    <group position={[x, y + LIFT, z]}>
      <mesh rotation-x={-Math.PI / 2} material={material} raycast={noRaycast}>
        <ringGeometry args={[RING_RADIUS - RING_WIDTH / 2, RING_RADIUS + RING_WIDTH / 2, 64]} />
      </mesh>
      {/* Resting on the ring, facing direction θ: (sin θ, cos θ) in x/z. */}
      <mesh
        name={rotationKnobName(member.id)}
        position={[Math.sin(a) * RING_RADIUS, KNOB_RADIUS, Math.cos(a) * RING_RADIUS]}
        material={material}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.stopPropagation()
          onPress(e)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'grab'
        }}
        onPointerOut={() => {
          document.body.style.cursor = ''
        }}
      >
        <sphereGeometry args={[KNOB_RADIUS, 16, 12]} />
      </mesh>
    </group>
  )
}
