import { sectionSpot } from '../autoprog/spots'
import { FIXTURE_TYPES } from '../fixtures/library'
import type {
  Beat,
  Fixture,
  Id,
  Instrument,
  Member,
  Project,
  Section,
  SectionPlace,
  Song,
  Stage
} from '../model/types'
import { beatToSeconds } from '../time/beatGrid'
import { clampToStage, snap5cm } from './placement'
import {
  around,
  gap,
  roomOf,
  SAME_PLACE,
  sideDoor,
  TOP_SPEED,
  walkAlong,
  walkAt,
  type Disc,
  type Place,
  type Point,
  type Walk
} from './walking'

/** Where the musicians go during a song, section by section. */

export type Scene = Pick<Project, 'song' | 'stage' | 'members'> & {
  fixtures?: Fixture[]
}

/** From the edge of the stage to who stands at its front. */
const FRONT = 0.7
/** Beyond the side of the stage: out of sight. The next ones wait a little farther. */
const WINGS = 1.7
const WINGS_STEP = 0.6
/** Kept between the special effects of the edge and who comes to the front. */
const PYRO_GAP = 1
/** Farthest someone goes sideways to find room at the front. */
const ASIDE = 1.5
/** A shorter part leaves no time to go forward. */
const MIN_AUTO_SEC = 6
/** What stands on the floor before a singer. */
const MIC_STAND = { ahead: 0.42, radius: 0.32 }

/** Played on the floor: whoever leaves it plays no more. */
export const staysPut = (i: Instrument): boolean => i === 'batterie' || i === 'clavier'

const playedIn = ({ instrument, second }: Member, { id }: Section): Instrument =>
  second?.sections?.includes(id) ? second.instrument : instrument

/** Whether a light can follow someone to the front of the stage, from before them. */
const canFollow = (fixtures: Fixture[]): boolean =>
  fixtures.some(
    (f) => f.position.z > -FRONT && FIXTURE_TYPES[f.typeId]?.params.includes('movement')
  )

/**
 * Where a musician goes in a section when the user says nothing: whoever the spots are on in a
 * solo, or in an intro when the user put them on someone, comes to the front. Not away from an
 * instrument that stands on the floor, nor into the dark when no light can follow from the front.
 */
export function autoPlace(
  { song, members, fixtures = [] }: Scene,
  section: Section,
  member: Member
): 'place' | 'devant' {
  if (!song || (section.kind !== 'solo' && section.kind !== 'intro')) return 'place'
  if (sectionSpot(section, members)?.id !== member.id) return 'place'
  if (staysPut(playedIn(member, section)) || !canFollow(fixtures)) return 'place'
  const { grid } = song
  const lasts = beatToSeconds(grid, section.end) - beatToSeconds(grid, section.start)
  return lasts >= MIN_AUTO_SEC ? 'devant' : 'place'
}

/** Where a musician goes in a section: what the user chose, else what LightJam proposes. */
export const placeIn = (scene: Scene, section: Section, member: Member): SectionPlace =>
  section.moves?.[member.id] ?? autoPlace(scene, section, member)

const homeOf = ({ position, rotationY }: Member): Place => ({ ...position, yaw: rotationY })

/** Who is on which side of the stage, those nearest to its middle first. */
export function wingsOf(members: Member[], stage: Stage): Map<Id, Place> {
  const out = new Map<Id, Place>()
  const count = { '-1': 0, '1': 0 }
  const byMiddle = [...members].sort((a, b) => Math.abs(a.position.x) - Math.abs(b.position.x))
  for (const { id, position } of byMiddle) {
    // From the middle, by the side where fewer are.
    const side =
      Math.abs(position.x) > 0.3 ? Math.sign(position.x) : count['1'] > count['-1'] ? -1 : 1
    const rank = count[side as 1 | -1]++
    out.set(id, {
      x: side * (stage.width / 2 + WINGS + rank * WINGS_STEP),
      y: position.y,
      z: -stage.depth / 2,
      yaw: (side * Math.PI) / 2
    })
  }
  return out
}

