import * as THREE from 'three'

/** Lights held up by the crowd: one additive point per light, drawn in a single call. */

const SIZE = 32
/** Metres across the whole halo. */
const HALO = 0.55
const WARM = new THREE.Color('#fff1d6')
const COLD = new THREE.Color('#dbe7ff')

/** Small bright core in a soft halo. */
function haloTexture(): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = Math.hypot((x + 0.5) / SIZE - 0.5, (y + 0.5) / SIZE - 0.5) * 2
      const v = r >= 1 ? 0 : Math.min(1, 0.5 * (1 - r) ** 2 + (r < 0.35 ? 1 - (r / 0.35) ** 2 : 0))
      data.fill(Math.round(255 * v), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)
    }
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

let material: THREE.PointsMaterial | null = null

export function glowMaterial(): THREE.PointsMaterial {
  return (material ??= new THREE.PointsMaterial({
    size: HALO,
    map: haloTexture(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  }))
}

export function glowGeometry(people: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  for (const name of ['position', 'color']) {
    const a = new THREE.BufferAttribute(new Float32Array(people * 3), 3)
    a.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(name, a)
  }
  g.setDrawRange(0, 0)
  return g
}

/** Writes the `k`-th light; `level` 0..1, `tint` 0 cold (screen) to 1 warm (lighter). */
export function setGlow(g: THREE.BufferGeometry, k: number, p: THREE.Vector3, level: number, tint: number): void {
  const at = k * 3
  const position = g.attributes.position.array
  const color = g.attributes.color.array
  position[at] = p.x
  position[at + 1] = p.y
  position[at + 2] = p.z
  color[at] = level * (COLD.r + (WARM.r - COLD.r) * tint)
  color[at + 1] = level * (COLD.g + (WARM.g - COLD.g) * tint)
  color[at + 2] = level * (COLD.b + (WARM.b - COLD.b) * tint)
}

export function finishGlow(g: THREE.BufferGeometry, count: number, wasLit: boolean): void {
  g.setDrawRange(0, count)
  if (count === 0 && !wasLit) return
  g.attributes.position.needsUpdate = true
  g.attributes.color.needsUpdate = true
}
