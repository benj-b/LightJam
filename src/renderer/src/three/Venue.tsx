import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { MeshReflectorMaterial } from '@react-three/drei'
import type { Fixture, Stage } from '@core/model/types'
import { VENUE_PRESETS } from '@core/model/defaults'
import { isPyro } from '@core/effects/pyro'
import type { QualitySettings } from './quality'
import { sameVenueInputs } from './sceneEquality'
import {
  BACK_WALL_GAP,
  TRUSS_BOTTOM_OFFSET,
  TRUSS_CENTER_OFFSET,
  TRUSS_SECTION,
  backWallZ,
  venueWidth
} from './venueLayout'

const noRaycast = (): void => {}
/** Room depth behind the audience area, metres. */
const ROOM_BEHIND_AUDIENCE = 4

// ---------------------------------------------------------------------------------------------
// Materials and textures shared by every venue instance. Albedos are dark but not near zero:
// ACES tone mapping crushes very dark values, and the house light must keep the stage readable.

const trussMaterial = new THREE.MeshStandardMaterial({
  color: '#b9bec5',
  metalness: 0.7,
  roughness: 0.32
})
const blackVelour = new THREE.MeshStandardMaterial({ color: '#222226', roughness: 1 })
const roomWall = new THREE.MeshStandardMaterial({ color: '#3e4046', roughness: 0.95 })
const deckEdge = new THREE.MeshStandardMaterial({ color: '#1a1b1f', roughness: 0.6 })
const tapeMaterial = new THREE.MeshStandardMaterial({ color: '#d8d8d0', roughness: 0.8 })

let brickTexture: THREE.CanvasTexture | null = null
/** Procedural 1 m × 1 m tile of irregular dark bricks. */
function bricks(): THREE.CanvasTexture {
  if (brickTexture) return brickTexture
  const px = 256
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#2b2622'
    ctx.fillRect(0, 0, px, px)
    const rows = 14
    const rowH = px / rows
    const brickW = px / 4
    let seed = 7
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : brickW / 2
      for (let c = -1; c < 5; c++) {
        const shade = 0.75 + rand() * 0.5
        const red = Math.round(118 * shade)
        const green = Math.round(52 * shade)
        const blue = Math.round(38 * shade)
        ctx.fillStyle = `rgb(${red},${green},${blue})`
        ctx.fillRect(c * brickW + offset + 2, r * rowH + 2, brickW - 4, rowH - 4)
      }
    }
  }
  brickTexture = new THREE.CanvasTexture(canvas)
  brickTexture.colorSpace = THREE.SRGBColorSpace
  brickTexture.wrapS = THREE.RepeatWrapping
  brickTexture.wrapT = THREE.RepeatWrapping
  brickTexture.anisotropy = 4
  return brickTexture
}

/** Curtain with vertical folds, `w` × `h` metres, centred on the origin. */
function curtainGeometry(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 10), 1)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    pos.setZ(
      i,
      0.07 * Math.sin((x * Math.PI * 2) / 0.42) + 0.025 * Math.sin((x * Math.PI * 2) / 0.17 + 1.3)
    )
  }
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------------------------------------
// Truss

interface TrussProps {
  from: THREE.Vector3
  to: THREE.Vector3
  castShadow: boolean
}

