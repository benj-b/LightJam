import { createStore, type StoreApi } from 'zustand/vanilla'
import type { SetlistSong } from '@core/setlist/setlist'
import { getTransport, type Transport } from '../audio/transport'
import { projectStore, type ProjectState, type ProjectStore } from '../store/projectStore'
import { setlistStore, type SetlistStore } from '../store/setlistStore'
import { setlistWaits, uiStore, type UiState, type UiStore } from '../store/uiStore'
import { publishSong, readSong, type ReadSong } from './readSong'

/** Time the picture takes to go dark (also the transition of the curtain in setlist.css). */
export const FADE_MS = 800

export interface SetlistView {
  /** `noir`: between two songs, the next one being loaded. `fin`: going dark after the last. */
  phase: 'arret' | 'noir' | 'joue' | 'pause' | 'fin'
  /** Song playing, about to, or the last one; null when stopped. */
  index: number | null
  /** The picture is dark. */
  curtain: boolean
  /** Songs passed over since the last start, and why. */
  skipped: string[]
}

export interface SetlistRunner {
  view: StoreApi<SetlistView>
  /** Plays from the song at `index` to the end of the list. */
  start(index?: number): void
  togglePause(): void
  next(): void
  /** Stops and gives the open project back. */
  stop(): void
}

interface Deps {
  project: ProjectStore
  ui: UiStore
  setlist: SetlistStore
  transport: Transport
  read(path: string): Promise<ReadSong>
}

/** What the songs take the place of, given back as it was. */
type Aside = Pick<ProjectState, 'project' | 'audio' | 'past' | 'future' | 'dirty' | 'filePath'> &
  Pick<UiState, 'playheadBeat' | 'loop'>

const WHY = {
  absent: 'fichier introuvable',
  illisible: 'fichier illisible',
  'sans-morceau': 'pas de morceau dans ce fichier'
} as const

/**
 * Plays the songs of the setlist one after the other. Each takes the place of the open project
 * in its store, without `loadFrom`: neither the tab, nor the file name, nor the unsaved mark are
 * those of the songs.
 */
export function createSetlistRunner({
  project,
  ui,
  setlist,
  transport,
  read
}: Deps): SetlistRunner {
  const view = createStore<SetlistView>()(() => ({
    phase: 'arret',
    index: null,
    curtain: false,
    skipped: []
  }))
  let songs: SetlistSong[] = []
  let aside: Aside | null = null
  /** Renewed by each start, skip and stop: what an older one was waiting for is dropped. */
  let turn = 0

  const until = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, Math.max(0, ms - performance.now())))

  /** Whether the sound just put in the project can be played, once it is decoded. */
  const soundReady = (): Promise<boolean> =>
    new Promise((resolve) => {
      let off = (): void => {}
      const look = (): boolean => {
        const { audioStatus } = ui.getState()
        if (audioStatus === 'loading') return false
        off()
        resolve(audioStatus === 'ready')
        return true
      }
      if (!look()) off = ui.subscribe(look)
    })

  const pass = (song: SetlistSong, why: string): void =>
    view.setState((s) => ({ skipped: [...s.skipped, `${song.title} : ${why}`] }))

  const stop = (): void => {
    if (!aside) return
    turn++
    view.setState({ phase: 'arret', index: null })
    transport.pause()
    const { playheadBeat, loop, ...opened } = aside
    aside = null
    project.setState(opened)
    ui.getState().setPlayhead(playheadBeat)
    ui.getState().setLoop(loop)
    ui.getState().setSetlist(false)
    view.setState({ curtain: false })
  }

  /** Goes dark, then plays the first song from `index` that can be, not before `startMs`. */
  const playFrom = async (index: number, startMs: number): Promise<void> => {
    const mine = ++turn
    const dropped = (): boolean => mine !== turn
    const dark = performance.now() + FADE_MS
    view.setState({ curtain: true })
    for (let i = index; i < songs.length; i++) {
      const song = songs[i]
      view.setState({ phase: 'noir', index: i })
      const unreadable = { status: 'illisible', message: 'Impossible de lire le fichier.' } as const
      const file = await read(song.path).catch(() => unreadable)
      if (dropped()) return
      publishSong(setlist, song, file)
      if (file.status !== 'ok') {
        pass(song, WHY[file.status])
        continue
      }
      await until(dark)
      if (dropped()) return
      const quality = project.getState().project.ui.quality
      project.setState({
        project: { ...file.project, ui: { ...file.project.ui, quality } },
        audio: file.audio,
        past: [],
        future: []
      })
      const ready = await soundReady()
      if (dropped()) return
      if (!ready) {
        pass(song, 'son illisible')
        continue
      }
      await until(startMs)
      if (dropped()) return
      transport.play()
      view.setState({ phase: 'joue', curtain: false })
      return
    }
    view.setState({ phase: 'fin', index: songs.length - 1 })
    await until(dark)
    if (!dropped()) stop()
  }

  /** The song at `index` is over, or cut short: the next one after the time set. */
  const goOn = (index: number): void =>
    void playFrom(index + 1, performance.now() + songs[index].transition.sec * 1000)

  ui.subscribe((s, prev) => {
    const { phase, index } = view.getState()
    if (prev.playing && !s.playing && phase === 'joue' && index !== null) goOn(index)
  })

  return {
    view,
    start(index = 0) {
      const u = ui.getState()
      // What ends meanwhile (an import, a save, a tempo search) would take a song for the project.
      if (setlistWaits(u) !== null) return
      songs = setlist.getState().songs
      if (!songs[index]) return
      transport.pause()
      const { project: p, audio, past, future, dirty, filePath } = project.getState()
      const { playheadBeat, loop } = ui.getState()
      aside = { project: p, audio, past, future, dirty, filePath, playheadBeat, loop }
      u.clearSelection()
      u.setSetlist(true)
      view.setState({ skipped: [] })
      void playFrom(index, performance.now() + FADE_MS)
    },
    togglePause() {
      const { phase } = view.getState()
      if (phase === 'joue') {
        view.setState({ phase: 'pause' })
        transport.pause()
      } else if (phase === 'pause') {
        transport.play()
        view.setState({ phase: 'joue' })
      }
    },
    next() {
      const { index } = view.getState()
      if (index === null || index >= songs.length - 1) return
      view.setState({ phase: 'noir' })
      transport.pause()
      goOn(index)
    },
    stop
  }
}

let instance: SetlistRunner | null = null

/** The app's runner, created on first use. */
export function getSetlistRunner(): SetlistRunner {
  instance ??= createSetlistRunner({
    project: projectStore,
    ui: uiStore,
    setlist: setlistStore,
    transport: getTransport(),
    read: readSong
  })
  return instance
}
