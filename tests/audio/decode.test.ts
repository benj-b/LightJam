import { describe, expect, it, vi } from 'vitest'
import {
  decodeAudioFile, decodedMono, isAudioFileName, AUDIO_EXTENSIONS
} from '../../src/renderer/src/audio/decode'

function fakeBuffer(channels: number[][], sampleRate = 44100): AudioBuffer {
  const data = channels.map((c) => Float32Array.from(c))
  return {
    length: data[0].length,
    numberOfChannels: data.length,
    sampleRate,
    getChannelData: (i: number) => data[i]
  } as unknown as AudioBuffer
}

const BAD = 'Format audio non pris en charge ou fichier abîmé'

describe('decodeAudioFile', () => {
  it('averages the channels into mono', async () => {
    const ctx = { decodeAudioData: vi.fn(async () => fakeBuffer([[1, 0, 0.5], [0, 1, 0.5]], 22050)) }
    const out = await decodeAudioFile(new Uint8Array([1, 2]), ctx)
    expect(Array.from(out.samples)).toEqual([0.5, 0.5, 0.5])
    expect(out.sampleRate).toBe(22050)
  })

  it('decodes a copy, leaving the given bytes intact', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const ctx = {
      decodeAudioData: vi.fn(async (b: ArrayBuffer) => {
        expect(b).not.toBe(bytes.buffer)
        return fakeBuffer([[0]])
      })
    }
    await decodeAudioFile(bytes, ctx)
    expect(Array.from(bytes)).toEqual([1, 2, 3])
  })

  it('turns a decoder rejection into the user message', async () => {
    const ctx = { decodeAudioData: vi.fn(async () => { throw new Error('EncodingError') }) }
    await expect(decodeAudioFile(new Uint8Array([1]), ctx)).rejects.toThrow(BAD)
  })
})

describe('decodedMono', () => {
  it('decodes once per audio object and returns distinct copies', async () => {
    const audio = { bytes: new Uint8Array([1]) }
    const decode = vi.fn(async () => ({ samples: new Float32Array([1, 2, 3]), sampleRate: 100 }))
    const [a, b] = await Promise.all([decodedMono(audio, decode), decodedMono(audio, decode)])
    const c = await decodedMono(audio, decode)
    expect(decode).toHaveBeenCalledTimes(1)
    expect(a.samples).not.toBe(b.samples)
    expect(c.samples).not.toBe(a.samples)
    a.samples[0] = 99 // e.g. transferred and detached by a worker
    expect(c.samples[0]).toBe(1)
  })

  it('a shortened song is only what is kept of it', async () => {
    const audio = { bytes: new Uint8Array([1]), trim: { start: 1, end: 2 } }
    const samples = new Float32Array([1, 2, 3, 4, 5, 6])
    const decode = vi.fn(async () => ({ samples, sampleRate: 2 }))
    expect([...(await decodedMono(audio, decode)).samples]).toEqual([3, 4])
  })

  it('does not cache a failure', async () => {
    const audio = { bytes: new Uint8Array([1]) }
    const decode = vi
      .fn()
      .mockRejectedValueOnce(new Error(BAD))
      .mockResolvedValueOnce({ samples: new Float32Array(1), sampleRate: 1 })
    await expect(decodedMono(audio, decode)).rejects.toThrow(BAD)
    await expect(decodedMono(audio, decode)).resolves.toBeTruthy()
  })
})

describe('isAudioFileName', () => {
  it('matches supported extensions, case-insensitively', () => {
    expect(isAudioFileName('X.MP3')).toBe(true)
    expect(isAudioFileName('a.show')).toBe(false)
    expect(isAudioFileName('noext')).toBe(false)
    for (const e of AUDIO_EXTENSIONS) expect(isAudioFileName(`s.${e}`)).toBe(true)
  })
})
