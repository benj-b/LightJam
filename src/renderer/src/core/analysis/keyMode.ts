/** Krumhansl-Kessler key profiles, tonic first (C major / C minor). */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function correlation(x: ArrayLike<number>, profile: number[], tonic: number): number {
  let mx = 0
  let mp = 0
  for (let i = 0; i < 12; i++) {
    mx += x[i]
    mp += profile[i]
  }
  mx /= 12
  mp /= 12
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < 12; i++) {
    const dx = x[i] - mx
    const dy = profile[(i - tonic + 12) % 12] - mp
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  return sxx > 0 ? sxy / Math.sqrt(sxx * syy) : 0
}

/**
 * Major or minor: the summed chroma is correlated (Pearson) with the Krumhansl-Kessler
 * major and minor profiles in all 12 rotations; the best correlation wins ('majeur' on ties
 * and for silence).
 */
export function detectMode(chroma: Float32Array[]): 'majeur' | 'mineur' {
  const sum = new Float64Array(12)
  for (const c of chroma) for (let i = 0; i < 12; i++) sum[i] += c[i]
  let bestMajor = -Infinity
  let bestMinor = -Infinity
  for (let tonic = 0; tonic < 12; tonic++) {
    bestMajor = Math.max(bestMajor, correlation(sum, MAJOR_PROFILE, tonic))
    bestMinor = Math.max(bestMinor, correlation(sum, MINOR_PROFILE, tonic))
  }
  return bestMinor > bestMajor ? 'mineur' : 'majeur'
}
