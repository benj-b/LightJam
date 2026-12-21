import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { DanceContextTracker } from '@core/anim/dance'
import { projectStore, useProjectStore } from '../store/projectStore'
import { uiStore, useUiStore } from '../store/uiStore'
import { LIGHT_POOL, QUALITY_SETTINGS } from './quality'
import { BeamRegistry } from './lightPool'
import { HouseLights, LightPool } from './SceneLights'
import {
  cameraPresets,
  type CameraPreset,
  type CameraPresetId,
  type CameraView
} from './cameraPresets'
import { Venue } from './Venue'
import { FixtureModel } from './FixtureModel'
import { PyroLayer } from './pyro/PyroLayer'
import { MemberFigure } from './MemberFigure'
import { Crowd } from './Crowd'
import { StageDragLayer, type StageDragApi } from './StageDragLayer'
import { RotationHandle } from './RotationHandle'
import type { DragPreview } from './stageDrag'

type Controls = React.ComponentRef<typeof OrbitControls>

const VIEW_LABELS: Record<CameraView, string> = {
  face: 'Face',
  cote: 'Côté',
  plongee: 'Plongée',
  libre: 'Libre'
}

/** Moves the camera to the selected preset (nothing in free mode). */
function CameraRig({
  view,
  presets
}: {
  view: CameraView
  presets: Record<CameraPresetId, CameraPreset>
}): null {
  const camera = useThree((s) => s.camera)
  // Set by <OrbitControls makeDefault />.
  const controls = useThree((s) => s.controls) as Controls | null
  useLayoutEffect(() => {
    if (view === 'libre') return
    const { position, target } = presets[view]
    camera.position.set(position.x, position.y, position.z)
    if (controls) {
      controls.target.set(target.x, target.y, target.z)
      controls.update()
    } else {
      camera.lookAt(target.x, target.y, target.z)
    }
  }, [view, presets, camera, controls])
  return null
}

const overlayButton = (active: boolean, compact: boolean): React.CSSProperties => ({
  padding: compact ? '2px 6px' : '4px 10px',
  fontSize: compact ? 11 : 13,
  borderRadius: 4,
  border: '1px solid rgba(255,255,255,0.18)',
  background: active ? 'rgba(76,201,255,0.28)' : 'rgba(10,12,18,0.7)',
  color: '#e8ecf2',
  cursor: 'pointer'
})

interface Props {
  compact?: boolean
  showCameraButtons?: boolean
  /** Members and fixtures can be dragged with the mouse (Scène tab only). */
  editable?: boolean
}

const noSelect = (): void => {}

/**
 * Drops the focus of a field being edited (an inspector field commits on blur), so that a
 * value typed without Enter is in the project before a press reads the item's position.
 */
const commitTypedField = (): void => (document.activeElement as HTMLElement | null)?.blur()

