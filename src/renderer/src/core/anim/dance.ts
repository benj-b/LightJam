import type {
  Beat,
  Id,
  Instrument,
  MoodId,
  Quality,
  Section,
  SectionKind,
  Song,
  Stage,
  Vec3,
  VenueKind
} from '../model/types'
import { VENUE_PRESETS, venueWidth } from '../model/defaults'
import { MOODS } from '../analysis/mood'
import { sectionEnergyClasses, type EnergyClass } from '../autoprog/energy'
import { sectionMoods } from '../autoprog/moods'
import { beatsPerBarAt, beatToSeconds } from '../time/beatGrid'
import { DEFAULT_SCENE, sectionScenes, type SectionScene } from './crowdScenes'

/**
 * Dance poses of the musicians and the crowd, as pure functions of the song position.
 * Everything is deterministic: a paused playhead holds the pose of its beat.
 */

/** lift in metres (≥ 0), sway in radians (sideways lean), armsUp and headBob 0..1. */
export interface Pose {
  lift: number
  sway: number
  armsUp: number
  headBob: number
}

export interface MusicianPoseInput {
  beat: Beat
  energy: EnergyClass
  free: boolean
  instrument: Instrument
  seed: number
  /** Song time in seconds, for the slow sway of free sections (beat × 0.5 when absent). */
  sec?: number
}

export interface CrowdPoseInput {
  beat: Beat
  energy: EnergyClass
  free: boolean
  /** Mood energy 0..1 (`MOODS[mood].crowdEnergy`). */
  moodEnergy: number
  seed: number
  /** Song time in seconds, for the slow sway of free sections (beat × 0.5 when absent). */
  sec?: number
}

// ---------------------------------------------------------------------------------------------
// Seeded randomness

