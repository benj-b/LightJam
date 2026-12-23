import type { Beat, BeatGrid } from '@core/model/types'
import { beatToSeconds, secondsToBeat } from '@core/time/beatGrid'
import { metronomeClicks } from '@core/time/metronome'
import { createPlayer, type Player } from './player'
import { projectStore, type AudioData, type ProjectStore } from '../store/projectStore'
import { uiStore, type UiState, type UiStore } from '../store/uiStore'

export interface FrameScheduler {
  request(cb: () => void): number
  cancel(id: number): void
}

/**
 * Play / pause / seek of the song, driving `uiStore.playheadBeat` while playing.
 * The decoding state of the audio is published in `uiStore.audioStatus`.
 */
export interface Transport {
  play(): void
  pause(): void
  toggle(): void
  seek(beat: Beat): void
  /** The user drags the playhead: frames stop overwriting it until `endScrub`. */
  beginScrub(): void
  /** End of a playhead drag: moves there (and restarts the sound there when playing). */
  endScrub(beat: Beat): void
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
  let loadToken = 0
  let frame: number | null = null
  let scrubbing = false
  /** Playhead of the previous frame: the loop triggers when crossing its end. */
  let lastBeat = 0

  const grid = (): BeatGrid | null => project.getState().project.song?.grid ?? null
  const activeLoop = (): { start: Beat; end: Beat } | null => {
    const loop = ui.getState().loop
    return loop && loop.end > loop.start ? loop : null
  }

  const stopFrames = (): void => {
    if (frame !== null) frames.cancel(frame)
    frame = null
  }

  const restartAt = (g: BeatGrid, beat: Beat): void => {
    player.play(beatToSeconds(g, beat))
    lastBeat = beat
    ui.getState().setPlayhead(beat)
  }

  const tick = (): void => {
    frame = null
    const g = grid()
    if (!ui.getState().playing || !g) return
    if (!scrubbing) {
      const beat = secondsToBeat(g, player.currentSec())
      const loop = activeLoop()
      if (loop && lastBeat < loop.end && beat >= loop.end) restartAt(g, loop.start)
      else {
        lastBeat = beat
        ui.getState().setPlayhead(beat)
      }
    }
    frame = frames.request(tick)
  }

  const pause = (): void => {
    if (!ui.getState().playing) return
    player.pause()
    stopFrames()
    const g = grid()
    if (g && !scrubbing) ui.getState().setPlayhead(secondsToBeat(g, player.currentSec()))
    ui.getState().setPlaying(false)
  }

  const play = (): void => {
    const song = project.getState().project.song
    if (ui.getState().audioStatus !== 'ready' || !song || ui.getState().playing) return
    const g = song.grid
    let beat = ui.getState().playheadBeat
    if (beat < 0 || beat >= secondsToBeat(g, song.durationSec)) beat = activeLoop()?.start ?? 0
    restartAt(g, beat)
    ui.getState().setPlaying(true)
    stopFrames()
    frame = frames.request(tick)
  }

  const seek = (beat: Beat): void => {
    lastBeat = beat
    ui.getState().setPlayhead(beat)
    const g = grid()
    if (ui.getState().playing && g) player.play(beatToSeconds(g, beat))
  }

  const load = (audio: AudioData | null): void => {
    const token = ++loadToken
    if (!audio) {
      ui.getState().setAudioStatus('none')
      return
    }
    ui.getState().setAudioStatus('loading')
    player
      .load(audio.bytes, audio.trim)
      .then(() => {
        if (token === loadToken) ui.getState().setAudioStatus('ready')
      })
      .catch(() => {
        if (token === loadToken) ui.getState().setAudioStatus('error')
      })
  }

  player.onEnded(() => {
    const g = grid()
    const loop = activeLoop()
    // A loop reaching the song end wraps instead of stopping.
    if (g && loop && lastBeat < loop.end && !scrubbing) {
      restartAt(g, loop.start)
      return
    }
    stopFrames()
    if (g && !scrubbing) ui.getState().setPlayhead(secondsToBeat(g, player.currentSec()))
    ui.getState().setPlaying(false)
  })

  /** The concert has no metronome. */
  const ticking = (s: UiState): boolean => s.metronome && !s.setlist
  const updateClicks = (): void =>
    player.setClicks(
      ticking(ui.getState())
        ? (from, to) => {
            const song = project.getState().project.song
            return song ? metronomeClicks(song, from, to) : []
          }
        : null
    )
  player.setVolume(ui.getState().volume)
  updateClicks()
  const unsubscribeUi = ui.subscribe((s, prev) => {
    if (s.volume !== prev.volume) player.setVolume(s.volume)
    if (ticking(s) !== ticking(prev)) updateClicks()
  })

  load(project.getState().audio)
  const unsubscribe = project.subscribe((s, prev) => {
    const [song, before] = [s.project.song, prev.project.song]
    const moved = song?.grid !== before?.grid || song?.sections !== before?.sections
    // Beats moved while it plays: the ticks already handed over are out of place.
    if (moved && ticking(ui.getState())) updateClicks()
    if (s.audio === prev.audio) return
    // Another song: positions in beats of the previous one mean nothing here.
    pause()
    ui.getState().setPlayhead(0)
    ui.getState().setLoop(null)
    lastBeat = 0
    load(s.audio)
  })

  return {
    play,
    pause,
    toggle: () => (ui.getState().playing ? pause() : play()),
    seek,
    beginScrub() {
      scrubbing = true
    },
    endScrub(beat) {
      scrubbing = false
      seek(beat)
    },
    dispose() {
      pause()
      unsubscribe()
      unsubscribeUi()
    }
  }
}

let appTransport: Transport | null = null

/** Transport of the application (global stores, Web Audio player), created on first use. */
export function getTransport(): Transport {
  appTransport ??= createTransport(createPlayer(), projectStore, uiStore)
  return appTransport
}
