/** Taps further apart than this start over: the user stopped. */
export const TAP_RESET_MS = 2500
/** Taps before a tempo is given: less would be a guess. */
export const MIN_TAPS = 4

/** The taps so far with the new one; it stands alone after a pause. */
export function addTap(taps: readonly number[], ms: number): number[] {
  const last = taps[taps.length - 1]
  return last === undefined || ms - last > TAP_RESET_MS || ms <= last ? [ms] : [...taps, ms]
}

/** Tempo of the taps: slope of their line, so one tap off counts for little. Null: too few. */
export function tapBpm(taps: readonly number[]): number | null {
  const n = taps.length
  if (n < MIN_TAPS) return null
  const meanI = (n - 1) / 2
  const meanT = taps.reduce((s, t) => s + t, 0) / n
  let num = 0
  let den = 0
  taps.forEach((t, i) => {
    num += (i - meanI) * (t - meanT)
    den += (i - meanI) ** 2
  })
  return 60000 / (num / den)
}
