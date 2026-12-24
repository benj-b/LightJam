import { EFFECTS } from '../effects/registry'
import type { PyroKind } from '../effects/pyro'
import type {
  Beat,
  BeatGrid,
  Clip,
  GenreId,
  Id,
  MoodId,
  Section,
  SectionKind,
  Song
} from '../model/types'
import { barAt, barStartBeat, beatAtFelt, feltBeat } from '../time/beatGrid'
import { rankedEnergyClasses, type EnergyClass } from './energy'
import { sectionMoods } from './moods'

// Special effects of the automatic lighting (spec « Éclairage automatique »).

const EPS = 1e-6

/** One « Tir » clip for the special effects of one kind. */
export interface PyroClipSpec {
  kind: PyroKind
  start: Beat
  length: Beat
  params: Clip['params']
}

/** Moods without flames nor CO₂, whose sparks are kept for the last refrain. */
const CALM_MOODS: ReadonlySet<MoodId> = new Set<MoodId>([
  'sombre',
  'melancolique',
  'planant',
  'romantique'
])

/** Flames: every high refrain (and the alternance closing the last), its first beat only, or never. */
const FLAMES: Record<GenreId, 'tout' | 'dernier' | 'jamais'> = {
  metal: 'tout',
  rock: 'tout',
  hiphop: 'tout',
  pop: 'dernier',
  electro: 'dernier',
  autre: 'dernier',
  jazz: 'jamais',
  folk: 'jamais'
}
/** CO₂ at a refrain after a build-up: each time, only the last time, or never. */
const CO2: Record<GenreId, 'chaque' | 'dernier' | 'jamais'> = {
  electro: 'chaque',
  pop: 'chaque',
  hiphop: 'chaque',
  metal: 'dernier',
  rock: 'dernier',
  autre: 'dernier',
  jazz: 'jamais',
  folk: 'jamais'
}
/** Genres whose sparks are kept for the last refrain. */
const SPARKS_LAST_ONLY: ReadonlySet<GenreId> = new Set<GenreId>(['jazz', 'folk'])

/** Contiguous sections of one kind (a section cut in two counts once). */
interface Run {
  kind: SectionKind
  start: Beat
  end: Beat
  sections: Section[]
}

function runsOf(sections: Section[]): Run[] {
  const runs: Run[] = []
  for (const s of sections) {
    const last = runs[runs.length - 1]
    if (last && last.kind === s.kind && Math.abs(last.end - s.start) < EPS) {
      last.end = s.end
      last.sections.push(s)
    } else runs.push({ kind: s.kind, start: s.start, end: s.end, sections: [s] })
  }
  return runs
}

/** Bar starts of the grid in [from, to), `from` first (a bar cut by `from` counts as one). */
function barCuts(grid: BeatGrid, from: Beat, to: Beat): Beat[] {
  const cuts = [from]
  let bar = barAt(grid, from).bar + 1
  for (let b = barStartBeat(grid, bar); b < to - EPS; b = barStartBeat(grid, ++bar)) {
    if (b > from + EPS) cuts.push(b)
  }
  return cuts
}

/** Start of the last `n` bars of a run (all of it when shorter). */
function lastBars(grid: BeatGrid, run: Run, n: number): Beat {
  const cuts = barCuts(grid, run.start, run.end)
  return cuts.length > n ? cuts[cuts.length - n] : run.start
}

/** End of the first `n` bars of a run (all of it when shorter). */
function firstBarsEnd(grid: BeatGrid, run: Run, n: number): Beat {
  const cuts = barCuts(grid, run.start, run.end)
  return cuts.length > n ? cuts[n] : run.end
}

/**
 * Marker param of the generated confetti salvos (`auto: 1`): a partial generation that writes the
 * salvo removes the generated ones outside its range (one salvo per song), never the hand-placed
 * ones. Not a setting of the effect: the inspector does not show it.
 */
export const AUTO_SALVO = 'auto'

/** A confetti salvo written by the automatic lighting. */
export function isAutoSalvo(clip: Clip): boolean {
  return clip.effectId === 'tir' && clip.params[AUTO_SALVO] === 1
}

/**
 * « Tir » clips of the automatic lighting, for every kind of special effect (the generator keeps
 * those of the kinds on the stage). Shots start on felt beats of the grid; « 1 temps » is one felt
 * beat; bars are those of the grid. Energy classes: `rankedEnergyClasses` (every kind ranked alike,
 * so an outro can be high). A shot is cut at the section bounds and kept only in sections
 * that are timed, not silent and not of low energy (high energy for the flames). « Dernier
 * refrain » is the last run of contiguous refrains. One confetti salvo per song at most. Sorted
 * by start.
 */
