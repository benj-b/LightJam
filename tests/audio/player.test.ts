import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPlayer, type Player } from '../../src/renderer/src/audio/player'

/** Minimal AudioContext: a clock the test drives, sources that record start/stop. */
function fakeContext(latency: { outputLatency?: number; baseLatency?: number }) {
  const sources: { offset: number; length?: number; stopped: boolean; onended: (() => void) | null }[] = []
  const decoded: ArrayBuffer[] = []
  let onError = (): void => {}
  const ctx = {
    addEventListener: (type: string, cb: () => void) => {
      if (type === 'error') onError = cb
    },
    currentTime: 0,
    state: 'running',
    destination: {},
    outputLatency: latency.outputLatency ?? 0,
    baseLatency: latency.baseLatency ?? 0,
    resume: vi.fn(async () => {}),
    decodeAudioData: async (buf: ArrayBuffer) => {
      decoded.push(buf)
      return { duration: 10 }
    },
    createBufferSource: () => {
      const src = {
        buffer: null as unknown,
        onended: null as (() => void) | null,
        offset: 0,
        stopped: false,
        connect: () => {},
        disconnect: () => {},
        length: undefined as number | undefined,
        start: (_when: number, offset: number, length?: number) => {
          src.offset = offset
          src.length = length
        },
        stop: () => { src.stopped = true }
      }
      sources.push(src)
      return src
    }
  }
  /** The device fails: Chromium says so, and stops the clock. */
  const fail = (): void => {
    ctx.state = 'suspended'
    onError()
  }
  return { ctx, sources, decoded, fail }
}

describe('player', () => {
  it('decodes a copy of the bytes (the stored buffer is never detached)', async () => {
    const f = fakeContext({})
    const player = createPlayer(() => f.ctx as unknown as AudioContext)
    const bytes = new Uint8Array([1, 2, 3])
    await player.load(bytes)
    expect(f.decoded[0]).not.toBe(bytes.buffer)
    expect(new Uint8Array(f.decoded[0])).toEqual(bytes)
  })

  it('reports the heard position: output latency subtracted, never before the start', async () => {
    const f = fakeContext({ outputLatency: 0.05, baseLatency: 0.01 })
    const player = createPlayer(() => f.ctx as unknown as AudioContext)
    await player.load(new Uint8Array([0]))
    f.ctx.currentTime = 100
    player.play(2)
    expect(f.sources[0].offset).toBe(2)
    f.ctx.currentTime = 100.02 // still inside the latency
    expect(player.currentSec()).toBe(2)
    f.ctx.currentTime = 101
    expect(player.currentSec()).toBeCloseTo(2.95, 10)
    player.pause()
    expect(f.sources[0].stopped).toBe(true)
    expect(player.currentSec()).toBeCloseTo(2.95, 10)
  })

  it('a shortened song starts and ends at its two points, and counts from the first', async () => {
    const f = fakeContext({})
    const player = createPlayer(() => f.ctx as unknown as AudioContext)
    await player.load(new Uint8Array([0]), { start: 3, end: 8 })
    player.play(1)
    expect([f.sources[0].offset, f.sources[0].length]).toEqual([4, 4])
    f.ctx.currentTime = 2
    expect(player.currentSec()).toBe(3)
    f.ctx.currentTime = 60
    expect(player.currentSec()).toBe(5)
    f.sources[0].onended!()
    expect(player.currentSec()).toBe(5)
    // The next song is whole again.
    await player.load(new Uint8Array([0]))
    player.play(1)
    expect(f.sources[1].offset).toBe(1)
  })

  it('falls back to baseLatency and calls onEnded only on a natural end', async () => {
    const f = fakeContext({ baseLatency: 0.02 })
    const player = createPlayer(() => f.ctx as unknown as AudioContext)
    await player.load(new Uint8Array([0]))
    let ended = 0
    player.onEnded(() => ended++)
    player.play(0)
    f.ctx.currentTime = 1
    expect(player.currentSec()).toBeCloseTo(0.98, 10)
    player.play(5) // restart: the first source is stopped without onEnded
    expect(f.sources[0].onended).toBeNull()
    f.sources[1].onended!()
    expect(ended).toBe(1)
  })

  describe('the sound device fails', () => {
    afterEach(() => vi.useRealTimers())
    const playing = async (): Promise<{ f: ReturnType<typeof fakeContext>; player: Player }> => {
      vi.useFakeTimers()
      const f = fakeContext({})
      const player = createPlayer(() => f.ctx as unknown as AudioContext)
      await player.load(new Uint8Array([0]))
      player.play(2)
      return { f, player }
    }

    it('while playing: it is started again until it answers, and the song goes on from there', async () => {
      const { f, player } = await playing()
      f.ctx.currentTime = 1
      f.fail()
      f.fail() // Chromium says it twice
      expect(f.ctx.resume).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(1100)
      expect(f.ctx.resume).toHaveBeenCalledTimes(3)
      expect(player.currentSec()).toBe(3)
      f.ctx.state = 'running'
      vi.advanceTimersByTime(5000)
      expect(f.ctx.resume).toHaveBeenCalledTimes(3)
      expect(f.sources).toHaveLength(1)
      expect(f.sources[0].stopped).toBe(false)
    })

    it('a pause gives up; nothing is started when nothing plays', async () => {
      const { f, player } = await playing()
      f.fail()
      player.pause()
      vi.advanceTimersByTime(5000)
      f.fail()
      vi.advanceTimersByTime(5000)
      expect(f.ctx.resume).toHaveBeenCalledTimes(1)
    })
  })
})
