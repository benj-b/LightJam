import type { Beat, BeatGrid, Clip, FixtureTypeId, Id, Project, TempoMarker } from '../model/types'
import {
  beatAtFeltWith,
  beatToSeconds,
  feelMarkers,
  feltBeatWith,
  secondsToBeat
} from '../time/beatGrid'
import { hashString, mixSeeds } from '../autoprog/random'

export type PyroKind = 'flammes' | 'etincelles' | 'co2' | 'confettis'

/** Special effects (pyrotechnics): fired by `tir` clips, drawn from `pyroShotsAt`, no beam. */
export function isPyro(typeId: FixtureTypeId): typeId is PyroKind {
  return (
    typeId === 'flammes' || typeId === 'etincelles' || typeId === 'co2' || typeId === 'confettis'
  )
}

/**
 * How long a shot stays visible after it stops firing, in seconds: the CO₂ cloud dissipates,
 * sparks fall back, flames die out. Confettis count from the salvo (the clip start) instead.
 */
export const PYRO_TAIL_SEC: Record<PyroKind, number> = {
  flammes: 0.2,
  etincelles: 1.5,
  co2: 2,
  confettis: 8
}

/** Shot height (`hauteur` clip setting, metres): default and range per kind. */
export const PYRO_DEFAULT_HEIGHT = 3
export const PYRO_HEIGHT_RANGE: Record<PyroKind, { min: number; max: number }> = {
  flammes: { min: 2, max: 4 },
  etincelles: { min: 1, max: 4 },
  co2: { min: 1, max: 4 },
  confettis: { min: 1, max: 4 }
}

/** Clip settings that apply to each kind (« Ensemble / En alternance » applies to all). */
const PYRO_SETTINGS: Record<PyroKind, ('hauteur' | 'couleurs')[]> = {
  flammes: ['hauteur'],
  etincelles: ['hauteur'],
  co2: [],
  confettis: ['couleurs']
}
const ALL_KINDS: PyroKind[] = ['flammes', 'etincelles', 'co2', 'confettis']

/**
 * Settings of a `tir` clip whose track drives `kinds`: the union of their settings (in the
 * order hauteur, couleurs, mode) and a « Hauteur » range covering every kind that has one
 * (null without). A track without any special effect gets every setting.
 */
export function pyroClipSettings(kinds: PyroKind[]): {
  keys: string[]
  height: { min: number; max: number } | null
} {
  const used = kinds.length > 0 ? kinds : ALL_KINDS
  let height: { min: number; max: number } | null = null
  let couleurs = false
  for (const kind of used) {
    if (PYRO_SETTINGS[kind].includes('couleurs')) couleurs = true
    if (!PYRO_SETTINGS[kind].includes('hauteur')) continue
    const r = PYRO_HEIGHT_RANGE[kind]
    height = height
      ? { min: Math.min(height.min, r.min), max: Math.max(height.max, r.max) }
      : { min: r.min, max: r.max }
  }
  const keys: string[] = []
  if (height) keys.push('hauteur')
  if (couleurs) keys.push('couleurs')
  keys.push('mode')
  return { keys, height }
}

export interface PyroShot {
  /** Seconds since the shot started (≥ 0), song time. */
  since: number
  /**
   * Shot length in seconds (clip length, or this fixture's alternance slot). 0 for confettis:
   * one salvo at the start, whatever the clip length.
   */
  length: number
  /** Metres (flammes, étincelles). */
  height: number
  colors: 'morceau' | 'multi'
  /** Deterministic per shot (clip id + fixture id), for particle variation. */
  seed: number
}

/** Tempo assumed without a song (the timeline needs one, so only a fallback). */
const NO_SONG_SEC_PER_BEAT = 0.5

/** Shot objects recycled per `out` array, so that per-frame callers allocate nothing. */
const pools = new WeakMap<PyroShot[], PyroShot[]>()

