import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useFrame } from '@react-three/fiber'
import type { Quality, Song, Stage } from '@core/model/types'
import { VENUE_PRESETS } from '@core/model/defaults'
import {
  crowdCount,
  crowdLayout,
  createRestingDance,
  hashSeed,
  mulberry32,
  seededUnit,
  type DanceContextTracker
} from '@core/anim/dance'
import {
  MAX_SURFERS,
  crowdField,
  crowdMove,
  mixCrowdMove,
  newCrowdMove,
  newSurfer,
  surferAt,
  surferCount,
  type CrowdField,
  type Surfer
} from '@core/anim/crowdMoves'
import { projectStore } from '../store/projectStore'
import { interludeNow, stageLight } from '../setlist/stageInterlude'
import { uiStore } from '../store/uiStore'
import { MODEL_HEIGHT, personScale, pickClothing, pickHair, pickLegs } from './crowdLook'
import { finishGlow, glowGeometry, glowMaterial, setGlow } from './crowdGlow'

const CROWD_SEED = 0x5eed
const NO_SURFERS: readonly Surfer[] = []

// Person of MODEL_HEIGHT at scale 1, feet at the origin. The geometry is modelled facing +z;
// each instance is then turned to face the stage (−z).
/** Pivot of the upper-body sway: the legs stay planted. */
const HIP_Y = 0.9
const SHOULDER_X = 0.25
const SHOULDER_Y = 1.39
const ARM_RADIUS = 0.045
const ARM_LENGTH = 0.54
const HEAD_RADIUS = 0.11
const HEAD_Y = MODEL_HEIGHT - HEAD_RADIUS
/** Pivot of the head pitch. */
const NECK_Y = 1.55
/** Light in a raised hand, from the shoulder along the arm. */
const PHONE_REACH = 0.64
/** Middle of the body, the point a carried person is held by. */
const BODY_Y = 0.9
/** Arm angle from hanging down: at rest (a gap from the torso), and raised overhead, radians. */
const ARM_REST = 0.1
const ARM_UP = 2.8
/** Head nod at headBob = 1: drop and forward shift, metres. */
const HEAD_BOB_DROP = 0.03
const HEAD_BOB_FORWARD = 0.03

/** Tapered torso, wider at the shoulders than the hips, with a short neck (smooth lathe). */
function torsoGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [0, 0.84],
    [0.14, 0.85],
    [0.16, 0.92],
    [0.15, 1.02],
    [0.16, 1.14],
    [0.19, 1.27],
    [0.21, 1.36],
    [0.2, 1.42],
    [0.15, 1.47],
    [0.07, 1.5],
    [0.05, 1.53],
    [0.05, 1.6],
    [0, 1.62]
  ]
  const g = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    14
  )
  // Flatter front to back (normals follow the scale).
  return g.scale(1, 1, 0.62)
}

/** Two thin legs from the floor to the hips. */
function legsGeometry(): THREE.BufferGeometry {
  const leg = (x: number): THREE.BufferGeometry =>
    new THREE.CapsuleGeometry(0.07, 0.78, 4, 8).translate(x, 0.46, 0)
  const merged = mergeGeometries([leg(-0.085), leg(0.085)])
  if (!merged) throw new Error('Legs geometry merge failed')
  return merged
}

// Low-poly geometries and materials shared by every crowd (instance colours tint them; smooth
// shading so the silhouettes read round, not faceted).
const torso = torsoGeometry()
const legs = legsGeometry()
const headGeometry = new THREE.SphereGeometry(HEAD_RADIUS, 12, 10)
// Pivot at the shoulder: the arm hangs along −y.
const armGeometry = new THREE.CapsuleGeometry(ARM_RADIUS, ARM_LENGTH, 4, 8).translate(
  0,
  -(ARM_LENGTH / 2 + ARM_RADIUS) + 0.04,
  0
)
const bodyMaterial = new THREE.MeshStandardMaterial({ roughness: 0.85 })
const headMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 })

const Y_AXIS = new THREE.Vector3(0, 1, 0)
const noRaycast = (): void => {}

interface Layout {
  field: CrowdField
  scale: Float32Array
}

function buildLayout(stage: Stage, quality: Quality): Layout {
  const { audienceDepth } = VENUE_PRESETS[stage.venue]
  const positions = crowdLayout(crowdCount(stage.venue, quality), stage, audienceDepth, CROWD_SEED)
  const n = positions.length
  const x = new Float32Array(n)
  const z = new Float32Array(n)
  const yaw = new Float32Array(n)
  const scale = new Float32Array(n)
  const seed = new Uint32Array(n)
  const rand = mulberry32(CROWD_SEED + 1)
  const stageCentreZ = -stage.depth / 2
  positions.forEach((p, i) => {
    x[i] = p.x
    z[i] = p.z
    // Facing the centre of the stage (−z), with a little personal variation.
    yaw[i] = Math.atan2(-p.x, stageCentreZ - p.z) + (rand() - 0.5) * 0.5
    scale[i] = personScale(rand())
    seed[i] = hashSeed(CROWD_SEED, i)
  })
  return { field: crowdField(stage, audienceDepth, x, z, yaw, seed), scale }
}

