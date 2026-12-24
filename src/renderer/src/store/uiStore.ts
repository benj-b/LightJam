import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { Beat, Id, RGB, TabId } from '@core/model/types'
import type { TimelineClipboard } from '@core/project/timelineClipboard'
import type { SnapMode } from '@core/time/beatGrid'
import type { ExportCamera } from '../export/shots'

export type SelectionKind = 'fixture' | 'group' | 'member' | 'clip' | 'keyframe' | 'section' | 'tempoMarker'
export interface SelectionItem {
  kind: SelectionKind
  id: Id
}
export type { SnapMode }
/** The setlist is not about the open project: its tab is not recorded in it. */
export type AppTab = TabId | 'setlist'
/** State of the song audio in the player: none loaded, decoding, playable, undecodable. */
export type AudioStatus = 'none' | 'loading' | 'ready' | 'error'
/** Timeline drawer of the Scène tab. */
export interface TimelineDrawer {
  open: boolean
  /** Height in pixels when open. */
  height: number
}

/** Settings of the « Rendu » tab, remembered for the session (not saved in the .show). */
export interface ExportSettings {
  format: 'horizontal' | 'vertical'
  /** Short side of the image, in pixels. */
  resolution: 720 | 1080 | 2160
  fps: 30 | 60
  camera: ExportCamera
  range: 'song' | 'loop'
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: 'horizontal',
  resolution: 1080,
  fps: 30,
  camera: 'realisateur',
  range: 'song'
}

/** Blocks and curve points being dragged together: drawn `shift` beats away until released. */
export interface TimelineDrag {
  shift: Beat
  /** Alt: copies go there, the originals stay. */
  copy: boolean
  /** New values of the curve points dragged up or down. */
  values: Record<Id, number>
}

export interface UiState {
  activeTab: AppTab
  selection: SelectionItem[]
  playheadBeat: Beat
  playing: boolean
  loop: { start: Beat; end: Beat } | null
  snap: SnapMode
  /** Pixels per beat. */
  timelineZoom: number
  audioStatus: AudioStatus
  /**
   * Volume of the song in LightJam (0..1); the exported videos keep theirs. Not remembered:
   * reading localStorage at startup freezes a second LightJam window for seconds.
   */
  volume: number
  /** A tick on each beat while the song plays. */
  metronome: boolean
  /** « Sélection » in the timeline: a drag draws the rectangle even from a block. */
  selectTool: boolean
  timelineDrawer: TimelineDrawer
  /** Share of the Studio tab height given to the timeline (0..1). */
  studioTimelineShare: number
  /** Share of the Programmation tab height given to the timeline (0..1). */
  programmingTimelineShare: number
  /** True while a tempo re-tracking runs: tempo markers can neither be dragged nor edited. */
  retracking: boolean
  /** The selection being dragged in the timeline; null when it is not. */
  timelineDrag: TimelineDrag | null
  /** Clips and curve points copied with Ctrl+C or « Copier », here or in another window. */
  timelineClipboard: TimelineClipboard | null
  /** What the last paste could not place, shown until it is closed; null when nothing. */
  notice: string | null
  /** Colour copied with « Copier la couleur » (clips and keyframes). */
  colorClipboard: RGB | null
  exportSettings: ExportSettings
  /** True while a video export runs: tabs, file commands, shortcuts and playback are blocked. */
  exporting: boolean
  /** True while a song runs in the Live tab: same things blocked, the playhead is its own. */
  live: boolean
  /** True while the setlist plays: same things blocked, its songs stand in for the project. */
  setlist: boolean
  /**
   * Files of the project being opened, saved or imported (from the click to the last answer):
   * the setlist waits, its songs would be taken for the project.
   */
  fileWork: number
  setTab(tab: AppTab): void
  select(items: SelectionItem[], additive?: boolean): void
  /** Maj+clic: adds the item to the selection, or takes it out. */
  toggleSelected(item: SelectionItem): void
  clearSelection(): void
  setPlayhead(beat: Beat): void
  setPlaying(playing: boolean): void
  setLoop(loop: { start: Beat; end: Beat } | null): void
  setSnap(snap: SnapMode): void
  setZoom(zoom: number): void
  setAudioStatus(status: AudioStatus): void
  setVolume(volume: number): void
  setMetronome(metronome: boolean): void
  setSelectTool(selectTool: boolean): void
  setTimelineDrawer(patch: Partial<TimelineDrawer>): void
  setStudioTimelineShare(share: number): void
  setProgrammingTimelineShare(share: number): void
  setRetracking(retracking: boolean): void
  setTimelineDrag(drag: TimelineDrag | null): void
  setTimelineClipboard(clipboard: TimelineClipboard | null): void
  setNotice(notice: string | null): void
  setColorClipboard(c: RGB | null): void
  setExportSettings(patch: Partial<ExportSettings>): void
  setExporting(exporting: boolean): void
  setLive(live: boolean): void
  setSetlist(setlist: boolean): void
  /** Returns the function to call, once, when it is over. */
  beginFileWork(): () => void
}

