import type { Id, Section, Song } from '@core/model/types'
import type { MonoAudio } from '@core/analysis/wav'
import { beatToSeconds, estimateBpm } from '@core/time/beatGrid'
import { decodedMono } from '../../audio/decode'
import type { ProjectStore } from '../../store/projectStore'
import { clampBpm } from './tempoFix'

/** A target within this ratio of x0.5, x1 or x2 of the measured tempo is a felt tempo, not a new grid. */
const FEEL_TOLERANCE = 0.02

export interface SectionTempoDeps {
  store: ProjectStore
  /** Re-tracks the beats of [startSec, endSec) at `bpm` (the worker, in the app). */
  retrack(audio: MonoAudio, bpm: number, startSec: number, endSec: number): Promise<number[]>
  /** Mono decoder (defaults to the shared decodeAudioData one). Must return fresh samples. */
  decode?(audio: { bytes: Uint8Array }): Promise<MonoAudio>
}

/**
 * Tempo of the section as measured on the grid (felt ratio excluded): 60 / mean beat interval of
 * `grid.beatTimes` inside the section.
 */
export function measuredSectionBpm(song: Song, section: Section): number {
  const t = song.grid.beatTimes
  const from = Math.max(0, Math.round(section.start))
  const to = Math.min(t.length - 1, Math.round(section.end))
  if (to <= from) return estimateBpm(song.grid)
  return (60 * (to - from)) / (t[to] - t[from])
}

function near(value: number, target: number): boolean {
  return Math.abs(value - target) <= FEEL_TOLERANCE * target
}

/** True when a `tempo` marker sits at or inside the section (it follows its own tempo). */
function hasOwnTempo(song: Song, section: Section): boolean {
  return song.grid.tempoMarkers.some(
    (m) => m.kind === 'tempo' && m.atBeat >= section.start - 0.01 && m.atBeat < section.end - 0.01
  )
}

function find(deps: SectionTempoDeps, sectionId: Id): { song: Song; section: Section } {
  const song = deps.store.getState().project.song
  const section = song?.sections.find((s) => s.id === sectionId)
  if (!song || !section) throw new Error('Section introuvable')
  return { song, section }
}

/** Re-tracks the section at `bpm` and, in the same undo step, clears its felt tempo. */
async function retrackSection(sectionId: Id, bpm: number, deps: SectionTempoDeps): Promise<void> {
  const { song, section } = find(deps, sectionId)
  const audio = deps.store.getState().audio
  if (!audio) throw new Error('Aucun morceau chargé')
  const startSec = beatToSeconds(song.grid, section.start)
  const endSec = beatToSeconds(song.grid, section.end)
  // decodedMono returns fresh samples: transferring them to the worker leaves the cache intact.
  const mono = await (deps.decode ?? decodedMono)(audio)
  const beats = await deps.retrack(mono, bpm, startSec, endSec)
  if (beats.length < 2) throw new Error('Aucun temps trouvé dans cette section')
  const st = deps.store.getState()
  st.batch(() => {
    st.applySectionRetrack(sectionId, beats, bpm)
    st.setSectionFeel(sectionId, 1)
  })
}

/**
 * Sets the tempo of a section. x0.5 / x2 of the measured tempo is a felt tempo (the grid is
 * unchanged); anything else re-tracks the section's beats at that tempo. Rejects when the
 * re-tracking fails: the project is then untouched.
 */
export async function setSectionTempo(sectionId: Id, bpm: number, deps: SectionTempoDeps): Promise<void> {
  const target = clampBpm(bpm)
  const { song, section } = find(deps, sectionId)
  const measured = measuredSectionBpm(song, section)
  const st = deps.store.getState()
  if (near(target, measured / 2)) st.setSectionFeel(sectionId, 0.5)
  else if (near(target, measured * 2)) st.setSectionFeel(sectionId, 2)
  else if (near(target, measured)) st.setSectionFeel(sectionId, 1)
  else await retrackSection(sectionId, target, deps)
}

/** Gives the section the tempo of the song: no felt tempo, and no tempo change of its own. */
export async function setSectionTempoLikeSong(sectionId: Id, deps: SectionTempoDeps): Promise<void> {
  const { song, section } = find(deps, sectionId)
  if (hasOwnTempo(song, section)) await retrackSection(sectionId, song.baseBpm, deps)
  else deps.store.getState().setSectionFeel(sectionId, 1)
}