/** At the front of the stage, before their own place, or beside it to keep clear of `discs` and flames. */
function frontOf(m: Member, discs: Disc[], fixtures: Fixture[], stage: Stage): Place {
  const z = Math.max(-FRONT, m.position.z)
  const flames = fixtures.filter(
    (f) => f.mount === 'sol' && FIXTURE_TYPES[f.typeId]?.params.includes('tir')
  )
  /** Metres missing around `x`. */
  const cramped = (x: number): number =>
    discs.reduce((sum, d) => sum + Math.max(0, d.radius + 0.45 - gap({ x, z }, d)), 0) +
    flames.reduce((sum, f) => sum + Math.max(0, PYRO_GAP - gap({ x, z }, f.position)), 0)
  let best = { x: m.position.x, cost: Infinity }
  for (let i = 0; i <= 2 * ASIDE * 10; i++) {
    // The nearest first, one side then the other.
    const aside = (Math.ceil(i / 2) / 10) * (i % 2 === 0 ? 1 : -1)
    const { x } = clampToStage('member', m.position.x + aside, z, stage)
    const cost = cramped(x)
    if (cost < best.cost - 1e-6) best = { x, cost }
    if (cost === 0) break
  }
  return { x: best.x, y: m.position.y, z, yaw: 0 }
}

/** What stands on the floor at a musician's own place, to be walked round. */
function ownDiscs(m: Member): Disc[] {
  if (staysPut(m.instrument)) return [roomOf(m)]
  if (m.instrument !== 'chant' && !m.sings) return []
  const { ahead, radius } = MIC_STAND
  const { x, z } = m.position
  const c = Math.cos(m.rotationY)
  const s = Math.sin(m.rotationY)
  return [{ x: x + ahead * s, z: z + ahead * c, radius }]
}

/** The way from `a` to `b`, by the side of an instrument on the floor at either end. */
export function wayFor(m: Member, a: Place, b: Place, discs: Disc[], stage: Stage): Point[] {
  const home = homeOf(m)
  const out = gap(a, home) < SAME_PLACE ? sideDoor(b, m, home, stage) : null
  const back = gap(b, home) < SAME_PLACE ? sideDoor(a, m, home, stage) : null
  const from = out ?? a
  const to = back ?? b
  return [
    a,
    ...(out ? [out] : []),
    ...around(from, to, [...discs, ...ownDiscs(m)], stage),
    ...(back ? [back] : []),
    b
  ]
}

/** From the start of a section: the walk to where the musician goes, and what is found there. */
interface Step {
  from: number
  walk: Walk | null
  at: Place
  /** 0 at their own place, 1 elsewhere: before and after the walk. */
  away: [number, number]
  /** Out of sight, before and after the walk. */
  out: [boolean, boolean]
}

export interface Move extends Place {
  leg: number
  moving: number
  /** 0 at their own place, 1 elsewhere, in between on the way. */
  away: number
  /** Out of the stage, and not on the way. */
  hidden: boolean
}

function moveOf(step: Step, sec: number): Move {
  const { walk, at, away, out } = step
  if (!walk || sec >= walk.until) return { ...at, leg: 0, moving: 0, away: away[1], hidden: out[1] }
  const { done, ...pose } = walkAt(walk, sec)
  return {
    ...pose,
    away: away[0] + (away[1] - away[0]) * done,
    hidden: out[0] && sec <= walk.from
  }
}

