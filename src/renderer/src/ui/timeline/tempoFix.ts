import { estimateBpm } from '@core/time/beatGrid'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'
import { decodedMono } from '../../audio/decode'
import type { ProjectStore } from '../../store/projectStore'
import type { UiStore } from '../../store/uiStore'

export const MIN_BPM = 30
export const MAX_BPM = 300
const FALLBACK_BPM = 120

export { estimateBpm }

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

export interface CorrectTempoDeps {
  store: ProjectStore
  ui: UiStore
  analyze(audio: MonoAudio, opts: { forcedBpm: number }): Promise<AnalysisResult>
  /** Mono decoder (defaults to the shared decodeAudioData one). Must return fresh samples. */
  decode?(audio: { bytes: Uint8Array }): Promise<MonoAudio>
}

/**
 * Re-analyses the stored audio at a forced tempo, then replaces the grid (with its re-detected
 * tempo markers), sections, base tempo and analysis data of the song and regenerates the lighting
 * program. The loop is cleared: its beats no longer cover the same music. On failure the project
 * is left untouched.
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
      mode: r.mode,
      // The corrected tempo is the new base tempo; the re-detected markers refer to it.
      baseBpm: r.baseBpm
    })
    st.regenerateProgram()
  })
  deps.ui.getState().setLoop(null)
}
