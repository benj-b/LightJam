import { VENUE_PRESETS, venueWidth } from '../model/defaults'
import type { Beat, CrowdMode, Stage, VenueKind } from '../model/types'
import type { EnergyClass } from '../autoprog/energy'
import { CROWD_FRONT_Z, crowdPose, seededUnit, type CrowdPoseInput, type DanceContext, type Pose } from './dance'
import { headbangDrop, sceneMix, smooth } from './headbang'
import type { SectionScene } from './crowdScenes'

/**
 * What each person of the crowd does, as pure functions of the song position: its place on the
 * floor (pits, wall of death) and its pose. Nothing is allocated per call when `out` is given.
 */

const TAU = Math.PI * 2

/** Gap kept from the side walls and the back (the layout keeps the same one). */
const EDGE = 0.4
/** Largest pit per venue, metres. */
const PIT_RADIUS: Record<VenueKind, number> = { club: 2.1, salle: 3, 'plein-air': 4.2 }
/** People in the pit (the nearest to its centre join it), at most this share of the crowd. */
const PIT_PEOPLE: Record<VenueKind, number> = { club: 11, salle: 24, 'plein-air': 44 }
const PIT_SHARE = 0.4
/** A crowd too small for a pit of this many people has none. */
const PIT_MIN_PEOPLE = 6
/** Circle pit: outermost lane inside the edge, lane spacing, room per runner, metres. */
const LANE_EDGE = 0.45
const LANE_STEP = 0.55
const RUNNER_ROOM = 0.8
/** Metres run per felt beat. */
const RUN_SPEED = 1.6
/** Mosh pit: places drawn toward the centre (at least this much), shoves around them, metres. */
const MOSH_PACK = 0.85
const MOSH_SHOVE = 0.3
/** Wall of death: half width of the gap (at most), and how far the two sides go past each other. */
const WALL_GAP = 2.8
const WALL_CROSS = 0.15
/** The two sides run during the last felt beats. */
const WALL_RUN = 1.5
/** Felt beats to go from one scene to the next (places and poses), and into the pit of a wall. */
const FADE = 4
const WALL_FADE = 2

export interface CrowdField {
  n: number
  /** Usual places and orientation of the people. */
  x: Float32Array
  z: Float32Array
  yaw: Float32Array
  seed: Uint32Array
  halfW: number
  frontZ: number
  backZ: number
  venue: VenueKind
  /** Enough people for a pit. */
  pit: boolean
  cx: number
  cz: number
  radius: number
  /** 1 for the people of the pit. */
  inPit: Uint8Array
  /** Mosh pit: scale of their places about the centre. */
  pack: number
  /** Circle pit lane (radius) and starting angle of the people of the pit. */
  lane: Float32Array
  angle: Float32Array
  /** Paths (x) with people all along to carry someone. */
  rides: number[]
}

/** Prepares the pit of a crowd (once per layout). */
export function crowdField(
  stage: Stage,
  audienceDepth: number,
  x: Float32Array,
  z: Float32Array,
  yaw: Float32Array,
  seed: Uint32Array
): CrowdField {
  const n = x.length
  const halfW = venueWidth(stage) / 2 - EDGE
  const frontZ = CROWD_FRONT_Z
  const backZ = audienceDepth - EDGE
  const radius = Math.max(0, Math.min(PIT_RADIUS[stage.venue], (backZ - frontZ) / 2 - 0.2, halfW * 0.6))
  const cx = 0
  const cz = Math.min(frontZ + radius + 1, (frontZ + backZ) / 2)
  const f: CrowdField = {
    n, x, z, yaw, seed, halfW, frontZ, backZ, venue: stage.venue, pit: false, cx, cz, radius,
    pack: MOSH_PACK, inPit: new Uint8Array(n), lane: new Float32Array(n), angle: new Float32Array(n), rides: []
  }
  f.rides = ridePaths(f)
  const all = Array.from({ length: n }, (_, i) => ({
    i,
    r: Math.hypot(x[i] - cx, z[i] - cz),
    a: Math.atan2(z[i] - cz, x[i] - cx)
  })).sort((a, b) => a.r - b.r)
  const wanted = Math.min(PIT_PEOPLE[stage.venue], Math.floor(n * PIT_SHARE))
  if (wanted < PIT_MIN_PEOPLE) return f
  f.pit = true
  // Everyone standing in the circle, and the nearest others up to the wanted number.
  const people = all.filter((p, rank) => rank < wanted || p.r < radius)
  for (const p of people) f.inPit[p.i] = 1
  f.pack = Math.min(MOSH_PACK, (radius - MOSH_SHOVE - 0.05) / people[people.length - 1].r)
  // Lanes filled from the outside, by the outermost people; evenly spread along each lane.
  people.sort((a, b) => b.r - a.r)
  for (let from = 0, k = 0; from < people.length; k++) {
    const r = Math.max(0.4 * radius, radius - LANE_EDGE - k * LANE_STEP)
    const last = radius - LANE_EDGE - (k + 1) * LANE_STEP < 0.4 * radius
    const room = last ? people.length : Math.max(1, Math.floor((TAU * r) / RUNNER_ROOM))
    const lane = people.slice(from, from + room).sort((a, b) => a.a - b.a)
    lane.forEach((p, j) => {
      f.lane[p.i] = r
      f.angle[p.i] = lane[0].a + (TAU * j) / lane.length
    })
    from += lane.length
  }
  return f
}

