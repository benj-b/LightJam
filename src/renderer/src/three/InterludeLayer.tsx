import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Stage } from '@core/model/types'
import { VENUE_PRESETS } from '@core/model/defaults'
import { stageInterlude, stageLight } from '../setlist/stageInterlude'
import { createBeamSlot, type BeamRegistry } from './lightPool'
import { noRaycast } from './selection'

const vertex = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`
const fragment = /* glsl */ `
uniform float uDark;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uDark); }
`

/** Black over the whole picture, by the share the interlude asks for. */
export function Blackout(): React.JSX.Element {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(() => ({ uDark: { value: 0 } }), [])
  useFrame(() => {
    const { dark } = stageLight()
    if (mesh.current) mesh.current.visible = dark > 0
    if (material.current) material.current.uniforms.uDark.value = dark
  })
  return (
    <mesh ref={mesh} visible={false} frustumCulled={false} renderOrder={1e6} raycast={noRaycast}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={vertex}
        fragmentShader={fragment}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  )
}

/** Lamps over the audience: across the room, in rows from the stage to the back. */
const ACROSS = [-0.55, 0, 0.55]
const ROWS = [0.3, 0.75]
const LAMP_CD = 260

/** « Lumière sur le public »: real lights taken from the pool, which the dim rig leaves free. */
export function AudienceLights({
  stage,
  registry
}: {
  stage: Stage
  registry: BeamRegistry
}): null {
  const slots = useRef(ACROSS.flatMap(() => ROWS.map(createBeamSlot)))
  const { width, trussHeight, venue } = stage
  useLayoutEffect(() => {
    const height = Math.max(4, trussHeight)
    const { audienceDepth } = VENUE_PRESETS[venue]
    slots.current.forEach((s, i) => {
      s.origin = {
        x: ACROSS[i % ACROSS.length] * width,
        y: height,
        z: ROWS[Math.floor(i / ACROSS.length)] * audienceDepth
      }
      s.color = { r: 1, g: 0.82, b: 0.6 }
      s.angle = 0.8
      registry.add(s)
    })
    const added = slots.current
    return () => added.forEach((s) => registry.remove(s))
  }, [registry, width, trussHeight, venue])
  useFrame(() => {
    const k = stageInterlude()?.kind === 'public' ? stageLight().wait : 0
    const lamps = slots.current
    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[i]
      lamp.score = k
      lamp.intensity = LAMP_CD * k
    }
  })
  return null
}
