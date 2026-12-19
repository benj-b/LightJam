import type { Beat, BeatGrid } from '@core/model/types'
import { beatToSeconds, secondsToBeat } from '@core/time/beatGrid'
import { createPlayer, type Player } from './player'
import { projectStore, type AudioData, type ProjectStore } from '../store/projectStore'
import { uiStore, type UiStore } from '../store/uiStore'

export interface FrameScheduler {
  request(cb: () => void): number
  cancel(id: number): void
}

/** Play / pause / seek of the song, driving `uiStore.playheadBeat` while playing. */
export interface Transport {
  play(): void
  pause(): void
  toggle(): void
  seek(beat: Beat): void
  dispose(): void
}

const animationFrames: FrameScheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id)
}

export function createTransport(
  player: Player,
  project: ProjectStore,
  ui: UiStore,
  frames: FrameScheduler = animationFrames
): Transport {
  let ready = false
  let loadToken = 0
  let frame: number | null = null
  /** Playhead of the previous frame: the loop triggers when crossing its end. */
  let lastBeat = 0

  const grid = (): BeatGrid | null => project.getState().project.song?.grid ?? null

  const stopFrames = (): void => {
    if (frame !== null) frames.cancel(frame)
    frame = null
  }

  const tick = (): void => {
    frame = null
    const g = grid()
    if (!ui.getState().playing || !g) return
    let beat = secondsToBeat(g, player.currentSec())
    const loop = ui.getState().loop
    if (loop && loop.end > loop.start && lastBeat < loop.end && beat >= loop.end) {
      player.play(beatToSeconds(g, loop.start))
      beat = loop.start
    }
    lastBeat = beat
    ui.getState().setPlayhead(beat)
    frame = frames.request(tick)
  }

  const pause = (): void => {
    if (!ui.getState().playing) return
    player.pause()
    stopFrames()
    const g = grid()
    if (g) ui.getState().setPlayhead(secondsToBeat(g, player.currentSec()))
    ui.getState().setPlaying(false)
  }

  const play = (): void => {
    const song = project.getState().project.song
    if (!ready || !song || ui.getState().playing) return
    const g = song.grid
    let beat = ui.getState().playheadBeat
    if (beat < 0 || beat >= secondsToBeat(g, song.durationSec))
      beat = ui.getState().loop?.start ?? 0
    lastBeat = beat
    ui.getState().setPlayhead(beat)
    player.play(beatToSeconds(g, beat))
    ui.getState().setPlaying(true)
    stopFrames()
    frame = frames.request(tick)
  }

  const load = (audio: AudioData | null): void => {
    pause()
    ready = false
    const token = ++loadToken
    if (!audio) return
    player
      .load(audio.bytes)
      .then(() => {
        if (token === loadToken) ready = true
      })
      .catch(() => {
        /* undecodable audio: playback stays unavailable */
      })
  }

  player.onEnded(() => {
    stopFrames()
    const g = grid()
    if (g) ui.getState().setPlayhead(secondsToBeat(g, player.currentSec()))
    ui.getState().setPlaying(false)
  })

  load(project.getState().audio)
  const unsubscribe = project.subscribe((s, prev) => {
    if (s.audio !== prev.audio) load(s.audio)
  })

  return {
    play,
    pause,
    toggle: () => (ui.getState().playing ? pause() : play()),
    seek(beat) {
      ui.getState().setPlayhead(beat)
      lastBeat = beat
      const g = grid()
      if (ui.getState().playing && g) player.play(beatToSeconds(g, beat))
    },
    dispose() {
      pause()
      unsubscribe()
    }
  }
}

let appTransport: Transport | null = null

/** Transport of the application (global stores, Web Audio player), created on first use. */
export function getTransport(): Transport {
  appTransport ??= createTransport(createPlayer(), projectStore, uiStore)
  return appTransport
}
