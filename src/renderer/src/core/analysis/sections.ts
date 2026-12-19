/** Candidate boundaries fall every CANDIDATE_STEP bars; novelty compares WINDOW bars on each side. */
const CANDIDATE_STEP = 4
const WINDOW = 4
const MIN_SEGMENT_BARS = 4
/** A candidate is kept when its novelty exceeds mean + THRESHOLD_SIGMAS · σ. */
const THRESHOLD_SIGMAS = 0.5

function meanVector(rows: number[][]): number[] {
  const out = new Array(rows[0].length).fill(0)
  for (const r of rows) for (let i = 0; i < out.length; i++) out[i] += r[i]
  return out.map((v) => v / rows.length)
}

function distance(a: number[], b: number[]): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2
  return Math.sqrt(s)
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b)
  const mid = v.length >> 1
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

function mean(values: number[], from: number, to: number): number {
  let s = 0
  for (let i = from; i < to; i++) s += values[i]
  return to > from ? s / (to - from) : 0
}

/**
 * Splits a song into sections from one feature vector per bar (e.g. [energy, bass share,
 * chroma×12]). Candidate boundaries every 4 bars, novelty = Euclidean distance between the
 * mean features of the 4 bars before and the 4 bars after; candidates above mean + 0.5σ are
 * kept (segments of at least 4 bars). Naming by segment energy against the median of the
 * segments: a quiet first segment is « Intro », a quiet last one « Outro », the others
 * « Refrain » (≥ median) or « Couplet », numbered only when there are several.
 */
export function segmentSections(
  barFeatures: number[][],
  barEnergy: number[]
): { startBar: number; name: string }[] {
  const nBars = barFeatures.length
  // Candidates leave WINDOW (= MIN_SEGMENT_BARS) bars on each side, so every pair of
  // kept candidates, and the song edges, are at least MIN_SEGMENT_BARS apart.
  const candidates: { bar: number; novelty: number }[] = []
  for (
    let bar = CANDIDATE_STEP;
    bar + Math.max(WINDOW, MIN_SEGMENT_BARS) <= nBars;
    bar += CANDIDATE_STEP
  ) {
    const before = meanVector(barFeatures.slice(bar - WINDOW, bar))
    const after = meanVector(barFeatures.slice(bar, bar + WINDOW))
    candidates.push({ bar, novelty: distance(before, after) })
  }
  const starts = [0]
  if (candidates.length > 0) {
    const m = candidates.reduce((s, c) => s + c.novelty, 0) / candidates.length
    const variance = candidates.reduce((s, c) => s + (c.novelty - m) ** 2, 0) / candidates.length
    const threshold = m + THRESHOLD_SIGMAS * Math.sqrt(variance)
    for (const c of candidates) if (c.novelty > threshold) starts.push(c.bar)
  }

  const energies = starts.map((start, i) => mean(barEnergy, start, starts[i + 1] ?? nBars))
  const med = median(energies)
  const last = starts.length - 1
  const kinds = energies.map((e, i): 'Intro' | 'Outro' | 'Refrain' | 'Couplet' => {
    if (i === 0 && e < med) return 'Intro'
    if (i === last && e < med) return 'Outro'
    return e >= med ? 'Refrain' : 'Couplet'
  })
  const totals = { Refrain: 0, Couplet: 0 }
  for (const k of kinds) if (k === 'Refrain' || k === 'Couplet') totals[k]++
  const seen = { Refrain: 0, Couplet: 0 }
  return starts.map((startBar, i) => {
    const k = kinds[i]
    if (k === 'Intro' || k === 'Outro') return { startBar, name: k }
    seen[k]++
    return { startBar, name: totals[k] > 1 ? `${k} ${seen[k]}` : k }
  })
}
