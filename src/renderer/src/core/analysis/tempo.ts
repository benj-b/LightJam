const MIN_BPM = 60
const MAX_BPM = 200
const PRIOR_BPM = 120
const PRIOR_SIGMA_OCTAVES = 1
const MIN_PEAK = 0.1
/** Longest lag (seconds) used to refine the period from its multiples. */
const REFINE_SPAN_SEC = 8
/** A multiple of the period is used for refinement only if its peak is at least this fraction of the main peak. */
const REFINE_MIN_RATIO = 0.3
/** Octave resolution: milder prior, comb over the first COMB_TEETH multiples of the period. */
const OCTAVE_PRIOR_SIGMA_OCTAVES = 1.5
const COMB_TEETH = 4
/**
 * Weight of the autocorrelation half-way between the comb teeth, subtracted from the comb.
 * Without it the comb is octave-blind: a pulse of period L correlates as well at 2L, 4L, …
 * as at L, so the prior alone picks T/2 for every T above ~150 BPM. Strong correlation at
 * the half-period means the faster pulse is the one actually played.
 */
const OFFBEAT_PENALTY = 0.75

/**
 * Above this, a tempo found is taken for twice the one people tap: of the 16 songs checked by ear,
 * 4 of the 5 found faster had to be halved, and none of the others. The sound does not tell which.
 */
const LIKELY_DOUBLED_BPM = 155

/** The tempo people most likely tap for a tempo found by the analysis: itself, or its half. */
export function likelyTempo(bpm: number): number {
  return bpm > LIKELY_DOUBLED_BPM ? bpm / 2 : bpm
}

/** The tempos a song may be felt at, given the one found: its half, itself, its double (60 to 200 BPM). */
export function tempoChoices(bpm: number): number[] {
  return [bpm / 2, bpm, bpm * 2].filter((b) => {
    const shown = Math.round(b)
    return b === bpm || (shown >= MIN_BPM && shown <= MAX_BPM)
  })
}

/** Normalised (unbiased) autocorrelation of a mean-removed signal at one integer lag. */
export function makeAutocorrelation(onset: Float32Array): ((lag: number) => number) | null {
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
export function parabolicPeak(r: (lag: number) => number, i: number): number {
  const a = r(i - 1)
  const b = r(i)
  const c = r(i + 1)
  const denom = a - 2 * b + c
  if (denom >= 0) return i
  const shift = (0.5 * (a - c)) / denom
  return Math.abs(shift) <= 1 ? i + shift : i
}

/** Autocorrelation near a fractional lag: the local peak within ±1 lag, parabolically interpolated. */
export function valueNear(r: (lag: number) => number, lag: number): number {
  const c = Math.round(lag)
  let m = c
  for (const d of [-1, 1]) if (r(c + d) > r(m)) m = c + d
  if (m !== c) return r(m)
  const a = r(m - 1)
  const b = r(m)
  const e = r(m + 1)
  const denom = a - 2 * b + e
  if (denom >= 0) return b
  return b - (0.125 * (a - e) * (a - e)) / denom
}

function logGaussian(bpm: number, sigmaOctaves: number): number {
  const octaves = Math.log2(bpm / PRIOR_BPM) / sigmaOctaves
  return Math.exp(-0.5 * octaves * octaves)
}

/**
 * Octave check: among bpm × {0.5, 1, 2} within [60, 200], the candidate with the best comb
 * score Σ_k [r(k·P) − 0.75·r((k − ½)·P)] (k = 1..4, mean over the teeth that fit in the
 * signal), times a milder prior (σ = 1.5 octaves).
 */
function resolveOctave(r: (lag: number) => number, n: number, bpm: number, hopSec: number): number {
  let best = bpm
  let bestScore = -Infinity
  for (const factor of [0.5, 1, 2]) {
    const candidate = bpm * factor
    if (factor !== 1 && (candidate < MIN_BPM || candidate > MAX_BPM)) continue
    const period = 60 / candidate / hopSec
    let comb = 0
    let teeth = 0
    for (let k = 1; k <= COMB_TEETH && k * period + 1 < n / 2; k++) {
      comb += valueNear(r, k * period) - OFFBEAT_PENALTY * valueNear(r, (k - 0.5) * period)
      teeth++
    }
    if (teeth === 0) continue
    const score = (comb / teeth) * logGaussian(candidate, OCTAVE_PRIOR_SIGMA_OCTAVES)
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}

/**
 * Tempo in BPM from an onset envelope: autocorrelation over the lags of 60–200 BPM,
 * weighted by a log-Gaussian prior centred on 120 BPM (σ = 1 octave). The best lag is
 * then refined from the autocorrelation peaks at its multiples, and the octave is checked
 * (see resolveOctave). Returns null when the autocorrelation peak is below 0.1 (no pulse).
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
    const score = r(lag) * logGaussian(bpm, PRIOR_SIGMA_OCTAVES)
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
  return resolveOctave(r, onset.length, 60 / (period * hopSec), hopSec)
}
