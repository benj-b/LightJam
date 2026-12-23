import { describe, expect, it } from 'vitest'
import {
  alignDepth,
  copyName,
  copyPositions,
  mirrorPan,
  mirrorPlaces,
  moveTogether,
  spaceEvenly,
  withFixtures,
  withMirrored,
  type Movable
} from '@core/stage/arrange'
import type { Fixture, Vec3 } from '@core/model/types'

const stage = { width: 10, depth: 7 }
const at = (x: number, z: number, y = 6): Vec3 => ({ x, y, z })
const light = (id: string, position: Vec3, mount: 'pont' | 'sol' = 'pont'): Movable => ({
  kind: 'fixture',
  id,
  position,
  mount
})
const fixture = (id: string, position: Vec3): Fixture => ({
  id,
  typeId: 'lyre-wash',
  name: id,
  role: 'mobile-wash',
  position,
  aim: { pan: 0, tilt: -90 },
  mount: 'pont',
  dmx: { universe: 1, address: 1, modeId: '14ch' }
})

describe('moveTogether', () => {
  it('moves all alike', () => {
    expect(moveTogether([light('a', at(0, -2)), light('b', at(2, -3))], 1, 0.5, stage)).toEqual([
      at(1, -1.5),
      at(3, -2.5)
    ])
  })

  it('stops all together at the edge: their gaps stay', () => {
    expect(moveTogether([light('a', at(0, -2)), light('b', at(4, -6))], 9, -9, stage)).toEqual([
      at(1, -3),
      at(5, -7)
    ])
  })

  it('a member stops at the edge of the stage, a light may go half a metre farther', () => {
    const member: Movable = { kind: 'member', id: 'm', position: at(0, -1, 0) }
    expect(moveTogether([member], 0, 9, stage)[0].z).toBe(0)
    expect(moveTogether([light('a', at(0, -1))], 0, 9, stage)[0].z).toBe(0.5)
  })

  it('an item already outside does not hold the others, and may come back', () => {
    const items = [light('a', at(7, -2)), light('b', at(0, -2))]
    expect(moveTogether(items, 1, 0, stage).map((p) => p.x)).toEqual([7, 0])
    expect(moveTogether(items, -1, 0, stage).map((p) => p.x)).toEqual([6, -1])
  })

  it('in the 3D, a hung light keeps its depth', () => {
    const items = [light('a', at(0, -6)), light('b', at(0, -2, 0.2), 'sol')]
    expect(moveTogether(items, 1, 1, stage, true)).toEqual([at(1, -6), at(1, -1, 0.2)])
  })
})

describe('arranging', () => {
  it('aligns on the depth of the first', () => {
    expect(alignDepth([at(0, -2), at(3, -5)])).toEqual([at(0, -2), at(3, -2)])
  })

  it('spaces evenly between both ends, whatever the order', () => {
    expect(spaceEvenly([at(4, -2), at(-4, -2), at(-3, -2)]).map((p) => p.x)).toEqual([4, -4, 0])
  })

  it('spaces along the depth when the lights are one behind the other', () => {
    expect(spaceEvenly([at(5, -6), at(5, -1), at(5, 0)]).map((p) => p.z)).toEqual([-6, -3, 0])
  })
})

describe('copies', () => {
  it('go next to their originals, all shifted alike', () => {
    const all = [fixture('a', at(-2, -2)), fixture('b', at(2, -2))]
    expect(copyPositions(all, all, stage)).toEqual([at(-1.5, -2), at(2.5, -2)])
  })

  it('stay on the stage, and on no other light', () => {
    const all = [fixture('a', at(5, -2)), fixture('b', at(4.5, -2))]
    expect(copyPositions([all[0]], all, stage)).toEqual([at(4, -2)])
  })

  it('take the next free number', () => {
    expect(copyName('Lyre fond 2', ['Lyre fond 1', 'Lyre fond 2', 'Lyre fond 3'])).toBe(
      'Lyre fond 4'
    )
    expect(copyName('Ma lyre', ['Ma lyre'])).toBe('Ma lyre 2')
  })

  it('the count in the name of a group follows', () => {
    const g = { id: 'G', name: 'Lyres fond (×2)', fixtureIds: ['a', 'b'] }
    expect(withFixtures(g, ['a', 'b', 'c']).name).toBe('Lyres fond (×3)')
    expect(withFixtures({ ...g, name: 'Mes lyres' }, ['a']).name).toBe('Mes lyres')
  })
})

describe('mirror', () => {
  it.each([
    [30, -30],
    [-150, 150],
    [180, 180],
    [0, 0]
  ])('pan %d → %d', (pan, mirrored) => expect(mirrorPan(pan)).toBe(mirrored))

  it('across the middle; none for a light in the middle, nor for one that has its pair', () => {
    const all = [
      fixture('a', at(-3, -2)),
      fixture('b', at(-1, -2)),
      fixture('milieu', at(0.1, -2)),
      fixture('c', at(1, -2)),
      // Same place on the plan, but on the floor.
      fixture('d', at(3, -2, 0))
    ]
    const places = mirrorPlaces(all, all)
    expect([...places]).toEqual([
      ['a', at(3, -2)],
      ['d', at(-3, -2, 0)]
    ])
  })

  it('a group goes on across the stage', () => {
    const all = [fixture('a', at(-3, -2)), fixture('b', at(-1, -2)), fixture('x', at(0, -5))]
    const copies = new Map([
      ['a', 'A'],
      ['b', 'B']
    ])
    expect(withMirrored(['a', 'b', 'x'], copies, all)).toEqual(['a', 'b', 'B', 'A', 'x'])
    expect(withMirrored(['b', 'a'], copies, all)).toEqual(['A', 'B', 'b', 'a'])
    expect(withMirrored(['x'], copies, all)).toEqual(['x'])
  })
})
