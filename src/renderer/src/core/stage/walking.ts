import type { Instrument, Member, Stage } from '../model/types'
import { clampToStage } from './placement'

export interface Point {
  x: number
  z: number
}

/** Where a musician stands, in the room. */
export interface Place extends Point {
  y: number
  yaw: number
}

/** A musician on the way from a place to the next. Times on one clock: the interlude, or the song. */
export interface Walk {
  from: number
  until: number
  start: Place
  end: Place
  /** Corners of the way, both ends included, and the distance walked at each. */
  path: Point[]
  at: number[]
  /** The microphone in the hand when the last song ended goes back with its singer. */
  mic: boolean
  /** Comes from out of the stage, or goes there: not seen before, or after. */
  enters?: true
  leaves?: true
}

export interface WalkPose extends Place {
  /** Swing of the legs about the hips, radians (the left one; the right one is opposite). */
  leg: number
  /** 0 standing, 1 walking. */
  moving: number
  /** Share of the way done. */
  done: number
}

/** Metres per second: at ease, and at most. */
export const SPEED = 1.3
export const TOP_SPEED = 3
/** Seconds to get going, and to stop. */
const EASE_SEC = 0.35
/** Closer than this is not a move. */
export const SAME_PLACE = 0.05
/** Length of a step, and the swing that makes one with legs this long. */
const STEP = 0.65
const SWING = 0.36
/** The way turns within this distance around a corner, and from and to the places. */
const TURN = 0.35

/** Room taken around each player: its centre ahead of them, and the radius left free. */
const ROOM: Record<Instrument, { ahead: number; radius: number }> = {
  batterie: { ahead: 0.35, radius: 1.15 },
  clavier: { ahead: 0.45, radius: 0.75 },
  chant: { ahead: 0.2, radius: 0.5 },
  guitare: { ahead: 0, radius: 0.45 },
  basse: { ahead: 0, radius: 0.45 },
  autre: { ahead: 0, radius: 0.45 }
}

export interface Disc extends Point {
  radius: number
}

/** The room a player takes, instrument included. */
export function roomOf(m: Member): Disc {
  const { ahead, radius } = ROOM[m.instrument] ?? ROOM.autre
  return {
    x: m.position.x + ahead * Math.sin(m.rotationY),
    z: m.position.z + ahead * Math.cos(m.rotationY),
    radius
  }
}

export const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z)

/** The corners between `a` and `b` that go round the discs (neither end in one). */
export function around(a: Point, b: Point, discs: Disc[], stage: Stage): Point[] {
  const length = gap(a, b)
  if (length < SAME_PLACE) return []
  const ux = (b.x - a.x) / length
  const uz = (b.z - a.z) / length
  let hit: Disc | null = null
  let first = Infinity
  for (const d of discs) {
    if (gap(a, d) < d.radius || gap(b, d) < d.radius) continue
    const along = (d.x - a.x) * ux + (d.z - a.z) * uz
    const off = Math.abs((d.x - a.x) * uz - (d.z - a.z) * ux)
    if (along <= 0 || along >= length || off >= d.radius || along >= first) continue
    hit = d
    first = along
  }
  if (!hit) return []
  const { x, z, radius } = hit
  // On the side the straight line already passes; behind the player when it goes through.
  const side = (x - a.x) * uz - (z - a.z) * ux
  const away = Math.abs(side) > 1e-6 ? Math.sign(side) : ux > 0 ? -1 : 1
  // Outside the circle by enough for both legs of the corner to clear it.
  const reach = radius * 1.35
  const corner = clampToStage('member', x - uz * away * reach, z + ux * away * reach, stage)
  const others = discs.filter((d) => d !== hit)
  return [...around(a, corner, others, stage), corner, ...around(corner, b, others, stage)]
}

/** A player whose instrument stands on the floor is reached by the side, not through it. */
export function sideDoor(
  from: Point,
  m: Pick<Member, 'instrument'>,
  end: Place,
  stage: Stage
): Point | null {
  if (m.instrument !== 'clavier' && m.instrument !== 'batterie') return null
  const fx = Math.sin(end.yaw)
  const fz = Math.cos(end.yaw)
  const dx = from.x - end.x
  const dz = from.z - end.z
  if (dx * fx + dz * fz <= 0) return null
  // The musician's left is (fz, -fx).
  const near = dx * fz - dz * fx >= 0 ? 1 : -1
  const reach = m.instrument === 'batterie' ? 1.4 : 0.9
  const door = (side: number): Point => ({
    x: end.x + side * reach * fz - 0.2 * fx,
    z: end.z - side * reach * fx - 0.2 * fz
  })
  const onStage = (p: Point): boolean => gap(p, clampToStage('member', p.x, p.z, stage)) === 0
  // Near the edge of the stage, by the other side.
  const by = [door(near), door(-near)].find(onStage)
  if (by) return by
  const { x, z } = door(near)
  return clampToStage('member', x, z, stage)
}

/** The walk along `path`, at ease, faster when there is less than `sec` for it; null when it cannot be. */
export function walkAlong(
  path: Point[],
  start: Place,
  end: Place,
  from: number,
  sec: number,
  mic: boolean
): Walk | null {
  const at = [0]
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + gap(path[i - 1], path[i]))
  const length = at[at.length - 1]
  const time = Math.min(length / SPEED, sec)
  if (!(time > 0) || length / time > TOP_SPEED) return null
  return { from, until: from + time, start, end, path, at, mic }
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

function pointAt({ path, at }: Walk, d: number): Point {
  let i = 1
  while (i < path.length - 1 && at[i] < d) i++
  const leg = at[i] - at[i - 1]
  const k = leg > 0 ? clamp01((d - at[i - 1]) / leg) : 1
  return {
    x: path[i - 1].x + (path[i].x - path[i - 1].x) * k,
    z: path[i - 1].z + (path[i].z - path[i - 1].z) * k
  }
}

/** `a` turned toward `b` the short way, by the share `k`. */
function turned(a: number, b: number, k: number): number {
  const d = b - a
  return a + Math.atan2(Math.sin(d), Math.cos(d)) * k
}

/** Where the musician is on the way at `now`. */
export function walkAt(w: Walk, now: number): WalkPose {
  const length = w.at[w.at.length - 1]
  const sec = w.until - w.from
  const u = clamp01((now - w.from) / sec)
  // Steady, but for the ends.
  const r = Math.min(0.5, EASE_SEC / sec)
  const top = 1 / (1 - r)
  const done =
    u < r
      ? (top * u * u) / (2 * r)
      : u > 1 - r
        ? 1 - (top * (1 - u) ** 2) / (2 * r)
        : top * (u - r / 2)
  const d = done * length
  const moving = clamp01(Math.min(u, 1 - u) / r)

  const turn = Math.min(TURN, length / 3)
  const back = pointAt(w, d - turn / 2)
  const next = pointAt(w, d + turn / 2)
  let yaw = Math.atan2(next.x - back.x, next.z - back.z)
  yaw = turned(w.start.yaw, yaw, clamp01(d / turn))
  yaw = turned(yaw, w.end.yaw, clamp01((d - (length - turn)) / turn))
  return {
    ...pointAt(w, d),
    y: w.start.y + (w.end.y - w.start.y) * done,
    yaw,
    leg: SWING * moving * Math.sin((Math.PI * d) / STEP),
    moving,
    done
  }
}
