import type { AudioTrim } from '@core/analysis/trim'
import type { Click } from '@core/time/metronome'

/** Audio playback of the song (Web Audio); positions are in seconds. */
export interface Player {
  /** `trim`: what is kept of the file; positions count from its start. */
  load(bytes: Uint8Array, trim?: AudioTrim): Promise<void>
  play(fromSec: number): void
  pause(): void
  currentSec(): number
  onEnded(cb: () => void): void
  /** Volume of the song (0..1), which leaves the metronome as it is. */
  setVolume(volume: number): void
  /**
   * Metronome over the song: `clicks` gives its ticks between two positions, asked for a little
   * ahead of the sound. Null: no metronome.
   */
  setClicks(clicks: ClickSource | null): void
}

export type ClickSource = (fromSec: number, toSec: number) => Click[]

/** How far ahead the ticks are handed to the sound device: a hidden window wakes up once a second. */
const CLICKS_AHEAD_SEC = 1.5
const CLICKS_EVERY_MS = 200
const CLICK_SEC = 0.04
const CLICK_LEVEL = 0.6
/** Time constant of a change of volume: no crackle. */
const VOLUME_SMOOTHING_SEC = 0.01

/** Between two tries to start a failed sound device again. */
const RETRY_MS = 500

export function createPlayer(makeContext: () => AudioContext = () => new AudioContext()): Player {
  let ctx: AudioContext | null = null
  let buffer: AudioBuffer | null = null
  /** What is played of `buffer`, in its seconds. */
  let kept: AudioTrim = { start: 0, end: 0 }
  let source: AudioBufferSourceNode | null = null
  /** Context time at which the current source started, and the song position it started from. */
  let startedAt = 0
  let startOffset = 0
  let pausedAt = 0
  let loadToken = 0
  const endedCallbacks: (() => void)[] = []
  let retry: ReturnType<typeof setTimeout> | null = null
  let output: GainNode | null = null
  let volume = 1
  let clicks: ClickSource | null = null
  const ticks = new Set<OscillatorNode>()
  /** Song position up to which the ticks are handed over. */
  let clickedTo = 0
  let clickTimer: ReturnType<typeof setInterval> | null = null

  /**
   * The device failed (an interface unplugged, the sound service restarted): the context stops
   * there and stays stopped. Started again for as long as the song should be playing; it goes on
   * from where it was.
   */
  const startAgain = (): void => {
    if (retry !== null || !source || !ctx) return
    ctx.resume().catch(() => {})
    retry = setTimeout(() => {
      retry = null
      if (ctx?.state !== 'running') startAgain()
    }, RETRY_MS)
  }

  const openContext = (): AudioContext => {
    const opened = makeContext()
    opened.addEventListener('error', startAgain)
    output = opened.createGain()
    output.gain.value = volume
    output.connect(opened.destination)
    return opened
  }

  const duration = (): number => kept.end - kept.start

  const stopClicks = (): void => {
    if (clickTimer !== null) clearInterval(clickTimer)
    clickTimer = null
    for (const tick of ticks) {
      tick.onended = null
      tick.stop()
      tick.disconnect()
    }
    ticks.clear()
  }

  const tickAt = (c: AudioContext, when: number, strong: boolean): void => {
    const tick = c.createOscillator()
    const envelope = c.createGain()
    tick.frequency.value = strong ? 1760 : 1175
    envelope.gain.setValueAtTime(strong ? CLICK_LEVEL : CLICK_LEVEL / 2, when)
    envelope.gain.exponentialRampToValueAtTime(0.001, when + CLICK_SEC)
    tick.connect(envelope)
    envelope.connect(c.destination)
    tick.onended = (): void => {
      ticks.delete(tick)
      envelope.disconnect()
    }
    tick.start(when)
    tick.stop(when + CLICK_SEC)
    ticks.add(tick)
  }

  const handClicks = (): void => {
    if (!ctx || !buffer || !source || !clicks) return
    const to = Math.min(startOffset + ctx.currentTime - startedAt + CLICKS_AHEAD_SEC, duration())
    if (to <= clickedTo) return
    for (const { sec, strong } of clicks(clickedTo, to))
      tickAt(ctx, startedAt + sec - startOffset, strong)
    clickedTo = to
  }

  /** (Re)starts the ticks from the position being played. */
  const startClicks = (): void => {
    stopClicks()
    if (!ctx || !source || !clicks) return
    clickedTo = startOffset + ctx.currentTime - startedAt
    handClicks()
    clickTimer = setInterval(handClicks, CLICKS_EVERY_MS)
  }

  const stopSource = (): void => {
    stopClicks()
    const s = source
    if (!s) return
    source = null
    s.onended = null
    try {
      s.stop()
    } catch {
      /* already stopped */
    }
    s.disconnect()
  }

  /**
   * Song position being HEARD: the context clock minus the output latency, so the lights
   * do not run ahead of the sound. Never before the start position (nothing heard yet).
   */
  const currentSec = (): number => {
    if (!source || !ctx || !buffer) return pausedAt
    const latency = ctx.outputLatency || ctx.baseLatency || 0
    const heard = startOffset + ctx.currentTime - startedAt - latency
    return Math.min(Math.max(startOffset, heard, 0), duration())
  }

  return {
    async load(bytes, trim) {
      stopSource()
      buffer = null
      pausedAt = 0
      const token = ++loadToken
      ctx ??= openContext()
      // decodeAudioData detaches the buffer it is given: decode a copy, never the stored bytes.
      const decoded = await ctx.decodeAudioData(bytes.slice().buffer)
      if (token !== loadToken) return
      buffer = decoded
      kept = trim
        ? { start: trim.start, end: Math.min(trim.end, decoded.duration) }
        : { start: 0, end: decoded.duration }
    },

    play(fromSec) {
      if (!ctx || !buffer) return
      stopSource()
      if (ctx.state === 'suspended') void ctx.resume()
      const from = Math.min(Math.max(0, fromSec), duration())
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(output ?? ctx.destination)
      src.onended = (): void => {
        if (source !== src) return
        source = null
        stopClicks()
        pausedAt = duration()
        for (const cb of endedCallbacks) cb()
      }
      src.start(0, kept.start + from, duration() - from)
      source = src
      startedAt = ctx.currentTime
      startOffset = from
      startClicks()
    },

    pause() {
      pausedAt = currentSec()
      stopSource()
    },

    currentSec,

    onEnded(cb) {
      endedCallbacks.push(cb)
    },

    setVolume(v) {
      volume = v
      if (ctx && output) output.gain.setTargetAtTime(v, ctx.currentTime, VOLUME_SMOOTHING_SEC)
    },

    setClicks(next) {
      clicks = next
      startClicks()
    }
  }
}
