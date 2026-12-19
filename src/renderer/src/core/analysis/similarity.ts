import type { Spectra } from './spectrum'

/**
 * Structure analysis by self-similarity: one feature vector per bar, a bar-to-bar cosine
 * similarity matrix, a checkerboard-kernel novelty curve whose peaks are the section boundaries,
 * and the grouping of the segments that repeat.
 */

/** Timbre: log energy in TIMBRE_BANDS log-spaced bands from TIMBRE_LO_HZ to TIMBRE_HI_HZ. */
const TIMBRE_BANDS = 20
const TIMBRE_LO_HZ = 40
const TIMBRE_HI_HZ = 10000
/** Rhythm patterns: the onset envelopes averaged over this many equal slots of the bar. */
const RHYTHM_SLOTS = 8
/** Floor of the power values, so that digital silence has a finite level (−120 dB). */
const POWER_FLOOR = 1e-12
/** Added to the onset densities before their logarithm. */
const DENSITY_FLOOR = 1e-3
/** Robust z-scores are clipped to ± this, so a few extreme bars (silence) do not dominate. */
const Z_CLIP = 4

type GroupName = 'timbre' | 'shape' | 'chroma' | 'loudness' | 'onsets' | 'bass' | 'rhythm' | 'kick'

/**
 * The feature groups of a bar, in row order:
 * - `timbre`: log energy (dB) of the 20 bands;
 * - `shape`: the same bands minus their mean (spectral shape, whatever the level);
 * - `chroma`: mean pitch-class profile, unit length;
 * - `loudness`: level (dB);
 * - `onsets`, `bass`: log of the mean onset envelope, full band and kick band (hit densities);
 * - `rhythm`, `kick`: where the hits fall in the bar (both envelopes over 8 slots, summing to 1).
 *
 * `weight`: each group's columns are scaled by weight / √(group size), so the weights set the
 * groups' shares of the distance whatever their sizes. The kick pattern weighs most, then timbre,
 * loudness and the hit pattern: in saturated genres the timbre barely changes between parts, the
 * drums do. Weights calibrated on reference songs (`npm run calibrate`).
 * `minSpread`: smallest spread of a column, in its own unit (dB, natural log, share), so the
 * noise of a steady passage is not blown up by the normalisation.
 */
const GROUPS: { name: GroupName; size: number; weight: number; minSpread: number }[] = [
  { name: 'timbre', size: TIMBRE_BANDS, weight: 1, minSpread: 1.5 },
  { name: 'shape', size: TIMBRE_BANDS, weight: 0.5, minSpread: 1.5 },
  { name: 'chroma', size: 12, weight: 0.5, minSpread: 0.05 },
  { name: 'loudness', size: 1, weight: 1, minSpread: 1.5 },
  { name: 'onsets', size: 1, weight: 0.5, minSpread: 0.3 },
  { name: 'bass', size: 1, weight: 0.5, minSpread: 0.3 },
  { name: 'rhythm', size: RHYTHM_SLOTS, weight: 1, minSpread: 0.05 },
  { name: 'kick', size: RHYTHM_SLOTS, weight: 1.5, minSpread: 0.05 }
]

/**
 * Constant last column of every row. The normalised features of a bar measure how far it is from
 * the song's typical bar; without this offset, the cosine of two nearly typical bars would only
 * compare their noise. With it, such bars are similar, and only clear deviations count.
 */
const TYPICAL_OFFSET = 1

export interface BarFeatureSources {
  spectra: Spectra
  /** chromaPerFrame(spectra). */
  chroma: Float32Array[]
  /** Full-band onset envelope (spectralFlux), one value per frame. */
  onset: Float32Array
  /** Bass onset envelope (spectralFlux over the kick band), one value per frame. */
  low: Float32Array
  /** Bar bounds in seconds: bar i spans [barTimes[i], barTimes[i + 1]). */
  barTimes: number[]
}

