import { useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { stageInterlude, stageLight } from '../setlist/stageInterlude'
import {
  AUDIENCE_LIGHT_LEVEL,
  HOUSE_LIGHT,
  houseLightLevel,
  pickPoolBeams,
  rigLevel,
  type BeamRegistry
} from './lightPool'

interface PoolProps {
  registry: BeamRegistry
  lights: number
  shadowCasters: number
}

/**
 * Fixed set of real spot lights, given each frame to the strongest visible beams. Mount it with
 * a key per quality level: the light count must never follow the fixtures (shader recompiles).
 * Fixtures that mount after the pool update their slot after it, so their light can lag by one
 * frame.
 */
export function LightPool({ registry, lights, shadowCasters }: PoolProps): React.JSX.Element {
  const spots = useRef<(THREE.SpotLight | null)[]>([])
  const targets = useRef<(THREE.Object3D | null)[]>([])
  const scratch = useRef({
    scores: new Float64Array(32),
    priorities: new Float64Array(32),
    used: 0,
    picked: new Int32Array(Math.max(1, lights))
  })

  useLayoutEffect(() => {
    for (let i = 0; i < lights; i++) {
      const light = spots.current[i]
      const target = targets.current[i]
      if (light && target) light.target = target
    }
  }, [lights])

  useFrame(() => {
    if (lights === 0) return
    const sc = scratch.current
    const slots = registry.slots
    if (sc.scores.length < slots.length) {
      // Grows only when fixtures are added, never per frame.
      const size = slots.length * 2
      sc.scores = new Float64Array(size)
      sc.priorities = new Float64Array(size)
      sc.used = 0
    }
    for (let i = 0; i < slots.length; i++) {
      sc.scores[i] = slots[i].score
      sc.priorities[i] = slots[i].priority
    }
    for (let i = slots.length; i < sc.used; i++) sc.scores[i] = 0
    sc.used = slots.length

    const count = pickPoolBeams(sc.scores, sc.priorities, lights, sc.picked)
    for (let k = 0; k < lights; k++) {
      const light = spots.current[k]
      const target = targets.current[k]
      if (!light || !target) continue
      if (k >= count) {
        light.intensity = 0
        light.shadow.autoUpdate = false
        continue
      }
      const s = slots[sc.picked[k]]
      light.position.set(s.origin.x, s.origin.y, s.origin.z)
      target.position.set(
        s.origin.x + s.direction.x * 5,
        s.origin.y + s.direction.y * 5,
        s.origin.z + s.direction.z * 5
      )
      light.color.setRGB(s.color.r, s.color.g, s.color.b, THREE.SRGBColorSpace)
      light.intensity = s.intensity
      light.angle = s.angle
      light.shadow.autoUpdate = true
    }
  })

  return (
    <>
      {Array.from({ length: lights }, (_, i) => (
        <group key={i}>
          <spotLight
            ref={(l) => {
              spots.current[i] = l
            }}
            intensity={0}
            penumbra={0.45}
            decay={2}
            distance={0}
            castShadow={i < shadowCasters}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
            shadow-camera-near={0.3}
            shadow-camera-far={40}
          />
          <object3D
            ref={(o) => {
              targets.current[i] = o
            }}
          />
        </group>
      ))}
    </>
  )
}

/** Time constant of the house light fade, seconds (keeps strobes from pumping it). */
const HOUSE_FADE = 0.6

/**
 * Dim house/work light (cool hemisphere and a faint fill from the audience). It keeps the stage,
 * decor and musicians readable when the rig is dark and dims as the show lights come up.
 */
export function HouseLights({
  registry,
  lamps
}: {
  registry: BeamRegistry
  /** Real lights are drawn, those over the audience included. */
  lamps: boolean
}): React.JSX.Element {
  const hemi = useRef<THREE.HemisphereLight>(null)
  const fill = useRef<THREE.DirectionalLight>(null)
  const level = useRef(1)

  useFrame((_, delta) => {
    const own = houseLightLevel(rigLevel(registry))
    const audience = stageInterlude()?.kind === 'public' ? stageLight().wait : 0
    const target = own + (AUDIENCE_LIGHT_LEVEL[lamps ? 'lamps' : 'alone'] - own) * audience
    level.current += (target - level.current) * (1 - Math.exp(-delta / HOUSE_FADE))
    if (hemi.current) hemi.current.intensity = HOUSE_LIGHT.hemisphere * level.current
    if (fill.current) fill.current.intensity = HOUSE_LIGHT.fill * level.current
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#aab4d0', '#202026', HOUSE_LIGHT.hemisphere]} />
      <directionalLight
        ref={fill}
        position={[2, 8, 14]}
        intensity={HOUSE_LIGHT.fill}
        color="#c4ccff"
      />
    </>
  )
}
