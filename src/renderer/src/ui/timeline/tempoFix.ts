import type { BeatGrid } from '@core/model/types'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import { decodeWav, type MonoAudio } from '@core/analysis/wav'
import type { ProjectStore } from '../../store/projectStore'

export const MIN_BPM = 30
export const MAX_BPM = 300
const FALLBACK_BPM = 120

/** Keeps a user-entered tempo in [MIN_BPM, MAX_BPM] (non-numbers fall back to 120). */
export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return FALLBACK_BPM
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm))
}

export function doubleBpm(bpm: number): number {
  return clampBpm(bpm * 2)
}

export function halveBpm(bpm: number): number {
  return clampBpm(bpm / 2)
}

/** French notation of a tempo ratio (×0,5, ×2…). */
export function formatRatio(ratio: number): string {
  return `×${String(Math.round(ratio * 100) / 100).replace('.', ',')}`
}

/** Song tempo from the grid: 60 / median beat interval. */
export function estimateBpm(grid: BeatGrid): number {
  const t = grid.beatTimes
  const intervals: number[] = []
  for (let i = 1; i < t.length; i++) intervals.push(t[i] - t[i - 1])
  if (intervals.length === 0) return FALLBACK_BPM
  intervals.sort((a, b) => a - b)
  const mid = intervals.length >> 1
  const median = intervals.length % 2 ? intervals[mid] : (intervals[mid - 1] + intervals[mid]) / 2
  return median > 0 ? 60 / median : FALLBACK_BPM
}

export interface CorrectTempoDeps {
  store: ProjectStore
  analyze(audio: MonoAudio, opts: { forcedBpm: number }): Promise<AnalysisResult>
}

/**
 * Re-analyses the stored audio at a forced tempo, then replaces the grid, sections and
 * analysis data of the song and regenerates the lighting program.
 */
export async function correctTempo(bpm: number, deps: CorrectTempoDeps): Promise<void> {
  const audio = deps.store.getState().audio
  if (!audio || !deps.store.getState().project.song) throw new Error('Aucun morceau chargé')
  // decodeWav returns fresh samples: transferring them to the worker leaves the stored bytes intact.
  const mono = decodeWav(audio.bytes)
  const r = await deps.analyze(mono, { forcedBpm: clampBpm(bpm) })
  const st = deps.store.getState()
  st.updateSong({
    grid: r.grid,
    sections: r.sections,
    energyPerBeat: r.energyPerBeat,
    kicks: r.kicks,
    mode: r.mode
  })
  st.regenerateProgram()
}
