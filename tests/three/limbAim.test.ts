import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

/**
 * Counts every Vector3 / Quaternion built through the `three` module seen by the helper, so that
 * the per-frame calls can be checked for allocations.
 */
const made = vi.hoisted(() => ({ vectors: 0, quaternions: 0 }))
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class CountedVector3 extends actual.Vector3 {
    constructor(x?: number, y?: number, z?: number) {
      super(x, y, z)
      made.vectors++
    }
  }
  class CountedQuaternion extends actual.Quaternion {
    constructor(x?: number, y?: number, z?: number, w?: number) {
      super(x, y, z, w)
      made.quaternions++
    }
  }
  return { ...actual, Vector3: CountedVector3, Quaternion: CountedQuaternion }
})

const { aimLimb } = await import('../../src/renderer/src/three/figure/limbAim')

const up = (o: THREE.Object3D): THREE.Vector3 =>
  new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion)

describe('aimLimb', () => {
  beforeEach(() => {
    made.vectors = 0
    made.quaternions = 0
  })

  it('puts the object at the midpoint, its local +y from `from` to `to`, y-scaled to the length', () => {
    const o = new THREE.Object3D()
    aimLimb(o, [0.2, 1.4, 0], [0.5, 1.0, 0.4], 0.5)
    expect(o.position.x).toBeCloseTo(0.35, 12)
    expect(o.position.y).toBeCloseTo(1.2, 12)
    expect(o.position.z).toBeCloseTo(0.2, 12)
    const dir = new THREE.Vector3(0.3, -0.4, 0.4).normalize()
    expect(up(o).distanceTo(dir)).toBeLessThan(1e-9)
    expect(o.scale.y).toBeCloseTo(Math.hypot(0.3, 0.4, 0.4) / 0.5, 12)
    expect(o.scale.x).toBe(1)
    expect(o.scale.z).toBe(1)
  })

  it('handles a segment pointing straight down (opposite of +y)', () => {
    const o = new THREE.Object3D()
    aimLimb(o, [0, 1, 0], [0, 0.4, 0], 0.3)
    expect(up(o).distanceTo(new THREE.Vector3(0, -1, 0))).toBeLessThan(1e-9)
    expect(o.scale.y).toBeCloseTo(2, 12)
    expect(o.position.y).toBeCloseTo(0.7, 12)
  })

  it('re-aims the same object (no state kept from the previous call)', () => {
    const o = new THREE.Object3D()
    aimLimb(o, [0, 0, 0], [1, 0, 0], 1)
    aimLimb(o, [0, 0, 0], [0, 0, 2], 1)
    expect(up(o).distanceTo(new THREE.Vector3(0, 0, 1))).toBeLessThan(1e-9)
    expect(o.scale.y).toBeCloseTo(2, 12)
    expect(o.position.z).toBeCloseTo(1, 12)
  })

  it('a zero-length segment keeps the orientation and does not produce NaN', () => {
    const o = new THREE.Object3D()
    aimLimb(o, [0, 0, 0], [0, 0, 1], 1)
    aimLimb(o, [0.3, 0.3, 0.3], [0.3, 0.3, 0.3], 1)
    expect(up(o).distanceTo(new THREE.Vector3(0, 0, 1))).toBeLessThan(1e-9)
    expect(o.position.x).toBeCloseTo(0.3, 12)
    expect(Number.isFinite(o.scale.y) && o.scale.y > 0).toBe(true)
  })

  it('allocates no Vector3 or Quaternion across 1000 calls, and keeps the object’s own', () => {
    const o = new THREE.Object3D()
    const { position, quaternion, scale } = o
    made.vectors = 0
    made.quaternions = 0
    for (let i = 0; i < 1000; i++) {
      const a = i / 1000
      aimLimb(o, [Math.cos(a), 1, Math.sin(a)], [a, -a, 2 * a - 1], 0.3)
    }
    expect(made.vectors).toBe(0)
    expect(made.quaternions).toBe(0)
    expect(o.position).toBe(position)
    expect(o.quaternion).toBe(quaternion)
    expect(o.scale).toBe(scale)
  })
})
