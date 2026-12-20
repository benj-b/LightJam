import { memo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Outlines } from '@react-three/drei'
import type { Instrument, Member, MemberLook } from '@core/model/types'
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
import { Beard, FemaleShape, Hair } from './figure/FigureLook'
import { lookMaterials } from './figure/materialCache'
import { StringInstrument, StringInstrumentOnStand } from './figure/Guitars'
import { Limb, Rod } from './figure/Limb'
import {
  bodyShapeProps,
  hipHeight,
  HEAD_CENTER_Y,
  HEAD_RADIUS,
  micPlacement,
  mouthPosition
} from './figure/memberProps'
import {
  handTargets,
  secondInstrumentPlacement,
  shoulderHeight,
  type Vec
} from '@core/stage/memberSpots'

/** Head nod at headBob = 1, radians. */
const HEAD_NOD = 0.28
/** Smaller bounce where the hands must stay near a fixed stand (keyboard, mic). */
const LIFT_SCALE: Partial<Record<Instrument, number>> = { clavier: 0.3, chant: 0.6 }
/** Bounce of a member who also sings, at most (the mouth stays near the mic). */
const SINGER_LIFT = 0.6

// Shared hardware materials (look colours come from the material cache).
const shoes = new THREE.MeshStandardMaterial({ color: '#0e0e10', roughness: 0.6 })
const chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd2', metalness: 0.9, roughness: 0.25 })
const blackPlastic = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5 })
const grille = new THREE.MeshStandardMaterial({ color: '#4a4c52', metalness: 0.6, roughness: 0.5 })
const cymbal = new THREE.MeshStandardMaterial({ color: '#c9a227', metalness: 0.9, roughness: 0.3 })
const drumShell = new THREE.MeshStandardMaterial({
  color: '#7a1020',
  metalness: 0.3,
  roughness: 0.3
})
const drumHead = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.6 })
const keysWhite = new THREE.MeshStandardMaterial({ color: '#efefea', roughness: 0.4 })
const ringMaterial = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, toneMapped: false })

const noRaycast = (): void => {}

/** Keyboard on its X stand, centred on the origin; the player stands on its -z side. */
function KeyboardModel(): React.JSX.Element {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.35, 0.45, 0]} rotation-x={s * 0.5} material={blackPlastic}>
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
}

/** Microphone on a straight stand or a boom, its grille just in front of the mouth. */
function Microphone({
  kind,
  base,
  mouth
}: {
  kind: 'stand' | 'boom'
  base: Vec
  mouth: Vec
}): React.JSX.Element {
  const head = new THREE.Vector3(mouth[0], mouth[1] - 0.01, mouth[2] + 0.075)
  const top = new THREE.Vector3(
    base[0],
    kind === 'boom' ? mouth[1] + 0.22 : mouth[1] - 0.14,
    base[2]
  )
  const toTop = top.clone().sub(head).normalize()
  const tail = head.clone().addScaledVector(toTop, 0.13)
  const v = (p: THREE.Vector3): Vec => [p.x, p.y, p.z]
  const counterweight = top.clone().addScaledVector(toTop, 0.16)
  return (
    <group>
      <mesh position={[base[0], 0.012, base[2]]} material={blackPlastic}>
        <cylinderGeometry args={[0.14, 0.15, 0.024, 16]} />
      </mesh>
      <Rod from={[base[0], 0, base[2]]} to={v(top)} radius={0.011} material={chrome} />
      {kind === 'boom' ? (
        <>
          <Rod from={v(counterweight)} to={v(tail)} radius={0.009} material={chrome} />
          <mesh position={v(counterweight)} material={blackPlastic}>
            <cylinderGeometry args={[0.03, 0.03, 0.07, 8]} />
          </mesh>
        </>
      ) : (
        <Rod from={v(top)} to={v(tail)} radius={0.008} material={chrome} />
      )}
      <Limb from={v(head)} to={v(tail)} radius={0.02} material={blackPlastic} />
      <mesh position={v(head)} material={grille}>
        <icosahedronGeometry args={[0.027, 1]} />
      </mesh>
    </group>
  )
}

