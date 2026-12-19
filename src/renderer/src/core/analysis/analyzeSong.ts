import type {
  BeatGrid,
  MeterChange,
  MoodId,
  Section,
  SectionKind,
  Song,
  TempoMarker
} from '../model/types'
import { newId } from '../model/ids'
import { kindFromName } from '../model/sectionKinds'
import { barCount, barStartBeat, constantGrid, secondsToBeat } from '../time/beatGrid'
import type { MonoAudio } from './wav'
import { chromaPerFrame, computeSpectra, spectralFlux } from './spectrum'
import { estimateTempo } from './tempo'
import { findDownbeatPhase, trackBeats, trackBeatsInRange } from './beats'
import { detectTempoSegments, type TempoSegment } from './tempoChanges'
import { detectKicks } from './kicks'
import { detectMode } from './keyMode'
import { suggestMood } from './mood'
import { segmentSections } from './sections'
import { barFeatureMatrix } from './similarity'

export type AnalysisResult = Pick<
  Song,
  'durationSec' | 'grid' | 'sections' | 'energyPerBeat' | 'kicks' | 'mode'
> & {
  suggestedMood: MoodId
  bpm: number
  /** Base tempo of the song (`Song.baseBpm`): the global tempo, to which the marker ratios refer. */
  baseBpm: number
  /** Detected tempo changes and half-time passages (also in `grid.tempoMarkers`). */
  tempoMarkers: TempoMarker[]
  usedFallback: boolean
}

const BEATS_PER_BAR = 4
const FALLBACK_BPM = 120
const FALLBACK_PART_BARS = 8
const BASS_LO_HZ = 30
const BASS_HI_HZ = 150

function intervals(times: number[]): number[] {
  return times.slice(1).map((t, i) => t - times[i])
}

/**
 * The tracker finds no beats in very quiet passages (intros, endings): extend the tracked
 * beats at the tempo period 60 / bpm (sub-frame precise, unlike the tracked intervals, which
 * are quantised to the analysis hop) backwards until one beat is at or before 0 s, and
 * forwards until one is at or after the end of the audio.
 */
function extendBeats(beats: number[], bpm: number, durationSec: number): number[] {
  const period = 60 / bpm
  const before: number[] = []
  for (let t = beats[0]; t > 0;) {
    t -= period
    before.push(t)
  }
  return extendBeatsForward([...before.reverse(), ...beats], bpm, durationSec)
}

/** The grid may start this long after 0 s (an imperceptible gap before the first section). */
const GRID_START_TOLERANCE_SEC = 0.05

/**
 * Prepends whole bars of beats at the period 60 / bpm until the first beat (a downbeat) is at or
 * before 0 s (within GRID_START_TOLERANCE_SEC), so the sections, which start on the grid's first
 * bar, cover the audio from its start.
 */
function startAtZero(beats: number[], bpm: number): number[] {
  if (beats.length === 0) return beats
  const period = 60 / bpm
  const before: number[] = []
  let first = beats[0]
  while (first > GRID_START_TOLERANCE_SEC) {
    for (let k = 0; k < BEATS_PER_BAR; k++) before.unshift(first - (k + 1) * period)
    first = before[0]
  }
  return [...before, ...beats]
}

/** Appends beats at the period 60 / bpm until one is at or after `durationSec`. */
function extendBeatsForward(beats: number[], bpm: number, durationSec: number): number[] {
  const period = 60 / bpm
  const out = [...beats]
  for (let t = out[out.length - 1]; t < durationSec;) {
    t += period
    out.push(t)
  }
  return out
}

/** A marker to place on the final grid, located by its instant. */
interface TimedMarker {
  sec: number
  kind: TempoMarker['kind']
  ratio: number
}

/**
 * Applies the detected segments to the grid: each tempo segment's beats are re-tracked at its own
 * tempo (`ratio` × `bpm`) and replace the grid's on its range; a segment that cannot be
 * re-tracked is dropped with its markers. Every marker keeps its instant and is placed on the
 * nearest beat of the final grid. `ends` gives, for each applied segment that does not run to the
 * end, the beat where it ends and the beat where the next one starts (the last beat if none).
 */
