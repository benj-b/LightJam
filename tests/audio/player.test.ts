import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPlayer, type Player } from '../../src/renderer/src/audio/player'

/** Minimal AudioContext: a clock the test drives, sources that record start/stop. */
function fakeContext(latency: { outputLatency?: number; baseLatency?: number }) {
  const sources: { offset: number; length?: number; stopped: boolean; onended: (() => void) | null }[] = []
  const decoded: ArrayBuffer[] = []
  const gains: { gain: { value: number } }[] = []
  const ticks: { when: number; stopped: boolean; frequency: { value: number } }[] = []
  let onError = (): void => {}
  const ctx = {
    addEventListener: (type: string, cb: () => void) => {
      if (type === 'error') onError = cb
    },
    currentTime: 0,
    state: 'running',
    destination: {},
    createGain: () => {
      const gain = {
        value: 1,
        setTargetAtTime: (v: number) => { gain.value = v },
        setValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {}
      }
      const node = { gain, connect: () => {}, disconnect: () => {} }
      gains.push(node)
      return node
    },
    createOscillator: () => {
      const tick = {
        frequency: { value: 0 },
        when: NaN,
        stopped: false,
        onended: null,
        connect: () => {},
        disconnect: () => {},
        start: (when: number) => { tick.when = when },
        // Called at once with the end of the tick, then without a time to cut it.
        stop: (at?: number) => { if (at === undefined) tick.stopped = true }
      }
      ticks.push(tick)
      return tick
    },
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
  return { ctx, sources, decoded, fail, gains, ticks }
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

  it('volume: kept from before the first song, then followed', async () => {
    const f = fakeContext({})
    const player = createPlayer(() => f.ctx as unknown as AudioContext)
    player.setVolume(0.3)
    await player.load(new Uint8Array([0]))
    expect(f.gains[0].gain.value).toBe(0.3)
    player.setVolume(0)
    expect(f.gains[0].gain.value).toBe(0)
  })

  describe('metronome', () => {
    afterEach(() => vi.useRealTimers())
    /** A tick every half second, the first of four stronger. */
    const everyHalf = (from: number, to: number): { sec: number; strong: boolean }[] => {
      const out: { sec: number; strong: boolean }[] = []
      for (let i = Math.ceil(from * 2); i / 2 < to; i++) out.push({ sec: i / 2, strong: i % 4 === 0 })
      return out
    }
    const setup = async (): Promise<{ f: ReturnType<typeof fakeContext>; player: Player }> => {
      vi.useFakeTimers()
      const f = fakeContext({})
      const player = createPlayer(() => f.ctx as unknown as AudioContext)
      await player.load(new Uint8Array([0]))
      f.ctx.currentTime = 100
      return { f, player }
    }
    const advance = (f: ReturnType<typeof fakeContext>, sec: number): void => {
      for (let t = 0; t < sec - 0.01; t += 0.2) {
        f.ctx.currentTime += 0.2
        vi.advanceTimersByTime(200)
      }
    }

    it('each tick once, at its place in the song, up to its end', async () => {
      const { f, player } = await setup()
      player.setClicks(everyHalf)
      expect(f.ticks).toHaveLength(0)
      player.play(7)
      advance(f, 5)
      // The song lasts 10 s: played from 7, its ticks go from 7 to 9.5.
      expect(f.ticks.map((t) => t.when)).toEqual([100, 100.5, 101, 101.5, 102, 102.5])
      const [weak, strong] = [f.ticks[0], f.ticks[2]].map((t) => t.frequency.value)
      expect(strong).toBeGreaterThan(weak)
    })

    it('a song cut at both ends: ticks from its new start, none past its new end', async () => {
      const { f, player } = await setup()
      await player.load(new Uint8Array([0]), { start: 1, end: 3 })
      player.setClicks(everyHalf)
      player.play(0)
      advance(f, 5)
      expect(f.ticks.map((t) => t.when)).toEqual([100, 100.5, 101, 101.5])
    })

    it('pause, or playing from elsewhere, cuts the ticks to come', async () => {
      const { f, player } = await setup()
      player.setClicks(everyHalf)
      player.play(0)
      const before = [...f.ticks]
      expect(before.length).toBeGreaterThan(1)
      player.play(4)
      expect(before.every((t) => t.stopped)).toBe(true)
      expect(f.ticks[before.length].when).toBe(100)
      player.pause()
      expect(f.ticks.every((t) => t.stopped)).toBe(true)
      const count = f.ticks.length
      advance(f, 2)
      expect(f.ticks).toHaveLength(count)
    })

    it('turned on and off while the song plays', async () => {
      const { f, player } = await setup()
      player.play(0)
      f.ctx.currentTime = 101.2
      player.setClicks(everyHalf)
      expect(f.ticks[0].when).toBeCloseTo(101.5, 10)
      player.setClicks(null)
      expect(f.ticks.every((t) => t.stopped)).toBe(true)
    })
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
