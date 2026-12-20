import type { Beat, Id, Section, SectionKind, Song, TempoMarker } from '@core/model/types'
import type { MonoAudio } from '@core/analysis/wav'
import { beatToSeconds, bpmAt, estimateBpm, feltRatioAt, secondsToBeat } from '@core/time/beatGrid'
import { decodedMono } from '../../audio/decode'
import type { ProjectStore } from '../../store/projectStore'
import type { UiStore } from '../../store/uiStore'
import { clampBpm } from './tempoFix'

/** A target within this ratio of x0.5, x1 or x2 of the measured tempo is a felt tempo, not a new grid. */
const FEEL_TOLERANCE = 0.02

/** BPM within which a section is at the song tempo. */
const BASE_TEMPO_TOLERANCE = 0.5

/** Beat positions closer than this are the same position. */
const BEAT_EPS = 0.01

export interface SectionTempoDeps {
  store: ProjectStore
  /** Re-tracks the beats of [startSec, endSec) at `bpm` (the worker, in the app). */
  retrack(audio: MonoAudio, bpm: number, startSec: number, endSec: number): Promise<number[]>
  /** Mono decoder (defaults to the shared decodeAudioData one). Must return fresh samples. */
  decode?(audio: { bytes: Uint8Array }): Promise<MonoAudio>
}

/**
 * Tempo of the beats [startBeat, endBeat) as measured on the grid (felt ratio excluded):
 * 60 / mean beat interval of `grid.beatTimes` inside the range.
 */
export function measuredRangeBpm(song: Song, startBeat: Beat, endBeat: Beat): number {
  const t = song.grid.beatTimes
  const from = Math.max(0, Math.round(startBeat))
  const to = Math.min(t.length - 1, Math.round(endBeat))
  if (to <= from) return estimateBpm(song.grid)
  return (60 * (to - from)) / (t[to] - t[from])
}

/** Tempo of the section as measured on the grid (felt ratio excluded). */
export function measuredSectionBpm(song: Song, section: Section): number {
  return measuredRangeBpm(song, section.start, section.end)
}

function near(value: number, target: number): boolean {
  return Math.abs(value - target) <= FEEL_TOLERANCE * target
}

function find(deps: SectionTempoDeps, sectionId: Id): { song: Song; section: Section } {
  const song = deps.store.getState().project.song
  const section = song?.sections.find((s) => s.id === sectionId)
  if (!song || !section) throw new Error('Section introuvable')
  return { song, section }
}

interface RetrackOptions {
  /** Runs in the same undo step, once the beats are replaced (the range then has its new extent). */
  afterRetrack?(): void
  /** False when no `tempo` marker must be left at the start of the range. */
  placeStartMarker?: boolean
}

/** Re-tracks the beats of [startBeat, endBeat) at `bpm`: one undo step, the project untouched on failure. */
async function retrackRange(
  startBeat: Beat,
  endBeat: Beat,
  bpm: number,
  deps: SectionTempoDeps,
  opts: RetrackOptions = {}
): Promise<void> {
  const song = deps.store.getState().project.song
  const audio = deps.store.getState().audio
  if (!song || !audio) throw new Error('Aucun morceau chargé')
  // The range is re-tracked between whole beats: those beats stay where they are (applyRangeRetrack).
  const startSec = beatToSeconds(song.grid, Math.round(startBeat))
  const endSec = beatToSeconds(song.grid, Math.round(endBeat))
  // decodedMono returns fresh samples: transferring them to the worker leaves the cache intact.
  const mono = await (deps.decode ?? decodedMono)(audio)
  const beats = await deps.retrack(mono, bpm, startSec, endSec)
  if (beats.length < 2) throw new Error('Aucun temps trouvé dans cette plage')
  const st = deps.store.getState()
  st.batch(() => {
    st.applyRangeRetrack(startBeat, endBeat, beats, bpm, { placeStartMarker: opts.placeStartMarker })
    opts.afterRetrack?.()
  })
}

interface RangeTempoOptions {
  /** Sets the felt tempo of the range (default: `setRangeFeel` on the range). */
  setFeel?(ratio: 0.5 | 1 | 2): void
  afterRetrack?(): void
}

/**
 * Sets the tempo of any beat range. x0.5 / x2 of the measured tempo is a felt tempo (the grid is
 * unchanged); anything else re-tracks the range's beats at that tempo. Rejects when the
 * re-tracking fails: the project is then untouched.
 */
export async function setRangeTempo(
  startBeat: Beat,
  endBeat: Beat,
  bpm: number,
  deps: SectionTempoDeps,
  opts: RangeTempoOptions = {}
): Promise<void> {
  const target = clampBpm(bpm)
  const song = deps.store.getState().project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const measured = measuredRangeBpm(song, startBeat, endBeat)
  const st = deps.store.getState()
  const setFeel =
    opts.setFeel ??
    ((ratio: 0.5 | 1 | 2): void =>
      st.setRangeFeel(startBeat, endBeat, ratio, endBeat < song.grid.beatTimes.length - 1))
  if (near(target, measured / 2)) setFeel(0.5)
  else if (near(target, measured * 2)) setFeel(2)
  else if (near(target, measured)) setFeel(1)
  else await retrackRange(startBeat, endBeat, target, deps, { afterRetrack: opts.afterRetrack })
}

