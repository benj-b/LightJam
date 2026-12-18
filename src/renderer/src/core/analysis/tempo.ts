const MIN_BPM = 60
const MAX_BPM = 200
const PRIOR_BPM = 120
const PRIOR_SIGMA_OCTAVES = 1
const MIN_PEAK = 0.1
/** Longest lag (seconds) used to refine the period from its multiples. */
const REFINE_SPAN_SEC = 8
/** A multiple of the period is used for refinement only if its peak is at least this fraction of the main peak. */
const REFINE_MIN_RATIO = 0.3

/** Normalised (unbiased) autocorrelation of a mean-removed signal at one integer lag. */
function makeAutocorrelation(onset: Float32Array): ((lag: number) => number) | null {
  const n = onset.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += onset[i]
  mean /= n
  const x = new Float64Array(n)
  let energy = 0
  for (let i = 0; i < n; i++) {
    x[i] = onset[i] - mean
    energy += x[i] * x[i]
  }
  if (energy <= 1e-12) return null
  const cache = new Map<number, number>()
  return (lag) => {
    const hit = cache.get(lag)
    if (hit !== undefined) return hit
    if (lag <= 0 || lag >= n) return lag === 0 ? 1 : 0
    let sum = 0
    for (let i = 0; i + lag < n; i++) sum += x[i] * x[i + lag]
    const r = (sum / energy) * (n / (n - lag))
    cache.set(lag, r)
    return r
  }
}

/** Sub-sample position of the peak at integer index `i` (parabolic interpolation). */
function parabolicPeak(r: (lag: number) => number, i: number): number {
  const a = r(i - 1)
  const b = r(i)
  const c = r(i + 1)
  const denom = a - 2 * b + c
  if (denom >= 0) return i
  const shift = (0.5 * (a - c)) / denom
  return Math.abs(shift) <= 1 ? i + shift : i
}

/**
 * Tempo in BPM from an onset envelope: autocorrelation over the lags of 60–200 BPM,
 * weighted by a log-Gaussian prior centred on 120 BPM (σ = 1 octave). The best lag is
 * then refined from the autocorrelation peaks at its multiples. Returns null when the
 * autocorrelation peak is below 0.1 (no pulse).
 */
export function estimateTempo(onset: Float32Array, hopSec: number): number | null {
  const minLag = Math.max(2, Math.ceil(60 / MAX_BPM / hopSec))
  const maxLag = Math.floor(60 / MIN_BPM / hopSec)
  if (onset.length < 2 * maxLag) return null
  const r = makeAutocorrelation(onset)
  if (!r) return null

  let bestLag = -1
  let bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = 60 / (lag * hopSec)
    const octaves = Math.log2(bpm / PRIOR_BPM) / PRIOR_SIGMA_OCTAVES
    const score = r(lag) * Math.exp(-0.5 * octaves * octaves)
    if (score > bestScore) {
      bestScore = score
      bestLag = lag
    }
  }
  const peak = r(bestLag)
  if (peak < MIN_PEAK) return null

  // Refine: least-squares fit of the period through the peaks found near its multiples.
  let period = parabolicPeak(r, bestLag)
  let num = period
  let den = 1
  const maxK = Math.floor(Math.min(REFINE_SPAN_SEC / hopSec, onset.length / 2) / period)
  for (let k = 2; k <= maxK; k++) {
    const guess = Math.round(k * period)
    let m = guess
    for (let d = -2; d <= 2; d++) if (r(guess + d) > r(m)) m = guess + d
    if (m === guess - 2 || m === guess + 2 || r(m) < REFINE_MIN_RATIO * peak) continue
    num += k * parabolicPeak(r, m)
    den += k * k
    period = num / den
  }
  return 60 / (period * hopSec)
}
