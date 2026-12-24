import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Project } from '@core/model/types'
import {
  ARRIVE_SEC,
  CLOSING_SEC,
  COME_BACK_SEC,
  DIP_SEC,
  dipFrom,
  goneBy,
  OPENING_SEC,
  OUT_SEC,
  type Interlude
} from '@core/setlist/interlude'
import { sceneChanges } from '@core/setlist/sceneChange'
import type { SetlistSong, TransitionKind } from '@core/setlist/setlist'
import { firstBeat, lastBeat, planEntering, planLeaving, planWalks } from '@core/setlist/walk'
import { getTransport, type Transport } from '../audio/transport'
import { projectStore, type ProjectState, type ProjectStore } from '../store/projectStore'
import { setlistStore, type SetlistStore } from '../store/setlistStore'
import { setlistWaits, uiStore, type UiState, type UiStore } from '../store/uiStore'
import { publishSong, readSong, SKIP_REASONS, type ReadSong } from './readSong'
import { interludeNow, setInterlude, stageInterlude, stageLight } from './stageInterlude'

export interface SetlistView {
  /** `entracte`: before a song, being loaded. `fin`: going dark after the last. */
  phase: 'arret' | 'entracte' | 'joue' | 'pause' | 'fin'
  /** Song playing, about to, or the last one; null when stopped. */
  index: number | null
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
    skipped: []
  }))
  let songs: SetlistSong[] = []
  let aside: Aside | null = null
  /** Renewed by each start, skip and stop: what an older one was waiting for is dropped. */
  let turn = 0

  /** The stage as the last song played left it. */
  let left: { project: Project; beat: number } | null = null
  /** When the musicians are all off the stage, on the clock of the interlude; null when they stay. */
  let gone: number | null = null

  const change = (patch: Partial<Interlude>): void => {
    const current = stageInterlude()
    if (current) setInterlude({ ...current, ...patch })
  }

  /**
   * The song on stage is over: the light and the musicians wait for the next one. `leaveBy`: they
   * walk off the stage until then.
   */
  const breakOff = (
    kind: TransitionKind,
    next: SetlistSong | undefined,
    leaveBy: number | null = null
  ): void => {
    const current = stageInterlude()
    // Skipping a song before it starts: the same wait goes on.
    if (current && current.start === null) return
    const { project: shown } = project.getState()
    const { playheadBeat, setPlayhead } = ui.getState()
    const beat = shown.song ? Math.min(playheadBeat, lastBeat(shown.song)) : playheadBeat
    if (beat !== playheadBeat) setPlayhead(beat)
    left = { project: shown, beat }
    gone = leaveBy
    const info = next && setlist.getState().infos[next.id]
    const zero = performance.now()
    setInterlude(
      {
        kind,
        color: info?.status === 'ok' ? info.color : null,
        darkFrom: kind === 'noir' ? 0 : null,
        changed: null,
        start: null,
        walks: leaveBy === null ? new Map() : planLeaving(left, ARRIVE_SEC, leaveBy),
        left
      },
      () => (performance.now() - zero) / 1000
    )
  }

  /**
   * Puts a song on stage: in the dark if that shows. Gives when it can start, null when another
   * turn began meanwhile.
   */
  const enter = async (
    next: Project,
    wantedSec: number,
    dropped: () => boolean,
    swap: () => void
  ): Promise<number | null> => {
    // They need time to come back, however long the song was to load.
    const startsAt = (at: number): number =>
      gone === null || next.members.length === 0
        ? wantedSec
        : Math.max(wantedSec, at + (left ? COME_BACK_SEC : OPENING_SEC - OUT_SEC))
    const plan = (at: number): ReturnType<typeof planWalks> => {
      const startSec = startsAt(at)
      if (gone !== null) return planEntering(next, at, startSec - ARRIVE_SEC)
      return left
        ? planWalks(left, next, at, startSec - ARRIVE_SEC)
        : { walks: new Map(), jumps: false }
    }
    const noir = stageInterlude()?.kind === 'noir'
    const out = Math.max(OUT_SEC, gone ?? 0)
    let ready = out
    if (!noir) {
      const now = interludeNow()
      // A black already there (the song before was passed over) is not cut short.
      const { dark } = stageLight()
      const shows =
        dark > 0 ||
        !left ||
        // Passed over while they were coming in: they start again from the sides.
        (gone !== null && stageInterlude()?.changed !== null) ||
        sceneChanges(project.getState().project, next) ||
        plan(Math.max(out, now)).jumps
      // Once they are off, when they leave.
      const from = gone === null ? dipFrom(now, dark) : Math.max(dipFrom(now, dark), out - DIP_SEC)
      change({ darkFrom: shows ? from : null, changed: null })
      if (shows) ready = Math.max(ready, from + DIP_SEC)
    }
    await until(performance.now() + (ready - interludeNow()) * 1000)
    if (dropped()) return null
    swap()
    if (next.song) ui.getState().setPlayhead(firstBeat(next.song))
    const changed = interludeNow()
    const lit = stageInterlude()?.darkFrom === null
    change({
      ...(lit ? {} : { left: null }),
      changed,
      color: next.song?.mainColor ?? null,
      walks: noir ? new Map() : plan(changed).walks
    })
    return noir ? wantedSec : startsAt(changed)
  }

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
    setInterlude(null)
    left = null
    gone = null
  }

  /** Plays the first song from `index` that can be, not before `startMs`. */
  const playFrom = async (index: number, startMs: number): Promise<void> => {
    const mine = ++turn
    const dropped = (): boolean => mine !== turn
    const startSec = interludeNow() + (startMs - performance.now()) / 1000
    for (let i = index; i < songs.length; i++) {
      const song = songs[i]
      view.setState({ phase: 'entracte', index: i })
      const unreadable = { status: 'illisible', message: 'Impossible de lire le fichier.' } as const
      const file = await read(song.path).catch(() => unreadable)
      if (dropped()) return
      publishSong(setlist, song, file)
      if (file.status !== 'ok') {
        pass(song, SKIP_REASONS[file.status])
        continue
      }
      const quality = project.getState().project.ui.quality
      const next = { ...file.project, ui: { ...file.project.ui, quality } }
      const swap = (): void =>
        project.setState({ project: next, audio: file.audio, past: [], future: [] })
      const at = await enter(next, startSec, dropped, swap)
      if (at === null) return
      const ready = await soundReady()
      if (dropped()) return
      if (!ready) {
        pass(song, SKIP_REASONS.muet)
        continue
      }
      await until(performance.now() + (at - interludeNow()) * 1000)
      if (dropped()) return
      transport.play()
      change({ start: interludeNow() })
      view.setState({ phase: 'joue' })
      return
    }
    view.setState({ phase: 'fin', index: songs.length - 1 })
    const lit = stageInterlude()?.kind !== 'noir'
    // The musicians walk off first.
    if (lit && gone !== null) await until(performance.now() + (gone - interludeNow()) * 1000)
    if (dropped()) return
    if (lit) change({ darkFrom: dipFrom(interludeNow(), stageLight().dark), changed: null })
    await until(performance.now() + (lit ? OUT_SEC : OUT_SEC - interludeNow()) * 1000)
    if (!dropped()) stop()
  }

  /** The song at `index` is over, or cut short: the next one after the time set. */
  const goOn = (index: number): void => {
    const next = songs[index + 1]
    const { kind, sec, leave } = songs[index].transition
    if (next) breakOff(kind, next, leave && kind !== 'noir' ? goneBy(sec) : null)
    else if (setlist.getState().exit && project.getState().project.members.length > 0)
      breakOff('tamisee', next, CLOSING_SEC)
    else breakOff('noir', next)
    void playFrom(index + 1, performance.now() + sec * 1000)
  }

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
      setInterlude(null)
      const info = setlist.getState().infos[songs[index].id]
      const walkOn =
        index === 0 &&
        setlist.getState().entrance &&
        info?.status === 'ok' &&
        info.members.length > 0
      breakOff(walkOn ? 'tamisee' : 'noir', songs[index])
      if (walkOn) {
        // Nobody on stage: the band of the open project has nothing to do with the concert.
        left = null
        gone = 0
      }
      void playFrom(index, performance.now() + (walkOn ? OPENING_SEC : OUT_SEC) * 1000)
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
      view.setState({ phase: 'entracte' })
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
