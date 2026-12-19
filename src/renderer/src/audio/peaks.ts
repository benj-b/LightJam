import type { MonoAudio } from '@core/analysis/wav'
import { decodedMono } from './decode'
import type { AudioData } from '../store/projectStore'

export const PEAK_BUCKETS_PER_SEC = 200

/** Min/max of the signal per bucket of 1 / bucketsPerSec seconds. */
export interface Peaks {
  bucketsPerSec: number
  min: Float32Array
  max: Float32Array
}

export function computePeaks(audio: MonoAudio, bucketsPerSec = PEAK_BUCKETS_PER_SEC): Peaks {
  const { samples, sampleRate } = audio
  const perBucket = sampleRate / bucketsPerSec
  const n = Math.max(0, Math.ceil(samples.length / perBucket))
  const min = new Float32Array(n)
  const max = new Float32Array(n)
  for (let b = 0; b < n; b++) {
    const from = Math.floor(b * perBucket)
    const to = Math.min(samples.length, Math.floor((b + 1) * perBucket))
    let lo = Infinity
    let hi = -Infinity
    for (let i = from; i < to; i++) {
      const v = samples[i]
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    min[b] = to > from ? lo : 0
    max[b] = to > from ? hi : 0
  }
  return { bucketsPerSec, min, max }
}

const cache = new WeakMap<AudioData, Promise<Peaks>>()

/** Peaks of a stored audio, decoded once per audio object (same promise for every caller). */
export function peaksFor(
  audio: AudioData,
  decode: (a: AudioData) => Promise<MonoAudio> = decodedMono
): Promise<Peaks> {
  let p = cache.get(audio)
  if (!p) {
    p = decode(audio).then((m) => computePeaks(m))
    cache.set(audio, p)
    p.catch(() => cache.delete(audio))
  }
  return p
}
