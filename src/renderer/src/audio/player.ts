/** Audio playback of the song (Web Audio); positions are in seconds. */
export interface Player {
  load(bytes: Uint8Array): Promise<void>
  play(fromSec: number): void
  pause(): void
  currentSec(): number
  onEnded(cb: () => void): void
}

/** Between two tries to start a failed sound device again. */
const RETRY_MS = 500

export function createPlayer(makeContext: () => AudioContext = () => new AudioContext()): Player {
  let ctx: AudioContext | null = null
  let buffer: AudioBuffer | null = null
  let source: AudioBufferSourceNode | null = null
  /** Context time at which the current source started, and the song position it started from. */
  let startedAt = 0
  let startOffset = 0
  let pausedAt = 0
  let loadToken = 0
  const endedCallbacks: (() => void)[] = []
  let retry: ReturnType<typeof setTimeout> | null = null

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
    return opened
  }

  const stopSource = (): void => {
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
    return Math.min(Math.max(startOffset, heard, 0), buffer.duration)
  }

  return {
    async load(bytes) {
      stopSource()
      buffer = null
      pausedAt = 0
      const token = ++loadToken
      ctx ??= openContext()
      // decodeAudioData detaches the buffer it is given: decode a copy, never the stored bytes.
      const decoded = await ctx.decodeAudioData(bytes.slice().buffer)
      if (token === loadToken) buffer = decoded
    },

    play(fromSec) {
      if (!ctx || !buffer) return
      stopSource()
      if (ctx.state === 'suspended') void ctx.resume()
      const from = Math.min(Math.max(0, fromSec), buffer.duration)
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      src.onended = (): void => {
        if (source !== src) return
        source = null
        pausedAt = buffer?.duration ?? 0
        for (const cb of endedCallbacks) cb()
      }
      src.start(0, from)
      source = src
      startedAt = ctx.currentTime
      startOffset = from
    },

    pause() {
      pausedAt = currentSec()
      stopSource()
    },

    currentSec,

    onEnded(cb) {
      endedCallbacks.push(cb)
    }
  }
}