interface Ctx {
  kind: PyroKind
  fixtureId: Id
  grid: BeatGrid | null
  /** Sorted feel markers of `grid`. */
  feel: readonly TempoMarker[]
  beat: Beat
  now: number
  out: PyroShot[]
  pool: PyroShot[]
}
const NO_SHOTS: PyroShot[] = []
const NO_MARKERS: TempoMarker[] = []

/**
 * Sorted feel markers per markers array (the project is immutable: an edit makes a new array),
 * so that per-frame calls do not filter and sort them again.
 */
const feelCache = new WeakMap<TempoMarker[], TempoMarker[]>()
function feelOf(grid: BeatGrid | null): readonly TempoMarker[] {
  if (!grid) return NO_MARKERS
  let feel = feelCache.get(grid.tempoMarkers)
  if (!feel) {
    feel = feelMarkers(grid)
    feelCache.set(grid.tempoMarkers, feel)
  }
  return feel
}
/** Reused by every call (no allocation per frame). */
const ctx: Ctx = {
  kind: 'co2',
  fixtureId: '',
  grid: null,
  feel: NO_MARKERS,
  beat: 0,
  now: 0,
  out: NO_SHOTS,
  pool: NO_SHOTS
}

function seconds(grid: BeatGrid | null, beat: Beat): number {
  return grid ? beatToSeconds(grid, beat) : beat * NO_SONG_SEC_PER_BEAT
}
function beatAt(grid: BeatGrid | null, sec: number): Beat {
  return grid ? secondsToBeat(grid, sec) : sec / NO_SONG_SEC_PER_BEAT
}
function felt(c: Ctx, beat: Beat): number {
  return feltBeatWith(c.feel, beat)
}
function unfelt(c: Ctx, f: number): Beat {
  return beatAtFeltWith(c.feel, f)
}

/** Adds one shot, keeping `out` sorted oldest first (largest `since` first). */
function push(c: Ctx, clip: Clip, since: number, length: number, seed: number): void {
  let shot = c.pool[c.out.length]
  if (!shot) {
    shot = { since: 0, length: 0, height: 0, colors: 'morceau', seed: 0 }
    c.pool[c.out.length] = shot
  }
  const range = PYRO_HEIGHT_RANGE[c.kind]
  const h = clip.params.hauteur
  const height = typeof h === 'number' && Number.isFinite(h) ? h : PYRO_DEFAULT_HEIGHT
  shot.since = since
  shot.length = length
  shot.height = Math.min(range.max, Math.max(range.min, height))
  shot.colors = clip.params.couleurs === 'multi' ? 'multi' : 'morceau'
  shot.seed = seed
  const out = c.out
  out.push(shot)
  for (let i = out.length - 1; i > 0 && out[i - 1].since < out[i].since; i--) {
    const t = out[i - 1]
    out[i - 1] = out[i]
    out[i] = t
  }
}

/** Shots of one `tir` clip for the fixture of rank `index` among `count`. */
function clipShots(c: Ctx, clip: Clip, index: number, count: number): void {
  if (clip.length <= 0 || c.beat < clip.start) return
  const tail = PYRO_TAIL_SEC[c.kind]
  const seed = mixSeeds(hashString(clip.id), hashString(c.fixtureId))
  const start = seconds(c.grid, clip.start)

  if (clip.params.mode !== 'alternance') {
    const since = c.now - start
    const length = c.kind === 'confettis' ? 0 : seconds(c.grid, clip.start + clip.length) - start
    if (since < length + tail) push(c, clip, since, length, seed)
    return
  }

  // « En alternance »: this fixture fires during the felt beats k ≡ index (mod count) counted
  // from the clip start, for the first half of each (as the `tir` effect). A confetti cannon
  // fires one salvo, on its first slot.
  const fStart = felt(c, clip.start)
  const fEnd = felt(c, clip.start + clip.length)
  const fNow = felt(c, c.beat)
  let k = index
  if (c.kind !== 'confettis') {
    // A slot lasts at most half a felt beat: those starting before this ended more than `tail`
    // ago and are invisible, so skip them (no walk over every past slot).
    const fFrom = felt(c, beatAt(c.grid, c.now - tail)) - 0.5
    if (fStart + k < fFrom) k += Math.floor((fFrom - fStart - k) / count) * count
  }
  for (; fStart + k < fEnd && fStart + k <= fNow; k += count) {
    const s0 = seconds(c.grid, unfelt(c, fStart + k))
    const since = c.now - s0
    if (c.kind === 'confettis') {
      if (since < tail) push(c, clip, since, 0, mixSeeds(seed, k))
      return
    }
    const s1 = seconds(c.grid, unfelt(c, Math.min(fStart + k + 0.5, fEnd)))
    const length = s1 - s0
    if (since < length + tail) push(c, clip, since, length, mixSeeds(seed, k))
  }
}

