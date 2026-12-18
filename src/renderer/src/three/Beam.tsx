import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react'
import * as THREE from 'three'
import type { BeamProps } from './beamProps'

/** Surfaces a beam can stop on, plus the length of a beam that hits nothing. */
export interface BeamBounds {
  backZ: number
  maxLength: number
}

export interface BeamHandle {
  /**
   * Updates the beam for this frame. `origin` is the fixture position in world space (the
   * parent group must be translated there, without rotation).
   */
  update(
    p: BeamProps,
    origin: THREE.Vector3,
    haze: number,
    time: number,
    camera: THREE.Camera,
    bounds: BeamBounds
  ): void
}

interface Props {
  segments: number
  /** Luminous intensity (candela) of the real spot light at full level. */
  power: number
  /** Size of the lens glow at full level, in metres. */
  haloSize: number
  /** Distance from the fixture origin to the lens along the beam, in metres. */
  lensOffset: number
  castShadow: boolean
  ref?: Ref<BeamHandle>
}

const DEG = Math.PI / 180
const noRaycast = (): void => {}

// ---------------------------------------------------------------------------------------------
// Shared resources

const coneCache = new Map<number, THREE.BufferGeometry>()

/** Open unit cone, apex at the origin, base of radius 1 at z = -1. Shared per segment count. */
function coneGeometry(segments: number): THREE.BufferGeometry {
  let g = coneCache.get(segments)
  if (!g) {
    g = new THREE.ConeGeometry(1, 1, segments, 1, true)
    g.translate(0, -0.5, 0)
    g.rotateX(Math.PI / 2)
    coneCache.set(segments, g)
  }
  return g
}

let spotGeometry: THREE.PlaneGeometry | null = null
/** Flat 2 × 2 square on the XZ plane. */
function floorSpotGeometry(): THREE.PlaneGeometry {
  if (!spotGeometry) {
    spotGeometry = new THREE.PlaneGeometry(2, 2)
    spotGeometry.rotateX(-Math.PI / 2)
  }
  return spotGeometry
}

let haloTexture: THREE.Texture | null = null
/** Soft radial glow drawn once on a canvas. */
function lensHaloTexture(): THREE.Texture {
  if (!haloTexture) {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.12, 'rgba(255,255,255,0.85)')
      g.addColorStop(0.35, 'rgba(255,255,255,0.25)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
    haloTexture = new THREE.CanvasTexture(canvas)
    haloTexture.colorSpace = THREE.SRGBColorSpace
  }
  return haloTexture
}

// ---------------------------------------------------------------------------------------------
// Shaders

const coneVertex = /* glsl */ `
varying float vAxial;
varying vec3 vViewNormal;
varying vec3 vViewPos;
varying vec3 vWorldPos;
void main() {
  vAxial = -position.z;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vec4 view = viewMatrix * world;
  vViewPos = view.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * view;
}
`

const coneFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uLength;
uniform float uEndFade;
uniform float uTime;
varying float vAxial;
varying vec3 vViewNormal;
varying vec3 vViewPos;
varying vec3 vWorldPos;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

void main() {
  vec3 n = normalize(vViewNormal);
  vec3 v = normalize(-vViewPos);
  // The light path through the cone volume is longest where the surface faces the viewer.
  float core = pow(abs(dot(n, v)), 1.4);
  float d = vAxial * uLength;
  // Scattering decays along the beam; a beam that hits nothing fades out at its end.
  float axial = exp(-d / 18.0) * (1.0 - uEndFade * smoothstep(0.55, 1.0, vAxial));
  float apex = smoothstep(0.0, 0.25, d);
  vec3 drift = vec3(uTime * 0.07, uTime * 0.12, uTime * 0.05);
  float haze = 0.55 + 0.6 * noise(vWorldPos * 0.8 + drift) + 0.25 * noise(vWorldPos * 2.3 - drift);
  float a = uOpacity * core * axial * apex * haze;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`

const spotVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const spotFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = uOpacity * smoothstep(1.0, 0.7, r) * (0.55 + 0.45 * (1.0 - r * r));
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`

function additiveShader(
  vertexShader: string,
  fragmentShader: string,
  extra: Record<string, THREE.IUniform>
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, ...extra },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false
  })
}

// ---------------------------------------------------------------------------------------------

/**
 * Volumetric-looking light beam: additive open cone with haze, floor spot where it meets y = 0,
 * lens glow and the real spot light that lights the scene.
 */