export interface BarFeatures {
  /** One row per bar: the feature groups (GROUPS), normalised and weighted, then a constant offset. */
  features: number[][]
  /** Level of each bar in dB (mean spectral power; about 0 dB for a full-scale sine, −120 for silence). */
  loudness: number[]
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Robust z-score of each column of `rows` in place (median and scaled median absolute
 * deviation, falling back to the standard deviation, at least `minSpread`), clipped to ±Z_CLIP,
 * then multiplied by `scale`.
 */
function normaliseColumns(rows: number[][], scale: number, minSpread: number): void {
  if (rows.length === 0) return
  for (let j = 0; j < rows[0].length; j++) {
    const col = rows.map((r) => r[j])
    const med = median(col)
    let spread = 1.4826 * median(col.map((v) => Math.abs(v - med)))
    if (!(spread > 1e-9)) {
      const mean = col.reduce((s, v) => s + v, 0) / col.length
      spread = Math.sqrt(col.reduce((s, v) => s + (v - mean) ** 2, 0) / col.length)
    }
    spread = Math.max(minSpread, spread)
    for (const r of rows) {
      const z = (r[j] - med) / spread
      r[j] = scale * Math.max(-Z_CLIP, Math.min(Z_CLIP, z))
    }
  }
}

/**
 * Where the hits of `env` fall in the bar of frames [f0, f1): its mean over RHYTHM_SLOTS slots
 * centred on the bar's equal subdivisions (the first one starts half a slot before the bar line,
 * so a hit on a subdivision never straddles two slots), as shares of their sum.
 */
function pattern(env: Float32Array, f0: number, f1: number): number[] {
  const slotLen = (f1 - f0) / RHYTHM_SLOTS
  const means = Array.from({ length: RHYTHM_SLOTS }, (_, k) => {
    const a = Math.max(0, Math.round(f0 + (k - 0.5) * slotLen))
    const b = Math.min(env.length, Math.round(f0 + (k + 0.5) * slotLen))
    let s = 0
    for (let f = a; f < b; f++) s += env[f]
    return b > a ? s / (b - a) : 0
  })
  const sum = means.reduce((acc, v) => acc + v, 0)
  return means.map((v) => (sum > 0 ? v / sum : 1 / RHYTHM_SLOTS))
}

/**
 * Features of each bar (see GROUPS): timbre and spectral shape over 20 log-spaced bands
 * (40 Hz–10 kHz), chroma, loudness, hit densities and rhythm patterns. Each group is normalised
 * by robust z-score over the song, then weighted; a constant offset closes the row.
 */
export function barFeatureMatrix(src: BarFeatureSources): BarFeatures {
  const { spectra, chroma, onset, low, barTimes } = src
  const { hopSec, binHz, mags } = spectra
  const bins = mags.length ? mags[0].length : 0
  const edges = Array.from({ length: TIMBRE_BANDS + 1 }, (_, i) =>
    Math.round((TIMBRE_LO_HZ * (TIMBRE_HI_HZ / TIMBRE_LO_HZ) ** (i / TIMBRE_BANDS)) / binHz)
  )
  const bands: [number, number][] = Array.from({ length: TIMBRE_BANDS }, (_, k) => {
    const lo = Math.min(bins - 1, edges[k])
    return [lo, Math.min(bins, Math.max(lo + 1, edges[k + 1]))]
  })
  const raw = Object.fromEntries(GROUPS.map((g) => [g.name, [] as number[][]])) as Record<
    GroupName,
    number[][]
  >
  const loudness: number[] = []
  for (let bar = 0; bar + 1 < barTimes.length; bar++) {
    const f0 = Math.max(0, Math.min(mags.length, Math.round(barTimes[bar] / hopSec)))
    const f1 = Math.max(f0, Math.min(mags.length, Math.round(barTimes[bar + 1] / hopSec)))
    const n = Math.max(1, f1 - f0)
    const band = new Array(TIMBRE_BANDS).fill(0)
    const c = new Array(12).fill(0)
    let power = 0
    let on = 0
    let lo = 0
    for (let f = f0; f < f1; f++) {
      const m = mags[f]
      for (let k = 0; k < TIMBRE_BANDS; k++) {
        const [a, b] = bands[k]
        let s = 0
        for (let q = a; q < b; q++) s += m[q] * m[q]
        band[k] += s
      }
      for (let q = 0; q < bins; q++) power += m[q] * m[q]
      for (let i = 0; i < 12; i++) c[i] += chroma[f][i]
      on += onset[f]
      lo += low[f]
    }
    const timbre = band.map((s) => 10 * Math.log10(s / n + POWER_FLOOR))
    const meanDb = timbre.reduce((a, v) => a + v, 0) / TIMBRE_BANDS
    const norm = Math.hypot(...c)
    const db = 10 * Math.log10(power / n + POWER_FLOOR)
    loudness.push(db)
    raw.timbre.push(timbre)
    raw.shape.push(timbre.map((v) => v - meanDb))
    raw.chroma.push(c.map((v) => (norm > 0 ? v / norm : 0)))
    raw.loudness.push([db])
    raw.onsets.push([Math.log(on / n + DENSITY_FLOOR)])
    raw.bass.push([Math.log(lo / n + DENSITY_FLOOR)])
    raw.rhythm.push(pattern(onset, f0, f1))
    raw.kick.push(pattern(low, f0, f1))
  }
  for (const g of GROUPS) normaliseColumns(raw[g.name], g.weight / Math.sqrt(g.size), g.minSpread)
  const features = loudness.map((_, i) => [
    ...GROUPS.flatMap((g) => raw[g.name][i]),
    TYPICAL_OFFSET
  ])
  return { features, loudness }
}

/**
 * Cosine self-similarity of the bars with `context` bars of context. Each window of `context`
 * consecutive bars (the last ones repeat the final bar) is one stacked vector; the similarity of
 * bars i and j is the mean cosine similarity of the windows that hold them at the same position.
 * Averaging over every position keeps the matrix centred on the bars, so a change between bars
 * b − 1 and b gives a novelty peak at b. A zero vector is similar to nothing (0), itself included.
 */
export function selfSimilarity(features: number[][], context = 2): Float32Array[] {
  const n = features.length
  const c = Math.max(1, Math.floor(context))
  const windows = features.map((_, i) => {
    const out: number[] = []
    for (let k = 0; k < c; k++) out.push(...features[Math.min(n - 1, i + k)])
    return out
  })
  const norms = windows.map((r) => Math.sqrt(r.reduce((s, v) => s + v * v, 0)))
  const W = Array.from({ length: n }, () => new Float32Array(n))
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let dot = 0
      const a = windows[i]
      const b = windows[j]
      for (let k = 0; k < a.length; k++) dot += a[k] * b[k]
      const den = norms[i] * norms[j]
      const v = den > 0 ? dot / den : 0
      W[i][j] = v
      W[j][i] = v
    }
  }
  if (c === 1) return W
  const S = Array.from({ length: n }, () => new Float32Array(n))
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let sum = 0
      let count = 0
      for (let k = 0; k < c && i - k >= 0; k++) {
        sum += W[i - k][j - k]
        count++
      }
      S[i][j] = S[j][i] = sum / count
    }
  }
  return S
}