/** Offsets from the usual place (metres) and orientation (radians), and pose of one person. */
export interface CrowdMove {
  dx: number
  dz: number
  turn: number
  /** As in `Pose`; `bend`: forward lean about the hips, `nod`: head pitch, radians. */
  lift: number
  sway: number
  headBob: number
  bend: number
  nod: number
  /** Arms, 0 hanging to 1 overhead (`armR` on the person's right). */
  armL: number
  armR: number
  /** Light held in the right hand, 0..1. */
  phone: number
}

export function newCrowdMove(): CrowdMove {
  return {
    dx: 0, dz: 0, turn: 0, lift: 0, sway: 0, headBob: 0, bend: 0, nod: 0, armL: 0, armR: 0, phone: 0
  }
}

function rest(o: CrowdMove): void {
  o.dx = o.dz = o.turn = o.lift = o.sway = o.headBob = o.bend = o.nod = 0
  o.armL = o.armR = o.phone = 0
}

/** `o` ← mix of `o` and `b` (share `k` of `b`). */
export function mixCrowdMove(o: CrowdMove, b: Readonly<CrowdMove>, k: number): CrowdMove {
  const j = 1 - k
  o.dx = o.dx * j + b.dx * k
  o.dz = o.dz * j + b.dz * k
  o.turn = o.turn * j + b.turn * k
  o.lift = o.lift * j + b.lift * k
  o.sway = o.sway * j + b.sway * k
  o.headBob = o.headBob * j + b.headBob * k
  o.bend = o.bend * j + b.bend * k
  o.nod = o.nod * j + b.nod * k
  o.armL = o.armL * j + b.armL * k
  o.armR = o.armR * j + b.armR * k
  o.phone = o.phone * j + b.phone * k
  return o
}

const frac = (v: number): number => v - Math.floor(v)
/** Seeded value in -1..1. */
const signed = (seed: number, k: number): number => seededUnit(seed, k) * 2 - 1
/** Turn from `yaw` to `heading` the short way. */
function turnTo(yaw: number, heading: number): number {
  const d = (heading - yaw) % TAU
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d
}

const poseIn: CrowdPoseInput = { beat: 0, energy: 'moyenne', free: false, moodEnergy: 0, seed: 0 }
const pose: Pose = { lift: 0, sway: 0, armsUp: 0, headBob: 0 }

function dance(o: CrowdMove, seed: number, c: Moment): void {
  poseIn.beat = c.beat
  poseIn.energy = c.energy
  poseIn.free = c.free
  poseIn.moodEnergy = c.moodEnergy
  poseIn.sec = c.sec
  poseIn.seed = seed
  crowdPose(poseIn, pose)
  o.lift = pose.lift
  o.sway = pose.sway
  o.headBob = pose.headBob
  o.armL = o.armR = pose.armsUp
}

/** One scene at the current instant: `since` is counted in felt beats from its section start. */
interface Moment {
  beat: Beat
  felt: number
  since: number
  /** Value of `since` where a running heading is within half a turn of the usual one. */
  wrapAt: number
  sec: number | undefined
  energy: EnergyClass
  free: boolean
  moodEnergy: number
  nodBeats: 1 | 2
}

const HEADBANG_SHARE = 0.8
const HORNS_SHARE = 0.15

