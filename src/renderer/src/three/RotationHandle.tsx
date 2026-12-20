import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { Member } from '@core/model/types'
import { SELECTION_COLOR } from './FixtureModel'
import { rotationHandleLayout } from './memberRing'
import { rotationKnobName } from './stageDrag'

const RING_WIDTH = 0.03
const KNOB_RADIUS = 0.07
/** Above the floor under the member (no z-fighting with the stage deck). */
const LIFT = 0.02
/** Drawn after everything else (beams and haze included). */
const ON_TOP = 1000

const ringMaterial = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, toneMapped: false })
// Always visible, even behind the figure or its instrument (drum kit, keyboard).
const knobMaterial = new THREE.MeshBasicMaterial({
  color: SELECTION_COLOR,
  toneMapped: false,
  transparent: true,
  depthTest: false,
  depthWrite: false
})
const noRaycast = (): void => {}

interface Props {
  /** Shown member (with the preview rotation during a gesture). */
  member: Member
  /** Left button pressed on the knob. */
  onPress(e: ThreeEvent<PointerEvent>): void
}

/**
 * Ring handle to turn a member: a thin ring on the floor, centred like its selection ring and
 * just outside it, and a knob on the ring, on the side it faces. Only the knob catches the
 * pointer, and it wins over the member (see `MemberFigure`).
 */
export function RotationHandle({ member, onPress }: Props): React.JSX.Element {
  const { center, radius, knob } = rotationHandleLayout(member)
  const y = member.position.y + LIFT
  return (
    <>
      <mesh
        position={[center.x, y, center.z]}
        rotation-x={-Math.PI / 2}
        material={ringMaterial}
        raycast={noRaycast}
      >
        <ringGeometry args={[radius - RING_WIDTH / 2, radius + RING_WIDTH / 2, 64]} />
      </mesh>
      {/* Resting on the ring. */}
      <mesh
        name={rotationKnobName(member.id)}
        position={[knob.x, y + KNOB_RADIUS, knob.z]}
        material={knobMaterial}
        renderOrder={ON_TOP}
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
    </>
  )
}
