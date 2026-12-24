import type { Beat, Id, Member, Project, Song } from '../model/types'
import { DanceContextTracker } from '../anim/dance'
import { newPlayingPose, playingPose } from '../anim/playing'
import { moveAt, wayFor, wingsOf } from '../stage/moves'
import {
  around,
  gap,
  roomOf,
  SAME_PLACE,
  sideDoor,
  walkAlong,
  type Place,
  type Walk
} from '../stage/walking'
import { secondsToBeat } from '../time/beatGrid'
import { ARRIVE_SEC, OUT_SEC } from './interlude'
import type { Transition } from './setlist'

export { walkAt, type Walk, type WalkPose } from '../stage/walking'

type Scene = Pick<Project, 'song' | 'stage' | 'members'> & Partial<Pick<Project, 'fixtures'>>

/** The last instant of a song that still belongs to one of its parts. */
export function lastBeat(song: Song): Beat {
  const end = secondsToBeat(song.grid, song.durationSec)
  const parts = Math.max(-Infinity, ...song.sections.map((s) => s.end))
  return Math.min(end, Number.isFinite(parts) ? parts : end) - 1e-3
}

/** Its first instant: the grid may count beats before the sound starts. */
export const firstBeat = (song: Song): Beat => secondsToBeat(song.grid, 0)

const nameOf = (m: Member): string => `${m.instrument}:${(m.name ?? '').trim().toLowerCase()}`

/** For each member of `after`, by id, the same person in `before`. */
export function matchMembers(before: Member[], after: Member[]): Map<Id, Member> {
  const left = new Set(before)
  const out = new Map<Id, Member>()
  const pair = (same: (a: Member, b: Member) => boolean): void => {
    for (const b of after) {
      if (out.has(b.id)) continue
      const a = [...left].find((m) => same(m, b))
      if (!a) continue
      left.delete(a)
      out.set(b.id, a)
    }
  }
  pair((a, b) => a.id === b.id)
  pair((a, b) => nameOf(a) === nameOf(b))
  return out
}

/** Where `member` is at `beat`: at its place, beside it, or at its second instrument. */
function standing(
  scene: Scene,
  member: Member,
  beat: Beat
): Place & { mic: boolean; swapped: boolean; hidden: boolean } {
  const { song, stage } = scene
  // Older data may lack the list.
  const second = member.second && { ...member.second, sections: member.second.sections ?? [] }
  const ctx = new DanceContextTracker().at(song, beat)
  const move = moveAt(scene, member.id, beat)
  const pose = playingPose(
    { member: { ...member, second }, ctx, stage, seed: 0, away: move?.away },
    newPlayingPose()
  )
  const mic = pose.micInHand
  const swapped = pose.atSecond >= 0.5 && member.second?.instrument !== 'clavier'
  if (move)
    return { x: move.x, y: move.y, z: move.z, yaw: move.yaw, mic, swapped, hidden: move.hidden }
  const { position, rotationY } = member
  const c = Math.cos(rotationY)
  const s = Math.sin(rotationY)
  return {
    x: position.x + pose.offset.x * c + pose.offset.z * s,
    y: position.y,
    z: position.z - pose.offset.x * s + pose.offset.z * c,
    yaw: rotationY,
    mic,
    swapped,
    hidden: false
  }
}

/**
 * The walks of `after`'s members from where the last song left them. They leave at `from`, when
 * the stage has changed, and are there by `until`. `jumps`: someone changes place or instrument
 * without walking, which must not be seen.
 */
export function planWalks(
  before: { project: Scene; beat: Beat },
  after: Scene,
  from: number,
  until: number
): { walks: Map<Id, Walk>; jumps: boolean } {
  const walks = new Map<Id, Walk>()
  let jumps = false
  const same = matchMembers(before.project.members, after.members)
  for (const m of after.members) {
    const was = same.get(m.id)
    if (!was) continue
    const start = standing(before.project, was, before.beat)
    const end = standing(after, m, after.song ? firstBeat(after.song) : 0)
    if (start.swapped || end.swapped) jumps ||= start.swapped !== end.swapped
    if (gap(start, end) < SAME_PLACE) continue
    const discs = after.members.filter((o) => o !== m).map(roomOf)
    const door = sideDoor(start, m, end, after.stage)
    // Also round the instrument itself, when its near side is not the one taken.
    const path = door
      ? [start, ...around(start, door, [...discs, roomOf(m)], after.stage), door, end]
      : [start, ...around(start, end, discs, after.stage), end]
    const walk = walkAlong(path, start, end, from, until - from, start.mic)
    if (walk) walks.set(m.id, start.hidden ? { ...walk, enters: true } : walk)
    else jumps = true
  }
  return { walks, jumps }
}

/** The room taken by all but one. */
const othersOf = (members: Member[], m: Member): ReturnType<typeof roomOf>[] =>
  members.filter((o) => o !== m).map(roomOf)

/** Everyone still on the stage at `beat` walks off it, by their side, between `from` and `until`. */
export function planLeaving(
  { project, beat }: { project: Scene; beat: Beat },
  from: number,
  until: number
): Map<Id, Walk> {
  const { members, stage } = project
  const wings = wingsOf(members, stage)
  const walks = new Map<Id, Walk>()
  for (const m of members) {
    const start = standing(project, m, beat)
    if (start.hidden) continue
    const end = wings.get(m.id)!
    const path = wayFor(m, start, end, othersOf(members, m), stage)
    const walk = walkAlong(path, start, end, from, until - from, false)
    if (walk) walks.set(m.id, { ...walk, leaves: true })
  }
  return walks
}

/** Everyone who starts the song on the stage walks onto it, there by `until`. */
export function planEntering(
  after: Scene,
  from: number,
  until: number
): { walks: Map<Id, Walk>; jumps: boolean } {
  const { members, stage, song } = after
  const wings = wingsOf(members, stage)
  const walks = new Map<Id, Walk>()
  let jumps = false
  for (const m of members) {
    const end = standing(after, m, song ? firstBeat(song) : 0)
    if (end.hidden) continue
    const wing = wings.get(m.id)!
    const start = { ...wing, yaw: wing.yaw + Math.PI }
    const path = wayFor(m, start, end, othersOf(members, m), stage)
    const walk = walkAlong(path, start, end, from, until - from, false)
    if (walk) walks.set(m.id, { ...walk, enters: true })
    else jumps = true
  }
  return { walks, jumps }
}

/** Who changes place during a transition, and whether the light and the time let them be seen. */
export function moves(
  before: Pick<Scene, 'stage' | 'members'>,
  after: Pick<Scene, 'stage' | 'members'>,
  { kind, sec, leave }: Transition
): { names: string[]; seen: boolean } {
  if (leave) return { names: [], seen: true }
  const same = matchMembers(before.members, after.members)
  const moving = after.members.filter((m) => {
    const was = same.get(m.id)
    return was && gap(was.position, m.position) >= SAME_PLACE
  })
  const names = moving.map((m) => m.name)
  if (names.length === 0 || kind === 'noir') return { names, seen: false }
  const scene = { ...before, song: null }
  const { walks } = planWalks(
    { project: scene, beat: 0 },
    { ...after, song: null },
    OUT_SEC,
    sec - ARRIVE_SEC
  )
  return { names, seen: moving.every((m) => walks.has(m.id)) }
}
