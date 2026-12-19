import { describe, expect, it } from 'vitest'
import { computePeaks, peaksFor } from '../../src/renderer/src/audio/peaks'
import { encodeWav16 } from '@core/analysis/wav'

describe('waveform peaks', () => {
  it('computes min/max per bucket', () => {
    const samples = new Float32Array([0.1, -0.5, 0.3, 0.9, -0.2, 0])
    const p = computePeaks({ samples, sampleRate: 6 }, 3) // 2 samples per bucket
    expect(p.bucketsPerSec).toBe(3)
    expect(Array.from(p.min)).toEqual([-0.5, 0.3, -0.2].map(Math.fround))
    expect(Array.from(p.max)).toEqual([0.1, 0.9, 0].map(Math.fround))
  })

  it('is memoised per audio object', () => {
    const audio = { name: 'a.wav', bytes: encodeWav16({ samples: new Float32Array(1000), sampleRate: 1000 }) }
    const a = peaksFor(audio)
    expect(peaksFor(audio)).toBe(a)
    expect(a.min.length).toBe(200)
    expect(peaksFor({ ...audio })).not.toBe(a)
  })
})
