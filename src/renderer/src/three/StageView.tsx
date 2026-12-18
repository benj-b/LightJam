import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import type { Fixture, FixtureTypeId, Quality } from '@core/model/types'
import { projectStore, useProjectStore } from '../store/projectStore'
import { uiStore, useUiStore } from '../store/uiStore'
import { QUALITY_SETTINGS } from './quality'
import {
  cameraPresets,
  type CameraPreset,
  type CameraPresetId,
  type CameraView
} from './cameraPresets'
import { Venue } from './Venue'
import { FixtureModel } from './FixtureModel'
import { MemberFigure } from './MemberFigure'

type Controls = React.ComponentRef<typeof OrbitControls>

const VIEW_LABELS: Record<CameraView, string> = {
  face: 'Face',
  cote: 'Côté',
  plongee: 'Plongée',
  libre: 'Libre'
}

const QUALITY_LABELS: Record<Quality, string> = {
  basse: 'Basse',
  moyenne: 'Moyenne',
  haute: 'Haute'
}

/** Shadow maps are costly: only a few hung fixtures cast shadows, by type priority. */
const MAX_SHADOW_CASTERS = 4
const SHADOW_PRIORITY: FixtureTypeId[] = ['lyre-spot', 'lyre-wash', 'par-led', 'wash-led']

function shadowCasters(fixtures: Fixture[]): Set<string> {
  const ids: string[] = []
  for (const typeId of SHADOW_PRIORITY) {
    for (const f of fixtures) {
      if (ids.length >= MAX_SHADOW_CASTERS) break
      if (f.typeId === typeId && f.mount !== 'sol') ids.push(f.id)
    }
  }
  return new Set(ids)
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
}

/** 3D view of the stage, its rig and the band, animated from the playhead. */
export function StageView({
  compact = false,
  showCameraButtons = false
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

  const casters = useMemo(
    () => (settings.shadows ? shadowCasters(fixtures) : new Set<string>()),
    [settings.shadows, fixtures]
  )

  const selectFixture = useCallback((id: string, additive: boolean) => {
    uiStore.getState().select([{ kind: 'fixture', id }], additive)
  }, [])
  const selectMember = useCallback((id: string, additive: boolean) => {
    uiStore.getState().select([{ kind: 'member', id }], additive)
  }, [])

  const outdoor = stage.venue === 'plein-air'
  const background = outdoor ? '#050814' : '#040509'
  const dpr = compact ? Math.min(settings.dpr, 1) : settings.dpr

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: compact ? 160 : 320
      }}
    >
      <Canvas
        dpr={dpr}
        shadows={settings.shadows ? 'percentage' : false}
        camera={{
          fov: 45,
          near: 0.1,
          far: 400,
          position: [initial.position.x, initial.position.y, initial.position.z]
        }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onPointerMissed={(e) => {
          if (!e.shiftKey) uiStore.getState().clearSelection()
        }}
      >
        <color attach="background" args={[background]} />
        <fogExp2 attach="fog" args={[background, 0.006 + 0.018 * stage.haze]} />
        <ambientLight intensity={0.35} color="#9aa6c8" />
        <hemisphereLight args={['#3a4766', '#0a0a0c', 0.6]} />
        {/* Dim house light from the audience so the stage reads even when the rig is dark. */}
        <directionalLight position={[2, 8, 14]} intensity={0.18} color="#8fa2ff" />
        {outdoor && <Stars radius={120} depth={40} count={2500} factor={3} fade speed={0.3} />}

        <Venue stage={stage} fixtures={fixtures} settings={settings} />
        {members.map((m) => (
          <MemberFigure
            key={m.id}
            member={m}
            selected={selected.has(`member:${m.id}`)}
            onSelect={selectMember}
          />
        ))}
        {fixtures.map((f) => (
          <FixtureModel
            key={f.id}
            fixture={f}
            selected={selected.has(`fixture:${f.id}`)}
            beamSegments={settings.beamSegments}
            castShadow={casters.has(f.id)}
            onSelect={selectFixture}
          />
        ))}

        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.12}
          minDistance={1.5}
          maxDistance={90}
          maxPolarAngle={Math.PI * 0.495}
          onStart={() => setView('libre')}
        />
        <CameraRig view={view} presets={presets} />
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
      {showCameraButtons && (
        <label
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            fontSize: compact ? 11 : 13,
            color: '#e8ecf2'
          }}
        >
          Qualité{' '}
          <select
            value={quality}
            onChange={(e) => projectStore.getState().setQuality(e.target.value as Quality)}
            style={overlayButton(false, compact)}
          >
            {(Object.keys(QUALITY_LABELS) as Quality[]).map((q) => (
              <option key={q} value={q}>
                {QUALITY_LABELS[q]}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
