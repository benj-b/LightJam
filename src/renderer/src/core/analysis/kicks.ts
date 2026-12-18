const MEDIAN_WINDOW_SEC = 0.5
const MEDIAN_FACTOR = 1.5
const THRESHOLD_OFFSET = 0.05
const MIN_SPACING_SEC = 0.1

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  const mid = values.length >> 1
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

/**
 * Kick drum hits: peaks of the 30–150 Hz flux above (local median over 0.5 s) × 1.5 + 0.05,
 * at least 100 ms apart (the stronger peak wins). Returns ascending times in seconds.
 */
export function detectKicks(lowFlux: Float32Array, hopSec: number): number[] {
  const n = lowFlux.length
  const half = Math.max(1, Math.round(MEDIAN_WINDOW_SEC / hopSec / 2))
  const minSpacing = MIN_SPACING_SEC / hopSec
  const picked: number[] = []
  for (let i = 0; i < n; i++) {
    const v = lowFlux[i]
    if (v <= THRESHOLD_OFFSET) continue
    if (i > 0 && v < lowFlux[i - 1]) continue
    if (i + 1 < n && v <= lowFlux[i + 1]) continue
    const windowValues: number[] = []
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      windowValues.push(lowFlux[j])
    }
    if (v <= median(windowValues) * MEDIAN_FACTOR + THRESHOLD_OFFSET) continue
    const last = picked.length - 1
    if (last >= 0 && i - picked[last] < minSpacing) {
      if (v > lowFlux[picked[last]]) picked[last] = i
    } else picked.push(i)
  }
  return picked.map((f) => f * hopSec)
}
