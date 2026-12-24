import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { Fixture, Id, Member, RGB, Stage } from '@core/model/types'
import {
  clampTransitionSec,
  LEAVE_SEC,
  newSetlistSong,
  type Setlist,
  type SetlistSong,
  type Transition
} from '@core/setlist/setlist'

/** What was read of a song's file. */
export type SongInfo =
  | {
      status: 'ok'
      durationSec: number
      stage: Stage
      fixtures: Fixture[]
      members: Member[]
      /** Main colour of the song. */
      color: RGB
    }
  | { status: 'absent' | 'sans-morceau' }
  | { status: 'illisible'; message: string }

export interface SetlistState {
  songs: SetlistSong[]
  /** The musicians walk on before the first song, and off after the last one. */
  entrance: boolean
  exit: boolean
  filePath: string | null
  dirty: boolean
  /** Counts the edits: what is written is compared by it. */
  edits: number
  /** By song id; none while its file is being read. */
  infos: Record<Id, SongInfo>
  /** Returns the ids of the added songs. */
  add(paths: string[]): Id[]
  remove(id: Id): void
  move(id: Id, to: number): void
  setTransition(id: Id, patch: Partial<Transition>): void
  setWalkOn(patch: Partial<Pick<Setlist, 'entrance' | 'exit'>>): void
  relocate(id: Id, path: string): void
  /** Not an edit. Ignored when the song has gone or points elsewhere since. */
  setInfo(id: Id, path: string, info: SongInfo, title?: string): void
  load(setlist: Setlist, filePath: string | null): void
  reset(): void
  /** `edits`: those that were written; one made meanwhile stays to be saved. */
  markSaved(filePath: string, edits: number): void
}

export type SetlistStore = StoreApi<SetlistState>

export function createSetlistStore(): SetlistStore {
  return createStore<SetlistState>()((set, get) => {
    const edit = (songs: SetlistSong[]): void =>
      set((s) => ({ songs, dirty: true, edits: s.edits + 1 }))
    const patch = (id: Id, change: (s: SetlistSong) => SetlistSong): SetlistSong[] =>
      get().songs.map((s) => (s.id === id ? change(s) : s))
    return {
      songs: [],
      entrance: true,
      exit: true,
      filePath: null,
      dirty: false,
      edits: 0,
      infos: {},
      add: (paths) => {
        const added = paths.map(newSetlistSong)
        if (added.length > 0) edit([...get().songs, ...added])
        return added.map((s) => s.id)
      },
      remove: (id) => edit(get().songs.filter((s) => s.id !== id)),
      move: (id, to) => {
        const { songs } = get()
        const from = songs.findIndex((s) => s.id === id)
        const at = Math.min(songs.length - 1, Math.max(0, to))
        if (from < 0 || from === at) return
        const next = songs.filter((s) => s.id !== id)
        next.splice(at, 0, songs[from])
        edit(next)
      },
      setTransition: (id, change) =>
        edit(
          patch(id, (s) => {
            const { leave, ...t } = { ...s.transition, ...change }
            // Time to go off and come back, when it is first asked for.
            const sec = leave && !s.transition.leave ? Math.max(t.sec, LEAVE_SEC) : t.sec
            const transition = { ...t, sec: clampTransitionSec(sec) }
            return { ...s, transition: leave ? { ...transition, leave } : transition }
          })
        ),
      setWalkOn: (change) => set((s) => ({ ...change, dirty: true, edits: s.edits + 1 })),
      relocate: (id, path) => edit(patch(id, (s) => ({ ...s, path }))),
      setInfo: (id, path, info, title) => {
        if (!get().songs.some((s) => s.id === id && s.path === path)) return
        set((s) => ({ infos: { ...s.infos, [id]: info } }))
        if (title && get().songs.some((s) => s.id === id && s.title !== title))
          set({ songs: patch(id, (s) => ({ ...s, title })) })
      },
      load: ({ songs, entrance, exit }, filePath) =>
        set({ songs, entrance, exit, filePath, dirty: false, infos: {} }),
      reset: () =>
        set({ songs: [], entrance: true, exit: true, filePath: null, dirty: false, infos: {} }),
      markSaved: (filePath, edits) =>
        set((s) => ({ filePath, dirty: s.edits !== edits && s.dirty }))
    }
  })
}

export const setlistStore = createSetlistStore()

export function useSetlistStore<T>(selector: (s: SetlistState) => T): T {
  return useStore(setlistStore, selector)
}