export type UiStore = StoreApi<UiState>

export function createUiStore(): UiStore {
  return createStore<UiState>()((set) => ({
    activeTab: 'scene',
    selection: [],
    playheadBeat: 0,
    playing: false,
    loop: null,
    snap: 'beat',
    timelineZoom: 24,
    audioStatus: 'none',
    volume: 1,
    metronome: false,
    selectTool: false,
    timelineDrawer: { open: true, height: 240 },
    studioTimelineShare: 0.4,
    programmingTimelineShare: 0.62,
    retracking: false,
    timelineDrag: null,
    timelineClipboard: null,
    notice: null,
    colorClipboard: null,
    exportSettings: { ...DEFAULT_EXPORT_SETTINGS },
    exporting: false,
    live: false,
    setlist: false,
    fileWork: 0,
    setTab: (activeTab) => set({ activeTab }),
    select: (items, additive = false) =>
      set((s) => {
        if (!additive) return { selection: [...items] }
        const next = [...s.selection]
        for (const it of items) {
          if (!next.some((x) => x.kind === it.kind && x.id === it.id)) next.push(it)
        }
        return { selection: next }
      }),
    toggleSelected: (item) =>
      set(({ selection }) => {
        const rest = selection.filter((x) => x.kind !== item.kind || x.id !== item.id)
        return { selection: rest.length < selection.length ? rest : [...selection, item] }
      }),
    clearSelection: () => set({ selection: [] }),
    setTimelineDrag: (timelineDrag) => set({ timelineDrag }),
    setPlayhead: (playheadBeat) => set({ playheadBeat }),
    setPlaying: (playing) => set({ playing }),
    setLoop: (loop) => set({ loop }),
    setSnap: (snap) => set({ snap }),
    setZoom: (timelineZoom) => set({ timelineZoom }),
    setAudioStatus: (audioStatus) => set({ audioStatus }),
    setVolume: (volume) => set({ volume }),
    setMetronome: (metronome) => set({ metronome }),
    setSelectTool: (selectTool) => set({ selectTool }),
    setTimelineDrawer: (patch) => set((s) => ({ timelineDrawer: { ...s.timelineDrawer, ...patch } })),
    setStudioTimelineShare: (studioTimelineShare) => set({ studioTimelineShare }),
    setProgrammingTimelineShare: (programmingTimelineShare) => set({ programmingTimelineShare }),
    setRetracking: (retracking) => set({ retracking }),
    setTimelineClipboard: (timelineClipboard) => set({ timelineClipboard }),
    setNotice: (notice) => set({ notice }),
    setColorClipboard: (c) => set({ colorClipboard: c ? { ...c } : null }),
    setExportSettings: (patch) =>
      set((s) => ({ exportSettings: { ...s.exportSettings, ...patch } })),
    setExporting: (exporting) => set({ exporting }),
    setLive: (live) => set({ live }),
    setSetlist: (setlist) => set({ setlist }),
    beginFileWork: () => {
      set((s) => ({ fileWork: s.fileWork + 1 }))
      return () => set((s) => ({ fileWork: s.fileWork - 1 }))
    }
  }))
}

/** Why the app is blocked now, for the tooltips of what is disabled; null when it is not. */
export function blockedBy(s: Pick<UiState, 'exporting' | 'live' | 'setlist'>): string | null {
  if (s.exporting) return 'Export vidéo en cours'
  if (s.live) return 'Morceau en cours en live'
  return s.setlist ? 'Setlist en cours' : null
}

/** Why the setlist cannot start now; null when it can. */
export function setlistWaits(
  s: Pick<UiState, 'exporting' | 'live' | 'setlist' | 'fileWork' | 'retracking'>
): string | null {
  if (s.fileWork > 0) return "Un fichier est en cours d'ouverture, d'import ou d'enregistrement"
  return blockedBy(s) ?? (s.retracking ? 'Calcul du tempo en cours' : null)
}

export const uiStore = createUiStore()

/** Runs something that reads or writes a file of the project. */
export async function duringFileWork<T>(work: () => Promise<T>): Promise<T> {
  const done = uiStore.getState().beginFileWork()
  try {
    return await work()
  } finally {
    done()
  }
}

/** Resolves once no export runs. */
export function exportOver(): Promise<void> {
  return new Promise((resolve) => {
    if (!uiStore.getState().exporting) return resolve()
    const off = uiStore.subscribe((s) => {
      if (s.exporting) return
      off()
      resolve()
    })
  })
}

export function useUiStore<T>(selector: (s: UiState) => T): T {
  return useStore(uiStore, selector)
}