function headbang(o: CrowdMove, seed: number, c: Moment): void {
  if (seededUnit(seed, 3) >= HEADBANG_SHARE) return dance(o, seed, c)
  const drop =
    (0.7 + 0.3 * seededUnit(seed, 1)) * headbangDrop(c.felt + 0.06 * signed(seed, 0), c.nodBeats)
  o.bend = 0.42 * drop
  o.nod = 0.9 * drop
  o.sway = 0.03 * signed(seed, 2)
  if (seededUnit(seed, 4) < HORNS_SHARE) o.armR = 0.9
}

function mosh(o: CrowdMove, f: CrowdField, i: number, c: Moment): void {
  const seed = f.seed[i]
  // A shove toward a new random spot every beat, each person on its own phase.
  const t = c.since + seededUnit(seed, 5) + 1
  const j = Math.floor(t)
  const g = smooth((t - j) / 0.6)
  const step = (k: number): number => {
    const a = signed(seed, 16 + 3 * (j - 1) + k)
    return a + (signed(seed, 16 + 3 * j + k) - a) * g
  }
  const bx = step(0)
  const bz = step(1)
  const lean = step(2)
  o.dx = (f.x[i] - f.cx) * (f.pack - 1) + bx * MOSH_SHOVE * Math.SQRT1_2
  o.dz = (f.z[i] - f.cz) * (f.pack - 1) + bz * MOSH_SHOVE * Math.SQRT1_2
  o.turn = 1.2 * bx
  o.sway = 0.22 * lean
  o.bend = 0.12 + 0.1 * bz
  o.lift = 0.16 * Math.sin(Math.PI * frac(t))
  o.armL = 0.35 + 0.25 * lean
  o.armR = 0.35 - 0.25 * lean
}

function circle(o: CrowdMove, f: CrowdField, i: number, c: Moment): void {
  const r = f.lane[i]
  const a = f.angle[i] + (RUN_SPEED * c.since) / r
  o.dx = f.cx + r * Math.cos(a) - f.x[i]
  o.dz = f.cz + r * Math.sin(a) - f.z[i]
  // Facing the way it runs, (−sin a, cos a): yaw −a. Counted on from `wrapAt` without wrapping
  // again, so that a blend with another scene never snaps by a turn.
  o.turn =
    turnTo(f.yaw[i], -(f.angle[i] + (RUN_SPEED * c.wrapAt) / r)) - (RUN_SPEED * (c.since - c.wrapAt)) / r
  const stride = Math.sin(TAU * (c.since + seededUnit(f.seed[i], 5)))
  o.bend = 0.18
  o.sway = 0.08 * stride + 0.06
  o.lift = 0.05 * Math.abs(stride)
  o.armL = 0.15 + 0.1 * stride
  o.armR = 0.15 - 0.1 * stride
}

const PHONE_SHARE = 0.65

function lights(o: CrowdMove, f: CrowdField, i: number, c: Moment): void {
  const seed = f.seed[i]
  // One wave every 4 beats (4 s without a tempo), travelling across the room.
  const t = c.free ? (c.sec ?? c.beat * 0.5) : c.felt
  o.sway = (0.09 + 0.04 * seededUnit(seed, 1)) * Math.sin((TAU * t) / 4 - 0.35 * f.x[i] + 0.4 * signed(seed, 0))
  if (seededUnit(seed, 6) < PHONE_SHARE) {
    o.armR = 0.86 + 0.08 * signed(seed, 7)
    o.phone = 1
  }
}

/** Splits the crowd about x = 0: `spread` 1 open, 0 usual places, negative past the middle. */
function wall(o: CrowdMove, f: CrowdField, i: number, spread: number, run: number, c: Moment): void {
  const x = f.x[i]
  const side = x !== 0 ? Math.sign(x) : seededUnit(f.seed[i], 7) < 0.5 ? -1 : 1
  const gap = Math.min(WALL_GAP, 0.3 * f.halfW)
  const d = Math.max(0.05, Math.abs(x) + spread * gap * (1 - Math.abs(x) / f.halfW))
  rest(o)
  o.dx = side * d - x
  o.turn = turnTo(f.yaw[i], -side * (Math.PI / 2))
  const stride = Math.sin(TAU * (c.felt + seededUnit(f.seed[i], 5)))
  o.bend = 0.05 + 0.25 * run
  o.lift = 0.08 * run * Math.abs(stride)
  o.headBob = (1 - run) * (0.5 + 0.5 * Math.cos(TAU * c.felt))
  o.armL = o.armR = 0.1 + 0.4 * run
}

