import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import type { Project } from '@core/model/types'
import { DanceContextTracker } from '@core/anim/dance'
import { secondsToBeat } from '@core/time/beatGrid'
import { projectStore, useProjectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import { LIGHT_POOL } from './quality'
import { BeamRegistry } from './lightPool'
import type { CameraPreset } from './cameraPresets'
import { StageScene } from './StageScene'
import { exportTicks } from './exportClock'
import { throwIfContextLost } from '../export/contextLoss'

/** Handle on the export canvas, given by `onReady` once the scene is mounted. */
export interface ExportStageApi {
  /** The canvas holding the last frame rendered (its drawing buffer is preserved). */
  canvas: HTMLCanvasElement
  /**
   * Renders the show at song time `t` (seconds), synchronously. Throws `GPU_RESET_ERROR` when
   * the WebGL context is lost (three would skip the render without a word). `clock`: time in the
   * video, when it is not that of the song (a concert): what moves by itself goes on with it.
   */
  renderAt(t: number, clock?: number): void
  /** Resolves once the scene shows the stage, rig and band of `scene`, just put in the store. */
  settled(scene: Scene): Promise<void>
}

type Scene = Pick<Project, 'stage' | 'fixtures' | 'members'>

interface Props {
  /** Size of the rendered image, in pixels (the canvas has a pixel ratio of 1). */
  width: number
  height: number
  /** Camera at song time `t`. */
  camera: (t: number) => CameraPreset
  /** Frame rate: consecutive frames are `1 / fps` apart. */
  fps?: number
  onReady: (api: ExportStageApi) => void
}

/** The export renders with the « haute » settings, whatever the editor's quality. */
const QUALITY = 'haute'

const noSelect = (): void => {}

interface DriverProps {
  /** What this render of the scene shows. */
  scene: Scene
  width: number
  height: number
  fps: number
  camera: (t: number) => CameraPreset
  onReady: (api: ExportStageApi) => void
}

/**
 * Drives the canvas from song time only. The R3F clock is never started (`frameloop="never"`):
 * `renderAt(t)` sets `clock.elapsedTime = t`, with the deltas of `exportTicks`.
 */
function ExportDriver(props: DriverProps): null {
  const get = useThree((s) => s.get)
  const latest = useRef(props)
  const waiting = useRef<(() => void)[]>([])
  useLayoutEffect(() => {
    latest.current = props
    for (const look of waiting.current.splice(0)) look()
  })

  useEffect(() => {
    let alive = true
    /** Clock of the previous frame (null before the first one). */
    let previous: number | null = null

    /** One R3F tick at `t` with the given delta: runs every useFrame, then renders. */
    const tick = (t: number, delta: number): void => {
      const s = get()
      // R3F computes delta = timestamp - clock.elapsedTime, then sets elapsedTime = timestamp.
      s.clock.elapsedTime = t - delta
      s.advance(t)
    }

    const api: ExportStageApi = {
      canvas: get().gl.domElement,
      settled: (scene) =>
        new Promise((resolve) => {
          const look = (): void => {
            const { stage, fixtures, members } = latest.current.scene
            const same =
              stage === scene.stage && fixtures === scene.fixtures && members === scene.members
            if (same) resolve()
            else waiting.current.push(look)
          }
          look()
        }),
      renderAt(t, clock = t) {
        if (!alive) return
        const { width, height, fps, camera } = latest.current
        const s = get()
        throwIfContextLost(s.gl)
        // The image size never follows the element's layout (it may be shown scaled down).
        if (s.size.width !== width || s.size.height !== height) s.setSize(width, height)
        if (s.viewport.dpr !== 1) s.setDpr(1)
        const cam = s.camera as THREE.PerspectiveCamera
        if (cam.aspect !== width / height) {
          cam.aspect = width / height
          cam.updateProjectionMatrix()
        }

        const song = projectStore.getState().project.song
        uiStore.getState().setPlayhead(song ? secondsToBeat(song.grid, t) : 0)
        const pose = camera(t)
        cam.position.set(pose.position.x, pose.position.y, pose.position.z)
        cam.lookAt(pose.target.x, pose.target.y, pose.target.z)
        // The floor reflection renders in a useFrame, before the renderer updates the camera.
        cam.updateMatrixWorld()

        for (const delta of exportTicks(previous, clock, fps)) tick(clock, delta)
        previous = clock
      }
    }
    latest.current.onReady(api)
    return () => {
      alive = false
    }
  }, [get])

  return null
}

/**
 * The show rendered frame by frame for the video: the editor's scene without its tools, at
 * « haute » settings with the full crowd, on its own canvas at `width`×`height` pixels. Nothing
 * is drawn until `renderAt` is called.
 */
export function ExportStage({
  width,
  height,
  camera,
  fps = 30,
  onReady
}: Props): React.JSX.Element {
  const stage = useProjectStore((s) => s.project.stage)
  const fixtures = useProjectStore((s) => s.project.fixtures)
  const members = useProjectStore((s) => s.project.members)
  const [registry] = useState(() => new BeamRegistry())
  const [dance] = useState(() => new DanceContextTracker())
  const pool = LIGHT_POOL[QUALITY]

  return (
    <div style={{ position: 'relative', width, height, pointerEvents: 'none' }}>
      <Canvas
        frameloop="never"
        dpr={1}
        shadows={pool.shadowCasters > 0 ? 'percentage' : false}
        camera={{ fov: 45, near: 0.1, far: 400 }}
        gl={{ preserveDrawingBuffer: true, antialias: true, powerPreference: 'high-performance' }}
      >
        <StageScene
          quality={QUALITY}
          stage={stage}
          fixtures={fixtures}
          members={members}
          registry={registry}
          dance={dance}
          onSelectFixture={noSelect}
          onSelectMember={noSelect}
        />
        <ExportDriver
          scene={{ stage, fixtures, members }}
          width={width}
          height={height}
          fps={fps}
          camera={camera}
          onReady={onReady}
        />
      </Canvas>
    </div>
  )
}
