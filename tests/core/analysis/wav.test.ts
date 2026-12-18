import { describe, it, expect } from 'vitest'
import { decodeWav, encodeWav16 } from '@core/analysis/wav'

interface WavSpec {
  format: 1 | 3
  bits: number
  channels: number
  sampleRate: number
  /** Interleaved sample values in [-1, 1]. */
  values: number[]
  extensible?: boolean
  /** Insert an unknown odd-sized chunk before 'data'. */
  junkChunk?: boolean
}

function ascii(view: DataView, at: number, s: string): void {
  for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i))
}

/** Builds a WAV file by hand, independently of encodeWav16. */
function buildWav(spec: WavSpec): Uint8Array {
  const bytesPer = spec.bits / 8
  const dataLen = spec.values.length * bytesPer
  const fmtLen = spec.extensible ? 40 : 16
  const junkLen = spec.junkChunk ? 8 + 3 + 1 : 0 // 3 bytes of payload + 1 pad byte
  const total = 12 + 8 + fmtLen + junkLen + 8 + dataLen
  const buf = new ArrayBuffer(total)
  const v = new DataView(buf)
  ascii(v, 0, 'RIFF')
  v.setUint32(4, total - 8, true)
  ascii(v, 8, 'WAVE')
  let p = 12
  ascii(v, p, 'fmt ')
  v.setUint32(p + 4, fmtLen, true)
  v.setUint16(p + 8, spec.extensible ? 0xfffe : spec.format, true)
  v.setUint16(p + 10, spec.channels, true)
  v.setUint32(p + 12, spec.sampleRate, true)
  v.setUint32(p + 16, spec.sampleRate * spec.channels * bytesPer, true)
  v.setUint16(p + 20, spec.channels * bytesPer, true)
  v.setUint16(p + 22, spec.bits, true)
  if (spec.extensible) {
    v.setUint16(p + 24, 22, true)
    v.setUint16(p + 26, spec.bits, true)
    v.setUint32(p + 28, 0, true)
    v.setUint16(p + 32, spec.format, true) // first two bytes of the sub-format GUID
  }
  p += 8 + fmtLen
  if (spec.junkChunk) {
    ascii(v, p, 'LIST')
    v.setUint32(p + 4, 3, true)
    p += 12
  }
  ascii(v, p, 'data')
  v.setUint32(p + 4, dataLen, true)
  p += 8
  for (const x of spec.values) {
    if (spec.format === 3) v.setFloat32(p, x, true)
    else if (spec.bits === 16) v.setInt16(p, Math.round(x * 32767), true)
    else if (spec.bits === 24) {
      const n = Math.round(x * 8388607)
      v.setUint8(p, n & 0xff)
      v.setUint8(p + 1, (n >> 8) & 0xff)
      v.setUint8(p + 2, (n >> 16) & 0xff)
    } else v.setUint8(p, Math.round((x + 1) * 127.5))
    p += bytesPer
  }
  return new Uint8Array(buf)
}

describe('decodeWav / encodeWav16', () => {
  it('aller-retour 16 bits à ±1/32768 près', () => {
    const samples = new Float32Array(1000)
    for (let i = 0; i < samples.length; i++) samples[i] = 0.9 * Math.sin(i * 0.05)
    samples[0] = 1
    samples[1] = -1
    samples[2] = 0
    const out = decodeWav(encodeWav16({ samples, sampleRate: 44100 }))
    expect(out.sampleRate).toBe(44100)
    expect(out.samples.length).toBe(samples.length)
    for (let i = 0; i < samples.length; i++) {
      expect(Math.abs(out.samples[i] - samples[i])).toBeLessThanOrEqual(1 / 32768)
    }
  })

  it('décode du PCM 24 bits', () => {
    const values = [0, 0.5, -0.5, 0.25, -1]
    const out = decodeWav(buildWav({ format: 1, bits: 24, channels: 1, sampleRate: 44100, values }))
    expect(out.sampleRate).toBe(44100)
    expect(out.samples.length).toBe(5)
    values.forEach((x, i) => expect(out.samples[i]).toBeCloseTo(x, 5))
  })

  it('décode du float 32 bits', () => {
    const values = [0, 0.125, -0.75, 1]
    const out = decodeWav(buildWav({ format: 3, bits: 32, channels: 1, sampleRate: 44100, values }))
    expect(out.samples.length).toBe(4)
    values.forEach((x, i) => expect(out.samples[i]).toBeCloseTo(x, 6))
  })

  it('remplace les échantillons float non finis (NaN, ±Inf) par 0', () => {
    const values = [0.5, NaN, Infinity, -Infinity, -0.25]
    const out = decodeWav(buildWav({ format: 3, bits: 32, channels: 1, sampleRate: 44100, values }))
    expect(Array.from(out.samples)).toEqual([0.5, 0, 0, 0, -0.25])
    const stereo = decodeWav(
      buildWav({ format: 3, bits: 32, channels: 2, sampleRate: 44100, values: [NaN, 0.5] })
    )
    expect(stereo.samples[0]).toBeCloseTo(0.25, 6)
  })

  it('moyenne les canaux en stéréo, à 48 kHz', () => {
    // frames: (0.5, 0.1), (-0.5, -0.1), (1, 0)
    const values = [0.5, 0.1, -0.5, -0.1, 1, 0]
    const out = decodeWav(buildWav({ format: 1, bits: 16, channels: 2, sampleRate: 48000, values }))
    expect(out.sampleRate).toBe(48000)
    expect(out.samples.length).toBe(3)
    expect(out.samples[0]).toBeCloseTo(0.3, 3)
    expect(out.samples[1]).toBeCloseTo(-0.3, 3)
    expect(out.samples[2]).toBeCloseTo(0.5, 3)
  })

  it('gère WAVE_FORMAT_EXTENSIBLE et ignore les chunks inconnus (taille impaire)', () => {
    const values = [0.25, -0.25, 0.5, -0.5]
    const out = decodeWav(
      buildWav({
        format: 1,
        bits: 24,
        channels: 2,
        sampleRate: 96000,
        values,
        extensible: true,
        junkChunk: true
      })
    )
    expect(out.sampleRate).toBe(96000)
    expect(out.samples.length).toBe(2)
    expect(out.samples[0]).toBeCloseTo(0, 5)
    expect(out.samples[1]).toBeCloseTo(0, 5)
    const f = decodeWav(
      buildWav({
        format: 3,
        bits: 32,
        channels: 1,
        sampleRate: 22050,
        values: [0.5],
        extensible: true
      })
    )
    expect(f.samples[0]).toBeCloseTo(0.5, 6)
  })

  it("refuse ce qui n'est pas un WAV pris en charge", () => {
    expect(() => decodeWav(new Uint8Array([1, 2, 3]))).toThrow('Format audio non reconnu')
    const eightBit = buildWav({
      format: 1,
      bits: 8,
      channels: 1,
      sampleRate: 8000,
      values: [0, 0.5]
    })
    expect(() => decodeWav(eightBit)).toThrow('Format audio non reconnu')
  })
})