function scene(o: CrowdMove, f: CrowdField, i: number, mode: CrowdMode, c: Moment): void {
  rest(o)
  const seed = f.seed[i]
  switch (mode) {
    case 'danse':
      return dance(o, seed, c)
    case 'calme': {
      const { free, moodEnergy } = c
      c.free = true
      c.moodEnergy = 0.3
      dance(o, seed, c)
      c.free = free
      c.moodEnergy = moodEnergy
      return
    }
    case 'lumieres':
      return lights(o, f, i, c)
    case 'headbang':
      return headbang(o, seed, c)
    case 'circle-pit':
      return f.pit && f.inPit[i] ? circle(o, f, i, c) : headbang(o, seed, c)
    case 'mosh-pit':
    case 'wall-of-death':
      return f.pit && f.inPit[i] ? mosh(o, f, i, c) : headbang(o, seed, c)
  }
}

const now: Moment = {
  beat: 0, felt: 0, since: 0, wrapAt: 0, sec: undefined, energy: 'moyenne', free: false, moodEnergy: 0, nodBeats: 1
}
const other = newCrowdMove()

function setMoment(c: Readonly<DanceContext>, beat: Beat, s: Readonly<SectionScene>, previous: boolean): void {
  now.beat = beat
  now.felt = c.felt
  now.since = c.felt - (previous ? c.prevSectionFeltStart : c.sectionFeltStart)
  // Wrapped where a blend starts: the section start, the end of the previous one, or the opening
  // of the next wall of death (once the first blend is over).
  now.wrapAt = 0
  if (previous) now.wrapAt = c.sectionFeltStart - c.prevSectionFeltStart
  else {
    const opening = c.sectionFeltEnd - c.sectionFeltStart - (c.nextScene?.wallLead ?? 0)
    if (c.nextScene && c.nextScene.wallLead > 0 && opening >= FADE && now.since >= opening) now.wrapAt = opening
  }
  now.sec = c.sec
  now.energy = previous ? c.prevEnergy : c.energy
  now.free = previous ? c.prevFree : c.free
  now.moodEnergy = c.moodEnergy
  now.nodBeats = s.nodBeats
}

/** Person `i` at the instant of `c`; `surfers` as filled by `surferAt` (`tilt` 0: not carried). */
export function crowdMove(
  f: CrowdField,
  i: number,
  c: Readonly<DanceContext>,
  beat: Beat,
  surfers: readonly Surfer[],
  out: CrowdMove
): CrowdMove {
  const { scene: here, prevScene: before, nextScene: after } = c
  setMoment(c, beat, here, false)
  scene(out, f, i, here.crowd, now)

  const fromWall = f.pit && here.wallLead > 0
  if (before && (fromWall || here.crowd !== 'danse' || before.crowd !== 'danse')) {
    const k = sceneMix(c, fromWall ? WALL_FADE : FADE)
    if (k < 1) {
      setMoment(c, beat, before, true)
      if (fromWall) wall(other, f, i, -WALL_CROSS, 1, now)
      else scene(other, f, i, before.crowd, now)
      mixCrowdMove(out, other, 1 - k)
    }
  }

  // The next section is a wall of death: open, wait, run.
  if (after && f.pit && after.wallLead > 0) {
    const left = c.sectionFeltEnd - c.felt
    if (left < after.wallLead) {
      const open = smooth((after.wallLead - left) / (after.wallLead / 2))
      const run = left < WALL_RUN ? 1 - left / WALL_RUN : 0
      setMoment(c, beat, here, false)
      wall(other, f, i, 1 - (1 + WALL_CROSS) * run * run, run, now)
      mixCrowdMove(out, other, open)
    }
  }

  for (let k = 0; k < surfers.length; k++) {
    const s = surfers[k]
    if (s.tilt <= 0) continue
    // The people around close in under the carried body, arms up.
    const gx = s.x - f.x[i] - out.dx
    const gz = s.z - f.z[i] - out.dz
    const gather = 0.5 * s.tilt * smooth((GATHER - Math.hypot(gx, gz)) / 0.9)
    out.dx += gx * gather
    out.dz += gz * gather
    const up = s.tilt * smooth((1.3 - Math.hypot(gx, gz) * (1 - gather)) / 0.6)
    if (up <= 0) continue
    out.armL += (1 - out.armL) * up
    out.armR += (1 - out.armR) * up
    out.bend *= 1 - up
    out.nod *= 1 - up
    out.lift *= 1 - up
  }
  return out
}

