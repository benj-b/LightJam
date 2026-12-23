import { describe, expect, it, vi } from 'vitest'
import { audioRange, decodeSongAudio, fileRange } from '../../src/renderer/src/export/audioRange'

/** Minimal AudioBuffer stand-in: planar Float32 channels. */
function fakeBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  return {
    length: channels[0].length,
    numberOfChannels: channels.length,
    sampleRate,
    duration: channels[0].length / sampleRate,
    getChannelData: (i: number) => channels[i]
  } as unknown as AudioBuffer
}

const fakeCtx = {
  createBuffer: (n: number, length: number, sampleRate: number) =>
    fakeBuffer(
      Array.from({ length: n }, () => new Float32Array(length)),
      sampleRate
    )
} as unknown as BaseAudioContext

/** Two channels whose sample k holds k (left) and -k (right). */
function ramp(seconds: number, sampleRate: number): AudioBuffer {
  const n = seconds * sampleRate
  const l = new Float32Array(n)
  const r = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    l[k] = k
    r[k] = -k
  }
  return fakeBuffer([l, r], sampleRate)
}

describe('fileRange', () => {
  it('a range of a shortened song, in its file; never what was cut', () => {
    expect(fileRange({ start: 10, end: 20 }, 0, 3)).toEqual([10, 13])
    expect(fileRange({ start: 10, end: 20 }, 8, 10.02)).toEqual([18, 20])
    expect(fileRange(undefined, 8, 10.02)).toEqual([8, 10.02])
  })
})

describe('audioRange', () => {
  it('cuts 1.0–2.5 s of a 4 s buffer at 48 kHz', () => {
    const out = audioRange(ramp(4, 48000), 1.0, 2.5, fakeCtx)
    expect(out.length).toBe(72000)
    expect(out.sampleRate).toBe(48000)
    expect(out.numberOfChannels).toBe(2)
    expect(out.getChannelData(0)[0]).toBe(48000)
    expect(out.getChannelData(1)[0]).toBe(-48000)
    expect(out.getChannelData(0)[71999]).toBe(48000 + 71999)
  })

  it('end beyond the buffer is clamped', () => {
    const out = audioRange(ramp(4, 48000), 3, 10, fakeCtx)
    expect(out.length).toBe(48000)
    expect(out.getChannelData(0)[0]).toBe(3 * 48000)
    expect(out.getChannelData(0)[47999]).toBe(4 * 48000 - 1)
  })

  it('start ≥ end gives an empty range error', () => {
    expect(() => audioRange(ramp(4, 48000), 2, 2, fakeCtx)).toThrow(/vide/)
    expect(() => audioRange(ramp(4, 48000), 3, 1, fakeCtx)).toThrow(/vide/)
    expect(() => audioRange(ramp(4, 48000), 5, 6, fakeCtx)).toThrow(/vide/)
  })
})

describe('decodeSongAudio', () => {
  it('decodes a copy of the bytes at 48 kHz and keeps a stereo buffer as is', async () => {
    const stereo = ramp(1, 48000)
    const bytes = new Uint8Array([1, 2, 3])
    const ctx = {
      decodeAudioData: vi.fn(async (b: ArrayBuffer) => {
        expect(b).not.toBe(bytes.buffer)
        return stereo
      })
    }
    const make = vi.fn(() => ctx as unknown as OfflineAudioContext)
    expect(await decodeSongAudio(bytes, make)).toBe(stereo)
    expect(make).toHaveBeenCalledWith(2, 1, 48000)
    expect(Array.from(bytes)).toEqual([1, 2, 3])
  })

  it('renders a mono buffer through a stereo offline context', async () => {
    const mono = fakeBuffer([new Float32Array(48000)], 48000)
    const rendered = ramp(1, 48000)
    const source = { buffer: null as AudioBuffer | null, connect: vi.fn(), start: vi.fn() }
    const ctx = {
      destination: {},
      decodeAudioData: vi.fn(async () => mono),
      createBufferSource: () => source,
      startRendering: vi.fn(async () => rendered)
    }
    const make = vi.fn(() => ctx as unknown as OfflineAudioContext)
    expect(await decodeSongAudio(new Uint8Array([1]), make)).toBe(rendered)
    expect(make).toHaveBeenLastCalledWith(2, 48000, 48000)
    expect(source.buffer).toBe(mono)
    expect(source.connect).toHaveBeenCalledWith(ctx.destination)
    expect(source.start).toHaveBeenCalledWith(0)
  })
})
