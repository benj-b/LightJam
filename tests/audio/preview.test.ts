import { describe, expect, it, vi } from 'vitest'
import { createPreview } from '../../src/renderer/src/audio/preview'

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function fake() {
  const sources: { played: number[]; stopped: boolean; onended: (() => void) | null }[] = []
  let decode = (): void => {}
  const ctx = {
    state: 'running',
    destination: {},
    close: vi.fn(async () => {}),
    decodeAudioData: vi.fn(() => new Promise((ok) => (decode = () => ok({})))),
    createBufferSource: () => {
      const s = {
        played: [] as number[],
        stopped: false,
        onended: null as (() => void) | null,
        connect: () => {},
        disconnect: () => {},
        start: (_when: number, from: number, length: number) => s.played.push(from, length),
        stop: () => (s.stopped = true)
      }
      sources.push(s)
      return s
    }
  }
  const preview = createPreview(new Uint8Array([1]), () => ctx as unknown as AudioContext)
  return { ctx, sources, preview, decode: () => decode() }
}

describe('createPreview', () => {
  it('plays a part; another one takes its place; decoded once', async () => {
    const f = fake()
    const ends = [vi.fn(), vi.fn()]
    const first = f.preview.play(3, 9, ends[0])
    f.decode()
    await first
    await f.preview.play(20, 25, ends[1])
    expect(f.sources.map((s) => s.played)).toEqual([
      [3, 6],
      [20, 5]
    ])
    expect(f.sources[0].stopped).toBe(true)
    f.sources[1].onended!()
    expect(ends.map((e) => e.mock.calls.length)).toEqual([0, 1])
    expect(f.ctx.decodeAudioData).toHaveBeenCalledTimes(1)
  })

  it('stopped or closed while the file is decoded: nothing plays', async () => {
    const f = fake()
    const p = f.preview.play(3, 9, () => {})
    f.preview.close()
    f.decode()
    await p
    expect(f.sources).toHaveLength(0)
    expect(f.ctx.close).toHaveBeenCalled()
  })
})
