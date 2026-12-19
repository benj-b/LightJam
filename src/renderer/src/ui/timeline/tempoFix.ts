import type { BeatGrid } from '@core/model/types'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'
import { decodedMono } from '../../audio/decode'
import type { ProjectStore } from '../../store/projectStore'
import type { UiStore } from '../../store/uiStore'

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

/**
 * Song tempo from the grid: least-squares slope of beat time against beat index. Unlike a
 * median interval, it is not biased by frame-quantised beat times (alternating intervals).
 */
export function estimateBpm(grid: BeatGrid): number {
  const t = grid.beatTimes
  const n = t.length
  if (n < 2) return FALLBACK_BPM
  const meanI = (n - 1) / 2
  let meanT = 0
  for (const x of t) meanT += x
  meanT /= n
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (i - meanI) * (t[i] - meanT)
    den += (i - meanI) * (i - meanI)
  }
  const period = num / den
  return period > 0 ? 60 / period : FALLBACK_BPM
}

export interface CorrectTempoDeps {
  store: ProjectStore
  ui: UiStore
  analyze(audio: MonoAudio, opts: { forcedBpm: number }): Promise<AnalysisResult>
  /** Mono decoder (defaults to the shared decodeAudioData one). Must return fresh samples. */
  decode?(audio: { bytes: Uint8Array }): Promise<MonoAudio>
}

/**
 * Re-analyses the stored audio at a forced tempo, then replaces the grid, sections and
 * analysis data of the song and regenerates the lighting program. The loop is cleared: its
 * beats no longer cover the same music. On failure the project is left untouched.
 */
export async function correctTempo(bpm: number, deps: CorrectTempoDeps): Promise<void> {
  const audio = deps.store.getState().audio
  if (!audio || !deps.store.getState().project.song) throw new Error('Aucun morceau chargé')
  // decodedMono returns fresh samples: transferring them to the worker leaves the cache intact.
  const mono = await (deps.decode ?? decodedMono)(audio)
  const r = await deps.analyze(mono, { forcedBpm: clampBpm(bpm) })
  // One undo step for the whole correction.
  deps.store.getState().batch(() => {
    const st = deps.store.getState()
    st.updateSong({
      grid: r.grid,
      sections: r.sections,
      energyPerBeat: r.energyPerBeat,
      kicks: r.kicks,
      mode: r.mode
    })
    st.regenerateProgram()
  })
  deps.ui.getState().setLoop(null)
}
