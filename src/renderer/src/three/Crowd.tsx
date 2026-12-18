import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useFrame } from '@react-three/fiber'
import type { Quality, Song, Stage } from '@core/model/types'
import { VENUE_PRESETS } from '@core/model/defaults'
import {
  crowdCount,
  crowdLayout,
  crowdPose,
  hashSeed,
  mulberry32,
  type CrowdPoseInput,
  type DanceContextTracker,
  type Pose
} from '@core/anim/dance'
import { projectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import { MODEL_HEIGHT, personScale, pickClothing, pickHair, pickLegs } from './crowdLook'

const CROWD_SEED = 0x5eed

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
  n: number
  x: Float32Array
  z: Float32Array
  yaw: Float32Array
  scale: Float32Array
  seed: Uint32Array
}

function buildLayout(stage: Stage, quality: Quality): Layout {
  const positions = crowdLayout(
    crowdCount(stage.venue, quality),
    stage,
    VENUE_PRESETS[stage.venue].audienceDepth,
    CROWD_SEED
  )
  const n = positions.length
  const layout: Layout = {
    n,
    x: new Float32Array(n),
    z: new Float32Array(n),
    yaw: new Float32Array(n),
    scale: new Float32Array(n),
    seed: new Uint32Array(n)
  }
  const rand = mulberry32(CROWD_SEED + 1)
  const stageCentreZ = -stage.depth / 2
  positions.forEach((p, i) => {
    layout.x[i] = p.x
    layout.z[i] = p.z
    // Facing the centre of the stage (−z), with a little personal variation.
    layout.yaw[i] = Math.atan2(-p.x, stageCentreZ - p.z) + (rand() - 0.5) * 0.5
    layout.scale[i] = personScale(rand())
    layout.seed[i] = hashSeed(CROWD_SEED, i)
  })
  return layout
}

interface Props {
  stage: Stage
  quality: Quality
  /** Song position → section energy, shared by the scene's animated figures. */
  dance: DanceContextTracker
}

/**
 * Audience silhouettes in front of the stage, dancing to the playhead with an energy driven by
 * the mood and the section (see `crowdPose`). Legs, torso, head and both arms are instanced
 * meshes with one matrix per person per frame. Never hit by raycasts (clicks go to fixtures and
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

  const legsMesh = useRef<THREE.InstancedMesh>(null)
  const torsoMesh = useRef<THREE.InstancedMesh>(null)
  const head = useRef<THREE.InstancedMesh>(null)
  const leftArm = useRef<THREE.InstancedMesh>(null)
  const rightArm = useRef<THREE.InstancedMesh>(null)

  const scratch = useRef({
    input: { beat: 0, energy: 'moyenne', free: false, moodEnergy: 0.5, seed: 0 } as CrowdPoseInput,
    pose: { lift: 0, sway: 0, armsUp: 0, headBob: 0 } as Pose,
    root: new THREE.Matrix4(),
    upper: new THREE.Matrix4(),
    local: new THREE.Matrix4(),
    world: new THREE.Matrix4(),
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
    for (let i = 0; i < layout.n; i++) {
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
  }, [layout])

  useFrame(() => {
    const beat = uiStore.getState().playheadBeat
    const song = projectStore.getState().project.song
    const sc = scratch.current
    if (beat === sc.lastBeat && song === sc.lastSong && layout === sc.lastLayout) return
    const lg = legsMesh.current
    const t = torsoMesh.current
    const h = head.current
    const la = leftArm.current
    const ra = rightArm.current
    if (!lg || !t || !h || !la || !ra) return
    sc.lastBeat = beat
    sc.lastSong = song
    sc.lastLayout = layout

    const ctx = dance.at(song, beat)
    const { input, pose, root, upper, local, world } = sc
    input.beat = beat
    input.energy = ctx.energy
    input.free = ctx.free
    input.moodEnergy = ctx.moodEnergy
    input.sec = ctx.sec

    for (let i = 0; i < layout.n; i++) {
      input.seed = layout.seed[i]
      crowdPose(input, pose)

      sc.position.set(layout.x[i], pose.lift, layout.z[i])
      sc.quaternion.setFromAxisAngle(Y_AXIS, layout.yaw[i])
      sc.scale.setScalar(layout.scale[i])
      root.compose(sc.position, sc.quaternion, sc.scale)
      lg.setMatrixAt(i, root)

      // The upper body leans about the hips: rotation by `sway` around (0, HIP_Y, 0).
      const s = pose.sway
      local.makeRotationZ(s).setPosition(HIP_Y * Math.sin(s), HIP_Y * (1 - Math.cos(s)), 0)
      upper.multiplyMatrices(root, local)
      t.setMatrixAt(i, upper)

      local.makeTranslation(
        0,
        HEAD_Y - pose.headBob * HEAD_BOB_DROP,
        pose.headBob * HEAD_BOB_FORWARD
      )
      world.multiplyMatrices(upper, local)
      h.setMatrixAt(i, world)

      // Raised arms pump a little on the beat.
      const angle = ARM_REST + pose.armsUp * (ARM_UP - ARM_REST - 0.25 * pose.headBob)
      local.makeRotationZ(angle).setPosition(SHOULDER_X, SHOULDER_Y, 0)
      world.multiplyMatrices(upper, local)
      la.setMatrixAt(i, world)
      local.makeRotationZ(-angle).setPosition(-SHOULDER_X, SHOULDER_Y, 0)
      world.multiplyMatrices(upper, local)
      ra.setMatrixAt(i, world)
    }
    lg.instanceMatrix.needsUpdate = true
    t.instanceMatrix.needsUpdate = true
    h.instanceMatrix.needsUpdate = true
    la.instanceMatrix.needsUpdate = true
    ra.instanceMatrix.needsUpdate = true
  })

  if (layout.n === 0) return null
  // A new layout (venue, width or quality) remounts the instanced meshes with the new count.
  return (
    <group key={`${venue}:${width}:${depth}:${quality}:${layout.n}`}>
      <instancedMesh
        ref={legsMesh}
        args={[legs, bodyMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={torsoMesh}
        args={[torso, bodyMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={head}
        args={[headGeometry, headMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={leftArm}
        args={[armGeometry, bodyMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightArm}
        args={[armGeometry, bodyMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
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
