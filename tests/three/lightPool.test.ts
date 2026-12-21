import { describe, expect, it } from 'vitest'
import {
  BeamRegistry,
  createBeamSlot,
  HOUSE_LIGHT,
  houseLightLevel,
  pickNearestLit,
  pickPoolBeams,
  rigLevel,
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
  it('is full for a dark rig: no fixtures, or fixtures all at 0', () => {
    const r = new BeamRegistry()
    expect(houseLightLevel(rigLevel(r))).toBe(1)
    r.add(createBeamSlot())
    r.add(createBeamSlot())
    expect(houseLightLevel(rigLevel(r))).toBe(1)
  })

  it('dims as the rig lights up, down to the minimum level', () => {
    expect(houseLightLevel(0.5)).toBeLessThan(1)
    expect(houseLightLevel(2)).toBeLessThan(houseLightLevel(1))
    expect(houseLightLevel(26)).toBeCloseTo(HOUSE_LIGHT.minLevel)
    expect(houseLightLevel(-1)).toBe(1)
  })

  it('keeps the house light strong enough for a readable dark stage', () => {
    // Values chosen for a deck pixel of ~35-60/255 in Face view (see the task 12 report).
    expect(HOUSE_LIGHT).toEqual({ hemisphere: 4.5, fill: 5.5, minLevel: 0.2 })
  })
})

describe('rigLevel', () => {
  it('sums the levels of the visible beams', () => {
    const r = new BeamRegistry()
    const a = createBeamSlot()
    const b = createBeamSlot()
    a.score = 0.5
    b.score = 0.25
    r.add(a)
    r.add(b)
    expect(rigLevel(r)).toBeCloseTo(0.75)
  })
})

describe('pickNearestLit', () => {
  const nearest = (levels: number[], xs: number[], zs: number[], n: number): number[] => {
    const out = new Int32Array(Math.max(n, 1))
    const count = pickNearestLit(levels, xs, zs, 0, -3, n, out)
    return Array.from(out.slice(0, count))
  }

  it('gives the lights to the lit flames nearest the stage centre', () => {
    // Flames at x = -4, -1, 1, 4 on the front edge; the centre is (0, -3).
    const xs = [-4, -1, 1, 4]
    const zs = [0.3, 0.3, 0.3, 0.3]
    expect(nearest([1, 1, 1, 1], xs, zs, 2)).toEqual([1, 2])
    expect(nearest([1, 0, 1, 1], xs, zs, 2)).toEqual([2, 0])
    expect(nearest([0, 0, 0, 0.5], xs, zs, 2)).toEqual([3])
    expect(nearest([1, 1, 1, 1], xs, zs, 0)).toEqual([])
  })
})