function applyTempoSegments(
  segments: TempoSegment[],
  beatTimes: number[],
  onset: Float32Array,
  hopSec: number,
  bpm: number,
  durationSec: number
): { beatTimes: number[]; tempoMarkers: TempoMarker[]; ends: { end: number; next: number }[] } {
  const last = beatTimes.length - 1
  const secOf = (beat: number): number => beatTimes[Math.min(last, beat)]
  const timed: TimedMarker[] = segments
    .filter((s) => s.kind === 'feel')
    .map((s) => ({ sec: secOf(s.startBeat), kind: s.kind, ratio: s.ratio }))
  const tempo = segments.filter((s) => s.kind === 'tempo')
  let times = beatTimes
  /** Instants of the applied segments' bounds: [start, end or Infinity]. */
  const bounds: [number, number][] = []
  tempo.forEach((seg, i) => {
    if (seg.ratio === 1) return // the end of the previous segment
    const local = seg.ratio * bpm
    const next = tempo[i + 1]
    const startSec = secOf(seg.startBeat)
    const endSec = next ? secOf(next.startBeat) : Infinity
    const range = trackBeatsInRange(onset, hopSec, local, startSec, Math.min(endSec, durationSec))
    const minGap = 30 / Math.max(local, bpm)
    const before = times.filter((t) => t < startSec)
    const after = times.filter((t) => t >= endSec)
    let mid = range.filter(
      (t) =>
        (before.length === 0 || t > before[before.length - 1] + minGap) &&
        (after.length === 0 || t < after[0] - minGap)
    )
    if (mid.length < 2) return
    if (after.length === 0) mid = extendBeatsForward(mid, local, durationSec)
    times = [...before, ...mid, ...after]
    bounds.push([mid[0], after.length ? after[0] : Infinity])
    timed.push({ sec: mid[0], kind: 'tempo', ratio: seg.ratio })
    if (next?.ratio === 1) timed.push({ sec: after[0], kind: 'tempo', ratio: 1 })
  })
  const grid = gridOf(times, [])
  const beatOf = (sec: number): number => Math.round(secondsToBeat(grid, sec))
  const tempoMarkers = timed
    .map((m) => ({ id: newId(), atBeat: beatOf(m.sec), ratio: m.ratio, kind: m.kind }))
    .sort((a, b) => a.atBeat - b.atBeat)
  const ends = bounds
    .map(([, end], i) => ({ end, next: i + 1 < bounds.length ? bounds[i + 1][0] : Infinity }))
    .filter((b) => Number.isFinite(b.end))
    .map((b) => ({
      end: beatOf(b.end),
      next: Number.isFinite(b.next) ? beatOf(b.next) : times.length - 1
    }))
  return { beatTimes: times, tempoMarkers, ends }
}

/** Bars after a tempo segment used to find its downbeats again. */
const REALIGN_BARS = 16

/**
 * Meters of the final grid. A re-tracked tempo segment rarely holds whole bars, so after each
 * one the downbeat phase is measured again (findDownbeatPhase, on the beats up to the next
 * segment or REALIGN_BARS bars). When the 4/4 bar lines miss that downbeat, the bar that holds it
 * is shortened: a meter of r beats (1..3) on that bar line, then 4/4 again on the downbeat.
 */
function realignedMeters(
  beatTimes: number[],
  ends: { end: number; next: number }[],
  low: Float32Array,
  hopSec: number
): MeterChange[] {
  const meters: MeterChange[] = [{ atBeat: 0, beatsPerBar: BEATS_PER_BAR, denominator: 4 }]
  let barLine = 0 // a bar line of the current meter
  for (const { end, next } of ends) {
    const to = Math.min(next, end + REALIGN_BARS * BEATS_PER_BAR, beatTimes.length - 1)
    if (to - end < 2 * BEATS_PER_BAR) continue // too little to measure
    const downbeat =
      end + findDownbeatPhase(beatTimes.slice(end, to + 1), low, hopSec, BEATS_PER_BAR)
    const r = (((downbeat - barLine) % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR
    if (r === 0) continue
    const shortBar = downbeat - r
    if (shortBar <= barLine) continue
    meters.push(
      { atBeat: shortBar, beatsPerBar: r, denominator: 4 },
      { atBeat: downbeat, beatsPerBar: BEATS_PER_BAR, denominator: 4 }
    )
    barLine = downbeat
  }
  return meters
}

function rms(samples: Float32Array, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from))
  const b = Math.min(samples.length, Math.floor(to))
  if (b <= a) return 0
  let s = 0
  for (let i = a; i < b; i++) s += samples[i] * samples[i]
  return Math.sqrt(s / (b - a))
}

