import { describe, expect, it } from 'vitest'
import { createPlayer } from '../../src/renderer/src/audio/player'

/** Minimal AudioContext: a clock the test drives, sources that record start/stop. */
function fakeContext(latency: { outputLatency?: number; baseLatency?: number }) {
  const sources: { offset: number; stopped: boolean; onended: (() => void) | null }[] = []
  const decoded: ArrayBuffer[] = []
  const ctx = {
    currentTime: 0,
    state: 'running',
    destination: {},
    outputLatency: latency.outputLatency ?? 0,
    baseLatency: latency.baseLatency ?? 0,
    resume: async () => {},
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
        start: (_when: number, offset: number) => { src.offset = offset },
        stop: () => { src.stopped = true }
      }
      sources.push(src)
      return src
    }
  }
  return { ctx, sources, decoded }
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
})