/**
 * Novelty of a boundary before each bar i: a Gaussian checkerboard kernel of `halfWidth` bars
 * centred between bars i − 1 and i. The value is the weighted mean similarity within the past and
 * within the future, minus the weighted mean similarity across the boundary; cells outside the
 * song are left out, so the edges are not biased. 0 at bar 0.
 */
export function novelty(S: Float32Array[], halfWidth: number): Float32Array {
  const n = S.length
  const out = new Float32Array(n)
  const L = Math.max(1, halfWidth)
  const weight = (a: number): number => Math.exp(-2 * ((a + 0.5) / L) ** 2)
  for (let i = 1; i < n; i++) {
    let same = 0
    let sameW = 0
    let cross = 0
    let crossW = 0
    for (let a = -L; a < L; a++) {
      const x = i + a
      if (x < 0 || x >= n) continue
      for (let b = -L; b < L; b++) {
        const y = i + b
        if (y < 0 || y >= n) continue
        const g = weight(a) * weight(b)
        if (a < 0 === b < 0) {
          same += g * S[x][y]
          sameW += g
        } else {
          cross += g * S[x][y]
          crossW += g
        }
      }
    }
    out[i] = sameW > 0 && crossW > 0 ? same / sameW - cross / crossW : 0
  }
  return out
}