/** Main instrument; guitar and bass use the member's model and finish. */
function InstrumentModel({
  instrument,
  look
}: {
  instrument: Instrument
  look: MemberLook
}): React.JSX.Element | null {
  switch (instrument) {
    case 'chant':
      return <Microphone kind="stand" base={[0, 0, 0.38]} mouth={mouthPosition(false)} />
    case 'guitare':
    case 'basse': {
      const model = instrument === 'basse' ? look.bass : look.guitar
      return (
        <group position={[-0.04, 1.08, 0.19]} rotation-z={0.45}>
          <StringInstrument shape={model.shape} finish={model.finish} />
        </group>
      )
    }
    case 'clavier':
      return (
        <group position={[0, 0, 0.45]}>
          <KeyboardModel />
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

/**
 * Second instrument beside the musician, inside the figure's group: it moves and turns with the
 * member, and its meshes reach the figure's click / press handlers.
 */
function SecondInstrument({
  member,
  second
}: {
  member: Member
  second: NonNullable<Member['second']>
}): React.JSX.Element {
  const p = secondInstrumentPlacement(second.side, member.instrument)
  const model = second.instrument === 'basse' ? member.look.bass : member.look.guitar
  return (
    <group position={[p.x, 0, p.z]} rotation-y={p.rotationY}>
      {second.instrument === 'clavier' ? (
        <KeyboardModel />
      ) : (
        // The stand group's -z faces the musician; the guitar's face (+z) shows to the audience,
        // turned the same ~25° toward the musician.
        <StringInstrumentOnStand
          shape={model.shape}
          finish={model.finish}
          faceYaw={-2 * p.rotationY}
        />
      )}
    </group>
  )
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
 * Stylised musician (facing +z when rotationY = 0, radians) drawn with the member's look, its
 * instrument, a microphone when it also sings, and its second instrument beside it. The body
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
  const { look } = member
  const materials = lookMaterials(look)
  const shape = bodyShapeProps(look.body)
  const seated = member.instrument === 'batterie'
  const hip = hipHeight(seated)
  const shoulderY = shoulderHeight(seated)
  const hands = handTargets(member.instrument, seated)
  const ring = selectionRing(member.instrument)
  const mic =
    member.sings && member.instrument !== 'chant'
      ? micPlacement(member.instrument, seated, member.second?.side)
      : null

  const liftScale = Math.min(LIFT_SCALE[member.instrument] ?? 1, mic ? SINGER_LIFT : 1)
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
                from={[s * shape.legHalf, hip, -0.02]}
                to={[s * (shape.legHalf + 0.03), hip + 0.04, 0.38]}
                radius={0.075}
                material={materials.bottom}
                castShadow
              />
              <Limb
                from={[s * 0.13, hip + 0.04, 0.38]}
                to={[s * 0.14, 0.06, 0.42]}
                radius={0.065}
                material={materials.bottom}
                castShadow
              />
            </group>
          ) : (
            <Limb
              key={s}
              from={[s * shape.legHalf, hip, 0]}
              to={[s * 0.12, 0.08, 0.01]}
              radius={0.075}
              material={materials.bottom}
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
              material={materials.top}
              castShadow
            >
              <capsuleGeometry args={[shape.torsoRadius, shoulderY - hip - 0.22, 3, 8]} />
              {selected && <Outlines thickness={0.02} color={SELECTION_COLOR} />}
            </mesh>

            <FemaleShape shape={shape} hip={hip} shoulderY={shoulderY} materials={materials} />

            {/* Arms */}
            <Limb
              from={[shape.shoulderHalf, shoulderY - 0.04, 0]}
              to={hands.left}
              radius={look.body === 'femme' ? 0.048 : 0.055}
              material={materials.top}
              castShadow
            />
            <Limb
              from={[-shape.shoulderHalf, shoulderY - 0.04, 0]}
              to={hands.right}
              radius={look.body === 'femme' ? 0.048 : 0.055}
              material={materials.top}
              castShadow
            />
            {[hands.left, hands.right].map((p, i) => (
              <mesh key={`hand${i}`} position={p} material={materials.skin}>
                <icosahedronGeometry args={[0.045, 0]} />
              </mesh>
            ))}

            {/* Head, nodding around the neck */}
            <group ref={head} position={[0, shoulderY + 0.02, 0]}>
              <mesh position={[0, 0.04, 0]} material={materials.skin}>
                <cylinderGeometry args={[0.05, 0.06, 0.1, 8]} />
              </mesh>
              <mesh position={[0, HEAD_CENTER_Y, 0.01]} material={materials.skin} castShadow>
                <icosahedronGeometry args={[HEAD_RADIUS, 1]} />
                {selected && <Outlines thickness={0.02} color={SELECTION_COLOR} />}
              </mesh>
              <Hair style={look.hair} material={materials.hair} />
              <Beard beard={look.beard} material={materials.hair} />
            </group>

            {carried(member.instrument) && (
              <InstrumentModel instrument={member.instrument} look={look} />
            )}
          </group>
        </group>
      </group>
      {!carried(member.instrument) && (
        <InstrumentModel instrument={member.instrument} look={look} />
      )}
      {mic && <Microphone kind={mic.kind} base={mic.base} mouth={mic.mouth} />}
      {member.second && <SecondInstrument member={member} second={member.second} />}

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
