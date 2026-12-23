import type { Fixture, FixtureGroup, Id, Mount, Stage, Vec3 } from '../model/types'
import { stageFront } from './placement'

/** Copies closer than this (metres) to a light at the same level would be on top of it. */
const SPACING = 0.3
/** Step (metres) tried to find room for copies. */
const STEP = 0.5

/** Rounded to the millimetre: sums of positions carry float noise. */
const mm = (v: number): number => Math.round(v * 1000) / 1000 + 0

export interface Movable {
  kind: 'member' | 'fixture'
  id: Id
  position: Vec3
  mount?: Mount
}

/**
 * Where the items go when they all move by (`dx`, `dz`): the move is shortened so that none
 * leaves the stage, and the items keep their places relative to each other. An item already
 * outside does not go farther. `hungKeepDepth`: hung lights only move sideways (3D view).
 */
export function moveTogether<T extends Movable>(
  items: T[],
  dx: number,
  dz: number,
  stage: Pick<Stage, 'width' | 'depth'>,
  hungKeepDepth = false
): Vec3[] {
  const keepsDepth = (i: Movable): boolean =>
    hungKeepDepth && i.kind === 'fixture' && i.mount !== 'sol'
  const within = (d: number, room: { min: number; max: number }[]): number => {
    const min = Math.max(...room.map((r) => Math.min(0, r.min)))
    const max = Math.min(...room.map((r) => Math.max(0, r.max)))
    return Math.min(max, Math.max(min, d))
  }
  const x = within(
    dx,
    items.map(({ position: p }) => ({ min: -stage.width / 2 - p.x, max: stage.width / 2 - p.x }))
  )
  const deep = items.filter((i) => !keepsDepth(i))
  const z =
    deep.length === 0
      ? 0
      : within(
          dz,
          deep.map(({ kind, position: p }) => ({
            min: -stage.depth - p.z,
            max: stageFront(kind) - p.z
          }))
        )
  return items.map((i) => ({
    x: x === 0 ? i.position.x : mm(i.position.x + x),
    y: i.position.y,
    z: z === 0 || keepsDepth(i) ? i.position.z : mm(i.position.z + z)
  }))
}

/** All at the depth of the first one. */
export function alignDepth(positions: Vec3[]): Vec3[] {
  return positions.map((p) => ({ ...p, z: positions[0].z }))
}

/**
 * Same gap between neighbours; both ends stay. Along the width of the stage, or along its depth
 * when the positions spread more that way.
 */
export function spaceEvenly(positions: Vec3[]): Vec3[] {
  if (positions.length < 3) return positions
  const span = (axis: 'x' | 'z'): number => {
    const v = positions.map((p) => p[axis])
    return Math.max(...v) - Math.min(...v)
  }
  const axis = span('x') >= span('z') ? 'x' : 'z'
  const order = positions.map((_, i) => i).sort((a, b) => positions[a][axis] - positions[b][axis])
  const first = positions[order[0]][axis]
  const gap = span(axis) / (positions.length - 1)
  const last = order.length - 1
  const out = [...positions]
  order.forEach((i, rank) => {
    if (rank > 0 && rank < last) out[i] = { ...positions[i], [axis]: mm(first + rank * gap) }
  })
  return out
}

/** Where copies of `copied` go: all shifted alike, next to their originals, on none of `all`. */
export function copyPositions(
  copied: Fixture[],
  all: Fixture[],
  stage: Pick<Stage, 'width' | 'depth'>
): Vec3[] {
  const items = copied.map(({ id, position }) => ({ kind: 'fixture' as const, id, position }))
  const free = (at: Vec3[]): boolean =>
    at.every((p) =>
      all.every(
        ({ position: o }) =>
          Math.abs(o.y - p.y) >= SPACING || Math.hypot(o.x - p.x, o.z - p.z) >= SPACING
      )
    )
  const tries = (size: number): number[] =>
    Array.from({ length: Math.floor(size / STEP) }, (_, k) => (k + 1) * STEP).flatMap((d) => [
      d,
      -d
    ])
  const shifts = [
    ...tries(stage.width).map((dx) => ({ dx, dz: 0 })),
    ...tries(stage.depth).map((dz) => ({ dx: 0, dz }))
  ]
  for (const { dx, dz } of shifts) {
    // Shortened by the edge of the stage, a move may still leave enough room.
    const at = moveTogether(items, dx, dz, stage)
    if (free(at)) return at
  }
  return moveTogether(items, STEP, 0, stage)
}

/** « Lyre fond 2 » → « Lyre fond 5 » when 2 to 4 are taken. */
export function copyName(name: string, taken: string[]): string {
  const base = name.replace(/\s+\d+$/, '')
  const used = new Set(taken)
  let n = 2
  while (used.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** The group with other lights; a count at the end of its name, « (×4) », follows. */
export function withFixtures(group: FixtureGroup, fixtureIds: Id[]): FixtureGroup {
  const count = `(×${group.fixtureIds.length})`
  const name = group.name.endsWith(count)
    ? `${group.name.slice(0, -count.length)}(×${fixtureIds.length})`
    : group.name
  return { ...group, name, fixtureIds }
}
