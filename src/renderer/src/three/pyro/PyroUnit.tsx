import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { Outlines } from '@react-three/drei'
import type { Fixture } from '@core/model/types'
import type { PyroKind } from '@core/effects/pyro'
import { stageObjectName } from '../stageDrag'
import { SELECTION_COLOR } from '../selection'
import { CONFETTI_MOUTH_Z, PYRO_NOZZLE_Y } from './particles'

const noRaycast = (): void => {}

const caseMaterial = new THREE.MeshStandardMaterial({
  color: '#1a1b1f',
  metalness: 0.35,
  roughness: 0.55
})
const metalMaterial = new THREE.MeshStandardMaterial({
  color: '#5c6068',
  metalness: 0.8,
  roughness: 0.35
})
/** Hazard stripe on the flame units. */
const stripeMaterial = new THREE.MeshStandardMaterial({ color: '#b88a12', roughness: 0.6 })

/** Floor case: width × height × depth, metres; the nozzle sits on top up to PYRO_NOZZLE_Y. */
const CASE: Record<PyroKind, [number, number, number]> = {
  flammes: [0.42, 0.26, 0.42],
  etincelles: [0.36, 0.2, 0.36],
  co2: [0.3, 0.22, 0.3],
  confettis: [0.3, 0.12, 0.3]
}

/** Confetti tube: leans toward the audience (+z) so its mouth is at (0, nozzle, mouth z). */
const TUBE_LENGTH = Math.hypot(PYRO_NOZZLE_Y.confettis - CASE.confettis[1], CONFETTI_MOUTH_Z)
const TUBE_TILT = Math.atan2(CONFETTI_MOUTH_Z, PYRO_NOZZLE_Y.confettis - CASE.confettis[1])

interface Props {
  fixture: Fixture
  kind: PyroKind
  selected: boolean
  onClick(e: ThreeEvent<MouseEvent>): void
  onPointerDown?(e: ThreeEvent<PointerEvent>): void
  onPointerOver(e: ThreeEvent<PointerEvent>): void
  onPointerOut(): void
}

/**
 * A special-effect unit: a case standing on the floor with its nozzle on top (no yoke, no beam,
 * no per-frame work). Its shots are drawn by the pyro layer.
 */
export function PyroUnit({
  fixture,
  kind,
  selected,
  onClick,
  onPointerDown,
  onPointerOver,
  onPointerOut
}: Props): React.JSX.Element {
  const [w, h, d] = CASE[kind]
  const nozzle = PYRO_NOZZLE_Y[kind]
  const outline = selected ? <Outlines thickness={0.025} color={SELECTION_COLOR} /> : null
  return (
    <group
      name={stageObjectName('fixture', fixture.id)}
      position={[fixture.position.x, 0, fixture.position.z]}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      <mesh position={[0, h / 2, 0]} material={caseMaterial}>
        <boxGeometry args={[w, h, d]} />
        {outline}
      </mesh>
      {kind === 'flammes' && (
        <>
          <mesh
            position={[0, h * 0.7, d / 2 + 0.002]}
            material={stripeMaterial}
            raycast={noRaycast}
          >
            <planeGeometry args={[w * 0.9, 0.035]} />
          </mesh>
          <mesh position={[0, (h + nozzle) / 2, 0]} material={metalMaterial}>
            <cylinderGeometry args={[0.05, 0.07, nozzle - h, 14]} />
          </mesh>
        </>
      )}
      {kind === 'etincelles' && (
        <mesh position={[0, (h + nozzle) / 2, 0]} material={metalMaterial}>
          <cylinderGeometry args={[0.09, 0.11, nozzle - h, 18]} />
        </mesh>
      )}
      {kind === 'co2' && (
        <mesh position={[0, (h + nozzle) / 2, 0]} material={metalMaterial}>
          <cylinderGeometry args={[0.025, 0.04, nozzle - h, 10]} />
        </mesh>
      )}
      {kind === 'confettis' && (
        <group position={[0, h, 0]} rotation-x={TUBE_TILT}>
          <mesh position={[0, TUBE_LENGTH / 2, 0]} material={metalMaterial}>
            <cylinderGeometry args={[0.075, 0.07, TUBE_LENGTH, 18]} />
            {outline}
          </mesh>
        </group>
      )}
    </group>
  )
}
