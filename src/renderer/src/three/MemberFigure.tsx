import { memo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Outlines } from '@react-three/drei'
import type { Instrument, Member } from '@core/model/types'
import {
  hashString,
  musicianPose,
  type DanceContextTracker,
  type MusicianPoseInput,
  type Pose
} from '@core/anim/dance'
import { projectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import { SELECTION_COLOR } from './FixtureModel'
import { sameMemberLook } from './sceneEquality'
import { isRotationKnob, stageObjectName } from './stageDrag'
import { selectionRing } from './memberRing'

const CLOTHES = ['#2b2f3a', '#3a2328', '#1f3340', '#33302a', '#2a3a2c', '#402c3c']
/** Head nod at headBob = 1, radians. */
const HEAD_NOD = 0.28
/** Smaller bounce where the hands must stay near a fixed stand (keyboard, mic). */
const LIFT_SCALE: Partial<Record<Instrument, number>> = { clavier: 0.3, chant: 0.6 }

// Shared materials (flat shading for a stylised low-poly look).
const skin = new THREE.MeshStandardMaterial({ color: '#b48b73', roughness: 0.7, flatShading: true })
const trousers = new THREE.MeshStandardMaterial({
  color: '#1b1e26',
  roughness: 0.9,
  flatShading: true
})
const shoes = new THREE.MeshStandardMaterial({ color: '#0e0e10', roughness: 0.6 })
const chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd2', metalness: 0.9, roughness: 0.25 })
const blackPlastic = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5 })
const cymbal = new THREE.MeshStandardMaterial({ color: '#c9a227', metalness: 0.9, roughness: 0.3 })
const drumShell = new THREE.MeshStandardMaterial({
  color: '#7a1020',
  metalness: 0.3,
  roughness: 0.3
})
const drumHead = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.6 })
const neckWood = new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.6 })
const keysWhite = new THREE.MeshStandardMaterial({ color: '#efefea', roughness: 0.4 })
const guitarBody = new THREE.MeshStandardMaterial({
  color: '#a8521c',
  metalness: 0.1,
  roughness: 0.25
})
const bassBody = new THREE.MeshStandardMaterial({
  color: '#1e3a8a',
  metalness: 0.1,
  roughness: 0.25
})
const clothesMaterials = CLOTHES.map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true })
)
const ringMaterial = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, toneMapped: false })

const noRaycast = (): void => {}

/** Capsule limb between two points of the figure's local frame. */
function Limb({
  from,
  to,
  radius,
  material,
  castShadow
}: {
  from: [number, number, number]
  to: [number, number, number]
  radius: number
  material: THREE.Material
  castShadow?: boolean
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
      <capsuleGeometry args={[radius, length, 3, 8]} />
    </mesh>
  )
}

type Vec = [number, number, number]

