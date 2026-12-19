import type {
  Fixture,
  FixtureGroup,
  FixtureTypeId,
  Instrument,
  Member,
  Stage,
  Vec3
} from '@core/model/types'

/** Types that hang from the truss when added from the library (as in the kits); others stand on the floor. */
const HANGING_TYPES: ReadonlySet<FixtureTypeId> = new Set([
  'par-led',
  'lyre-wash',
  'lyre-spot',
  'strobe'
])

/** Height of a fixture standing on the floor (as in the kits). */
const FLOOR_Y = 0.2
/** Members closer than this (metres, top view) count as overlapping. */
const MEMBER_SPACING = 1.2
/** Fixtures closer than this (metres) at the same level count as stacked. */
const FIXTURE_SPACING = 0.3

const round2 = (v: number): number => Math.round(v * 100) / 100

export function hangs(typeId: FixtureTypeId): boolean {
  return HANGING_TYPES.has(typeId)
}

/**
 * Where a fixture added from the library goes: stage centre, at truss height for hanging
 * types or on the floor, shifted sideways (0, +0.5, −0.5, +1 m…) past fixtures already there.
 */
export function fixtureDropPosition(
  typeId: FixtureTypeId,
  stage: Stage,
  fixtures: Fixture[]
): Vec3 {
  const y = hangs(typeId) ? stage.trussHeight : FLOOR_Y
  const z = round2(-stage.depth / 2)
  const taken = (x: number): boolean =>
    fixtures.some(
      (f) =>
        Math.abs(f.position.y - y) < 0.5 &&
        Math.abs(f.position.x - x) < FIXTURE_SPACING &&
        Math.abs(f.position.z - z) < FIXTURE_SPACING
    )
  const maxSteps = Math.floor(stage.width / 2 / 0.5)
  for (let i = 0; i <= maxSteps * 2; i++) {
    const k = Math.ceil(i / 2)
    const x = i % 2 === 1 ? k * 0.5 : -k * 0.5
    if (!taken(x)) return { x: x === 0 ? 0 : x, y, z }
  }
  return { x: 0, y, z }
}

/**
 * Spot for a new member: fixed slots spread over the stage (front row first, the drummer at
 * the back centre first), the first one at least MEMBER_SPACING away from everybody.
 */
export function memberSlot(stage: Stage, members: Member[], instrument: Instrument): Vec3 {
  const w = stage.width
  const d = stage.depth
  const front = -d * 0.3
  const mid = -d * 0.5
  const back = -d * 0.75
  const slots: [number, number][] = [
    [0, front],
    [-0.3 * w, front],
    [0.3 * w, front],
    [0, back],
    [-0.3 * w, mid],
    [0.3 * w, mid],
    [-0.18 * w, back],
    [0.18 * w, back],
    [-0.4 * w, back],
    [0.4 * w, back],
    [-0.15 * w, mid],
    [0.15 * w, mid]
  ]
  if (instrument === 'batterie') slots.unshift([0, back])
  const free = (x: number, z: number): boolean =>
    members.every((m) => Math.hypot(m.position.x - x, m.position.z - z) >= MEMBER_SPACING)
  for (const [x, z] of slots) if (free(x, z)) return { x: round2(x), y: 0, z: round2(z) }
  // Crowded stage: scan a 0.5 m grid, front to back.
  for (let z = -0.5; z >= -d + 0.5; z -= 0.5)
    for (let x = -w / 2 + 0.5; x <= w / 2 - 0.5; x += 0.5)
      if (free(x, z)) return { x: round2(x), y: 0, z: round2(z) }
  return { x: 0, y: 0, z: round2(mid) }
}

/** « Groupe n » with the first n not already used, starting at the group count + 1. */
export function nextGroupName(groups: FixtureGroup[]): string {
  const names = new Set(groups.map((g) => g.name))
  let n = groups.length + 1
  while (names.has(`Groupe ${n}`)) n++
  return `Groupe ${n}`
}
