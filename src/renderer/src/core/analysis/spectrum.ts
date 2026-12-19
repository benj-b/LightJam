import FFT from 'fft.js'
import type { MonoAudio } from './wav'

export const FRAME = 2048
const HOP = 512
const ANALYSIS_RATE = 22050
/**
 * Frame i covers samples [i*HOP - FRAME_LEAD, i*HOP - FRAME_LEAD + FRAME). The log-flux
 * reacts as soon as an attack enters the trailing part of the window, so the window
 * extends 3/8 FRAME past i*HOP: an attack at time t then peaks in the onset envelope
 * at frame t/hopSec within about ±half a hop (measured on synthetic drums).
 */
const FRAME_LEAD = (5 * FRAME) / 8
const LOG_GAIN = 100
const CHROMA_LO_HZ = 55
const CHROMA_HI_HZ = 5000

export interface Spectra {
  hopSec: number
  mags: Float32Array[]
  binHz: number
}

/** Anti-alias low-pass applied before downsampling: Blackman-windowed sinc. */
const ANTI_ALIAS_TAPS = 31
const ANTI_ALIAS_CUTOFF_HZ = 10000

function lowPassKernel(sampleRate: number): Float64Array {
  const fc = Math.min(ANTI_ALIAS_CUTOFF_HZ, ANALYSIS_RATE / 2) / sampleRate // cycles per sample
  const mid = (ANTI_ALIAS_TAPS - 1) / 2
  const h = new Float64Array(ANTI_ALIAS_TAPS)
  let sum = 0
  for (let i = 0; i < ANTI_ALIAS_TAPS; i++) {
    const x = i - mid
    const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x)
    const w =
      0.42 -
      0.5 * Math.cos((2 * Math.PI * i) / (ANTI_ALIAS_TAPS - 1)) +
      0.08 * Math.cos((4 * Math.PI * i) / (ANTI_ALIAS_TAPS - 1))
    h[i] = sinc * w
    sum += h[i]
  }
  for (let i = 0; i < ANTI_ALIAS_TAPS; i++) h[i] /= sum
  return h
}

/**
 * Resampling to the analysis rate by linear interpolation (no-op if already there).
 * When downsampling, the source is low-passed first (evaluated only at the samples the
 * interpolation reads) so content above the new Nyquist does not alias into the bass.
 */
function toAnalysisRate(a: MonoAudio): Float32Array {
  if (a.sampleRate === ANALYSIS_RATE || a.samples.length === 0) return a.samples
  const src = a.samples
  const ratio = a.sampleRate / ANALYSIS_RATE
  let at: (j: number) => number = (j) => src[j]
  if (ratio > 1) {
    const h = lowPassKernel(a.sampleRate)
    const mid = (h.length - 1) / 2
    at = (j) => {
      let acc = 0
      const lo = Math.max(0, mid - j)
      const hi = Math.min(h.length - 1, src.length - 1 - j + mid)
      for (let t = lo; t <= hi; t++) acc += h[t] * src[j + t - mid]
      return acc
    }
  }
  const n = Math.floor((src.length - 1) / ratio) + 1
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const pos = i * ratio
    const j = Math.floor(pos)
    const frac = pos - j
    const here = at(j)
    out[i] = frac > 0 && j + 1 < src.length ? here + (at(j + 1) - here) * frac : here
  }
  return out
}

/** Magnitude spectra (Hann window, FRAME samples, hop 512) at 22050 Hz. Magnitudes are scaled so a full-scale sine peaks near 1. */
export function computeSpectra(a: MonoAudio): Spectra {
  const x = toAnalysisRate(a)
  const bins = FRAME / 2 + 1
  const window = new Float64Array(FRAME)
  let windowSum = 0
  for (let i = 0; i < FRAME; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / FRAME))
    windowSum += window[i]
  }
  const scale = 2 / windowSum
  const fft = new FFT(FRAME)
  const frame = new Float64Array(FRAME)
  const out = fft.createComplexArray() as number[]
  const frames = Math.ceil(x.length / HOP)
  const mags: Float32Array[] = new Array(frames)
  for (let f = 0; f < frames; f++) {
    const start = f * HOP - FRAME_LEAD
    for (let i = 0; i < FRAME; i++) {
      const k = start + i
      frame[i] = k >= 0 && k < x.length ? x[k] * window[i] : 0
    }
    fft.realTransform(out, frame)
    const m = new Float32Array(bins)
    for (let k = 0; k < bins; k++) {
      const re = out[2 * k]
      const im = out[2 * k + 1]
      m[k] = Math.sqrt(re * re + im * im) * scale
    }
    mags[f] = m
  }
  return { hopSec: HOP / ANALYSIS_RATE, mags, binHz: ANALYSIS_RATE / FRAME }
}

/**
 * Onset envelope: half-wave rectified frame-to-frame difference of the log-magnitude
 * log(1 + 100·mag), summed over [loHz, hiHz] (default: full band), normalised to max 1.
 * One value per frame. The frame before the first one counts as silence, so flux[0] is 0
 * for audio that starts in silence and positive for audio that starts on a hit.
 */
export function spectralFlux(s: Spectra, loHz = 0, hiHz = Infinity): Float32Array {
  const n = s.mags.length
  const flux = new Float32Array(n)
  if (n === 0) return flux
  const bins = s.mags[0].length
  const lo = Math.max(0, Math.ceil(loHz / s.binHz))
  const hi = Math.min(bins - 1, Math.floor(hiHz / s.binHz))
  if (lo > hi) return flux
  let prev = new Float64Array(hi - lo + 1)
  let cur = new Float64Array(hi - lo + 1)
  let max = 0
  for (let f = 0; f < n; f++) {
    const m = s.mags[f]
    let sum = 0
    for (let k = lo; k <= hi; k++) {
      const v = Math.log1p(LOG_GAIN * m[k])
      cur[k - lo] = v
      const d = v - prev[k - lo]
      if (d > 0) sum += d
    }
    flux[f] = sum
    if (flux[f] > max) max = flux[f]
    const t = prev
    prev = cur
    cur = t
  }
  if (max > 0) for (let f = 0; f < n; f++) flux[f] /= max
  return flux
}

/** 12-bin pitch-class profile per frame (C = 0 … B = 11) over 55–5000 Hz, normalised to max 1 (all zeros when silent). */
export function chromaPerFrame(s: Spectra): Float32Array[] {
  const bins = s.mags.length ? s.mags[0].length : 0
  const classOf = new Int8Array(bins).fill(-1)
  for (let k = 1; k < bins; k++) {
    const hz = k * s.binHz
    if (hz < CHROMA_LO_HZ || hz > CHROMA_HI_HZ) continue
    const semitonesFromA = Math.round(12 * Math.log2(hz / 440))
    classOf[k] = (((semitonesFromA + 9) % 12) + 12) % 12
  }
  return s.mags.map((m) => {
    const c = new Float32Array(12)
    for (let k = 0; k < bins; k++) if (classOf[k] >= 0) c[classOf[k]] += m[k]
    let max = 0
    for (let i = 0; i < 12; i++) if (c[i] > max) max = c[i]
    if (max > 0) for (let i = 0; i < 12; i++) c[i] /= max
    return c
  })
}
