import { memo, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Outlines } from '@react-three/drei'
import type { Finish, Instrument, Member } from '@core/model/types'
import {
  createRestingDance,
  hashString,
  musicianPose,
  type DanceContextTracker,
  type MusicianPoseInput,
  type Pose
} from '@core/anim/dance'
import {
  newPlayingPose,
  playingPose,
  relaxHands,
  walkingHands,
  type PlayingInput,
  type PlayingPose,
  type V3
} from '@core/anim/playing'
import { solveElbow } from '@core/anim/arm'
import { projectStore } from '../store/projectStore'
import { walkAt } from '@core/setlist/walk'
import { moveAt, staysPut } from '@core/stage/moves'
import { interludeNow, stageInterlude, stageLight } from '../setlist/stageInterlude'
import { uiStore } from '../store/uiStore'
import { isAdditive } from '../ui/platform'
import { SELECTION_COLOR } from './FixtureModel'
import { sameMemberLook } from './sceneEquality'
import { isRotationKnob, memberBodyName, stageObjectName } from './stageDrag'
import { selectionRing } from './memberRing'
import { Beard, FemaleShape, Hair } from './figure/FigureLook'
import { lookMaterials } from './figure/materialCache'
import { StringInstrument, StringInstrumentOnStand, type StringShape } from './figure/Guitars'
import { guitarOnStandMatrix } from './figure/guitarStand'
import { Limb } from './figure/Limb'
import { aimLimb } from './figure/limbAim'
import { Arm } from './figure/Arm'
import { FOREARM, poseArm, UPPER_ARM, useArmRefs } from './figure/armPose'
import { DrumKit } from './figure/DrumKit'
import { PEDAL, posePedal } from './figure/drumKitLayout'
import { STICK_GRIP, STICK_LENGTH, stickDirection } from './figure/drumSticks'
import { MicBody, MicStand, Microphone } from './figure/Microphone'
import { micOnStand, micStandQuaternion } from './figure/micStand'
import { blackPlastic, keysWhite, shoes, stickWood } from './figure/hardware'
import {
  bodyShapeProps,
  hipHeight,
  HEAD_CENTER_Y,
  HEAD_RADIUS,
  micPlacement,
  mouthPosition
} from './figure/memberProps'
import { secondInstrumentPlacement, shoulderHeight } from '@core/stage/memberSpots'
import { bandLean, type BandLean } from '@core/anim/headbang'
import { leaned, setLean, type Lean } from './figure/lean'

/** Smaller bounce where the hands must stay near a fixed stand (keyboard, mic). */
const LIFT_SCALE: Partial<Record<Instrument, number>> = { clavier: 0.3, chant: 0.6 }
/** Bounce of a member who also sings, at most (the mouth stays near the mic). */
const SINGER_LIFT = 0.6
/** Shoulder joints, below the top of the torso. */
const SHOULDER_DROP = 0.04
/** Elbow pole, from the shoulder: outward (× the arm's side), down and a little back. */
const ELBOW_HINT: V3 = [0.35, -0.45, -0.15]
/** Strapped guitar / bass, upper-body frame: position and roll (neck up toward the left hand). */
const STRAP: V3 = [-0.04, 1.08, 0.19]
const STRAP_ROLL = 0.45
/** Microphone in hand: the grille this far beyond the hand, toward the mouth. */
const MIC_GRIP = 0.085
/** Keyboard centre in front of its player. */
const KEYBOARD_Z = 0.45

const ringMaterial = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, toneMapped: false })
const UP = new THREE.Vector3(0, 1, 0)
const X_AXIS = new THREE.Vector3(1, 0, 0)
const Z_AXIS = new THREE.Vector3(0, 0, 1)

const noRaycast = (): void => {}
/** What the band does between two songs (`musicianPose` input). */
const resting = createRestingDance()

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

/** Guitar or bass that the figure moves every frame (strapped, on its stand, or between). */
function MovingGuitar({
  model,
  groupRef
}: {
  model: { shape: StringShape; finish: Finish }
  groupRef: React.RefObject<THREE.Group | null>
}): React.JSX.Element {
  return (
    <group ref={groupRef}>
      <StringInstrument shape={model.shape} finish={model.finish} />
    </group>
  )
}

/** Instruments strapped to the musician (they move with the body; stands stay on the floor). */
function carried(instrument: Instrument): boolean {
  return instrument === 'guitare' || instrument === 'basse'
}