/**
 * Shots at `sec` seconds after the song stopped at `beat`: those already fired end their course,
 * no other starts. Same `out` as `pyroShotsAt`.
 */
export function pyroShotsAfter(
  project: Project,
  fixtureId: Id,
  beat: Beat,
  sec: number,
  out: PyroShot[]
): PyroShot[] {
  if (sec <= 0) return pyroShotsAt(project, fixtureId, beat, out)
  const grid = project.song ? project.song.grid : null
  pyroShotsAt(project, fixtureId, beatAt(grid, seconds(grid, beat) + sec), out)
  let kept = 0
  for (const shot of out) if (shot.since >= sec) out[kept++] = shot
  out.length = kept
  return out
}

/**
 * Shots of `fixtureId` visible at `beat` (firing or in their tail), oldest first, written into
 * `out` (cleared first). Reads the `tir` clips of the fixture's own tracks and of the tracks of
 * the groups containing it, unless it is in solo. The shot objects are recycled by the next call with the same `out`:
 * copy what must be kept. Empty for a missing or non-pyro fixture.
 */
export function pyroShotsAt(
  project: Project,
  fixtureId: Id,
  beat: Beat,
  out: PyroShot[]
): PyroShot[] {
  out.length = 0
  let kind: PyroKind | null = null
  for (const f of project.fixtures) {
    if (f.id === fixtureId) {
      if (isPyro(f.typeId)) kind = f.typeId
      break
    }
  }
  if (!kind) return out

  let pool = pools.get(out)
  if (!pool) {
    pool = []
    pools.set(out, pool)
  }
  const grid = project.song ? project.song.grid : null
  const c = ctx
  c.kind = kind
  c.fixtureId = fixtureId
  c.grid = grid
  c.feel = feelOf(grid)
  c.beat = beat
  c.now = seconds(grid, beat)
  c.out = out
  c.pool = pool

  // In solo, alone or with others: nothing comes from its other groups.
  let solo = false
  let soloGroup = false
  for (const t of project.program.tracks) {
    if (!t.solo) continue
    if (t.target.kind === 'fixture') solo ||= t.target.id === fixtureId
    else
      for (const g of project.groups)
        if (g.id === t.target.id && g.fixtureIds.includes(fixtureId)) soloGroup = true
  }

  for (const track of project.program.tracks) {
    let index = 0
    let count = 1
    if (track.target.kind === 'fixture') {
      if (track.target.id !== fixtureId) continue
    } else {
      if (solo || (soloGroup && !track.solo)) continue
      index = -1
      for (const g of project.groups) {
        if (g.id !== track.target.id) continue
        index = g.fixtureIds.indexOf(fixtureId)
        count = g.fixtureIds.length
        break
      }
      if (index < 0) continue
    }
    for (const lane of track.lanes) {
      if (lane.param !== 'tir') continue
      for (const clip of lane.clips) if (clip.effectId === 'tir') clipShots(c, clip, index, count)
    }
  }
  // Do not keep the caller's arrays alive.
  c.out = NO_SHOTS
  c.pool = NO_SHOTS
  c.grid = null
  c.feel = NO_MARKERS
  return out
}