function normaliseToMax(values: number[]): number[] {
  const max = values.reduce((m, v) => Math.max(m, v), 0)
  return max > 0 ? values.map((v) => v / max) : values.map(() => 0)
}

/** RMS of the audio between consecutive beats, normalised to max 1 (all zeros if silent). */
function energyPerBeat(audio: MonoAudio, beatTimes: number[]): number[] {
  const sr = audio.sampleRate
  return normaliseToMax(
    intervals(beatTimes).map((_, i) => rms(audio.samples, beatTimes[i] * sr, beatTimes[i + 1] * sr))
  )
}

function kicksAsBeats(low: Float32Array, hopSec: number, grid: BeatGrid): number[] {
  const last = grid.beatTimes.length - 1
  return detectKicks(low, hopSec)
    .map((t) => secondsToBeat(grid, t))
    .filter((b) => b >= 0 && b <= last)
}

function gridOf(
  beatTimes: number[],
  tempoMarkers: TempoMarker[],
  meters: MeterChange[] = [{ atBeat: 0, beatsPerBar: BEATS_PER_BAR, denominator: 4 }]
): BeatGrid {
  return { beatTimes, meters, tempoMarkers }
}

/** Number of bars of the grid, following its meters. */
function barCountOf(grid: BeatGrid): number {
  return Math.max(1, barCount(grid))
}

/** Sections from parts starting on bars of the grid; a part without a kind takes it from its name. */
function toSections(
  grid: BeatGrid,
  parts: { startBar: number; name: string; kind?: SectionKind }[]
): Section[] {
  const last = grid.beatTimes.length - 1
  const startOf = (bar: number): number => Math.min(last, barStartBeat(grid, bar))
  return parts.map((p, i) => ({
    id: newId(),
    name: p.name,
    kind: p.kind ?? kindFromName(p.name),
    start: startOf(p.startBar),
    end: i + 1 < parts.length ? startOf(parts[i + 1].startBar) : last,
    free: false
  }))
}

/** Bar bounds of the grid in seconds, following its meters: bar i spans [out[i], out[i + 1]). */
function barTimesOf(grid: BeatGrid): number[] {
  const t = grid.beatTimes
  const last = t.length - 1
  const bars = barCountOf(grid)
  return Array.from({ length: bars + 1 }, (_, bar) => t[Math.min(last, barStartBeat(grid, bar))])
}

/**
 * Bars of the grid played in half-time: covered for at least half their length by a `feel`
 * marker of ratio 0.5 (which holds until the next `feel` marker).
 */
function halfTimeBarsOf(grid: BeatGrid): boolean[] {
  const last = grid.beatTimes.length - 1
  const feel = grid.tempoMarkers
    .filter((m) => m.kind === 'feel')
    .sort((a, b) => a.atBeat - b.atBeat)
  const spans = feel
    .map((m, i) => ({ m, end: i + 1 < feel.length ? feel[i + 1].atBeat : Infinity }))
    .filter(({ m }) => m.ratio === 0.5)
    .map(({ m, end }) => [m.atBeat, end] as const)
  return Array.from({ length: barCountOf(grid) }, (_, bar) => {
    const a = Math.min(last, barStartBeat(grid, bar))
    const b = Math.min(last, barStartBeat(grid, bar + 1))
    if (b <= a) return false
    let covered = 0
    for (const [from, to] of spans) covered += Math.max(0, Math.min(b, to) - Math.max(a, from))
    return covered >= (b - a) / 2
  })
}

/** dBFS mapped to 0..1 by loudnessEnergy. */
const LOUDNESS_FLOOR_DB = -30
const LOUDNESS_RANGE_DB = 22

/**
 * Absolute loudness of the whole input for mood suggestion: global RMS in dBFS mapped
 * linearly from −30 dBFS (0) to −8 dBFS (1), clamped; silence gives 0.
 */
