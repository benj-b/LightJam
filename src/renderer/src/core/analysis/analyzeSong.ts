import type { BeatGrid, MoodId, Section, Song } from '../model/types'
import { newId } from '../model/ids'
import { kindFromName } from '../model/sectionKinds'
import { constantGrid, secondsToBeat } from '../time/beatGrid'
import type { MonoAudio } from './wav'
import { chromaPerFrame, computeSpectra, spectralFlux, type Spectra } from './spectrum'
import { estimateTempo } from './tempo'
import { findDownbeatPhase, trackBeats } from './beats'
import { detectKicks } from './kicks'
import { detectMode } from './keyMode'
import { suggestMood } from './mood'
import { segmentSections } from './sections'

export type AnalysisResult = Pick<
  Song,
  'durationSec' | 'grid' | 'sections' | 'energyPerBeat' | 'kicks' | 'mode'
> & { suggestedMood: MoodId; bpm: number; usedFallback: boolean }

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
  const out = [...before.reverse(), ...beats]
  for (let t = out[out.length - 1]; t < durationSec;) {
    t += period
    out.push(t)
  }
  return out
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

function gridOf(beatTimes: number[]): BeatGrid {
  return {
    beatTimes,
    meters: [{ atBeat: 0, beatsPerBar: BEATS_PER_BAR, denominator: 4 }],
    tempoMarkers: []
  }
}

function barCountOf(grid: BeatGrid): number {
  return Math.max(1, Math.ceil((grid.beatTimes.length - 1) / BEATS_PER_BAR))
}

function toSections(grid: BeatGrid, parts: { startBar: number; name: string }[]): Section[] {
  const last = grid.beatTimes.length - 1
  return parts.map((p, i) => ({
    id: newId(),
    name: p.name,
    kind: kindFromName(p.name),
    start: p.startBar * BEATS_PER_BAR,
    end: i + 1 < parts.length ? parts[i + 1].startBar * BEATS_PER_BAR : last,
    free: false
  }))
}

/** Per bar: [energy (normalised to max), bass share 30–150 Hz, mean chroma ×12], plus the raw bar energy. */
function barFeatures(
  audio: MonoAudio,
  spectra: Spectra,
  chroma: Float32Array[],
  grid: BeatGrid
): { features: number[][]; energy: number[] } {
  const t = grid.beatTimes
  const last = t.length - 1
  const bars = barCountOf(grid)
  const sr = audio.sampleRate
  const { hopSec, binHz, mags } = spectra
  const bassLo = Math.ceil(BASS_LO_HZ / binHz)
  const bassHi = Math.floor(BASS_HI_HZ / binHz)
  const energy: number[] = []
  const rest: number[][] = []
  for (let bar = 0; bar < bars; bar++) {
    const t0 = t[bar * BEATS_PER_BAR]
    const t1 = t[Math.min(last, (bar + 1) * BEATS_PER_BAR)]
    energy.push(rms(audio.samples, t0 * sr, t1 * sr))
    const f0 = Math.max(0, Math.ceil(t0 / hopSec))
    const f1 = Math.min(mags.length, Math.ceil(t1 / hopSec))
    let bass = 0
    let total = 0
    const c = new Array(12).fill(0)
    for (let f = f0; f < f1; f++) {
      const m = mags[f]
      for (let k = 0; k < m.length; k++) {
        const p = m[k] * m[k]
        total += p
        if (k >= bassLo && k <= bassHi) bass += p
      }
      for (let i = 0; i < 12; i++) c[i] += chroma[f][i]
    }
    const frames = f1 - f0
    rest.push([total > 0 ? bass / total : 0, ...c.map((v) => (frames > 0 ? v / frames : 0))])
  }
  const normalised = normaliseToMax(energy)
  return { features: rest.map((r, i) => [normalised[i], ...r]), energy }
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
    usedFallback: true
  }
}

/**
 * Full analysis of a song: tempo (or `forcedBpm`), beat grid in 4/4 starting on the first
 * downbeat, energy per beat, kicks (in beats), sections, mode and suggested mood. Falls back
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
  const beatTimes = extended.slice(findDownbeatPhase(extended, low, hopSec, BEATS_PER_BAR))
  if (beatTimes.length < 2) return fallback(audio, durationSec, low, hopSec, forced ?? FALLBACK_BPM)

  const grid = gridOf(beatTimes)
  const energy = energyPerBeat(audio, beatTimes)
  const chroma = chromaPerFrame(spectra)
  const bars = barFeatures(audio, spectra, chroma, grid)
  const mode = detectMode(chroma)
  const meanEnergy = loudnessEnergy(audio)
  return {
    durationSec,
    grid,
    sections: toSections(grid, segmentSections(bars.features, bars.energy)),
    energyPerBeat: energy,
    kicks: kicksAsBeats(low, hopSec, grid),
    mode,
    suggestedMood: suggestMood({ meanEnergy, bpm, mode }),
    bpm,
    usedFallback: false
  }
}