/** A peak must be the highest novelty within ± this many bars. */
const PEAK_NEIGHBOURHOOD = 2
/** Half-width (bars) of the window of the local median of the adaptive threshold. */
const THRESHOLD_HALF_WINDOW = 12
/** Margin of a peak over the local median novelty. */
const THRESHOLD_MARGIN = 0.075
/** A bar this many dB below the song's loud level (LOUD_PERCENTILE of the bars) is very quiet. */
export const QUIET_DB = 18
const LOUD_PERCENTILE = 0.9
/** A run of very quiet bars at least this long is always a section of its own. */
const QUIET_MIN_BARS = 2
/**
 * The first and last sections may be this short (an opening hit, a final chord ringing out):
 * the `minBars` spacing applies between boundaries, not to the song's edges.
 */
const MIN_EDGE_BARS = 2

/** Level (dB) of the song's loud bars: the LOUD_PERCENTILE quantile of `loudness`. */
export function loudLevel(loudness: number[]): number {
  if (loudness.length === 0) return 0
  const s = [...loudness].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(LOUD_PERCENTILE * s.length))]
}

/** Runs [start, end) of at least QUIET_MIN_BARS bars quieter than the loud level − QUIET_DB. */
function quietRuns(loudness: number[]): [number, number][] {
  const limit = loudLevel(loudness) - QUIET_DB
  const runs: [number, number][] = []
  for (let i = 0; i < loudness.length;) {
    if (!(loudness[i] < limit)) {
      i++
      continue
    }
    let j = i
    while (j < loudness.length && loudness[j] < limit) j++
    if (j - i >= QUIET_MIN_BARS) runs.push([i, j])
    i = j
  }
  return runs
}

/**
 * Section boundaries (bar indices, starting with 0) from novelty curves at several scales and
 * the bar levels (dB). The curves are combined by their maximum (a change at either scale
 * counts); a peak is the highest value within ±2 bars, above the local median (±12 bars) plus a
 * margin. The strongest peaks are kept first, at least `minBars` apart, and at least 2 bars from
 * the song's edges. A run of at least 2 very quiet bars (QUIET_DB below the loud level) is always
 * isolated: its bounds are boundaries, and peaks closer than `minBars` to them are dropped.
 */
export function pickBoundaries(
  novelties: Float32Array[],
  loudness: number[],
  minBars = 4
): number[] {
  const n = loudness.length
  const nov = new Float32Array(n).fill(novelties.length ? -Infinity : 0)
  for (const curve of novelties)
    for (let i = 0; i < n; i++) nov[i] = Math.max(nov[i], curve[i] ?? 0)

  const forced = new Set<number>()
  for (const [a, b] of quietRuns(loudness)) {
    if (a > 0) forced.add(a)
    if (b < n) forced.add(b)
  }

  const peaks: number[] = []
  for (let i = 1; i < n; i++) {
    let isMax = true
    for (let d = -PEAK_NEIGHBOURHOOD; d <= PEAK_NEIGHBOURHOOD && isMax; d++) {
      const j = i + d
      if (d !== 0 && j >= 1 && j < n && (nov[j] > nov[i] || (nov[j] === nov[i] && j < i)))
        isMax = false
    }
    if (!isMax) continue
    const window = Array.from(
      nov.subarray(
        Math.max(1, i - THRESHOLD_HALF_WINDOW),
        Math.min(n, i + THRESHOLD_HALF_WINDOW + 1)
      )
    )
    if (nov[i] > median(window) + THRESHOLD_MARGIN) peaks.push(i)
  }

  const kept = [...forced]
  const farEnough = (i: number): boolean =>
    i >= Math.min(minBars, MIN_EDGE_BARS) &&
    n - i >= Math.min(minBars, MIN_EDGE_BARS) &&
    kept.every((k) => Math.abs(k - i) >= minBars)
  for (const i of peaks.sort((a, b) => nov[b] - nov[a])) if (farEnough(i)) kept.push(i)
  return [0, ...kept.sort((a, b) => a - b)]
}