/** Re-tracks the section at `bpm` and, in the same undo step, clears its felt tempo. */
async function retrackSection(sectionId: Id, bpm: number, deps: SectionTempoDeps): Promise<void> {
  const { section } = find(deps, sectionId)
  await retrackRange(section.start, section.end, bpm, deps, {
    afterRetrack: () => deps.store.getState().setSectionFeel(sectionId, 1)
  })
}

/**
 * Sets the tempo of a section: a felt tempo for x0.5 / x2 of the measured tempo, else a
 * re-tracking of its beats (see `setRangeTempo`).
 */
export async function setSectionTempo(sectionId: Id, bpm: number, deps: SectionTempoDeps): Promise<void> {
  const { section } = find(deps, sectionId)
  const st = deps.store.getState()
  await setRangeTempo(section.start, section.end, bpm, deps, {
    setFeel: (ratio) => st.setSectionFeel(sectionId, ratio),
    afterRetrack: () => st.setSectionFeel(sectionId, 1)
  })
}

/**
 * Adds a section of `kind` over [startBeat, endBeat) at `bpm`, with its lights (spec §11.3).
 * When `bpm` is not the measured tempo of the range, it is applied as a section tempo first: a
 * felt tempo for x0.5 / x2, else the range is re-tracked (async) and the section then covers the
 * same instants, on the nearest beats of the new grid. Tempo, section and lights are one undo
 * step; on failure nothing changes and the promise rejects. The felt tempo after the range is
 * kept. Resolves to the new section id.
 */
export async function addSectionWithTempo(
  startBeat: Beat,
  endBeat: Beat,
  kind: SectionKind,
  bpm: number,
  deps: SectionTempoDeps
): Promise<Id> {
  const song = deps.store.getState().project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const st = deps.store.getState()
  const startSec = beatToSeconds(song.grid, startBeat)
  const endSec = beatToSeconds(song.grid, endBeat)
  const hasNext = endBeat < song.sections[song.sections.length - 1].end - BEAT_EPS
  const feltAfter = feltRatioAt(song.grid, endBeat)
  let added: Id | null = null
  /** Felt tempo of the new range, then the section and its lights (inside the caller's batch). */
  const place = (start: Beat, end: Beat, ratio: 0.5 | 1 | 2): void => {
    st.setRangeFeel(start, end, ratio, hasNext)
    // The felt tempo that followed the range goes on after the new section.
    const grid = deps.store.getState().project.song!.grid
    const restorable = feltAfter === 0.5 || feltAfter === 1 || feltAfter === 2
    if (hasNext && restorable && feltRatioAt(grid, end) !== feltAfter) {
      st.setRangeFeel(end, end, feltAfter, false)
    }
    added = st.addSectionWithLights(start, end, kind)
    // Rolls the batch back: no tempo change without its section.
    if (added === null) throw new Error("Moins d'une mesure : section non ajoutée")
  }
  await setRangeTempo(startBeat, endBeat, bpm, deps, {
    setFeel: (ratio) => st.batch(() => place(startBeat, endBeat, ratio)),
    afterRetrack: () => {
      // Same instants on the new grid, on its nearest beats: section bounds stay whole beats. The
      // retimed boundaries of the sections there are snapped too, else the insertion would absorb
      // the sliver left between them and the new section.
      const grid = deps.store.getState().project.song!.grid
      const start = Math.round(secondsToBeat(grid, startSec))
      const end = Math.round(secondsToBeat(grid, endSec))
      for (const at of [start, end]) {
        const sections = deps.store.getState().project.song!.sections
        const near = sections.find(
          (x, i) => i > 0 && x.start !== at && Math.abs(x.start - at) < 0.5
        )
        if (near) st.moveSectionBoundary(near.id, at)
      }
      place(start, end, 1)
    }
  })
  return added!
}

/** Gives the section the tempo of the song: no felt tempo, and no tempo change of its own. */
export async function setSectionTempoLikeSong(sectionId: Id, deps: SectionTempoDeps): Promise<void> {
  const { song, section } = find(deps, sectionId)
  if (Math.abs(measuredSectionBpm(song, section) - song.baseBpm) > BASE_TEMPO_TOLERANCE) await retrackSection(sectionId, song.baseBpm, deps)
  else deps.store.getState().setSectionFeel(sectionId, 1)
}

function findMarker(deps: SectionTempoDeps, id: Id): { song: Song; marker: TempoMarker } {
  const song = deps.store.getState().project.song
  const marker = song?.grid.tempoMarkers.find((m) => m.id === id)
  if (!song || !marker) throw new Error('Marqueur introuvable')
  return { song, marker }
}