/** Square aluminium box truss between two points, with diagonal lacing. */
function Truss({ from, to, castShadow }: TrussProps): React.JSX.Element {
  const braces = useRef<THREE.InstancedMesh>(null)
  const length = from.distanceTo(to)
  const half = TRUSS_SECTION / 2
  const steps = Math.max(1, Math.round(length / TRUSS_SECTION))
  const step = length / steps

  const frame = useMemo(() => {
    const mid = from.clone().add(to).multiplyScalar(0.5)
    const axis = to.clone().sub(from).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    return { mid, q }
  }, [from, to])

  useLayoutEffect(() => {
    const mesh = braces.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const s = new THREE.Vector3()
    // Four faces, each laced with a zigzag of diagonals.
    const faces: [number, number, number, number][] = [
      [-half, half, half, half],
      [half, half, half, -half],
      [half, -half, -half, -half],
      [-half, -half, -half, half]
    ]
    let i = 0
    for (const [x0, z0, x1, z1] of faces) {
      for (let k = 0; k < steps; k++) {
        const y0 = -length / 2 + k * step
        const flip = k % 2 === 0
        a.set(flip ? x0 : x1, y0, flip ? z0 : z1)
        b.set(flip ? x1 : x0, y0 + step, flip ? z1 : z0)
        p.copy(a).add(b).multiplyScalar(0.5)
        const d = b.clone().sub(a)
        s.set(1, d.length(), 1)
        q.setFromUnitVectors(up, d.normalize())
        m.compose(p, q, s)
        mesh.setMatrixAt(i++, m)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [half, length, step, steps])

  const chords: [number, number][] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half]
  ]
  return (
    <group position={frame.mid} quaternion={frame.q}>
      {chords.map(([x, z]) => (
        <mesh
          key={`${x}:${z}`}
          position={[x, 0, z]}
          material={trussMaterial}
          castShadow={castShadow}
          raycast={noRaycast}
        >
          <cylinderGeometry args={[0.024, 0.024, length, 8]} />
        </mesh>
      ))}
      <instancedMesh
        ref={braces}
        args={[undefined, trussMaterial, steps * 4]}
        castShadow={castShadow}
        raycast={noRaycast}
      >
        <cylinderGeometry args={[0.011, 0.011, 1, 5]} />
      </instancedMesh>
    </group>
  )
}

interface TrussRun {
  key: string
  from: THREE.Vector3
  to: THREE.Vector3
}

/** One horizontal truss per height/depth of hung fixtures, with towers down to the floor. */
export function trussRuns(stage: Stage, fixtures: Fixture[]): { trusses: TrussRun[]; pipes: TrussRun[] } {
  const rows = new Map<
    string,
    { y: number; z: number; minX: number; maxX: number; mount: Fixture['mount'] }
  >()
  for (const f of fixtures) {
    // Special effects stand on the floor, whatever a hand-edited file says.
    if (f.mount === 'sol' || isPyro(f.typeId)) continue
    const key = `${f.mount}:${Math.round(f.position.y * 10)}:${Math.round(f.position.z * 10)}`
    const row = rows.get(key)
    if (row) {
      row.minX = Math.min(row.minX, f.position.x)
      row.maxX = Math.max(row.maxX, f.position.x)
    } else {
      rows.set(key, {
        y: f.position.y,
        z: f.position.z,
        minX: f.position.x,
        maxX: f.position.x,
        mount: f.mount
      })
    }
  }
  const trusses: TrussRun[] = []
  const pipes: TrussRun[] = []
  for (const [key, r] of rows) {
    const left = Math.min(-stage.width / 2 - 0.4, r.minX - 0.5)
    const right = Math.max(stage.width / 2 + 0.4, r.maxX + 0.5)
    if (r.mount === 'perche') {
      const y = r.y + TRUSS_BOTTOM_OFFSET
      pipes.push({
        key,
        from: new THREE.Vector3(left, y, r.z),
        to: new THREE.Vector3(right, y, r.z)
      })
      continue
    }
    const y = r.y + TRUSS_CENTER_OFFSET
    trusses.push({
      key,
      from: new THREE.Vector3(left - TRUSS_SECTION / 2, y, r.z),
      to: new THREE.Vector3(right + TRUSS_SECTION / 2, y, r.z)
    })
    // Ground-support towers at both ends.
    for (const x of [left - TRUSS_SECTION, right + TRUSS_SECTION]) {
      trusses.push({
        key: `${key}:tower:${x}`,
        from: new THREE.Vector3(x, 0, r.z),
        to: new THREE.Vector3(x, y + TRUSS_SECTION / 2, r.z)
      })
    }
  }
  return { trusses, pipes }
}

// ---------------------------------------------------------------------------------------------

interface VenueProps {
  stage: Stage
  fixtures: Fixture[]
  settings: QualitySettings
}

/** Room, stage deck, decor and trusses. */
function VenueImpl({ stage, fixtures, settings }: VenueProps): React.JSX.Element {
  const { width, depth, trussHeight, venue, decor } = stage
  const outdoor = venue === 'plein-air'
  const backZ = backWallZ(stage)
  const roomW = venueWidth(stage)
  // The audience floor covers the crowd area (to the venue's audience depth) and the room
  // behind it.
  const roomFrontZ = VENUE_PRESETS[venue].audienceDepth + ROOM_BEHIND_AUDIENCE
  const wallH = trussHeight + 3
  const deckDepth = depth + BACK_WALL_GAP
  const shadows = settings.shadows

  const rig = useMemo(() => trussRuns(stage, fixtures), [stage, fixtures])

  const roof = useMemo(() => {
    if (!outdoor) return []
    // Outdoor stage roof: four towers and a perimeter truss above the rig.
    const y = trussHeight + 1.2
    const x = width / 2 + 0.9
    const z0 = 0.9
    const z1 = backZ + 0.3
    const v = (a: number, b: number, c: number): THREE.Vector3 => new THREE.Vector3(a, b, c)
    return [
      { key: 'tfl', from: v(-x, 0, z0), to: v(-x, y, z0) },
      { key: 'tfr', from: v(x, 0, z0), to: v(x, y, z0) },
      { key: 'tbl', from: v(-x, 0, z1), to: v(-x, y, z1) },
      { key: 'tbr', from: v(x, 0, z1), to: v(x, y, z1) },
      { key: 'rf', from: v(-x, y, z0), to: v(x, y, z0) },
      { key: 'rb', from: v(-x, y, z1), to: v(x, y, z1) },
      { key: 'rl', from: v(-x, y, z0), to: v(-x, y, z1) },
      { key: 'rr', from: v(x, y, z0), to: v(x, y, z1) }
    ]
  }, [outdoor, trussHeight, width, backZ])

  const curtain = useMemo(
    () => (decor === 'rideau' ? curtainGeometry(roomW, wallH) : null),
    [decor, roomW, wallH]
  )
  useLayoutEffect(() => () => curtain?.dispose(), [curtain])

  const brickMap = useMemo(() => {
    if (decor !== 'briques') return null
    const t = bricks().clone()
    t.repeat.set(roomW, wallH)
    t.needsUpdate = true
    return t
  }, [decor, roomW, wallH])
  useLayoutEffect(() => () => brickMap?.dispose(), [brickMap])

  return (
    <group>
      {/* Stage deck: glossy black floor, reflective in medium and high quality. */}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, 0, -deckDepth / 2]}
        receiveShadow
        raycast={noRaycast}
      >
        <planeGeometry args={[width + 1.2, deckDepth]} />
        {settings.reflections ? (
          <MeshReflectorMaterial
            key={settings.dpr}
            resolution={settings.dpr >= 2 ? 1024 : 512}
            blur={[400, 100]}
            mixBlur={1}
            mixStrength={4.5}
            mixContrast={1}
            roughness={0.7}
            metalness={0}
            depthScale={1}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#303237"
          />
        ) : (
          <meshStandardMaterial color="#303237" roughness={0.38} metalness={0.1} />
        )}
      </mesh>
      {/* Front edge of the stage and a gaffer line. */}
      <mesh position={[0, 0.01, 0.02]} material={deckEdge} raycast={noRaycast}>
        <boxGeometry args={[width + 1.2, 0.02, 0.06]} />
      </mesh>
      <mesh
        position={[0, 0.003, -0.25]}
        rotation-x={-Math.PI / 2}
        material={tapeMaterial}
        raycast={noRaycast}
      >
        <planeGeometry args={[width, 0.05]} />
      </mesh>

      {/* Audience floor. */}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, -0.002, roomFrontZ / 2 - 0.4]}
        receiveShadow
        raycast={noRaycast}
      >
        <planeGeometry args={[outdoor ? roomW * 3 : roomW, roomFrontZ + (outdoor ? 30 : 0)]} />
        <meshStandardMaterial color={outdoor ? '#16190f' : '#1e2024'} roughness={0.92} />
      </mesh>
      {/* Floor around the stage (sides and behind). */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.003, -deckDepth / 2]} raycast={noRaycast}>
        <planeGeometry args={[outdoor ? roomW * 3 : roomW, deckDepth + 0.2]} />
        <meshStandardMaterial color={outdoor ? '#14170e' : '#1a1c20'} roughness={0.95} />
      </mesh>

      {/* Back wall and decor. */}
      <mesh
        position={[0, wallH / 2, backZ - 0.05]}
        material={blackVelour}
        receiveShadow
        raycast={noRaycast}
      >
        <planeGeometry args={[roomW, wallH]} />
      </mesh>
      {brickMap && (
        <mesh position={[0, wallH / 2, backZ]} receiveShadow raycast={noRaycast}>
          <planeGeometry args={[roomW, wallH]} />
          <meshStandardMaterial
            map={brickMap}
            color="#8a8a8a"
            bumpMap={brickMap}
            bumpScale={2}
            roughness={0.95}
          />
        </mesh>
      )}
      {curtain && (
        <mesh
          geometry={curtain}
          position={[0, wallH / 2, backZ + 0.1]}
          receiveShadow
          raycast={noRaycast}
        >
          <meshPhysicalMaterial
            color="#4a0912"
            roughness={0.85}
            sheen={1}
            sheenRoughness={0.45}
            sheenColor="#ff5c70"
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {!outdoor && (
        <>
          {/* Side walls of the room. */}
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[(side * roomW) / 2, wallH / 2, (backZ + roomFrontZ) / 2]}
              rotation-y={-side * (Math.PI / 2)}
              material={roomWall}
              receiveShadow
              raycast={noRaycast}
            >
              <planeGeometry args={[roomFrontZ - backZ, wallH]} />
            </mesh>
          ))}
          {/* Black masking legs on both sides of the stage. */}
          {[-1, 1].flatMap((side) =>
            [0.3, 0.7].map((f) => (
              <mesh
                key={`${side}:${f}`}
                position={[side * (width / 2 + 0.9), (trussHeight + 1) / 2, -depth * f]}
                rotation-y={-side * (Math.PI / 2)}
                material={blackVelour}
                raycast={noRaycast}
              >
                <planeGeometry args={[1.2, trussHeight + 1]} />
              </mesh>
            ))
          )}
        </>
      )}

      {rig.trusses.map((t) => (
        <Truss key={t.key} from={t.from} to={t.to} castShadow={shadows} />
      ))}
      {roof.map((t) => (
        <Truss key={t.key} from={t.from} to={t.to} castShadow={shadows} />
      ))}
      {rig.pipes.map((p) => (
        <mesh
          key={p.key}
          position={[(p.from.x + p.to.x) / 2, p.from.y, p.from.z]}
          rotation-z={Math.PI / 2}
          material={trussMaterial}
          raycast={noRaycast}
        >
          <cylinderGeometry args={[0.025, 0.025, p.to.x - p.from.x, 10]} />
        </mesh>
      ))}
    </group>
  )
}

/** Re-renders only when the stage geometry, decor, hung fixtures or quality change. */
export const Venue = memo(
  VenueImpl,
  (a, b) => a.settings === b.settings && sameVenueInputs(a.stage, a.fixtures, b.stage, b.fixtures)
)