/** Hand positions per instrument (figure frame: facing +z, its left hand toward +x). */
function handTargets(instrument: Instrument, seated: boolean): { left: Vec; right: Vec } {
  const shoulderY = seated ? 1.0 : 1.42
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

function InstrumentModel({ instrument }: { instrument: Instrument }): React.JSX.Element | null {
  switch (instrument) {
    case 'chant':
      return (
        <group position={[0, 0, 0.38]}>
          <mesh position={[0, 0.012, 0]} material={blackPlastic}>
            <cylinderGeometry args={[0.15, 0.16, 0.024, 16]} />
          </mesh>
          <mesh position={[0, 0.74, 0]} material={chrome}>
            <cylinderGeometry args={[0.011, 0.011, 1.46, 6]} />
          </mesh>
          <mesh position={[0, 1.5, -0.08]} rotation-x={-0.9} material={chrome}>
            <cylinderGeometry args={[0.008, 0.008, 0.22, 6]} />
          </mesh>
          <mesh position={[0, 1.56, -0.17]} rotation-x={-0.9} material={blackPlastic}>
            <capsuleGeometry args={[0.022, 0.09, 3, 8]} />
          </mesh>
        </group>
      )
    case 'guitare':
    case 'basse': {
      const bass = instrument === 'basse'
      const neck = bass ? 0.78 : 0.56
      return (
        <group position={[-0.04, 1.08, 0.19]} rotation-z={0.45}>
          <mesh
            position={[-0.1, -0.02, 0]}
            rotation-x={Math.PI / 2}
            material={bass ? bassBody : guitarBody}
          >
            <cylinderGeometry args={[0.17, 0.17, 0.06, 18]} />
          </mesh>
          <mesh
            position={[0.08, 0.0, 0]}
            rotation-x={Math.PI / 2}
            material={bass ? bassBody : guitarBody}
          >
            <cylinderGeometry args={[0.12, 0.12, 0.06, 18]} />
          </mesh>
          <mesh position={[0.2 + neck / 2, 0, 0.01]} material={neckWood}>
            <boxGeometry args={[neck, 0.05, 0.03]} />
          </mesh>
          <mesh position={[0.24 + neck, 0, 0.01]} material={blackPlastic}>
            <boxGeometry args={[0.14, 0.07, 0.025]} />
          </mesh>
        </group>
      )
    }
    case 'clavier':
      return (
        <group position={[0, 0, 0.45]}>
          {[-1, 1].map((s) => (
            <mesh
              key={s}
              position={[s * 0.35, 0.45, 0]}
              rotation-x={s * 0.5}
              material={blackPlastic}
            >
              <boxGeometry args={[0.04, 0.95, 0.04]} />
            </mesh>
          ))}
          <mesh position={[0, 0.92, 0]} material={blackPlastic}>
            <boxGeometry args={[1.05, 0.08, 0.32]} />
          </mesh>
          <mesh position={[0, 0.965, -0.06]} material={keysWhite}>
            <boxGeometry args={[0.95, 0.012, 0.14]} />
          </mesh>
        </group>
      )
    case 'batterie':
      return (
        <group>
          {/* Throne */}
          <mesh position={[0, 0.27, -0.05]} material={blackPlastic}>
            <cylinderGeometry args={[0.17, 0.15, 0.08, 14]} />
          </mesh>
          <mesh position={[0, 0.12, -0.05]} material={chrome}>
            <cylinderGeometry args={[0.02, 0.02, 0.24, 6]} />
          </mesh>
          {/* Kick drum facing the audience */}
          <mesh position={[0, 0.28, 0.75]} rotation-x={Math.PI / 2} material={drumShell}>
            <cylinderGeometry args={[0.28, 0.28, 0.4, 24]} />
          </mesh>
          <mesh position={[0, 0.28, 0.955]} material={drumHead}>
            <circleGeometry args={[0.27, 24]} />
          </mesh>
          {/* Snare, toms, floor tom */}
          <mesh position={[0.22, 0.62, 0.42]} material={drumShell}>
            <cylinderGeometry args={[0.17, 0.17, 0.13, 20]} />
          </mesh>
          {(
            [
              [0.15, 0.78, 0.68, 0.12],
              [-0.15, 0.78, 0.68, 0.13],
              [-0.42, 0.45, 0.38, 0.19]
            ] as const
          ).map(([x, y, z, r]) => (
            <mesh key={`${x}:${z}`} position={[x, y, z]} rotation-x={0.25} material={drumShell}>
              <cylinderGeometry args={[r, r, r * 1.3, 20]} />
            </mesh>
          ))}
          {/* Hi-hat, crash, ride */}
          {(
            [
              [0.48, 0.92, 0.42, 0.18],
              [0.45, 1.35, 0.78, 0.24],
              [-0.55, 1.2, 0.72, 0.27]
            ] as const
          ).map(([x, y, z, r]) => (
            <group key={`${x}:${z}`} position={[x, 0, z]}>
              <mesh position={[0, y / 2, 0]} material={chrome}>
                <cylinderGeometry args={[0.01, 0.01, y, 5]} />
              </mesh>
              <mesh position={[0, y, 0]} rotation-x={-0.15} material={cymbal}>
                <cylinderGeometry args={[r, r, 0.008, 24]} />
              </mesh>
            </group>
          ))}
        </group>
      )
    default:
      return null
  }
}

/** Instruments strapped to the musician (they move with the body; stands stay on the floor). */
function carried(instrument: Instrument): boolean {
  return instrument === 'guitare' || instrument === 'basse'
}

interface Props {
  member: Member
  selected: boolean
  onSelect(id: string, additive: boolean): void
  /** Left button pressed on the figure (editable view: the item can be dragged). */
  onPress?(id: string, e: ThreeEvent<PointerEvent>): void
  /** Song position → section energy, shared by the scene's animated figures. */
  dance: DanceContextTracker
}

/**
 * Stylised musician (facing +z when rotationY = 0, radians) with a simple instrument. The body
 * bounces, sways and nods to the beat at the playhead (see `musicianPose`).
 */
function MemberFigureImpl({
  member,
  selected,
  onSelect,
  onPress,
  dance
}: Props): React.JSX.Element {
  const seed = hashString(member.id)
  const clothes = clothesMaterials[seed % clothesMaterials.length]
  const seated = member.instrument === 'batterie'
  const hip = seated ? 0.36 : 0.92
  const shoulderY = seated ? 1.0 : 1.42
  const hands = handTargets(member.instrument, seated)
  const ring = selectionRing(member.instrument)

  const liftScale = LIFT_SCALE[member.instrument] ?? 1
  const body = useRef<THREE.Group>(null)
  const upper = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const scratch = useRef<{ input: MusicianPoseInput; pose: Pose }>({
    input: { beat: 0, energy: 'moyenne', free: false, instrument: 'autre', seed: 0 },
    pose: { lift: 0, sway: 0, armsUp: 0, headBob: 0 }
  })

  useFrame(() => {
    const beat = uiStore.getState().playheadBeat
    const ctx = dance.at(projectStore.getState().project.song, beat)
    const { input, pose } = scratch.current
    input.beat = beat
    input.energy = ctx.energy
    input.free = ctx.free
    input.instrument = member.instrument
    input.seed = seed
    input.sec = ctx.sec
    musicianPose(input, pose)
    if (body.current) body.current.position.y = pose.lift * liftScale
    // The upper body leans about the hips, so the feet stay planted.
    if (upper.current) upper.current.rotation.z = pose.sway
    if (head.current) head.current.rotation.x = pose.headBob * HEAD_NOD
  })

  const handleClick = (e: ThreeEvent<MouseEvent>): void => {
    e.stopPropagation()
    onSelect(member.id, e.shiftKey)
  }
  const handlePress = (e: ThreeEvent<PointerEvent>): void => {
    if (e.button !== 0) return
    // The ring handle's knob, drawn on top, wins even when the figure is in front of it.
    if (e.intersections.some((i) => isRotationKnob(i.object.name))) return
    e.stopPropagation()
    onPress?.(member.id, e)
  }

  return (
    <group
      name={stageObjectName('member', member.id)}
      position={[member.position.x, member.position.y, member.position.z]}
      rotation-y={member.rotationY}
      onClick={handleClick}
      onPointerDown={onPress ? handlePress : undefined}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = onPress ? 'grab' : 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
      }}
    >
      <group ref={body}>
        {/* Legs */}
        {[-1, 1].map((s) =>
          seated ? (
            <group key={s}>
              <Limb
                from={[s * 0.1, hip, -0.02]}
                to={[s * 0.13, hip + 0.04, 0.38]}
                radius={0.075}
                material={trousers}
                castShadow
              />
              <Limb
                from={[s * 0.13, hip + 0.04, 0.38]}
                to={[s * 0.14, 0.06, 0.42]}
                radius={0.065}
                material={trousers}
                castShadow
              />
            </group>
          ) : (
            <Limb
              key={s}
              from={[s * 0.1, hip, 0]}
              to={[s * 0.12, 0.08, 0.01]}
              radius={0.075}
              material={trousers}
              castShadow
            />
          )
        )}
        {[-1, 1].map((s) => (
          <mesh
            key={`shoe${s}`}
            position={[s * (seated ? 0.14 : 0.12), 0.04, seated ? 0.47 : 0.06]}
            material={shoes}
            raycast={noRaycast}
          >
            <boxGeometry args={[0.1, 0.08, 0.24]} />
          </mesh>
        ))}

        {/* Upper body, leaning about the hips */}
        <group ref={upper} position={[0, hip, 0]}>
          <group position={[0, -hip, 0]}>
            {/* Torso */}
            <mesh
              position={[0, (hip + shoulderY) / 2 + 0.02, 0]}
              scale={[1, 1, 0.68]}
              material={clothes}
              castShadow
            >
              <capsuleGeometry args={[0.18, shoulderY - hip - 0.22, 3, 8]} />
              {selected && <Outlines thickness={0.02} color={SELECTION_COLOR} />}
            </mesh>

            {/* Arms */}
            <Limb
              from={[0.22, shoulderY - 0.04, 0]}
              to={hands.left}
              radius={0.055}
              material={clothes}
              castShadow
            />
            <Limb
              from={[-0.22, shoulderY - 0.04, 0]}
              to={hands.right}
              radius={0.055}
              material={clothes}
              castShadow
            />
            {[hands.left, hands.right].map((p, i) => (
              <mesh key={`hand${i}`} position={p} material={skin}>
                <icosahedronGeometry args={[0.045, 0]} />
              </mesh>
            ))}

            {/* Head, nodding around the neck */}
            <group ref={head} position={[0, shoulderY + 0.02, 0]}>
              <mesh position={[0, 0.04, 0]} material={skin}>
                <cylinderGeometry args={[0.05, 0.06, 0.1, 8]} />
              </mesh>
              <mesh position={[0, 0.2, 0.01]} material={skin} castShadow>
                <icosahedronGeometry args={[0.115, 1]} />
                {selected && <Outlines thickness={0.02} color={SELECTION_COLOR} />}
              </mesh>
            </group>

            {carried(member.instrument) && <InstrumentModel instrument={member.instrument} />}
          </group>
        </group>
      </group>
      {!carried(member.instrument) && <InstrumentModel instrument={member.instrument} />}

      {selected && (
        <mesh
          rotation-x={-Math.PI / 2}
          position={[0, 0.006, ring.forward]}
          material={ringMaterial}
          raycast={noRaycast}
        >
          <ringGeometry args={[ring.inner, ring.outer, 48]} />
        </mesh>
      )}
    </group>
  )
}

/** Re-renders only when something it draws changes (not after unrelated project edits). */
export const MemberFigure = memo(
  MemberFigureImpl,
  (a, b) =>
    sameMemberLook(a.member, b.member) &&
    a.selected === b.selected &&
    a.onSelect === b.onSelect &&
    a.onPress === b.onPress &&
    a.dance === b.dance
)