/** Matrices of the frame loop, and the meshes they go to. */
interface Drawing {
  torso: THREE.InstancedMesh
  head: THREE.InstancedMesh
  leftArm: THREE.InstancedMesh
  rightArm: THREE.InstancedMesh
  euler: THREE.Euler
  root: THREE.Matrix4
  upper: THREE.Matrix4
  local: THREE.Matrix4
  /** After `drawUpper`: the right arm. */
  world: THREE.Matrix4
}

/** Upper body, head and arms of instance `i`, standing on `d.root`. */
function drawUpper(
  d: Drawing,
  i: number,
  sway: number,
  bend: number,
  headBob: number,
  nod: number,
  left: number,
  right: number
): void {
  const { root, upper, local, world } = d
  // The upper body leans about the hips (0, HIP_Y, 0): sway, then forward bend.
  local.makeRotationFromEuler(d.euler.set(bend, 0, sway))
  const e = local.elements
  local.setPosition(-HIP_Y * e[4], HIP_Y * (1 - e[5]), -HIP_Y * e[6])
  upper.multiplyMatrices(root, local)
  d.torso.setMatrixAt(i, upper)

  const above = HEAD_Y - NECK_Y
  local
    .makeRotationX(nod)
    .setPosition(
      0,
      NECK_Y + above * Math.cos(nod) - headBob * HEAD_BOB_DROP,
      above * Math.sin(nod) + headBob * HEAD_BOB_FORWARD
    )
  world.multiplyMatrices(upper, local)
  d.head.setMatrixAt(i, world)

  // Raised arms pump a little on the beat.
  const reach = ARM_UP - ARM_REST - 0.25 * headBob
  local.makeRotationZ(ARM_REST + left * reach).setPosition(SHOULDER_X, SHOULDER_Y, 0)
  world.multiplyMatrices(upper, local)
  d.leftArm.setMatrixAt(i, world)
  local.makeRotationZ(-(ARM_REST + right * reach)).setPosition(-SHOULDER_X, SHOULDER_Y, 0)
  world.multiplyMatrices(upper, local)
  d.rightArm.setMatrixAt(i, world)
}

interface Props {
  stage: Stage
  quality: Quality
  /** Song position → section energy, shared by the scene's animated figures. */
  dance: DanceContextTracker
}

/**
 * Audience silhouettes in front of the stage, moving to the playhead as the scene of the section
 * asks (see `crowdMove`), plus the few people carried over them and the lights they hold. Legs,
 * torso, head and both arms are instanced meshes with one matrix per person per frame. Never hit by raycasts (clicks go to fixtures and
 * members).
 */
