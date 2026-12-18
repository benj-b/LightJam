import { describe, expect, it } from 'vitest'
import {
  BeamRegistry,
  createBeamSlot,
  houseLightLevel,
  pickPoolBeams,
  TYPE_PRIORITY
} from '../../src/renderer/src/three/lightPool'
import { LIGHT_POOL } from '../../src/renderer/src/three/quality'

function pick(scores: number[], priorities: number[], n: number): number[] {
  const out = new Int32Array(Math.max(n, 1))
  const count = pickPoolBeams(scores, priorities, n, out)
  return Array.from(out.subarray(0, count))
}

describe('pickPoolBeams', () => {
  it('picks the N strongest beams, strongest first', () => {
    expect(pick([0.2, 0.9, 0.5, 0.7], [0, 0, 0, 0], 2)).toEqual([1, 3])
  })

  it('ignores invisible beams (score <= 0)', () => {
    expect(pick([0, 0.4, 0, -1], [0, 0, 0, 0], 3)).toEqual([1])
  })

  it('picks nothing when n is 0', () => {
    expect(pick([1, 1], [0, 0], 0)).toEqual([])
  })

  it('breaks ties by type priority, then by index (stable)', () => {
    expect(pick([0.5, 0.5, 0.5, 0.5], [3, 0, 1, 0], 3)).toEqual([1, 3, 2])
    expect(pick([0.5, 0.5, 0.5], [0, 0, 0], 2)).toEqual([0, 1])
  })

  it('writes into the given array without allocating a result', () => {
    const out = new Int32Array(4)
    const count = pickPoolBeams([0.1, 0.3], [0, 0], 4, out)
    expect(count).toBe(2)
    expect(Array.from(out.subarray(0, 2))).toEqual([1, 0])
  })
})

describe('TYPE_PRIORITY', () => {
  it('ranks wash, spot and beam fixtures before strobes and blinders', () => {
    for (const t of ['lyre-wash', 'lyre-spot', 'lyre-beam'] as const) {
      expect(TYPE_PRIORITY[t]).toBeLessThan(TYPE_PRIORITY.strobe)
      expect(TYPE_PRIORITY[t]).toBeLessThan(TYPE_PRIORITY.blinder)
    }
  })
})

describe('LIGHT_POOL', () => {
  it('matches the ruling', () => {
    expect(LIGHT_POOL).toEqual({
      basse: { lights: 0, shadowCasters: 0 },
      moyenne: { lights: 6, shadowCasters: 0 },
      haute: { lights: 12, shadowCasters: 4 }
    })
  })
})

describe('BeamRegistry', () => {
  it('adds and removes slots', () => {
    const r = new BeamRegistry()
    const a = createBeamSlot()
    const b = createBeamSlot()
    r.add(a)
    r.add(b)
    expect(r.slots).toEqual([a, b])
    r.remove(a)
    expect(r.slots).toEqual([b])
  })
})

describe('houseLightLevel', () => {
  it('is full when the rig is dark and dims as the rig lights up', () => {
    expect(houseLightLevel(0)).toBe(1)
    expect(houseLightLevel(1)).toBeLessThan(1)
    expect(houseLightLevel(100)).toBeCloseTo(0.3)
  })
})