/** 3D view of the stage, its rig, the band and the crowd, animated from the playhead. */
export function StageView({
  compact = false,
  showCameraButtons = false,
  editable = false
}: Props): React.JSX.Element {
  const quality = useProjectStore((s) => s.project.ui.quality)
  const stage = useProjectStore((s) => s.project.stage)
  const fixtures = useProjectStore((s) => s.project.fixtures)
  const members = useProjectStore((s) => s.project.members)
  const selection = useUiStore((s) => s.selection)
  const settings = QUALITY_SETTINGS[quality]

  const [view, setView] = useState<CameraView>('face')

  const { width, depth, trussHeight } = stage
  const presets = useMemo(
    () => cameraPresets(stage),
    // Only the dimensions matter for the presets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, depth, trussHeight]
  )
  const [initial] = useState(() => presets.face)

  const selected = useMemo(() => {
    const set = new Set<string>()
    for (const s of selection)
      if (s.kind === 'fixture' || s.kind === 'member') set.add(`${s.kind}:${s.id}`)
    return set
  }, [selection])

  const [registry] = useState(() => new BeamRegistry())
  const [dance] = useState(() => new DanceContextTracker())
  const pool = LIGHT_POOL[quality]

  // Switch to « Libre » only when the user actually moves the camera (not on a click).
  const controls = useRef<Controls>(null)
  const gesture = useRef({
    active: false,
    position: new THREE.Vector3(),
    target: new THREE.Vector3()
  })
  const onControlsStart = useCallback(() => {
    const c = controls.current
    if (!c) return
    const g = gesture.current
    g.active = true
    g.position.copy(c.object.position)
    g.target.copy(c.target)
  }, [])
  const onControlsChange = useCallback(() => {
    const c = controls.current
    const g = gesture.current
    if (!c || !g.active) return
    if (c.object.position.distanceTo(g.position) > 0.05 || c.target.distanceTo(g.target) > 0.05) {
      g.active = false
      setView('libre')
    }
  }, [])
  const onControlsEnd = useCallback(() => {
    gesture.current.active = false
  }, [])

  const selectFixture = useCallback((id: string, additive: boolean) => {
    uiStore.getState().select([{ kind: 'fixture', id }], additive)
  }, [])
  const selectMember = useCallback((id: string, additive: boolean) => {
    uiStore.getState().select([{ kind: 'member', id }], additive)
  }, [])

  // Mouse placement (editable view): the item follows a local preview, written on release.
  const drag = useRef<StageDragApi>(null)
  const [preview, setPreview] = useState<DragPreview | null>(null)
  // A gesture started on the ring handle's knob (the handle stays shown while it lasts).
  const [turning, setTurning] = useState(false)
  const onPreview = useCallback((p: DragPreview | null) => {
    setPreview(p)
    if (!p) setTurning(false)
  }, [])
  const pressMember = useCallback((id: string, e: ThreeEvent<PointerEvent>) => {
    commitTypedField()
    const m = projectStore.getState().project.members.find((x) => x.id === id)
    if (!m) return
    drag.current?.press(
      {
        kind: 'member',
        id,
        item: { kind: 'member' },
        start: m.position,
        startRotation: m.rotationY
      },
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
      e.nativeEvent.shiftKey,
      { x: e.point.x, y: e.point.y, z: e.point.z }
    )
  }, [])
  const pressFixture = useCallback((id: string, e: ThreeEvent<PointerEvent>) => {
    commitTypedField()
    const f = projectStore.getState().project.fixtures.find((x) => x.id === id)
    if (!f) return
    drag.current?.press(
      {
        kind: 'fixture',
        id,
        item: { kind: 'fixture', mount: f.mount },
        start: f.position,
        startRotation: 0
      },
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
      e.nativeEvent.shiftKey,
      { x: e.point.x, y: e.point.y, z: e.point.z }
    )
  }, [])
  const pressHandle = useCallback((id: string, e: ThreeEvent<PointerEvent>) => {
    commitTypedField()
    const m = projectStore.getState().project.members.find((x) => x.id === id)
    if (!m || !drag.current) return
    setTurning(true)
    drag.current.pressRotate(
      {
        kind: 'member',
        id,
        item: { kind: 'member' },
        start: m.position,
        startRotation: m.rotationY
      },
      e.nativeEvent.clientX,
      e.nativeEvent.clientY
    )
  }, [])
  // Leaving the Scène tab mid-gesture cancels it (nothing written).
  useLayoutEffect(() => {
    if (!editable) drag.current?.cancel()
  }, [editable])

  const shownMembers = useMemo(() => {
    if (preview?.kind !== 'member') return members
    return members.map((m) =>
      m.id === preview.id ? { ...m, position: preview.position, rotationY: preview.rotationY } : m
    )
  }, [members, preview])
  // Ring handle: one member selected alone, in the Scène tab, and no move in progress.
  const handleId =
    editable && selection.length === 1 && selection[0].kind === 'member' && (!preview || turning)
      ? selection[0].id
      : null
  const handleMember = handleId ? shownMembers.find((m) => m.id === handleId) : undefined

  const shownFixtures = useMemo(() => {
    if (preview?.kind !== 'fixture') return fixtures
    return fixtures.map((f) => (f.id === preview.id ? { ...f, position: preview.position } : f))
  }, [fixtures, preview])

  const outdoor = stage.venue === 'plein-air'
  const background = outdoor ? '#050814' : '#040509'
  const dpr = compact ? Math.min(settings.dpr, 1) : settings.dpr

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <Canvas
        dpr={dpr}
        shadows={pool.shadowCasters > 0 ? 'percentage' : false}
        camera={{
          fov: 45,
          near: 0.1,
          far: 400,
          position: [initial.position.x, initial.position.y, initial.position.z]
        }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onPointerMissed={(e) => {
          // The click that ends a drag off the dragged item is not a click in empty space.
          if (drag.current?.consumeJustDragged()) return
          if (!e.shiftKey) uiStore.getState().clearSelection()
        }}
      >
        <color attach="background" args={[background]} />
        <fogExp2 attach="fog" args={[background, 0.006 + 0.018 * stage.haze]} />
        <HouseLights registry={registry} />
        {outdoor && <Stars radius={120} depth={40} count={2500} factor={3} fade speed={0.3} />}

        <Venue stage={stage} fixtures={shownFixtures} settings={settings} />
        {stage.crowdEnabled && <Crowd stage={stage} quality={quality} dance={dance} />}
        {shownMembers.map((m) => (
          <MemberFigure
            key={m.id}
            member={m}
            selected={selected.has(`member:${m.id}`)}
            onSelect={editable ? noSelect : selectMember}
            onPress={editable ? pressMember : undefined}
            dance={dance}
          />
        ))}
        {handleMember && (
          <RotationHandle member={handleMember} onPress={(e) => pressHandle(handleMember.id, e)} />
        )}
        {shownFixtures.map((f) => (
          <FixtureModel
            key={f.id}
            fixture={f}
            selected={selected.has(`fixture:${f.id}`)}
            beamSegments={settings.beamSegments}
            hazeNoise={quality !== 'basse'}
            registry={registry}
            onSelect={editable ? noSelect : selectFixture}
            onPress={editable ? pressFixture : undefined}
          />
        ))}
        {/* After the fixtures so that they read their beams of the current frame. */}
        <PyroLayer fixtures={shownFixtures} quality={quality} stage={stage} registry={registry} />
        <LightPool
          key={quality}
          registry={registry}
          lights={pool.lights}
          shadowCasters={pool.shadowCasters}
        />

        <OrbitControls
          ref={controls}
          makeDefault
          enableDamping
          dampingFactor={0.12}
          minDistance={1.5}
          maxDistance={90}
          maxPolarAngle={Math.PI * 0.495}
          onStart={onControlsStart}
          onChange={onControlsChange}
          onEnd={onControlsEnd}
        />
        <CameraRig view={view} presets={presets} />
        <StageDragLayer apiRef={drag} onPreview={onPreview} />
      </Canvas>

      {showCameraButtons && (
        <div style={{ position: 'absolute', top: 8, left: 8, display: 'flex', gap: 4 }}>
          {(Object.keys(VIEW_LABELS) as CameraView[]).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              style={overlayButton(view === v, compact)}
              onClick={() => setView(v)}
            >
              {VIEW_LABELS[v]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
