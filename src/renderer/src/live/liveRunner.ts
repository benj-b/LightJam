import { createStore, type StoreApi } from 'zustand/vanilla'
import type { ClockReading } from '@core/midi/clockMeter'
import type { MidiMessage } from '@core/midi/messages'
import type { Section, Song } from '@core/model/types'
import { createLiveShow, type LiveShow, type LiveState } from '@core/live/liveShow'
import { createTriggerFilter, triggerOf } from '@core/live/trigger'
import type { FrameScheduler } from '../audio/transport'
import { getMidiMonitor, type MidiMonitor } from '../midi/midiMonitor'
import { projectStore, type ProjectStore } from '../store/projectStore'
import { uiStore, type UiStore } from '../store/uiStore'
import { readSwitches, writeSwitches, type LiveAction, type Switches } from './switches'

/** Without a frame for this long (hidden window), the clock messages move the show. */
const NO_FRAME_MS = 250
/** A zero this soon after the message learned is the pedal coming back up. */
const LEARN_RELEASE_MS = 2000

/** What the Live screen shows, renewed at each frame. */
export interface LiveView {
  /** Null without a song. */
  show: LiveState | null
  sections: readonly Section[]
  /** Device whose clock is followed; null when none sends one. */
  device: string | null
  signal: ClockReading['state']
  /** Tempo it holds, as received; null when it has none that holds. */
  received: number | null
  switches: Switches
  /** Action waiting for its footswitch. */
  learning: LiveAction | null
}

export interface LiveRunner {
  view: StoreApi<LiveView>
  /** Listens to the devices and shows the beginning of the song. */
  open(): Promise<void>
  close(): void
  start(): void
  realign(): void
  stop(): void
  /** The next footswitch pressed will do `action`; null gives up. */
  learn(action: LiveAction | null): void
  forget(action: LiveAction): void
}

interface Deps {
  monitor: MidiMonitor
  project: ProjectStore
  ui: UiStore
  /** The page's clock, the one of the MIDI messages. */
  now(): number
  frames: FrameScheduler
}

/** Runs the show of the open song: received tempo and presses in, playhead out. */
export function createLiveRunner({ monitor, project, ui, now, frames }: Deps): LiveRunner {
  let song: Song | null = null
  let show: LiveShow | null = null
  let frame: number | null = null
  let unsubscribe: (() => void) | null = null
  let lastUpdate = 0
  /** Footswitch just learned: its release tells what kind of pedal it is. */
  let learned: { key: string; ms: number } | null = null
  const isPress = createTriggerFilter()
  const view = createStore<LiveView>()(() => ({
    show: null,
    sections: [],
    device: null,
    signal: 'absent',
    received: null,
    switches: readSwitches(),
    learning: null
  }))

  const running = (): boolean => {
    const phase = show?.state().phase
    return phase === 'joue' || phase === 'attend'
  }

  /** Brings the show to `ms` and publishes it. */
  const update = (ms: number): void => {
    lastUpdate = ms
    const current = project.getState().project.song
    if (current !== song) {
      song = current
      show = current && createLiveShow(current)
    }
    const clock = monitor.clock(ms)
    const signal = clock?.reading.state ?? 'absent'
    const received = signal === 'ok' ? (clock?.reading.steady ?? null) : null
    show?.advance(ms, received)
    const state = show?.state() ?? null
    view.setState({
      show: state,
      sections: show?.sections ?? [],
      device: clock?.device ?? null,
      signal,
      received
    })
    if (state && ui.getState().playheadBeat !== state.beat) ui.getState().setPlayhead(state.beat)
    if (ui.getState().live !== running()) ui.getState().setLive(running())
  }

  const tick = (): void => {
    update(now())
    frame = frames.request(tick)
  }

  /** Does something to the show at time `ms`. */
  const act = (ms: number, action: (s: LiveShow) => void): void => {
    if (!unsubscribe) return
    update(ms)
    if (show) action(show)
    update(ms)
  }

  const setSwitches = (change: Partial<Switches>): void => {
    const switches = { ...view.getState().switches, ...change }
    writeSwitches(switches)
    view.setState({ switches })
  }

  /** One pedal is of one kind, whatever it does. */
  const setMomentary = (key: string, momentary: boolean): void => {
    const { depart, recaler } = view.getState().switches
    const mark = (s: Switches[LiveAction]): Switches[LiveAction] =>
      s?.key === key ? { ...s, momentary } : s
    setSwitches({ depart: mark(depart), recaler: mark(recaler) })
  }

  /** Not while a tempo is being computed: its result would replace the song. */
  const begin = (s: LiveShow, ms: number): void => {
    if (!running() && ui.getState().retracking) return
    view.setState({ learning: null })
    s.start(ms)
  }

  const onMessage = (m: MidiMessage, ms: number): void => {
    if (m.kind === 'clock') {
      if (ms - lastUpdate > NO_FRAME_MS) update(ms)
      return
    }
    const t = triggerOf(m)
    if (!t) return
    const { learning, switches } = view.getState()
    if (learned?.key === t.key && t.low && ms - learned.ms < LEARN_RELEASE_MS) {
      setMomentary(t.key, true)
      learned = null
      return
    }
    const known = Object.values(switches).find((s) => s?.key === t.key)
    if (!isPress(t, ms, known?.momentary)) return
    learned = null
    if (learning) {
      view.setState({ learning: null })
      setSwitches({ [learning]: { key: t.key, label: t.label, momentary: false } })
      setMomentary(t.key, false)
      if (!t.low) learned = { key: t.key, ms }
      return
    }
    const starts = switches.depart?.key === t.key
    const realigns = switches.recaler?.key === t.key
    if (!starts && !realigns) return
    // One footswitch may do both: it starts the song, then realigns it.
    act(ms, (s) => {
      if (realigns && (!starts || running())) s.realign(ms)
      else begin(s, ms)
    })
  }

  return {
    view,
    async open() {
      unsubscribe?.()
      const offMidi = monitor.subscribe(onMessage)
      const offProject = project.subscribe((s, prev) => {
        if (s.project.song !== prev.project.song) update(now())
      })
      unsubscribe = () => {
        offMidi()
        offProject()
      }
      if (frame !== null) frames.cancel(frame)
      tick()
      await monitor.start()
    },
    close() {
      unsubscribe?.()
      unsubscribe = null
      if (frame !== null) frames.cancel(frame)
      frame = null
      monitor.stop()
      show?.stop()
      view.setState({ learning: null })
      ui.getState().setLive(false)
    },
    start: () => act(now(), (s) => begin(s, now())),
    realign: () => act(now(), (s) => s.realign(now())),
    stop: () => act(now(), (s) => s.stop()),
    learn: (learning) => view.setState({ learning }),
    forget: (action) => setSwitches({ [action]: null })
  }
}

let instance: LiveRunner | null = null

/** The app's runner, created on first use. */
export function getLiveRunner(): LiveRunner {
  instance ??= createLiveRunner({
    monitor: getMidiMonitor(),
    project: projectStore,
    ui: uiStore,
    now: () => performance.now(),
    frames: {
      request: (cb) => requestAnimationFrame(cb),
      cancel: (id) => cancelAnimationFrame(id)
    }
  })
  return instance
}