/** Mulberry32 PRNG: returns a generator of floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The (k+1)-th value of `mulberry32(seed)`, without allocating a generator. */
export function seededUnit(seed: number, k: number): number {
  let t = (seed + Math.imul(k + 1, 0x6d2b79f5)) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Seed of the `index`-th person of a crowd seeded with `base` (distinct for distinct indices). */
export function hashSeed(base: number, index: number): number {
  let h = Math.imul(base ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(index + 1, 0xc2b2ae35)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** FNV-1a hash of a string (member seed = hashString(member.id)). */
export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// ---------------------------------------------------------------------------------------------
// Poses

const TAU = Math.PI * 2
/** Period of the slow sway of free (tempo-less) sections, seconds. */
const FREE_SWAY_PERIOD = 4
const FREE_SWAY = 0.05

const MUSICIAN_LIFT: Record<EnergyClass, number> = { basse: 0.02, moyenne: 0.06, haute: 0.15 }
const MUSICIAN_SWAY: Record<EnergyClass, number> = { basse: 0.025, moyenne: 0.04, haute: 0.06 }
const MUSICIAN_HEAD_BOB: Record<EnergyClass, number> = { basse: 0.4, moyenne: 0.7, haute: 1 }
/** Drummers are seated: a smaller sway. */
const DRUM_SWAY_SCALE = 0.6

const CROWD_FACTOR: Record<EnergyClass, number> = { basse: 0.5, moyenne: 0.8, haute: 1.2 }
const CROWD_JUMP = 0.25
const CROWD_JUMP_THRESHOLD = 0.6
const CROWD_ARMS_THRESHOLD = 0.85
const CROWD_PHASE = 0.1

function frac(x: number): number {
  return x - Math.floor(x)
}

/** Free-section sway: period 4 s on the song seconds, or on beat × 0.5 without `sec`. */
function freeSway(beat: Beat, sec: number | undefined, phase: number): number {
  const t = sec ?? beat * 0.5
  return Math.sin((TAU * t) / FREE_SWAY_PERIOD + phase)
}

/** Nod on every beat: 1 on the beat, 0 at the half beat. */
function nod(f: number): number {
  return 0.5 + 0.5 * Math.cos(TAU * f)
}

function newPose(): Pose {
  return { lift: 0, sway: 0, armsUp: 0, headBob: 0 }
}

/**
 * Musician pose. Everyone but the drummer bounces `A × sin(π × beat fraction)` (lands on the
 * beat), A = 0.02 / 0.06 / 0.15 m by section energy, and nods on every beat. The drummer only
 * nods and sways. Free sections: no lift, slow 4 s sway. The seed only shifts the sway phase.
 * Fills and returns `out` (no allocation when given).
 */
export function musicianPose(o: MusicianPoseInput, out: Pose = newPose()): Pose {
  const phase = seededUnit(o.seed, 0) * TAU
  out.armsUp = 0
  if (o.free) {
    out.lift = 0
    out.headBob = 0
    out.sway = FREE_SWAY * freeSway(o.beat, o.sec, phase)
    return out
  }
  const drums = o.instrument === 'batterie'
  const f = frac(o.beat)
  out.lift = drums ? 0 : MUSICIAN_LIFT[o.energy] * Math.max(0, Math.sin(Math.PI * f))
  out.headBob = MUSICIAN_HEAD_BOB[o.energy] * nod(f)
  // Two-beat period: a lean to one side per beat.
  out.sway =
    MUSICIAN_SWAY[o.energy] * (drums ? DRUM_SWAY_SCALE : 1) * Math.sin(Math.PI * o.beat + phase)
  return out
}

/**
 * Crowd member pose. Energy e = clamp(moodEnergy × {basse 0.5, moyenne 0.8, haute 1.2}, 0, 1).
 * Jumps of 0.25 × e m when e > 0.6 (otherwise sway only), arms up when e > 0.85 in a high
 * section. Each person has a ±0.1 beat phase offset and a ×0.8–1.2 amplitude drawn from `seed`.
 * Free sections: no lift, no raised arms, slow 4 s sway. Fills and returns `out`.
 */
export function crowdPose(o: CrowdPoseInput, out: Pose = newPose()): Pose {
  const phaseBeat = (seededUnit(o.seed, 0) * 2 - 1) * CROWD_PHASE
  const amp = 0.8 + 0.4 * seededUnit(o.seed, 1)
  const swayPhase = seededUnit(o.seed, 2) * TAU
  const e = Math.min(1, Math.max(0, o.moodEnergy * CROWD_FACTOR[o.energy]))
  if (o.free) {
    out.lift = 0
    out.armsUp = 0
    out.headBob = 0
    out.sway = (0.03 + 0.05 * e) * amp * freeSway(o.beat, o.sec, swayPhase)
    return out
  }
  const b = o.beat + phaseBeat
  const f = frac(b)
  out.lift =
    e > CROWD_JUMP_THRESHOLD ? CROWD_JUMP * e * amp * Math.max(0, Math.sin(Math.PI * f)) : 0
  out.sway = (0.03 + 0.09 * e) * amp * Math.sin(Math.PI * b + swayPhase)
  out.headBob = Math.min(1, e * amp) * nod(f)
  out.armsUp = e > CROWD_ARMS_THRESHOLD && o.energy === 'haute' ? 1 : 0
  return out
}

// ---------------------------------------------------------------------------------------------
// Crowd size and placement

const CROWD_QUALITY: Record<Quality, number> = { basse: 0.25, moyenne: 0.6, haute: 1 }

/** Number of people drawn for a venue at a quality level. */
export function crowdCount(venue: VenueKind, quality: Quality): number {
  return Math.round(VENUE_PRESETS[venue].crowdSize * CROWD_QUALITY[quality])
}

/** Minimum distance between two people, metres. */
export const CROWD_SPACING = 0.45
/** Front row of the crowd (0.5 m crush barrier + margin), metres from the stage front. */
export const CROWD_FRONT_Z = 0.75
/** Gap kept from the side walls and the back of the audience area. */
const CROWD_EDGE_MARGIN = 0.4
/** Exponent biasing the depth toward the stage (> 1: denser at the front). */
const CROWD_FRONT_BIAS = 1.8
/** Bounded rejection sampling: candidate positions tried per requested person. */
const CROWD_TRIES_PER_PERSON = 30

/**
 * Positions of the crowd (y = 0) in the audience area: x across the room width, z from
 * CROWD_FRONT_Z to `audienceDepth` (minus a margin), denser near the stage. Rejection sampling
 * with a background grid keeps everyone at least CROWD_SPACING apart; after
 * `count × 30` candidates it gives up, so an over-full request returns fewer positions (the
 * spacing is never violated). Deterministic for a seed.
 */
export function crowdLayout(
  count: number,
  stage: Stage,
  audienceDepth: number,
  seed: number
): Vec3[] {
  const out: Vec3[] = []
  const halfW = venueWidth(stage) / 2 - CROWD_EDGE_MARGIN
  const z0 = CROWD_FRONT_Z
  const z1 = audienceDepth - CROWD_EDGE_MARGIN
  if (count <= 0 || halfW <= 0 || z1 <= z0) return out

  // Cells of side spacing/√2 hold at most one person; neighbours lie within two cells.
  const cell = CROWD_SPACING / Math.SQRT2
  const cols = Math.max(1, Math.ceil((2 * halfW) / cell))
  const rows = Math.max(1, Math.ceil((z1 - z0) / cell))
  const grid = new Int32Array(cols * rows).fill(-1)
  const min2 = CROWD_SPACING * CROWD_SPACING
  const rand = mulberry32(seed)
  const maxTries = count * CROWD_TRIES_PER_PERSON

  for (let t = 0; t < maxTries && out.length < count; t++) {
    const x = -halfW + rand() * 2 * halfW
    const z = z0 + (z1 - z0) * Math.pow(rand(), CROWD_FRONT_BIAS)
    const cx = Math.min(cols - 1, Math.floor((x + halfW) / cell))
    const cz = Math.min(rows - 1, Math.floor((z - z0) / cell))
    let ok = grid[cz * cols + cx] < 0
    for (let dz = -2; ok && dz <= 2; dz++) {
      const r = cz + dz
      if (r < 0 || r >= rows) continue
      for (let dx = -2; dx <= 2; dx++) {
        const c = cx + dx
        if (c < 0 || c >= cols) continue
        const k = grid[r * cols + c]
        if (k < 0) continue
        const ddx = out[k].x - x
        const ddz = out[k].z - z
        if (ddx * ddx + ddz * ddz < min2) {
          ok = false
          break
        }
      }
    }
    if (!ok) continue
    grid[cz * cols + cx] = out.length
    out.push({ x, y: 0, z })
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Song position → dance context

export interface DanceContext {
  energy: EnergyClass
  free: boolean
  moodEnergy: number
  /** Song time in seconds (undefined without a song or with an unusable grid). */
  sec: number | undefined
  /** Felt beat at the playhead (`feltBeat`); the beat itself without a song. */
  felt: number
  /** Section at the playhead, null outside every section (and without a song). */
  sectionId: Id | null
  sectionKind: SectionKind | null
  /** Felt beats of the section's start and end (0 and Infinity outside every section). */
  sectionFeltStart: number
  sectionFeltEnd: number
  /** Section ending where this one starts (in start order), null after a gap or for the first. */
  prevSectionId: Id | null
  /** Kind, energy class and free flag of `prevSectionId` (null, 'moyenne', false without one). */
  prevSectionKind: SectionKind | null
  prevEnergy: EnergyClass
  prevFree: boolean
  /**
   * Felt beat of the start of `prevSectionId`, and the beats per bar in force at its end (0 and 4
   * without one): enough to find where its last moves ended.
   */
  prevSectionFeltStart: number
  prevBeatsPerBar: number
  /**
   * Section starting where this one ends (in start order), null before a gap, for the last one
   * and outside every section; its kind, energy class and free flag (null, 'moyenne', false
   * without one).
   */
  nextSectionId: Id | null
  nextSectionKind: SectionKind | null
  nextEnergy: EnergyClass
  nextFree: boolean
  /** Beats per bar of the meter in force (4 without a usable grid). */
  beatsPerBar: number
  /** Felt beats since the last kick at or before the playhead (`song.kicks`), Infinity before the first. */
  sinceKick: number
  /**
   * What the crowd and the band do here (`DEFAULT_SCENE` outside every section), and in the
   * sections of `prevSectionId` / `nextSectionId` (null without one).
   */
  scene: Readonly<SectionScene>
  prevScene: Readonly<SectionScene> | null
  nextScene: Readonly<SectionScene> | null
}

/**
 * Energy class, free flag, mood energy, seconds, felt beat, section and last kick at the playhead,
 * for the per-frame loop. The section classes and the feel markers are prepared once per song
 * object; the section and kick lookups reuse the last index (binary search on a jump); a repeated
 * (song, beat) returns the cached result, so several consumers can query it in the same frame.
 * Nothing is allocated per call. Without a song: 'moyenne', not free, mood energy 0.5, felt =
 * beat, no section, no kick. Outside every section: 'moyenne', not free, no section.
 */
export class DanceContextTracker {
  private song: Song | null | undefined = undefined
  private beat = NaN
  private classes: Record<Id, EnergyClass> = {}
  private scenes: Record<Id, SectionScene> = {}
  private moods: Record<Id, MoodId> = {}
  private sections: Section[] = []
  private index = -1
  private kickIndex = -1
  /** Feel markers in position order: beat, ratio, felt beat at the marker. */
  private feelAt: number[] = []
  private feelRatio: number[] = []
  private feelFelt: number[] = []
  private readonly ctx: DanceContext = {
    energy: 'moyenne',
    free: false,
    moodEnergy: 0.5,
    sec: undefined,
    felt: 0,
    sectionId: null,
    sectionKind: null,
    sectionFeltStart: 0,
    sectionFeltEnd: Infinity,
    prevSectionId: null,
    prevSectionKind: null,
    prevEnergy: 'moyenne',
    prevFree: false,
    prevSectionFeltStart: 0,
    prevBeatsPerBar: 4,
    nextSectionId: null,
    nextSectionKind: null,
    nextEnergy: 'moyenne',
    nextFree: false,
    beatsPerBar: 4,
    sinceKick: Infinity,
    scene: DEFAULT_SCENE,
    prevScene: null,
    nextScene: null
  }

  /** The returned object is owned by the tracker and overwritten by the next call. */
  at(song: Song | null, beat: Beat): Readonly<DanceContext> {
    if (song === this.song && beat === this.beat) return this.ctx
    if (song !== this.song) {
      this.song = song
      this.classes = song ? sectionEnergyClasses(song) : {}
      this.scenes = song ? sectionScenes(song) : {}
      this.moods = song ? sectionMoods(song) : {}
      this.sections = song ? [...song.sections].sort((a, b) => a.start - b.start) : []
      this.index = -1
      this.kickIndex = -1
      this.prepareFeel(song)
    }
    this.beat = beat
    const c = this.ctx
    if (!song) {
      c.energy = 'moyenne'
      c.free = false
      c.moodEnergy = 0.5
      c.sec = undefined
      c.felt = beat
      c.sectionId = null
      c.sectionKind = null
      c.scene = DEFAULT_SCENE
      c.sectionFeltStart = 0
      c.sectionFeltEnd = Infinity
      this.setNeighbours(null, null, null)
      c.beatsPerBar = 4
      c.sinceKick = Infinity
      return c
    }
    const i = this.sectionIndex(beat)
    const s = i >= 0 ? this.sections[i] : null
    c.energy = s ? (this.classes[s.id] ?? 'moyenne') : 'moyenne'
    c.free = s ? s.free : false
    c.moodEnergy = MOODS[(s && this.moods[s.id]) ?? song.mood].crowdEnergy
    const g = song.grid
    const usable = g.beatTimes.length >= 2 && g.meters.length >= 1
    c.sec = usable ? beatToSeconds(g, beat) : undefined
    c.felt = this.feltOf(beat)
    c.sectionId = s ? s.id : null
    c.sectionKind = s ? s.kind : null
    c.scene = s ? (this.scenes[s.id] ?? DEFAULT_SCENE) : DEFAULT_SCENE
    c.sectionFeltStart = s ? this.feltOf(s.start) : 0
    c.sectionFeltEnd = s ? this.feltOf(s.end) : Infinity
    const prev = i > 0 ? this.sections[i - 1] : null
    const next = i >= 0 && i + 1 < this.sections.length ? this.sections[i + 1] : null
    this.setNeighbours(
      s && prev && prev.end >= s.start - 1e-9 ? prev : null,
      s && next && next.start <= s.end + 1e-9 ? next : null,
      usable ? g : null
    )
    c.beatsPerBar = usable ? beatsPerBarAt(g, beat) : 4
    const k = this.kickAt(song.kicks, beat)
    c.sinceKick = k >= 0 ? c.felt - this.feltOf(song.kicks[k]) : Infinity
    return c
  }

  /** Previous / next contiguous sections (null: none); `grid` null without a usable grid. */
  private setNeighbours(prev: Section | null, next: Section | null, grid: Song['grid'] | null): void {
    const c = this.ctx
    c.prevSectionId = prev ? prev.id : null
    c.prevSectionKind = prev ? prev.kind : null
    c.prevScene = prev ? (this.scenes[prev.id] ?? DEFAULT_SCENE) : null
    c.prevEnergy = prev ? (this.classes[prev.id] ?? 'moyenne') : 'moyenne'
    c.prevFree = prev ? prev.free : false
    c.prevSectionFeltStart = prev ? this.feltOf(prev.start) : 0
    // The meter in force during its last beat (a meter change usually starts the next section).
    c.prevBeatsPerBar = prev && grid ? beatsPerBarAt(grid, Math.max(prev.start, prev.end - 1)) : 4
    c.nextSectionId = next ? next.id : null
    c.nextSectionKind = next ? next.kind : null
    c.nextScene = next ? (this.scenes[next.id] ?? DEFAULT_SCENE) : null
    c.nextEnergy = next ? (this.classes[next.id] ?? 'moyenne') : 'moyenne'
    c.nextFree = next ? next.free : false
  }

  /** Same rules as `feltBeat`, prepared once per song so that the per-frame path allocates nothing. */
  private prepareFeel(song: Song | null): void {
    const markers = song
      ? song.grid.tempoMarkers.filter((m) => m.kind === 'feel').sort((a, b) => a.atBeat - b.atBeat)
      : []
    this.feelAt = markers.map((m) => m.atBeat)
    this.feelRatio = markers.map((m) => m.ratio)
    this.feelFelt = []
    for (let i = 0; i < markers.length; i++) {
      this.feelFelt.push(
        i === 0
          ? markers[0].atBeat
          : this.feelFelt[i - 1] +
              (markers[i].atBeat - markers[i - 1].atBeat) * markers[i - 1].ratio
      )
    }
  }

  /** Felt beat: from the last feel marker strictly before `beat` (ratio 1 before the first). */
  private feltOf(beat: Beat): number {
    const at = this.feelAt
    let i = at.length - 1
    while (i >= 0 && at[i] >= beat) i--
    return i < 0 ? beat : this.feelFelt[i] + (beat - at[i]) * this.feelRatio[i]
  }

  /** True when kick `j` is the last one at or before `beat`. */
  private static isLastKick(kicks: Beat[], j: number, beat: Beat): boolean {
    return (
      j >= 0 &&
      j < kicks.length &&
      kicks[j] <= beat &&
      (j + 1 >= kicks.length || kicks[j + 1] > beat)
    )
  }

  /** Index of the last kick at or before `beat` (kicks sorted), or -1. */
  private kickAt(kicks: Beat[], beat: Beat): number {
    const k = this.kickIndex
    if (DanceContextTracker.isLastKick(kicks, k, beat)) return k
    if (DanceContextTracker.isLastKick(kicks, k + 1, beat)) return ++this.kickIndex
    let lo = 0
    let hi = kicks.length - 1
    let found = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (kicks[mid] <= beat) {
        found = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    this.kickIndex = found
    return found
  }
  private contains(k: number, beat: Beat): boolean {
    const s = this.sections[k]
    return s !== undefined && s.start <= beat && beat < s.end
  }

  /** Index (in start order) of the section containing `beat`, or -1. */
  private sectionIndex(beat: Beat): number {
    if (this.index >= 0 && this.contains(this.index, beat)) return this.index
    if (this.contains(this.index + 1, beat)) return ++this.index
    // Last section starting at or before the beat.
    let lo = 0
    let hi = this.sections.length - 1
    let found = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (this.sections[mid].start <= beat) {
        found = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    this.index = found
    return found >= 0 && this.contains(found, beat) ? found : -1
  }
}

/** The context of a stage where nothing is played, `sec` seconds in: a slow sway, no section. */
export function createRestingDance(): (sec: number) => Readonly<DanceContext> {
  const tracker = new DanceContextTracker()
  return (sec) => Object.assign(tracker.at(null, 0), { energy: 'basse', free: true, sec } as const)
}