/** The steps of each musician who moves during the song. */
function plan(scene: Scene & { song: Song }): Map<Id, Step[]> {
  const { song, stage, members, fixtures = [] } = scene
  const out = new Map<Id, Step[]>()
  const { grid } = song
  if (grid.beatTimes.length < 2) return out
  const sections = [...song.sections].sort((a, b) => a.start - b.start)
  const wanted = sections.map((s) => new Map(members.map((m) => [m.id, placeIn(scene, s, m)])))
  const movers = members.filter((m) => wanted.some((w) => w.get(m.id) !== 'place'))
  if (movers.length === 0) return out
  const wings = wingsOf(members, stage)

  /** Where everyone is, or goes, in the section being looked at. */
  const now = new Map<Id, { place: SectionPlace; at: Place }>(
    members.map((m) => [m.id, { place: 'place', at: homeOf(m) }])
  )
  const discsBut = (m: Member): Disc[] =>
    members.flatMap((o) => {
      if (o === m) return []
      const { place, at } = now.get(o.id)!
      if (place === 'place') return [roomOf(o)]
      const there = { x: at.x, z: at.z, radius: 0.45 }
      // The instrument stays where it is.
      return staysPut(o.instrument) ? [roomOf(o), there] : [there]
    })

  sections.forEach((section, i) => {
    const from = Math.max(0, beatToSeconds(grid, section.start))
    const next = sections[i + 1]
    const lasts = next ? beatToSeconds(grid, next.start) - from : Infinity
    for (const m of movers) {
      const place = wanted[i].get(m.id)!
      const was = now.get(m.id)!
      if (JSON.stringify(place) === JSON.stringify(was.place)) continue
      const at =
        place === 'place'
          ? homeOf(m)
          : place === 'devant'
            ? frontOf(m, discsBut(m), fixtures, stage)
            : place === 'dehors'
              ? wings.get(m.id)!
              : { ...homeOf(m), ...clampToStage('member', place.x, place.z, stage) }
      now.set(m.id, { place, at })
      const steps = out.get(m.id) ?? []
      out.set(m.id, steps)
      const last = steps.at(-1)
      const isOut = place === 'dehors'
      const away = place === 'place' ? 0 : 1
      if (!last && isOut && i === 0) {
        // The song starts without them.
        steps.push({ from: -Infinity, walk: null, at, away: [1, 1], out: [true, true] })
        continue
      }
      // The last walk may not be over: they turn back from where they are.
      const before = last ? moveOf(last, from) : { ...homeOf(m), away: 0, hidden: false }
      const start = { x: before.x, y: before.y, z: before.z, yaw: before.yaw }
      // Whoever comes in was already turned to the stage.
      if (before.hidden) start.yaw += Math.PI
      const path = wayFor(m, start, at, discsBut(m), stage)
      const length = path.reduce((sum, p, k) => sum + (k > 0 ? gap(path[k - 1], p) : 0), 0)
      // A part too short: they hurry, and turn back when the next one starts.
      const walk = walkAlong(
        path,
        start,
        at,
        from,
        Math.max(lasts, length / (TOP_SPEED - 0.01)),
        false
      )
      steps.push({ from, walk, at, away: [before.away, away], out: [before.hidden, isOut] })
    }
  })
  return out
}

const plans = new WeakMap<Song, Scene & { steps: Map<Id, Step[]> }>()

function stepsOf(scene: Scene): Map<Id, Step[]> | null {
  const { song, stage, members, fixtures } = scene
  if (!song) return null
  const known = plans.get(song)
  if (known && known.stage === stage && known.members === members && known.fixtures === fixtures)
    return known.steps
  const steps = plan({ song, stage, members, fixtures })
  plans.set(song, { song, stage, members, fixtures, steps })
  return steps
}

/** Where a musician is at `beat`; null at their own place, as when nobody moves. */
export function moveAt(scene: Scene, id: Id, beat: Beat): Move | null {
  const steps = stepsOf(scene)?.get(id)
  if (!steps) return null
  const sec = beatToSeconds(scene.song!.grid, beat)
  let step: Step | undefined
  for (const s of steps) if (s.from <= sec) step = s
  if (!step) return null
  const move = moveOf(step, sec)
  return move.away === 0 && move.moving === 0 ? null : move
}

/** The place of a point of the plan: beyond the sides, out of the stage. */
export function placeAt(x: number, z: number, stage: Stage): SectionPlace {
  if (Math.abs(x) > stage.width / 2 + 0.3) return 'dehors'
  return clampToStage('member', snap5cm(x), snap5cm(z), stage)
}

/** Where each musician stands in a section, once there. */
export function placesIn(scene: Scene, section: Section): Map<Id, Point & { place: SectionPlace }> {
  const steps = stepsOf(scene)
  const { song, members } = scene
  const from = song ? beatToSeconds(song.grid, section.start) : 0
  return new Map(
    members.map((m) => {
      const step = steps?.get(m.id)?.findLast((s) => s.from <= from + 1e-6)
      const { x, z } = step?.at ?? m.position
      return [m.id, { x, z, place: placeIn(scene, section, m) }]
    })
  )
}