/** Segment similarity is scaled by LENGTH_FLOOR + (1 − LENGTH_FLOOR) × shorter / longer. */
const LENGTH_FLOOR = 0.75
/** Two groups merge while their mean segment similarity is above this. */
const CLUSTER_THRESHOLD = 0.6
/** A segment left alone joins the repeated group it resembles most above this (a variation). */
const VARIANT_THRESHOLD = 0.45

/**
 * Similarity of two segments: the shorter slides along the longer, and the best mean
 * similarity along the aligned diagonal is kept, scaled down for a length mismatch.
 */
function segmentSimilarity(S: Float32Array[], a: Segment, b: Segment): number {
  const la = a.end - a.start
  const lb = b.end - b.start
  const len = Math.min(la, lb)
  if (len <= 0) return 0
  const [long, short] = la >= lb ? [a, b] : [b, a]
  let best = -Infinity
  for (let off = 0; off <= Math.abs(la - lb); off++) {
    let s = 0
    for (let k = 0; k < len; k++) s += S[long.start + off + k][short.start + k]
    best = Math.max(best, s / len)
  }
  return best * (LENGTH_FLOOR + ((1 - LENGTH_FLOOR) * len) / Math.max(la, lb))
}

export interface Segment {
  /** First bar. */
  start: number
  /** Bar after the last one. */
  end: number
}

/**
 * Groups the segments that repeat: average-linkage agglomeration on the diagonal-aligned segment
 * similarity, merging while the best pair of groups is above CLUSTER_THRESHOLD. Then a segment
 * left alone but close to a group of several (above VARIANT_THRESHOLD on average, such as a last
 * chorus played with a variation) joins the closest such group. Returns one label per segment,
 * numbered by first appearance from 0.
 */
export function clusterSegments(S: Float32Array[], segments: Segment[]): number[] {
  const n = segments.length
  const sim = segments.map((a) => segments.map((b) => segmentSimilarity(S, a, b)))
  let groups = segments.map((_, i) => [i])
  for (;;) {
    let best = -Infinity
    let pair: [number, number] = [0, 0]
    for (let g = 0; g < groups.length; g++) {
      for (let h = g + 1; h < groups.length; h++) {
        let s = 0
        for (const i of groups[g]) for (const j of groups[h]) s += sim[i][j]
        s /= groups[g].length * groups[h].length
        if (s > best) {
          best = s
          pair = [g, h]
        }
      }
    }
    if (!(best > CLUSTER_THRESHOLD)) break
    const [g, h] = pair
    groups = groups
      .filter((_, k) => k !== h)
      .map((grp, k) => (k === g ? [...grp, ...groups[h]] : grp))
  }
  const repeated = groups.filter((grp) => grp.length >= 2)
  const variants = groups
    .filter((grp) => grp.length === 1)
    .map(([i]) => {
      const scores = repeated.map((grp) => grp.reduce((acc, j) => acc + sim[i][j], 0) / grp.length)
      const best = scores.reduce((k, v, j) => (v > scores[k] ? j : k), 0)
      return { i, group: scores[best] > VARIANT_THRESHOLD ? repeated[best] : null }
    })
  for (const { i, group } of variants) {
    if (!group) continue
    groups = groups.filter((grp) => !(grp.length === 1 && grp[0] === i))
    group.push(i)
  }
  const groupOf = new Array<number>(n)
  groups.forEach((grp, k) => grp.forEach((i) => (groupOf[i] = k)))
  const labels = new Array<number>(n)
  const renumber = new Map<number, number>()
  for (let i = 0; i < n; i++) {
    if (!renumber.has(groupOf[i])) renumber.set(groupOf[i], renumber.size)
    labels[i] = renumber.get(groupOf[i])!
  }
  return labels
}
