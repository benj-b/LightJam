import { memo, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Outlines } from '@react-three/drei'
import type { Fixture, FixtureTypeId } from '@core/model/types'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { isPyro, type PyroKind } from '@core/effects/pyro'
import { projectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import { isAdditive } from '../ui/platform'
import { stageInterlude, stageLight } from '../setlist/stageInterlude'
import { beamProps, createBeamProps } from './beamProps'
import { mixWaiting } from './waitingLight'
import { Beam, type BeamBounds, type BeamHandle } from './Beam'
import { TRUSS_BOTTOM_OFFSET, backWallZ } from './venueLayout'
import { TYPE_PRIORITY, createBeamSlot, type BeamRegistry } from './lightPool'
import { sameFixtureLook } from './sceneEquality'
import { stageObjectName } from './stageDrag'
import { CLICK_PX, menuOnRelease } from './menuOnRelease'
import { PyroUnit } from './pyro/PyroUnit'
import { SELECTION_COLOR, noRaycast } from './selection'

export { SELECTION_COLOR }
const DEG = Math.PI / 180

type HeadShape = 'can' | 'box'

/** Visual description of each fixture type. Lens faces local -z of the head. */
interface Look {
  head: HeadShape
  /** can: [radius, length]; box: [width, height, length]. */
  size: number[]
  /** Lens circles: [x, y, radius]; or one rectangle [width, height] for bars. */
  lenses: [number, number, number][]
  lensRect?: [number, number]
  /** Moving heads have a base and a pan yoke. */
  moving: boolean
  /** Distance from the tilt axis to the base (moving) or clamp (static). */
  arm: number
  power: number
  haloSize: number
}

/** Fixtures with a head and a beam (special effects are drawn by `PyroUnit`). */
type LightTypeId = Exclude<FixtureTypeId, PyroKind>

const LOOKS: Record<LightTypeId, Look> = {
  'par-led': {
    head: 'can',
    size: [0.11, 0.26],
    lenses: [[0, 0, 0.09]],
    moving: false,
    arm: 0.17,
    power: 260,
    haloSize: 0.7
  },
  'wash-led': {
    head: 'box',
    size: [0.3, 0.28, 0.18],
    lenses: [[0, 0, 0.12]],
    moving: false,
    arm: 0.2,
    power: 320,
    haloSize: 0.9
  },
  'lyre-wash': {
    head: 'can',
    size: [0.15, 0.32],
    lenses: [[0, 0, 0.13]],
    moving: true,
    arm: 0.3,
    power: 420,
    haloSize: 1
  },
  'lyre-spot': {
    head: 'can',
    size: [0.13, 0.42],
    lenses: [[0, 0, 0.085]],
    moving: true,
    arm: 0.3,
    power: 520,
    haloSize: 0.8
  },
  'lyre-beam': {
    head: 'can',
    size: [0.11, 0.34],
    lenses: [[0, 0, 0.065]],
    moving: true,
    arm: 0.26,
    power: 650,
    haloSize: 0.9
  },
  strobe: {
    head: 'box',
    size: [0.42, 0.13, 0.12],
    lenses: [],
    lensRect: [0.38, 0.08],
    moving: false,
    arm: 0.14,
    power: 500,
    haloSize: 1.4
  },
  blinder: {
    head: 'box',
    size: [0.44, 0.22, 0.12],
    lenses: [
      [-0.105, 0, 0.085],
      [0.105, 0, 0.085]
    ],
    moving: false,
    arm: 0.17,
    power: 450,
    haloSize: 1.5
  },
  'barre-led': {
    head: 'box',
    size: [1, 0.06, 0.08],
    lenses: [],
    lensRect: [0.96, 0.035],
    moving: false,
    arm: 0.08,
    power: 140,
    haloSize: 0.6
  }
}

const bodyMaterial = new THREE.MeshStandardMaterial({
  color: '#1c1e23',
  metalness: 0.45,
  roughness: 0.45
})
const LENS_OFF = new THREE.Color('#0d0d0f')

interface Props {
  fixture: Fixture
  selected: boolean
  beamSegments: number
  hazeNoise: boolean
  /** Where the beam is offered to the shared pool of real lights. */
  registry: BeamRegistry
  onSelect(id: string, additive: boolean): void
  /** Left button pressed on the fixture (editable view: the item can be dragged). */
  onPress?(id: string, e: ThreeEvent<PointerEvent>): void
  /** Right-clicked, without moving (which moves the camera). */
  onMenu?(id: string, e: ThreeEvent<MouseEvent>): void
}

interface Handlers {
  onClick(e: ThreeEvent<MouseEvent>): void
  onContextMenu?(e: ThreeEvent<MouseEvent>): void
  onPointerDown?(e: ThreeEvent<PointerEvent>): void
  onPointerOver(e: ThreeEvent<PointerEvent>): void
  onPointerOut(): void
}

/** A fixture: a special-effect case on the floor, or a light with its beam. */
function FixtureModelImpl(props: Props): React.JSX.Element {
  const { fixture, selected, onSelect, onPress, onMenu } = props
  const handlers: Handlers = {
    onClick: (e) => {
      e.stopPropagation()
      onSelect(fixture.id, isAdditive(e))
    },
    onContextMenu: onMenu
      ? (e) => {
          e.stopPropagation()
          if (e.delta <= CLICK_PX) menuOnRelease(e.nativeEvent, () => onMenu(fixture.id, e))
        }
      : undefined,
    onPointerDown: onPress
      ? (e) => {
          if (e.button !== 0) return
          e.stopPropagation()
          onPress(fixture.id, e)
        }
      : undefined,
    onPointerOver: (e) => {
      e.stopPropagation()
      document.body.style.cursor = onPress ? 'grab' : 'pointer'
    },
    onPointerOut: () => {
      document.body.style.cursor = ''
    }
  }
  // Special effects never draw a beam nor take a real light, whatever their lanes say.
  if (isPyro(fixture.typeId))
    return <PyroUnit fixture={fixture} kind={fixture.typeId} selected={selected} {...handlers} />
  return <LightFixture {...props} typeId={fixture.typeId} handlers={handlers} />
}

/** A light body (with pan/tilt for moving heads) and its beam, animated every frame. */
function LightFixture({
  fixture,
  typeId,
  selected,
  beamSegments,
  hazeNoise,
  registry,
  handlers
}: Props & { typeId: LightTypeId; handlers: Handlers }): React.JSX.Element {
  const type = FIXTURE_TYPES[typeId]
  const look = LOOKS[typeId]
  const hanging = fixture.mount !== 'sol'
  // Direction from the tilt axis toward the base/clamp.
  const up = hanging ? 1 : -1
  const baseHeight = look.moving ? 0.14 : 0.05
  // Floor fixtures are raised so that their base rests on the floor (beam origin included).
  const lift = hanging ? 0 : Math.max(0, look.arm + baseHeight - fixture.position.y)
  const originY = fixture.position.y + lift

  const yoke = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const beam = useRef<BeamHandle>(null)

  // Per-frame scratch objects (no allocation in the frame loop).
  const scratch = useRef({
    props: createBeamProps(),
    origin: new THREE.Vector3(),
    bounds: { backZ: 0, maxLength: 30 } as BeamBounds
  })
  const lenses = useRef<(THREE.MeshBasicMaterial | null)[]>([])
  const slot = useRef(createBeamSlot())

  useLayoutEffect(() => {
    const s = slot.current
    registry.add(s)
    return () => registry.remove(s)
  }, [registry])

  useFrame((state) => {
    const project = projectStore.getState().project
    const beat = uiStore.getState().playheadBeat
    const time = state.clock.elapsedTime
    const s = evaluateFixtureState(project, fixture.id, beat)
    const interlude = stageInterlude()
    if (interlude) mixWaiting(s, fixture, interlude, stageLight().wait)
    const sc = scratch.current
    const p = beamProps(s, type, time, sc.props)

    if (yoke.current) yoke.current.rotation.y = -s.pan * DEG
    if (head.current) head.current.rotation.x = s.tilt * DEG

    for (const m of lenses.current) {
      if (!m) continue
      if (p.visible) {
        // Over-bright lens (no tone mapping) so it reads as a light source.
        const k = 0.6 + 2.4 * p.opacity
        m.color.setRGB(p.color.r, p.color.g, p.color.b, THREE.SRGBColorSpace).multiplyScalar(k)
      } else {
        m.color.copy(LENS_OFF)
      }
    }

    const stage = project.stage
    sc.origin.set(fixture.position.x, originY, fixture.position.z)
    sc.bounds.backZ = backWallZ(stage)
    sc.bounds.maxLength = Math.max(25, stage.width * 2, stage.trussHeight * 3)
    beam.current?.update(p, sc.origin, stage.haze, time, state.camera, sc.bounds)

    // Offer the beam to the light pool.
    const ls = slot.current
    ls.score = p.visible ? p.opacity : 0
    ls.priority = TYPE_PRIORITY[typeId]
    ls.origin.x = sc.origin.x
    ls.origin.y = sc.origin.y
    ls.origin.z = sc.origin.z
    ls.direction.x = p.direction.x
    ls.direction.y = p.direction.y
    ls.direction.z = p.direction.z
    ls.color.r = p.color.r
    ls.color.g = p.color.g
    ls.color.b = p.color.b
    ls.intensity = look.power * p.opacity
    ls.angle = Math.min(Math.min(p.angleDeg / 2, 80) * DEG * 1.1, Math.PI / 2 - 0.01)
  })

  const [w, h, l] =
    look.head === 'can' ? [look.size[0] * 2, look.size[0] * 2, look.size[1]] : look.size
  const outline = selected ? <Outlines thickness={0.025} color={SELECTION_COLOR} /> : null
  // Top of the clamp (or bottom of the base) relative to the tilt axis.
  const baseCenter = up * (look.arm + baseHeight / 2)
  const baseEnd = up * (look.arm + baseHeight)
  const rodLength = hanging ? TRUSS_BOTTOM_OFFSET - baseEnd : 0

  return (
    <group
      name={stageObjectName('fixture', fixture.id)}
      position={[fixture.position.x, originY, fixture.position.z]}
      {...handlers}
    >
      {/* Base (moving heads) or clamp (static), fixed. */}
      <mesh position={[0, baseCenter, 0]} material={bodyMaterial}>
        {look.moving ? (
          <boxGeometry args={[0.36, baseHeight, 0.3]} />
        ) : (
          <boxGeometry args={[0.06, baseHeight, 0.06]} />
        )}
        {look.moving && outline}
      </mesh>
      {rodLength > 0.01 && (
        <mesh
          position={[0, baseEnd + rodLength / 2, 0]}
          material={bodyMaterial}
          raycast={noRaycast}
        >
          <cylinderGeometry args={[0.015, 0.015, rodLength, 6]} />
        </mesh>
      )}

      {/* Yoke: turns with pan. */}
      <group ref={yoke}>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * (w / 2 + 0.03), (up * look.arm) / 2, 0]}
            material={bodyMaterial}
          >
            <boxGeometry args={[0.025, look.arm, 0.06]} />
          </mesh>
        ))}
        <mesh position={[0, up * look.arm, 0]} material={bodyMaterial}>
          <boxGeometry args={[w + 0.085, 0.025, 0.07]} />
        </mesh>

        {/* Head: turns with tilt, lens toward -z. */}
        <group ref={head}>
          {look.head === 'can' ? (
            <mesh rotation-x={Math.PI / 2} material={bodyMaterial} castShadow={false}>
              <cylinderGeometry args={[look.size[0], look.size[0] * 0.82, l, 20]} />
              {outline}
            </mesh>
          ) : (
            <mesh material={bodyMaterial}>
              <boxGeometry args={[w, h, l]} />
              {outline}
            </mesh>
          )}
          {look.lenses.map(([x, y, r], i) => (
            <mesh key={`${x}:${y}`} position={[x, y, -l / 2 - 0.002]} rotation-y={Math.PI}>
              <circleGeometry args={[r, 24]} />
              <meshBasicMaterial
                ref={(m) => {
                  lenses.current[i] = m
                }}
                color={LENS_OFF}
                toneMapped={false}
              />
            </mesh>
          ))}
          {look.lensRect && (
            <mesh position={[0, 0, -l / 2 - 0.002]} rotation-y={Math.PI}>
              <planeGeometry args={look.lensRect} />
              <meshBasicMaterial
                ref={(m) => {
                  lenses.current[0] = m
                }}
                color={LENS_OFF}
                toneMapped={false}
              />
            </mesh>
          )}
        </group>
      </group>

      <Beam
        ref={beam}
        segments={beamSegments}
        hazeNoise={hazeNoise}
        haloSize={look.haloSize}
        lensOffset={l / 2 + 0.01}
      />
    </group>
  )
}

/** Re-renders only when something it draws changes (not after unrelated project edits). */
export const FixtureModel = memo(
  FixtureModelImpl,
  (a, b) =>
    sameFixtureLook(a.fixture, b.fixture) &&
    a.selected === b.selected &&
    a.beamSegments === b.beamSegments &&
    a.hazeNoise === b.hazeNoise &&
    a.registry === b.registry &&
    a.onSelect === b.onSelect &&
    a.onPress === b.onPress &&
    a.onMenu === b.onMenu
)
