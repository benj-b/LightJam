import * as THREE from 'three'
import type { Beard as BeardStyle, HairStyle } from '@core/model/types'
import type { LookMaterials } from './materialCache'
import { Limb } from './Limb'
import { HEAD_CENTER_Y, type BodyShapeProps } from './memberProps'

/**
 * Look of a figure: hair and beard (drawn inside the head group, so they follow the nod; head
 * centre at (0, HEAD_CENTER_Y, 0.01)), and the female silhouette's hips and chest.
 */

const HEAD: [number, number, number] = [0, HEAD_CENTER_Y, 0.01]
const TAU = Math.PI * 2

/** Hair cap over the skull, tilted back so the hairline is high on the forehead. */
function Cap({
  radius,
  theta,
  tilt,
  material,
  segments = [8, 6]
}: {
  radius: number
  theta: number
  tilt: number
  material: THREE.Material
  segments?: [number, number]
}): React.JSX.Element {
  return (
    <mesh position={HEAD} rotation-x={tilt} material={material} castShadow>
      <sphereGeometry args={[radius, segments[0], segments[1], 0, TAU, 0, theta]} />
    </mesh>
  )
}

/**
 * Hair hanging behind and beside the face (open toward the front): from the head centre down to
 * `bottom` (head-group y), flaring to `flare`.
 */
function Hanging({
  bottom,
  flare,
  material
}: {
  bottom: number
  flare: number
  material: THREE.Material
}): React.JSX.Element {
  const height = HEAD_CENTER_Y - bottom
  // Cylinder angle 0 is +z (the face): leave ±70° open in front.
  const open = (70 * Math.PI) / 180
  return (
    <mesh position={[0, bottom + height / 2, -0.005]} material={material} castShadow>
      <cylinderGeometry args={[0.132, flare, height, 9, 1, true, open, TAU - open * 2]} />
    </mesh>
  )
}

export function Hair({
  style,
  material
}: {
  style: HairStyle
  material: THREE.Material
}): React.JSX.Element {
  switch (style) {
    case 'rase':
      return <Cap radius={0.124} theta={1.45} tilt={-0.45} material={material} segments={[10, 8]} />
    case 'court':
      return <Cap radius={0.132} theta={1.75} tilt={-0.6} material={material} />
    case 'mi-long':
      return (
        <group>
          <Cap radius={0.134} theta={1.7} tilt={-0.5} material={material} />
          <Hanging bottom={0.03} flare={0.142} material={material} />
        </group>
      )
    case 'long':
      return (
        <group>
          <Cap radius={0.134} theta={1.7} tilt={-0.5} material={material} />
          <Hanging bottom={-0.16} flare={0.17} material={material} />
        </group>
      )
    case 'queue':
      return (
        <group>
          <Cap radius={0.132} theta={1.8} tilt={-0.55} material={material} />
          <mesh position={[0, 0.19, -0.13]} material={material}>
            <icosahedronGeometry args={[0.035, 0]} />
          </mesh>
          <Limb
            from={[0, 0.17, -0.15]}
            to={[0, -0.06, -0.21]}
            radius={0.04}
            material={material}
            radial={6}
            castShadow
          />
        </group>
      )
  }
}

function Moustache({ material }: { material: THREE.Material }): React.JSX.Element {
  return (
    <mesh position={[0, 0.158, 0.122]} rotation-z={Math.PI / 2} material={material}>
      <capsuleGeometry args={[0.016, 0.06, 2, 6]} />
    </mesh>
  )
}

/** Short beard: a shell over the jaw and chin (front ±55°, from the cheeks down). */
function Jaw({ material }: { material: THREE.Material }): React.JSX.Element {
  // Sphere angle phi = π/2 is +z (the face).
  const half = (55 * Math.PI) / 180
  return (
    <mesh position={HEAD} material={material} castShadow>
      <sphereGeometry args={[0.124, 6, 3, Math.PI / 2 - half, half * 2, 1.72, 1.0]} />
    </mesh>
  )
}

export function Beard({
  beard,
  material
}: {
  beard: BeardStyle
  material: THREE.Material
}): React.JSX.Element | null {
  switch (beard) {
    case 'aucune':
      return null
    case 'moustache':
      return <Moustache material={material} />
    case 'courte':
      return (
        <group>
          <Moustache material={material} />
          <Jaw material={material} />
        </group>
      )
    case 'longue':
      return (
        <group>
          <Moustache material={material} />
          <Jaw material={material} />
          {/* Long beard over the chin, pointing down and a little forward */}
          <mesh
            position={[0, 0.04, 0.085]}
            rotation-x={Math.PI - 0.3}
            material={material}
            castShadow
          >
            <coneGeometry args={[0.08, 0.2, 6]} />
          </mesh>
        </group>
      )
  }
}

/** Hips (bottom colour) and chest (top colour) of the female silhouette, upper-body frame. */
export function FemaleShape({
  shape,
  hip,
  shoulderY,
  materials
}: {
  shape: BodyShapeProps
  hip: number
  shoulderY: number
  materials: LookMaterials
}): React.JSX.Element | null {
  if (!shape.hips) return null
  const depth = 0.68
  return (
    <group>
      <mesh
        position={[0, hip + 0.06, 0]}
        scale={[1, 1, 0.75]}
        material={materials.bottom}
        castShadow
      >
        <cylinderGeometry args={[shape.hips.top, shape.hips.bottom, 0.24, 8]} />
      </mesh>
      {shape.chest &&
        [-1, 1].map((s) => (
          <mesh
            key={s}
            position={[s * 0.058, shoulderY - 0.21, shape.torsoRadius * depth - 0.025]}
            material={materials.top}
          >
            <icosahedronGeometry args={[0.05, 1]} />
          </mesh>
        ))}
    </group>
  )
}
