import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { leaned, setLean } from '../../src/renderer/src/three/figure/lean'
import type { V3 } from '@core/anim/playing'

describe('leaned', () => {
  it('moves a point as the upper-body group does (bend about x after sway about z, at the hips)', () => {
    const hip = 0.92
    for (const [bend, sway] of [[0, 0.1], [0.35, 0], [0.3, -0.06]]) {
      const g = new THREE.Group()
      g.position.set(0, hip, 0)
      g.rotation.set(bend, 0, sway)
      g.updateMatrixWorld()
      const want = new THREE.Vector3(0.2, 1.4 - hip, 0.12).applyMatrix4(g.matrixWorld)
      const out: V3 = [0, 0, 0]
      leaned(out, 0.2, 1.4, 0.12, setLean({ hip: 0, cs: 1, ss: 0, cb: 1, sb: 0 }, hip, sway, bend))
      expect(out[0]).toBeCloseTo(want.x, 9)
      expect(out[1]).toBeCloseTo(want.y, 9)
      expect(out[2]).toBeCloseTo(want.z, 9)
    }
  })
})
