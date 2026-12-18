import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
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

const CROWD_SEED = 0x5eed

// Silhouette of a 1.8 m person at scale 1, feet at the origin, facing +z (turned to the stage).
const BODY_HEIGHT = 1.42
const SHOULDER_X = 0.2
const SHOULDER_Y = 1.36
const ARM_LENGTH = 0.6
const HEAD_RADIUS = 0.13
const HEAD_Y = 1.8 - HEAD_RADIUS
/** Arm angle from hanging down: at rest, and raised (a « V » above the head), radians. */
const ARM_REST = 0.12
const ARM_UP = 2.75
/** Head nod at headBob = 1: drop and forward shift, metres. */
const HEAD_BOB_DROP = 0.035
const HEAD_BOB_FORWARD = 0.03
/** People are 1.6–1.8 m tall. */
const MIN_SCALE = 1.6 / 1.8

// Low-poly geometries and materials shared by every crowd (instance colours tint them).
const bodyGeometry = new THREE.CylinderGeometry(0.16, 0.11, BODY_HEIGHT, 6).translate(
  0,
  BODY_HEIGHT / 2,
  0
)
const headGeometry = new THREE.IcosahedronGeometry(HEAD_RADIUS, 0)
// Pivot at the shoulder: the arm hangs along -y.
const armGeometry = new THREE.CylinderGeometry(0.045, 0.04, ARM_LENGTH, 5).translate(
  0,
  -ARM_LENGTH / 2,
  0
)
const clothMaterial = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true })
const headMaterial = new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true })

/** Seen from behind, heads are mostly hair. */
const HEAD_COLORS = ['#2a1f18', '#3b2a1e', '#1f1c1c', '#5a4632', '#6e5a3c', '#8a6a52', '#4a3426']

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
    layout.scale[i] = MIN_SCALE + (1 - MIN_SCALE) * rand()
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
 * the mood and the section (see `crowdPose`). Body, head and both arms are instanced meshes with
 * one matrix per person per frame. Never hit by raycasts (clicks go to fixtures and members).
 */
function CrowdImpl({ stage, quality, dance }: Props): React.JSX.Element | null {
  const { venue, width, depth } = stage
  const layout = useMemo(
    () => buildLayout(stage, quality),
    // Only the venue, the stage width (room width) and depth (orientation) matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [venue, width, depth, quality]
  )

  const body = useRef<THREE.InstancedMesh>(null)
  const head = useRef<THREE.InstancedMesh>(null)
  const leftArm = useRef<THREE.InstancedMesh>(null)
  const rightArm = useRef<THREE.InstancedMesh>(null)

  const scratch = useRef({
    input: { beat: 0, energy: 'moyenne', free: false, moodEnergy: 0.5, seed: 0 } as CrowdPoseInput,
    pose: { lift: 0, sway: 0, armsUp: 0, headBob: 0 } as Pose,
    root: new THREE.Matrix4(),
    local: new THREE.Matrix4(),
    world: new THREE.Matrix4(),
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    euler: new THREE.Euler(0, 0, 0, 'YZX'),
    scale: new THREE.Vector3(),
    // Last drawn state: a paused playhead does not re-upload the matrices.
    lastBeat: NaN,
    lastSong: undefined as Song | null | undefined,
    lastLayout: null as Layout | null
  })

  // Clothing and hair colours, once per layout.
  useLayoutEffect(() => {
    const rand = mulberry32(CROWD_SEED + 2)
    const color = new THREE.Color()
    for (let i = 0; i < layout.n; i++) {
      // Dark, slightly varied clothes (not near black: tone mapping would crush them).
      color.setHSL(rand(), 0.15 + 0.25 * rand(), 0.16 + 0.14 * rand())
      body.current?.setColorAt(i, color)
      leftArm.current?.setColorAt(i, color)
      rightArm.current?.setColorAt(i, color)
      color.set(HEAD_COLORS[Math.floor(rand() * HEAD_COLORS.length)])
      head.current?.setColorAt(i, color)
    }
    for (const m of [body.current, head.current, leftArm.current, rightArm.current]) {
      if (m?.instanceColor) m.instanceColor.needsUpdate = true
    }
  }, [layout])

  useFrame(() => {
    const beat = uiStore.getState().playheadBeat
    const song = projectStore.getState().project.song
    const sc = scratch.current
    if (beat === sc.lastBeat && song === sc.lastSong && layout === sc.lastLayout) return
    const b = body.current
    const h = head.current
    const la = leftArm.current
    const ra = rightArm.current
    if (!b || !h || !la || !ra) return
    sc.lastBeat = beat
    sc.lastSong = song
    sc.lastLayout = layout

    const ctx = dance.at(song, beat)
    const { input, pose, root, local, world } = sc
    input.beat = beat
    input.energy = ctx.energy
    input.free = ctx.free
    input.moodEnergy = ctx.moodEnergy
    input.sec = ctx.sec

    for (let i = 0; i < layout.n; i++) {
      input.seed = layout.seed[i]
      crowdPose(input, pose)

      sc.position.set(layout.x[i], pose.lift, layout.z[i])
      sc.euler.set(0, layout.yaw[i], pose.sway)
      sc.quaternion.setFromEuler(sc.euler)
      sc.scale.setScalar(layout.scale[i])
      root.compose(sc.position, sc.quaternion, sc.scale)
      b.setMatrixAt(i, root)

      local.makeTranslation(
        0,
        HEAD_Y - pose.headBob * HEAD_BOB_DROP,
        pose.headBob * HEAD_BOB_FORWARD
      )
      world.multiplyMatrices(root, local)
      h.setMatrixAt(i, world)

      // Raised arms pump a little on the beat.
      const angle = ARM_REST + pose.armsUp * (ARM_UP - ARM_REST - 0.25 * pose.headBob)
      local.makeRotationZ(angle).setPosition(SHOULDER_X, SHOULDER_Y, 0)
      world.multiplyMatrices(root, local)
      la.setMatrixAt(i, world)
      local.makeRotationZ(-angle).setPosition(-SHOULDER_X, SHOULDER_Y, 0)
      world.multiplyMatrices(root, local)
      ra.setMatrixAt(i, world)
    }
    b.instanceMatrix.needsUpdate = true
    h.instanceMatrix.needsUpdate = true
    la.instanceMatrix.needsUpdate = true
    ra.instanceMatrix.needsUpdate = true
  })

  if (layout.n === 0) return null
  // A new layout (venue, width or quality) remounts the instanced meshes with the new count.
  return (
    <group key={`${venue}:${width}:${depth}:${quality}:${layout.n}`}>
      <instancedMesh
        ref={body}
        args={[bodyGeometry, clothMaterial, layout.n]}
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
        args={[armGeometry, clothMaterial, layout.n]}
        raycast={noRaycast}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightArm}
        args={[armGeometry, clothMaterial, layout.n]}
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