/** The member with a `second.sections` list (older data may lack it). */
function withSectionList(m: Member): Member {
  if (!m.second || Array.isArray(m.second.sections)) return m
  return { ...m, second: { ...m.second, sections: [] } }
}

/**
 * Hand in the body group's frame. A hand on a stand instrument (`fixed`: drums, keyboard, mic on
 * its stand) stays where the pose engine puts it while the body bounces; a hand on a strapped
 * instrument (or free) moves with the leaning upper body.
 */
function placeHand(
  out: V3,
  target: V3,
  fixed: boolean,
  liftY: number,
  lean: Lean
): void {
  if (fixed) {
    out[0] = target[0]
    out[1] = target[1] - liftY
    out[2] = target[2]
  } else {
    leaned(out, target[0], target[1], target[2], lean)
  }
}

/** Per-figure scratch for the frame loop, made once (nothing is allocated per frame). */
interface Scratch {
  input: MusicianPoseInput
  dance: Pose
  rest: Pose
  bandLean: BandLean
  lean: Lean
  playIn: PlayingInput | null
  /** The member, where they are in this part of the song. */
  there: Pick<Member, 'position' | 'rotationY'>
  play: PlayingPose
  shoulderL: V3
  shoulderR: V3
  handL: V3
  handR: V3
  elbowL: V3
  elbowR: V3
  hint: V3
  dir: V3
  ankle: V3
  mouth: V3
  vec: THREE.Vector3
  strapPos: THREE.Vector3
  strapQuat: THREE.Quaternion
  bendQuat: THREE.Quaternion
  quat: THREE.Quaternion
  /** Turn of a walking body, in the member's frame. */
  turn: THREE.Quaternion
}

function newScratch(): Scratch {
  return {
    input: { beat: 0, energy: 'moyenne', free: false, instrument: 'autre', seed: 0 },
    dance: { lift: 0, sway: 0, armsUp: 0, headBob: 0 },
    rest: { lift: 0, sway: 0, armsUp: 0, headBob: 0 },
    bandLean: { pitch: 0, bend: 0, lift: 1 },
    lean: { hip: 0, cs: 1, ss: 0, cb: 1, sb: 0 },
    playIn: null,
    there: { position: { x: 0, y: 0, z: 0 }, rotationY: 0 },
    play: newPlayingPose(),
    shoulderL: [0, 0, 0],
    shoulderR: [0, 0, 0],
    handL: [0, 0, 0],
    handR: [0, 0, 0],
    elbowL: [0, 0, 0],
    elbowR: [0, 0, 0],
    hint: [0, 0, 0],
    dir: [0, 0, 0],
    ankle: [0, 0, 0],
    mouth: [0, 0, 0],
    vec: new THREE.Vector3(),
    strapPos: new THREE.Vector3(),
    strapQuat: new THREE.Quaternion(),
    bendQuat: new THREE.Quaternion(),
    quat: new THREE.Quaternion(),
    turn: new THREE.Quaternion()
  }
}

