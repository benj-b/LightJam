import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { Beat, Id, TabId } from '@core/model/types'

export type SelectionKind = 'fixture' | 'group' | 'member' | 'clip' | 'keyframe' | 'section'
export interface SelectionItem {
  kind: SelectionKind
  id: Id
}
export type SnapMode = 'off' | 'beat' | 'bar' | 'half'
/** State of the song audio in the player: none loaded, decoding, playable, undecodable. */
export type AudioStatus = 'none' | 'loading' | 'ready' | 'error'

export interface UiState {
  activeTab: TabId
  selection: SelectionItem[]
  playheadBeat: Beat
  playing: boolean
  loop: { start: Beat; end: Beat } | null
  snap: SnapMode
  /** Pixels per beat. */
  timelineZoom: number
  audioStatus: AudioStatus
  setTab(tab: TabId): void
  select(items: SelectionItem[], additive?: boolean): void
  clearSelection(): void
  setPlayhead(beat: Beat): void
  setPlaying(playing: boolean): void
  setLoop(loop: { start: Beat; end: Beat } | null): void
  setSnap(snap: SnapMode): void
  setZoom(zoom: number): void
  setAudioStatus(status: AudioStatus): void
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
    clearSelection: () => set({ selection: [] }),
    setPlayhead: (playheadBeat) => set({ playheadBeat }),
    setPlaying: (playing) => set({ playing }),
    setLoop: (loop) => set({ loop }),
    setSnap: (snap) => set({ snap }),
    setZoom: (timelineZoom) => set({ timelineZoom }),
    setAudioStatus: (audioStatus) => set({ audioStatus })
  }))
}

export const uiStore = createUiStore()

export function useUiStore<T>(selector: (s: UiState) => T): T {
  return useStore(uiStore, selector)
}