/** A person carried over the crowd: middle of the body, `tilt` 0 upright to 1 lying on its back. */
export interface Surfer {
  x: number
  y: number
  z: number
  tilt: number
  seed: number
}

export function newSurfer(): Surfer {
  return { x: 0, y: 0, z: 0, tilt: 0, seed: 0 }
}

/** People carried at once, at most. */
export function surferCount(venue: VenueKind): number {
  return venue === 'club' ? 1 : venue === 'salle' ? 2 : 4
}
export const MAX_SURFERS = 4

/** Felt beats between two rides of the same rank, and per ride. */
const RIDE_EVERY = 16
const RIDE = 8
const RIDE_LENGTH: Record<VenueKind, number> = { club: 4, salle: 7, 'plein-air': 10 }
/** Height of the carried body, just over the heads and under the raised hands. */
const RIDE_HEIGHT = 1.95
/** Too few people to carry anyone. */
const RIDE_MIN_PEOPLE = 15
/** People this close (metres) step toward a carried person: halfway, up to 0.9 m away. */
const GATHER = 1.8
/** Someone usually this close comes to hold the body; candidate paths are `PATH_STEP` apart. */
const HOLD = 1
const PATH_STEP = 0.2

const rideBack = (f: CrowdField): number => Math.min(f.backZ - 0.5, f.frontZ + RIDE_LENGTH[f.venue])
const rideWobble = (u: number): number => 0.25 * Math.sin((TAU * u) / 5)
const rideZ = (f: CrowdField, u: number): number =>
  rideBack(f) + (f.frontZ - rideBack(f)) * smooth(u / RIDE)

/** Paths held nearly all along, or else the best held one; none in a small crowd. */
function ridePaths(f: CrowdField): number[] {
  if (f.n < RIDE_MIN_PEOPLE) return []
  const reach = Math.min(VENUE_PRESETS[f.venue].width * 0.35, f.halfW - 1)
  const paths: { x: number; held: number }[] = []
  for (let x = -reach; x <= reach; x += PATH_STEP) {
    let held = 0
    for (let u = 0; u <= RIDE; u += 0.5) {
      const px = x + rideWobble(u)
      const pz = rideZ(f, u)
      for (let i = 0; i < f.n; i++) {
        if (Math.hypot(f.x[i] - px, f.z[i] - pz) < HOLD) {
          held++
          break
        }
      }
    }
    paths.push({ x, held })
  }
  const best = Math.max(...paths.map((p) => p.held))
  return paths.filter((p) => p.held >= Math.min(best, 0.94 * (2 * RIDE + 1))).map((p) => p.x)
}

/** Fills `out` with the `k`-th surfer; false (and `tilt` 0) when it is not being carried now. */
export function surferAt(f: CrowdField, k: number, c: Readonly<DanceContext>, out: Surfer): boolean {
  out.tilt = 0
  if (!c.scene.slams || f.rides.length === 0) return false
  const first = 2 + (k * RIDE_EVERY) / surferCount(f.venue)
  const t = c.felt - c.sectionFeltStart - first
  if (t < 0) return false
  const ride = Math.floor(t / RIDE_EVERY)
  const u = t - ride * RIDE_EVERY
  // Down before the section ends, or before the crowd opens for a wall of death.
  const end = c.sectionFeltEnd - c.sectionFeltStart - (f.pit ? (c.nextScene?.wallLead ?? 0) : 0)
  if (u >= RIDE || first + ride * RIDE_EVERY + RIDE > end) return false
  const seed = (ride * 7 + k) * 31 + 11
  // Taken up from the floor in one beat, put down at the barrier in the last one.
  const up = smooth(u) * smooth(RIDE - u)
  out.seed = seed
  out.tilt = up
  out.x = f.rides[Math.floor(seededUnit(seed, 0) * f.rides.length)] + rideWobble(u)
  out.z = rideZ(f, u)
  out.y = 0.9 + (RIDE_HEIGHT - 0.9 + 0.05 * Math.sin(TAU * c.felt)) * up
  return true
}