export function Beam({
  segments,
  power,
  haloSize,
  lensOffset,
  castShadow,
  ref
}: Props): React.JSX.Element {
  const cone = useRef<THREE.Mesh>(null)
  const spot = useRef<THREE.Mesh>(null)
  const halo = useRef<THREE.Sprite>(null)
  const light = useRef<THREE.SpotLight>(null)
  const target = useRef<THREE.Object3D>(null)

  const res = useMemo(() => {
    const coneMat = additiveShader(coneVertex, coneFragment, {
      uLength: { value: 1 },
      uEndFade: { value: 1 },
      uTime: { value: 0 }
    })
    const spotMat = additiveShader(spotVertex, spotFragment, {})
    spotMat.polygonOffset = true
    spotMat.polygonOffsetFactor = -2
    const haloMat = new THREE.SpriteMaterial({
      map: lensHaloTexture(),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false
    })
    return {
      coneMat,
      spotMat,
      haloMat,
      color: new THREE.Color(),
      dir: new THREE.Vector3(),
      toCamera: new THREE.Vector3(),
      down: new THREE.Vector3(0, 0, -1)
    }
  }, [])

  useEffect(
    () => () => {
      res.coneMat.dispose()
      res.spotMat.dispose()
      res.haloMat.dispose()
    },
    [res]
  )

  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      update(p, origin, haze, time, camera, bounds) {
        const { coneMat, spotMat, haloMat, color, dir, toCamera, down } = res
        const c = cone.current
        const s = spot.current
        const h = halo.current
        const l = light.current
        const t = target.current
        if (!c || !s || !h || !l || !t) return

        if (!p.visible) {
          c.visible = false
          s.visible = false
          h.visible = false
          l.intensity = 0
          return
        }

        color.setRGB(p.color.r, p.color.g, p.color.b, THREE.SRGBColorSpace)
        dir.set(p.direction.x, p.direction.y, p.direction.z)
        const half = Math.min(p.angleDeg / 2, 80) * DEG
        const tanHalf = Math.tan(half)

        // Where the beam stops: floor, back wall or nowhere.
        const tFloor = dir.y < -1e-4 ? origin.y / -dir.y : Infinity
        const tBack = dir.z < -1e-4 ? (origin.z - bounds.backZ) / -dir.z : Infinity
        const length = Math.max(0.05, Math.min(tFloor, tBack, bounds.maxLength))
        const hitsSurface = length < bounds.maxLength

        // Thin beams concentrate their light, wide ones spread it.
        const angleFactor = Math.min(1.6, Math.max(0.25, Math.sqrt(10 / Math.max(p.angleDeg, 1))))
        c.visible = true
        c.quaternion.setFromUnitVectors(down, dir)
        const radius = length * tanHalf
        c.scale.set(radius, radius, length)
        coneMat.uniforms.uColor.value.copy(color)
        coneMat.uniforms.uOpacity.value = p.opacity * (0.1 + 0.9 * haze) * angleFactor * 0.55
        coneMat.uniforms.uLength.value = length
        coneMat.uniforms.uEndFade.value = hitsSurface ? 0 : 1
        coneMat.uniforms.uTime.value = time

        // Floor spot: ellipse at the intersection with y = 0 (ignores haze).
        if (tFloor <= length + 1e-6) {
          const rf = tFloor * tanHalf
          const sinElevation = -dir.y
          const stretch = Math.min(6, 1 / Math.max(sinElevation, 0.15))
          s.visible = true
          s.position.set(dir.x * tFloor, 0.004 - origin.y, dir.z * tFloor)
          s.rotation.set(0, Math.atan2(dir.x, dir.z), 0)
          s.scale.set(rf, 1, rf * stretch)
          spotMat.uniforms.uColor.value.copy(color)
          spotMat.uniforms.uOpacity.value =
            (p.opacity * 0.9) / (1 + rf * rf * 0.12) / Math.sqrt(stretch)
        } else {
          s.visible = false
        }

        // Lens glow, strongest when looking into the lens.
        toCamera.copy(camera.position).sub(origin).normalize()
        const facing = Math.max(0, dir.dot(toCamera))
        h.visible = true
        h.position.copy(dir).multiplyScalar(lensOffset)
        const size = haloSize * (0.35 + 0.65 * p.opacity) * (0.6 + 0.6 * facing)
        h.scale.set(size, size, 1)
        haloMat.color.copy(color)
        haloMat.opacity = p.opacity * (0.12 + 0.88 * facing * facing)

        l.color.copy(color)
        l.intensity = power * p.opacity
        l.angle = Math.min(half * 1.1, Math.PI / 2 - 0.01)
        t.position.copy(dir).multiplyScalar(5)
      }
    }),
    [res, power, haloSize, lensOffset]
  )

  return (
    <group>
      <mesh
        ref={cone}
        geometry={coneGeometry(segments)}
        material={res.coneMat}
        raycast={noRaycast}
        renderOrder={2}
        visible={false}
        dispose={null}
      />
      <mesh
        ref={spot}
        geometry={floorSpotGeometry()}
        material={res.spotMat}
        raycast={noRaycast}
        renderOrder={1}
        visible={false}
        dispose={null}
      />
      <sprite
        ref={halo}
        material={res.haloMat}
        raycast={noRaycast}
        renderOrder={3}
        visible={false}
      />
      <spotLight
        ref={light}
        intensity={0}
        penumbra={0.45}
        decay={2}
        distance={0}
        castShadow={castShadow}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-near={0.3}
        shadow-camera-far={40}
      />
      <object3D ref={target} />
    </group>
  )
}