function CrowdImpl({ stage, quality, dance }: Props): React.JSX.Element | null {
  const { venue, width, depth } = stage
  const layout = useMemo(
    () => buildLayout(stage, quality),
    // Only the venue, the stage width (room width) and depth (orientation) matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [venue, width, depth, quality]
  )

  const n = layout.field.n
  const drawn = n + MAX_SURFERS
  const glow = useMemo(() => glowGeometry(n), [n])
  useEffect(() => () => glow.dispose(), [glow])

  const legsMesh = useRef<THREE.InstancedMesh>(null)
  const torsoMesh = useRef<THREE.InstancedMesh>(null)
  const head = useRef<THREE.InstancedMesh>(null)
  const leftArm = useRef<THREE.InstancedMesh>(null)
  const rightArm = useRef<THREE.InstancedMesh>(null)

  const scratch = useRef({
    move: newCrowdMove(),
    rest: newCrowdMove(),
    resting: createRestingDance(),
    lastIdle: 0,
    surfers: Array.from({ length: MAX_SURFERS }, newSurfer),
    lights: 0,
    drawing: {
      euler: new THREE.Euler(),
      root: new THREE.Matrix4(),
      upper: new THREE.Matrix4(),
      local: new THREE.Matrix4(),
      world: new THREE.Matrix4()
    } as Drawing,
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
    // Last drawn state: a paused playhead does not re-upload the matrices.
    lastBeat: NaN,
    lastSong: undefined as Song | null | undefined,
    lastLayout: null as Layout | null
  })

  // Clothing, trousers and hair colours, once per layout.
  useLayoutEffect(() => {
    const rand = mulberry32(CROWD_SEED + 2)
    const color = new THREE.Color()
    for (let i = 0; i < drawn; i++) {
      pickClothing(rand, color)
      torsoMesh.current?.setColorAt(i, color)
      leftArm.current?.setColorAt(i, color)
      rightArm.current?.setColorAt(i, color)
      legsMesh.current?.setColorAt(i, pickLegs(rand, color))
      head.current?.setColorAt(i, pickHair(rand, color))
    }
    for (const m of [
      legsMesh.current,
      torsoMesh.current,
      head.current,
      leftArm.current,
      rightArm.current
    ]) {
      if (m?.instanceColor) m.instanceColor.needsUpdate = true
    }
  }, [layout, drawn])

  useFrame(() => {
    const beat = uiStore.getState().playheadBeat
    const song = projectStore.getState().project.song
    const sc = scratch.current
    const { idle } = stageLight()
    const same = beat === sc.lastBeat && song === sc.lastSong && layout === sc.lastLayout
    if (same && idle === 0 && sc.lastIdle === 0) return
    const lg = legsMesh.current
    const t = torsoMesh.current
    const h = head.current
    const la = leftArm.current
    const ra = rightArm.current
    if (!lg || !t || !h || !la || !ra) return
    sc.lastBeat = beat
    sc.lastSong = song
    sc.lastLayout = layout
    sc.lastIdle = idle

    const ctx = dance.at(song, beat)
    const calm = idle > 0 ? sc.resting(interludeNow()) : null
    const { move, rest, surfers, drawing } = sc
    drawing.torso = t
    drawing.head = h
    drawing.leftArm = la
    drawing.rightArm = ra
    const { root, local, world } = drawing
    const { field } = layout
    for (let k = 0; k < surferCount(field.venue); k++) {
      surferAt(field, k, ctx, surfers[k])
      // Put down where they are when the song ends.
      surfers[k].tilt *= 1 - idle
      surfers[k].y += (BODY_Y - surfers[k].y) * idle
    }

    let lights = 0
    for (let i = 0; i < n; i++) {
      crowdMove(field, i, ctx, beat, surfers, move)
      if (calm) mixCrowdMove(move, crowdMove(field, i, calm, 0, NO_SURFERS, rest), idle)
      sc.position.set(field.x[i] + move.dx, move.lift, field.z[i] + move.dz)
      sc.quaternion.setFromAxisAngle(Y_AXIS, field.yaw[i] + move.turn)
      sc.scale.setScalar(layout.scale[i])
      root.compose(sc.position, sc.quaternion, sc.scale)
      lg.setMatrixAt(i, root)
      drawUpper(drawing, i, move.sway, move.bend, move.headBob, move.nod, move.armL, move.armR)
      if (move.phone > 0) {
        // `world` is still the right arm.
        sc.position.set(0, -PHONE_REACH, 0).applyMatrix4(world)
        setGlow(glow, lights++, sc.position, move.phone, seededUnit(field.seed[i], 8) < 0.3 ? 1 : 0)
      }
    }
    // Carried people: lying on their back, head toward the stage; the unused ones are not drawn.
    for (let k = 0; k < MAX_SURFERS; k++) {
      const s = surfers[k]
      if (s.tilt > 0) {
        const kick = Math.sin(Math.PI * ctx.felt + s.seed)
        root.makeRotationX((-Math.PI / 2) * s.tilt).setPosition(s.x, s.y, s.z)
        root.multiply(local.makeTranslation(0, -BODY_Y, 0))
        lg.setMatrixAt(n + k, root)
        drawUpper(drawing, n + k, 0.08 * kick, 0, 0, 0, 0.55 + 0.15 * kick, 0.55 - 0.15 * kick)
      } else {
        root.makeScale(0, 0, 0)
        lg.setMatrixAt(n + k, root)
        t.setMatrixAt(n + k, root)
        h.setMatrixAt(n + k, root)
        la.setMatrixAt(n + k, root)
        ra.setMatrixAt(n + k, root)
      }
    }
    finishGlow(glow, lights, sc.lights > 0)
    sc.lights = lights
    lg.instanceMatrix.needsUpdate = true
    t.instanceMatrix.needsUpdate = true
    h.instanceMatrix.needsUpdate = true
    la.instanceMatrix.needsUpdate = true
    ra.instanceMatrix.needsUpdate = true
  })

  if (n === 0) return null
  // A new layout (venue, width or quality) remounts the instanced meshes with the new count.
  return (
    <group key={`${venue}:${width}:${depth}:${quality}:${n}`}>
      <instancedMesh
        ref={legsMesh}
        args={[legs, bodyMaterial, drawn]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={torsoMesh}
        args={[torso, bodyMaterial, drawn]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={head}
        args={[headGeometry, headMaterial, drawn]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={leftArm}
        args={[armGeometry, bodyMaterial, drawn]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightArm}
        args={[armGeometry, bodyMaterial, drawn]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <points geometry={glow} material={glowMaterial()} raycast={noRaycast} frustumCulled={false} />
    </group>
  )
}

/** Re-renders only when the layout inputs change (not after unrelated stage edits). */
export const Crowd = memo(
  CrowdImpl,
  (a, b) =>
    a.stage.venue === b.stage.venue &&
    a.stage.width === b.stage.width &&
    a.stage.depth === b.stage.depth &&
    a.quality === b.quality &&
    a.dance === b.dance
)