export function pyroClips(
  song: Song,
  classes: Record<Id, EnergyClass> = rankedEnergyClasses(song)
): PyroClipSpec[] {
  const grid = song.grid
  const sections = song.sections.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start)
  const runs = runsOf(sections)
  const refrains = runs.filter((r) => r.kind === 'refrain')
  const last = refrains[refrains.length - 1]
  const moods = sectionMoods(song)
  /** The mood of the part, where it starts. */
  const lively = (r: Run): boolean => !CALM_MOODS.has(moods[r.sections[0].id])
  const out: PyroClipSpec[] = []

  const onBeat = (b: Beat): Beat => beatAtFelt(grid, Math.ceil(feltBeat(grid, b) - EPS))
  const beatsAfter = (b: Beat, n: number): Beat => beatAtFelt(grid, feltBeat(grid, b) + n)
  const allowed = (s: Section, min: EnergyClass): boolean =>
    !s.free &&
    s.kind !== 'silence' &&
    classes[s.id] !== 'basse' &&
    (min !== 'haute' || classes[s.id] === 'haute')

  /**
   * Adds the shot [from, to) of a run, from its first felt beat, cut at the section bounds.
   * `single`: kept only in the section where it starts (a salvo).
   */
  const shot = (
    kind: PyroKind,
    run: Run,
    from: Beat,
    to: Beat,
    opts: { min: EnergyClass; mode?: 'ensemble' | 'alternance'; single?: boolean }
  ): void => {
    const start = onBeat(from)
    const end = Math.min(to, run.end)
    for (const s of run.sections) {
      if (opts.single && !(start >= s.start - EPS && start < s.end - EPS)) continue
      const a = Math.max(start, s.start)
      const b = Math.min(end, s.end)
      if (b - a <= EPS || !allowed(s, opts.min)) continue
      const params: Clip['params'] = { ...EFFECTS.tir.defaults, mode: opts.mode ?? 'ensemble' }
      if (kind === 'confettis') params[AUTO_SALVO] = 1
      out.push({ kind, start: a, length: b - a, params })
    }
  }

  // Flames: one beat at the start of each high refrain; alternating over the last refrain's last 2 bars.
  const flames = FLAMES[song.genre]
  const lit = flames === 'tout' ? refrains : flames === 'dernier' && last ? [last] : []
  for (const r of lit.filter(lively)) {
    shot('flammes', r, r.start, beatsAfter(onBeat(r.start), 1), { min: 'haute' })
  }
  if (flames === 'tout' && last && lively(last)) {
    const from = Math.max(lastBars(grid, last, 2), beatsAfter(onBeat(last.start), 1))
    shot('flammes', last, from, last.end, { min: 'haute', mode: 'alternance' })
  }

  // CO₂: two beats at the start of a refrain right after a breakdown or a pré-refrain.
  const co2 = CO2[song.genre]
  const builtUp = refrains.filter((r) => {
    const before = runs[runs.indexOf(r) - 1]
    return (
      before !== undefined &&
      Math.abs(before.end - r.start) < EPS &&
      (before.kind === 'breakdown' || before.kind === 'pre-refrain')
    )
  })
  const blown = co2 === 'chaque' ? builtUp : co2 === 'dernier' ? builtUp.slice(-1) : []
  for (const r of blown.filter(lively)) {
    shot('co2', r, r.start, beatsAfter(onBeat(r.start), 2), { min: 'moyenne' })
  }

  // Sparks: last 4 bars of a solo, of the last refrain; first 4 bars of a high outro.
  const allSparks = !SPARKS_LAST_ONLY.has(song.genre)
  if (allSparks) {
    for (const r of runs.filter((x) => x.kind === 'solo' && lively(x))) {
      shot('etincelles', r, lastBars(grid, r, 4), r.end, { min: 'moyenne' })
    }
  }
  if (last) shot('etincelles', last, lastBars(grid, last, 4), last.end, { min: 'moyenne' })
  const outros = runs.filter((x) => x.kind === 'outro')
  if (allSparks) {
    for (const r of outros.filter(lively))
      shot('etincelles', r, r.start, firstBarsEnd(grid, r, 4), { min: 'haute' })
  }

  // Confettis: one salvo, at the start of the last refrain (else of the outro).
  const salvo = last ?? outros[outros.length - 1]
  if (salvo) {
    shot('confettis', salvo, salvo.start, beatsAfter(onBeat(salvo.start), 1), {
      min: 'moyenne',
      single: true
    })
  }
  // In time order (a solo may come after the last refrain); the sort is stable.
  return out.sort((x, y) => x.start - y.start)
}