export function loudnessEnergy(audio: MonoAudio): number {
  const level = rms(audio.samples, 0, audio.samples.length)
  if (!(level > 0)) return 0
  const db = 20 * Math.log10(level)
  return Math.min(1, Math.max(0, (db - LOUDNESS_FLOOR_DB) / LOUDNESS_RANGE_DB))
}

function fallback(
  audio: MonoAudio,
  durationSec: number,
  low: Float32Array,
  hopSec: number,
  bpm: number
): AnalysisResult {
  const grid = constantGrid(bpm, durationSec)
  const bars = barCountOf(grid)
  const parts: { startBar: number; name: string }[] = []
  for (let startBar = 0, n = 1; startBar < bars; startBar += FALLBACK_PART_BARS, n++) {
    parts.push({ startBar, name: `Partie ${n}` })
  }
  return {
    durationSec,
    grid,
    sections: toSections(grid, parts),
    energyPerBeat: energyPerBeat(audio, grid.beatTimes),
    kicks: kicksAsBeats(low, hopSec, grid),
    mode: 'majeur',
    suggestedMood: 'planant',
    bpm,
    baseBpm: bpm,
    tempoMarkers: [],
    usedFallback: true
  }
}

/**
 * Full analysis of a song: tempo (or `forcedBpm`, the base tempo), beat grid in 4/4 whose first
 * bar starts at or before 0 s, tempo changes (re-tracked at their own tempo) and half-time
 * passages as tempo markers, energy per beat, kicks (in beats), typed sections covering the whole
 * grid (structure by repetition, see segmentSections), mode and suggested mood. Falls back
 * to a constant grid (120 BPM, or `forcedBpm`) with 8-bar « Partie n » sections when no
 * pulse is found. A non-finite or non-positive `forcedBpm` is ignored.
 */
export function analyzeSong(audio: MonoAudio, opts?: { forcedBpm?: number }): AnalysisResult {
  const durationSec = audio.sampleRate > 0 ? audio.samples.length / audio.sampleRate : 0
  const spectra = computeSpectra(audio)
  const { hopSec } = spectra
  const onset = spectralFlux(spectra)
  const low = spectralFlux(spectra, BASS_LO_HZ, BASS_HI_HZ)
  // A non-finite or non-positive forced tempo is ignored (as if absent).
  const requested = opts?.forcedBpm
  const forced =
    requested !== undefined && Number.isFinite(requested) && requested > 0 ? requested : undefined
  const bpm = forced ?? estimateTempo(onset, hopSec)
  if (bpm === null) return fallback(audio, durationSec, low, hopSec, FALLBACK_BPM)

  const tracked = trackBeats(onset, hopSec, bpm)
  if (tracked.length < 2) return fallback(audio, durationSec, low, hopSec, forced ?? FALLBACK_BPM)
  const extended = extendBeats(tracked, bpm, durationSec)
  const trackedTimes = startAtZero(
    extended.slice(findDownbeatPhase(extended, low, hopSec, BEATS_PER_BAR)),
    bpm
  )
  if (trackedTimes.length < 2)
    return fallback(audio, durationSec, low, hopSec, forced ?? FALLBACK_BPM)

  const segments = detectTempoSegments(onset, low, hopSec, trackedTimes, BEATS_PER_BAR)
  const { beatTimes, tempoMarkers, ends } = applyTempoSegments(
    segments,
    trackedTimes,
    onset,
    hopSec,
    bpm,
    durationSec
  )
  const meters = realignedMeters(beatTimes, ends, low, hopSec)
  const grid = gridOf(
    beatTimes,
    tempoMarkers.map((m) => ({ ...m })),
    meters
  )
  const energy = energyPerBeat(audio, beatTimes)
  const chroma = chromaPerFrame(spectra)
  const bars = barFeatureMatrix({ spectra, chroma, onset, low, barTimes: barTimesOf(grid) })
  const parts = segmentSections({ ...bars, halfTimeBars: halfTimeBarsOf(grid) })
  const mode = detectMode(chroma)
  const meanEnergy = loudnessEnergy(audio)
  return {
    durationSec,
    grid,
    sections: toSections(grid, parts),
    energyPerBeat: energy,
    kicks: kicksAsBeats(low, hopSec, grid),
    mode,
    suggestedMood: suggestMood({ meanEnergy, bpm, mode }),
    bpm,
    baseBpm: bpm,
    tempoMarkers,
    usedFallback: false
  }
}