/** Span a `tempo` marker rules: from the marker to the next `tempo` marker, or the song end. */
export function tempoMarkerSpan(song: Song, marker: TempoMarker): { start: Beat; end: Beat } {
  const next = song.grid.tempoMarkers.find((m) => m.kind === 'tempo' && m.id !== marker.id && m.atBeat > marker.atBeat)
  return { start: marker.atBeat, end: next ? next.atBeat : song.grid.beatTimes.length - 1 }
}

/**
 * Edits the BPM of a `tempo` marker: re-tracks its span at `bpm`. x0.5 / x2 of the measured
 * tempo become a felt tempo instead; the measured tempo itself changes nothing. A re-tracking
 * replaces the marker: resolves to the id of the marker that now starts the span (the same id
 * when it was kept), or null when none is left (the span is back to the tempo before it).
 */
export async function setTempoMarkerBpm(id: Id, bpm: number, deps: SectionTempoDeps): Promise<Id | null> {
  const { song, marker } = findMarker(deps, id)
  const { start, end } = tempoMarkerSpan(song, marker)
  if (near(clampBpm(bpm), measuredRangeBpm(song, start, end))) return id
  await setRangeTempo(start, end, bpm, deps)
  const markers = deps.store.getState().project.song?.grid.tempoMarkers ?? []
  if (markers.some((m) => m.id === id)) return id
  const at = Math.round(start)
  return markers.find((m) => m.kind === 'tempo' && Math.round(m.atBeat) === at)?.id ?? null
}

/** Span of a tempo change added at `atBeat` (a whole beat): up to the next `tempo` marker, or the song end. */
export function newTempoChangeSpan(song: Song, atBeat: Beat): { start: Beat; end: Beat } {
  const start = Math.max(0, Math.round(atBeat))
  const next = song.grid.tempoMarkers.find((m) => m.kind === 'tempo' && Math.round(m.atBeat) > start)
  return { start, end: next ? Math.round(next.atBeat) : song.grid.beatTimes.length - 1 }
}

/**
 * « + Changement de tempo » at `atBeat` (rounded to a whole beat): sets the tempo of the span up
 * to the next `tempo` marker or the song end (see `setRangeTempo`: x0.5 / x2 of the measured tempo
 * is a felt tempo, x1 resets it, anything else re-tracks). The felt tempo already in force at
 * `atBeat` changes nothing.
 */
export async function addTempoChange(atBeat: Beat, bpm: number, deps: SectionTempoDeps): Promise<void> {
  const song = deps.store.getState().project.song
  if (!song || song.grid.beatTimes.length < 2) throw new Error('Aucun morceau chargé')
  const { start, end } = newTempoChangeSpan(song, atBeat)
  if (end <= start) throw new Error('Plage trop courte pour un changement de tempo')
  if (near(clampBpm(bpm), bpmAt(song.grid, start))) return
  await setRangeTempo(start, end, bpm, deps)
}

/**
 * Deletes a tempo marker. A `feel` marker is simply removed. A `tempo` marker's span is first
 * re-tracked at the tempo in force just before it (felt ratio ignored; the song tempo at beat 0),
 * so that music and grid stay aligned: one undo step.
 */
export async function deleteTempoMarker(id: Id, deps: SectionTempoDeps): Promise<void> {
  const { song, marker } = findMarker(deps, id)
  const st = deps.store.getState()
  const { start, end } = tempoMarkerSpan(song, marker)
  if (marker.kind === 'feel' || end - start < 1 || song.grid.beatTimes.length < 2) {
    st.removeTempoMarker(id)
    return
  }
  // bpmAt scales the measured tempo by the felt ratio: divide it out to get the grid's own tempo.
  const before = marker.atBeat - 1
  const bpm = clampBpm(marker.atBeat < 1 ? song.baseBpm : bpmAt(song.grid, before) / feltRatioAt(song.grid, before))
  await retrackRange(start, end, bpm, deps, {
    placeStartMarker: false,
    afterRetrack: () => {
      const now = deps.store.getState()
      if (now.project.song?.grid.tempoMarkers.some((m) => m.id === id)) now.removeTempoMarker(id)
    }
  })
}

/**
 * Deletes tempo markers one after the other (see `deleteTempoMarker`) while `ui.retracking` is
 * set, and drops them from the selection. Stops at the first failure and rethrows it.
 */
export async function deleteTempoMarkers(ids: Id[], deps: SectionTempoDeps, ui: UiStore): Promise<void> {
  ui.getState().setRetracking(true)
  try {
    for (const id of ids) {
      await deleteTempoMarker(id, deps)
      ui.getState().select(ui.getState().selection.filter((s) => !(s.kind === 'tempoMarker' && s.id === id)))
    }
  } finally {
    ui.getState().setRetracking(false)
  }
}

/** Message shown to the user for a failed re-tracking. */
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "Échec de l'analyse"
}