/** Ankle of the drummer's right foot on the pedal at `pitch` (toe up, radians), into `out`. */
function pedalAnkle(out: V3, pitch: number): V3 {
  const ay = PEDAL.ankle[1]
  const az = PEDAL.ankle[2]
  const c = Math.cos(-pitch)
  const s = Math.sin(-pitch)
  out[0] = PEDAL.heel[0]
  out[1] = PEDAL.heel[1] + ay * c - az * s
  out[2] = PEDAL.heel[2] + ay * s + az * c
  return out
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
 * instrument, a microphone when it also sings, and its second instrument beside it. Every frame
 * the body bounces, sways and nods to the beat (`musicianPose`), headbangs (`bandLean`) and plays (`playingPose`): the
 * arms (shoulder → elbow → hand) follow the hands, the drummer's sticks and kick pedal strike,
 * the singer takes the mic and roams, and a member walks to its second instrument in the
 * sections where it plays it. The roam / second-instrument offset moves the inner body group
 * only: the member's group, its selection ring, rotation handle and drag preview stay at the
 * member's base position.
 */
function MemberFigureImpl({
  member: shown,
  selected,
  onSelect,
  onPress,
  dance
}: Props): React.JSX.Element {
  const member = useMemo(() => withSectionList(shown), [shown])
  const seed = hashString(member.id)
  const { look, second } = member
  const materials = lookMaterials(look)
  const shape = bodyShapeProps(look.body)
  // A drummer stands up to play its second instrument (see the frame loop).
  const [standing, setStanding] = useState(false)
  const drummer = member.instrument === 'batterie'
  const seated = drummer && !standing
  const hip = hipHeight(seated)
  const shoulderY = shoulderHeight(seated)
  const ring = selectionRing(member.instrument)
  const mic =
    member.sings && member.instrument !== 'chant'
      ? micPlacement(member.instrument, drummer, second?.side)
      : null
  const armRadius = look.body === 'femme' ? 0.048 : 0.055
  // Frame-loop scratch, made on the first frame (nothing is allocated per frame afterwards).
  const scratch = useRef<Scratch | null>(null)
  // Objects the frame loop moves.
  const bodyRef = useRef<THREE.Group>(null)
  const upperRef = useRef<THREE.Group>(null)
  const headRef = useRef<THREE.Group>(null)
  const armL = useArmRefs()
  const armR = useArmRefs()
  const stickL = useRef<THREE.Group>(null)
  const stickR = useRef<THREE.Group>(null)
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const shinR = useRef<THREE.Mesh>(null)
  const footR = useRef<THREE.Group>(null)
  const pedalBoard = useRef<THREE.Group>(null)
  const pedalBeater = useRef<THREE.Group>(null)
  const micRef = useRef<THREE.Group>(null)
  const mainGuitar = useRef<THREE.Group>(null)
  const secondGuitar = useRef<THREE.Group>(null)
  const pedal = useMemo(() => ({ board: pedalBoard, beater: pedalBeater }), [])

  // Static layout of this member (recomputed only when it re-renders).
  const singerMic = useMemo(() => {
    if (member.instrument !== 'chant') return null
    const base: V3 = [0, 0, 0.38]
    const mouth = mouthPosition(false)
    const points = micOnStand('stand', base, mouth)
    return { base, mouth, points, quaternion: micStandQuaternion(points) }
  }, [member.instrument])
  const secondSide = second?.side ?? null
  const secondSpot = secondSide ? secondInstrumentPlacement(secondSide, member.instrument) : null
  const secondString = second !== null && second.instrument !== 'clavier'
  // Guitar resting on the second instrument's stand, member frame.
  const stand = useMemo(() => {
    if (!secondSide || !secondString) return null
    const p = secondInstrumentPlacement(secondSide, member.instrument)
    const m = new THREE.Matrix4()
      .makeTranslation(p.x, 0, p.z)
      .multiply(new THREE.Matrix4().makeRotationY(p.rotationY))
      .multiply(guitarOnStandMatrix(-2 * p.rotationY, new THREE.Matrix4()))
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    m.decompose(position, quaternion, new THREE.Vector3())
    return { position, quaternion }
  }, [secondSide, secondString, member.instrument])
  // Drummer's right shin, knee → ankle on the pedal (its length at rest).
  const knee: V3 = [-0.13, hip + 0.04, 0.38]
  const restAnkle = pedalAnkle([0, 0, 0], PEDAL.up)
  const shinLength = Math.hypot(
    restAnkle[0] - knee[0],
    restAnkle[1] - knee[1],
    restAnkle[2] - knee[2]
  )

  useFrame(() => {
    const f = (scratch.current ??= newScratch())
    const song = projectStore.getState().project.song
    const beat = uiStore.getState().playheadBeat
    const ctx = dance.at(song, beat)
    // Playing pose (hands, pedal, mic, offset, instrument played now).
    const stage = projectStore.getState().project.stage
    if (f.playIn === null) f.playIn = { member, ctx, stage, seed }
    f.playIn.member = member
    f.playIn.ctx = ctx
    f.playIn.stage = stage
    f.playIn.seed = seed
    // Elsewhere on the stage in this part of the song, or on the way: they play from there.
    const move = moveAt(projectStore.getState().project, member.id, beat)
    f.playIn.away = move?.away
    if (move) {
      f.playIn.member = Object.assign(f.there, member, { position: move, rotationY: move.yaw })
    }
    const { idle } = stageLight()
    const play = relaxHands(playingPose(f.playIn, f.play), idle)
    const played = play.instrument
    const way = stageInterlude()?.walks.get(member.id)
    const walk = way && interludeNow() < way.until ? walkAt(way, interludeNow()) : null
    const upright = play.atSecond >= 0.5 || walk !== null || move !== null
    if (drummer && upright !== standing) setStanding(upright)
    // Turn of the body in the member's frame, and swing of its legs.
    let yaw = 0
    let leg = 0
    const gone = walk ?? move
    if (gone) {
      // The small moves around that place, in the room.
      let dx = gone.x - member.position.x
      let dz = gone.z - member.position.z
      if (!walk) {
        dx += play.offset.x * Math.cos(gone.yaw) + play.offset.z * Math.sin(gone.yaw)
        dz += play.offset.z * Math.cos(gone.yaw) - play.offset.x * Math.sin(gone.yaw)
      }
      const c = Math.cos(member.rotationY)
      const s = Math.sin(member.rotationY)
      play.offset.x = dx * c - dz * s
      play.offset.z = dx * s + dz * c
      yaw = gone.yaw - member.rotationY
      leg = gone.leg
      if (way && walk) play.micInHand = way.mic
      // Away from drums or a keyboard, the hands have nothing to play.
      walkingHands(play, move && staysPut(played) ? 1 : gone.moving, leg)
    }
    const hidden = walk
      ? way?.enters === true && interludeNow() <= way.from
      : way?.leaves === true || move?.hidden === true

    // Dance on top (unchanged poses), for the instrument played now.
    const { input, dance: pose } = f
    input.beat = beat
    input.energy = ctx.energy
    input.free = ctx.free
    input.instrument = played
    input.seed = seed
    input.sec = ctx.sec
    musicianPose(input, pose)
    if (move) pose.lift *= 1 - move.moving
    // Headbang, on top of the usual nod.
    const band = bandLean(ctx, played, mic !== null, pose.headBob, f.bandLean)
    if (idle > 0) {
      const calm = resting(interludeNow())
      input.free = calm.free
      input.sec = calm.sec
      musicianPose(input, f.rest)
      pose.lift *= 1 - idle
      pose.sway += (f.rest.sway - pose.sway) * idle
      band.pitch *= 1 - idle
      band.bend *= 1 - idle
    }
    const { pitch, bend, lift } = band
    // The hips come down as the legs part, so that the feet stay on the floor.
    const liftY =
      pose.lift * lift * Math.min(LIFT_SCALE[played] ?? 1, mic ? SINGER_LIFT : 1) +
      (gone ? gone.y - member.position.y - hip * (1 - Math.cos(leg)) : 0)
    const body = bodyRef.current
    const upper = upperRef.current
    const head = headRef.current
    if (body) {
      body.visible = !hidden
      body.position.set(play.offset.x, liftY, play.offset.z)
      body.rotation.y = yaw
    }
    if (legL.current) legL.current.rotation.x = -leg
    if (legR.current) legR.current.rotation.x = leg
    // The upper body leans about the hips, so the feet stay planted.
    if (upper) upper.rotation.set(bend, 0, pose.sway)
    if (head) head.rotation.x = pitch

    // Arms, in the body group's frame.
    const lean = setLean(f.lean, hip, pose.sway, bend)
    const onStand = !gone && (played === 'batterie' || played === 'clavier')
    f.turn.setFromAxisAngle(UP, yaw)
    leaned(f.shoulderL, shape.shoulderHalf, shoulderY - SHOULDER_DROP, 0, lean)
    leaned(f.shoulderR, -shape.shoulderHalf, shoulderY - SHOULDER_DROP, 0, lean)
    placeHand(
      f.handL,
      play.left,
      onStand || (!walk && played === 'chant' && !play.micInHand),
      liftY,
      lean
    )
    placeHand(f.handR, play.right, onStand, liftY, lean)
    for (let side = 1; side >= -1; side -= 2) {
      const shoulder = side > 0 ? f.shoulderL : f.shoulderR
      const hand = side > 0 ? f.handL : f.handR
      const elbow = side > 0 ? f.elbowL : f.elbowR
      f.hint[0] = shoulder[0] + side * ELBOW_HINT[0]
      f.hint[1] = shoulder[1] + ELBOW_HINT[1]
      f.hint[2] = shoulder[2] + ELBOW_HINT[2]
      solveElbow(shoulder, hand, UPPER_ARM, FOREARM, f.hint, elbow)
      poseArm(side > 0 ? armL : armR, shoulder, elbow, hand)
    }

    // Drummer: sticks from the grips toward the kit, right foot on the kick pedal.
    if (drummer) {
      const drumming = seated && played === 'batterie'
      for (let side = 1; side >= -1; side -= 2) {
        const stick = side > 0 ? stickL.current : stickR.current
        if (!stick) continue
        stick.visible = drumming
        if (!drumming) continue
        const hand = side > 0 ? f.handL : f.handR
        stickDirection(side > 0 ? 'left' : 'right', side > 0 ? play.left : play.right, f.dir)
        stick.position.set(hand[0], hand[1], hand[2])
        stick.quaternion.setFromUnitVectors(UP, f.vec.set(f.dir[0], f.dir[1], f.dir[2]))
      }
      const down = drumming ? play.footDown : 0
      posePedal(pedal, down)
      if (seated) {
        const pitch = PEDAL.up + (PEDAL.down - PEDAL.up) * down
        if (footR.current) footR.current.rotation.x = -pitch
        if (shinR.current) aimLimb(shinR.current, knee, pedalAnkle(f.ankle, pitch), shinLength)
      }
    }

    // Singer: the mic on its stand, or in the left hand, its grille toward the mouth.
    const micBody = micRef.current
    if (micBody && singerMic) {
      micBody.visible = !hidden
      if (play.micInHand) {
        const m = singerMic.mouth
        leaned(f.mouth, m[0], m[1], m[2], lean)
        const h = f.handL
        f.vec.set(f.mouth[0] - h[0], f.mouth[1] - h[1], f.mouth[2] - h[2]).normalize()
        micBody.quaternion.setFromUnitVectors(UP, f.vec).premultiply(f.turn)
        // Hand (body frame) → member frame.
        micBody.position
          .set(h[0], h[1], h[2])
          .addScaledVector(f.vec, MIC_GRIP)
          .applyQuaternion(f.turn)
          .add(f.vec.set(play.offset.x, liftY, play.offset.z))
      } else {
        const p = singerMic.points.head
        micBody.position.set(p[0], p[1], p[2])
        micBody.quaternion.copy(singerMic.quaternion)
      }
    }

    // Guitars: strapped, or on the second instrument's stand, or carried between the two.
    const g1 = mainGuitar.current
    const g2 = secondGuitar.current
    if (g1) g1.visible = !hidden
    if (g2) g2.visible = !hidden
    if (g1 || g2) {
      leaned(f.dir, STRAP[0], STRAP[1], STRAP[2], lean)
      f.strapPos.set(f.dir[0], f.dir[1], f.dir[2]).applyQuaternion(f.turn)
      f.strapPos.x += play.offset.x
      f.strapPos.y += liftY
      f.strapPos.z += play.offset.z
      f.strapQuat
        .setFromAxisAngle(Z_AXIS, STRAP_ROLL + pose.sway)
        .premultiply(f.bendQuat.setFromAxisAngle(X_AXIS, bend))
        .premultiply(f.turn)
      const k = play.atSecond
      // A strapped main instrument goes onto the stand when a second guitar / bass is taken.
      if (g1) {
        if (stand && k > 0) {
          g1.position.lerpVectors(f.strapPos, stand.position, k)
          g1.quaternion.slerpQuaternions(f.strapQuat, stand.quaternion, k)
        } else {
          g1.position.copy(f.strapPos)
          g1.quaternion.copy(f.strapQuat)
        }
      }
      if (g2 && stand) {
        g2.position.lerpVectors(stand.position, f.strapPos, k)
        g2.quaternion.slerpQuaternions(stand.quaternion, f.strapQuat, k)
      }
    }
  })

  const handleClick = (e: ThreeEvent<MouseEvent>): void => {
    e.stopPropagation()
    onSelect(member.id, isAdditive(e))
  }
  const handlePress = (e: ThreeEvent<PointerEvent>): void => {
    if (e.button !== 0) return
    // The ring handle's knob, drawn on top, wins even when the figure is in front of it.
    if (e.intersections.some((i) => isRotationKnob(i.object.name))) return
    e.stopPropagation()
    onPress?.(member.id, e)
  }

  const guitarModel = (i: Instrument): { shape: StringShape; finish: Finish } =>
    i === 'basse' ? look.bass : look.guitar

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
      <group name={memberBodyName(member.id)} ref={bodyRef}>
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
              {s > 0 && (
                <Limb
                  from={[s * 0.13, hip + 0.04, 0.38]}
                  to={[s * 0.14, 0.06, 0.42]}
                  radius={0.065}
                  material={materials.bottom}
                  castShadow
                />
              )}
            </group>
          ) : (
            // Turned about the hip while walking.
            <group key={s} ref={s > 0 ? legL : legR} position={[0, hip, 0]}>
              <Limb
                from={[s * shape.legHalf, 0, 0]}
                to={[s * 0.12, 0.08 - hip, 0.01]}
                radius={0.075}
                material={materials.bottom}
                castShadow
              />
              <mesh position={[s * 0.12, 0.04 - hip, 0.06]} material={shoes} raycast={noRaycast}>
                <boxGeometry args={[0.1, 0.08, 0.24]} />
              </mesh>
            </group>
          )
        )}
        {seated && (
          <>
            {/* Right shin and foot on the kick pedal (re-aimed every frame) */}
            <mesh ref={shinR} material={materials.bottom} castShadow>
              <capsuleGeometry args={[0.065, shinLength - 0.13, 3, 8]} />
            </mesh>
            <group
              ref={footR}
              position={[PEDAL.heel[0], PEDAL.heel[1], PEDAL.heel[2]]}
              rotation-x={-PEDAL.up}
            >
              <mesh position={[0, 0.04, 0.1]} material={shoes} raycast={noRaycast}>
                <boxGeometry args={[0.1, 0.08, 0.24]} />
              </mesh>
            </group>
            <mesh position={[0.14, 0.04, 0.47]} material={shoes} raycast={noRaycast}>
              <boxGeometry args={[0.1, 0.08, 0.24]} />
            </mesh>
          </>
        )}

        {/* Upper body, leaning about the hips */}
        <group ref={upperRef} position={[0, hip, 0]}>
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

            {/* Head, nodding around the neck */}
            <group ref={headRef} position={[0, shoulderY + 0.02, 0]}>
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
          </group>
        </group>

        {/* Arms, shoulder → elbow → hand (re-aimed every frame) */}
        <Arm
          upperRef={armL.upper}
          foreRef={armL.fore}
          handRef={armL.hand}
          radius={armRadius}
          sleeve={materials.top}
          skin={materials.skin}
        />
        <Arm
          upperRef={armR.upper}
          foreRef={armR.fore}
          handRef={armR.hand}
          radius={armRadius}
          sleeve={materials.top}
          skin={materials.skin}
        />

        {/* Drum sticks: grip at the hand, tip toward the kit */}
        {drummer &&
          [1, -1].map((side) => (
            <group key={side} ref={side > 0 ? stickL : stickR}>
              <mesh
                position={[0, STICK_LENGTH / 2 - STICK_GRIP, 0]}
                material={stickWood}
                raycast={noRaycast}
              >
                <cylinderGeometry args={[0.006, 0.009, STICK_LENGTH, 6]} />
              </mesh>
            </group>
          ))}
      </group>

      {/* Instruments on the floor (they stay while the body moves) */}
      {member.instrument === 'clavier' && (
        <group position={[0, 0, KEYBOARD_Z]}>
          <KeyboardModel />
        </group>
      )}
      {drummer && <DrumKit boardRef={pedalBoard} beaterRef={pedalBeater} />}
      {singerMic && (
        <>
          <MicStand kind="stand" base={singerMic.base} points={singerMic.points} />
          <group ref={micRef}>
            <MicBody />
          </group>
        </>
      )}
      {mic && <Microphone kind={mic.kind} base={mic.base} mouth={mic.mouth} />}

      {/* Strapped guitar / bass, and the second instrument (moved every frame) */}
      {carried(member.instrument) && (
        <MovingGuitar model={guitarModel(member.instrument)} groupRef={mainGuitar} />
      )}
      {second && secondSpot && (
        <group position={[secondSpot.x, 0, secondSpot.z]} rotation-y={secondSpot.rotationY}>
          {second.instrument === 'clavier' ? (
            <KeyboardModel />
          ) : (
            // The stand group's -z faces the musician; the guitar's face (+z) shows to the
            // audience, turned the same ~25° toward the musician.
            <StringInstrumentOnStand
              shape={guitarModel(second.instrument).shape}
              finish={guitarModel(second.instrument).finish}
              faceYaw={-2 * secondSpot.rotationY}
              withInstrument={false}
            />
          )}
        </group>
      )}
      {secondString && (
        <MovingGuitar model={guitarModel(second.instrument)} groupRef={secondGuitar} />
      )}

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
