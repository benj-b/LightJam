/** Clock messages per beat, fixed by the MIDI standard. */
export const CLOCKS_PER_BEAT = 24
/** Without a clock message for this long, the signal is lost. */
export const CLOCK_LOST_MS = 500
/** The tempo is measured over the last two beats. */
const WINDOW = 2 * CLOCKS_PER_BEAT
/** A gap this many times the usual one is a missing (or very late) message. */
const HOLE = 1.6

export interface ClockReading {
  /** `mesure`: signal received, not long enough to tell the tempo. `coupe`: it stopped. */
  state: 'absent' | 'mesure' | 'ok' | 'coupe'
  /** Last tempo measured; kept while the signal is lost. */
  bpm: number | null
  /** Slowest and fastest tempos measured. */
  min: number | null
  max: number | null
  /** Typical distance of a message from its regular place, in milliseconds. */
  jitterMs: number | null
  /** Messages missing or very late. */
  holes: number
}

export interface ClockMeter {
  /** A clock message received at `ms`. */
  tick(ms: number): void
  read(nowMs: number): ClockReading
  reset(): void
}

/** Straight line through the times (least squares): regular gap, and mean distance from it. */
function fit(times: readonly number[]): { gap: number; jitter: number } {
  const n = times.length
  const mid = (n - 1) / 2
  // Relative to the first one: the times may be large.
  const mean = times.reduce((s, t) => s + (t - times[0]), 0) / n
  let xy = 0
  let xx = 0
  times.forEach((t, i) => {
    xy += (i - mid) * (t - times[0] - mean)
    xx += (i - mid) ** 2
  })
  const gap = xy / xx
  const sq = times.reduce((s, t, i) => s + (t - times[0] - mean - gap * (i - mid)) ** 2, 0)
  return { gap, jitter: Math.sqrt(sq / n) }
}

/** Measures the tempo of a MIDI clock (24 messages per beat) and how steady it is. */
export function createClockMeter(): ClockMeter {
  let times: number[] = []
  let bpm: number | null = null
  let min: number | null = null
  let max: number | null = null
  let jitterMs: number | null = null
  let holes = 0
  /** A long gap just seen, and the usual gap before it: a hole if the next one is usual again. */
  let suspect: number | null = null

  return {
    tick(ms) {
      const last = times[times.length - 1]
      if (last !== undefined && ms - last > CLOCK_LOST_MS) {
        times = []
        suspect = null
      } else if (last !== undefined && times.length > CLOCKS_PER_BEAT) {
        const gap = ms - last
        if (suspect !== null) {
          const usual = suspect
          suspect = null
          if (gap < HOLE * usual) {
            holes++
            // Missing, not just late: put back what should have come, so that the tempo holds.
            if (gap > usual / 2) {
              const before = times[times.length - 2]
              const parts = Math.round((last - before) / usual)
              const back = Array.from(
                { length: parts - 1 },
                (_, i) => before + ((i + 1) * (last - before)) / parts
              )
              times.splice(times.length - 1, 0, ...back)
            }
          }
        } else {
          const usual = (last - times[0]) / (times.length - 1)
          if (gap > HOLE * usual) suspect = usual
        }
      }
      times.push(ms)
      while (times.length > WINDOW + 1) times.shift()
      // Wait for the next message before believing a long gap.
      if (times.length <= WINDOW || suspect !== null) return
      const { gap, jitter } = fit(times)
      if (gap <= 0) return
      bpm = 60000 / (gap * CLOCKS_PER_BEAT)
      jitterMs = jitter
      min = min === null ? bpm : Math.min(min, bpm)
      max = max === null ? bpm : Math.max(max, bpm)
    },
    read(nowMs) {
      const last = times[times.length - 1]
      const state =
        last === undefined
          ? 'absent'
          : nowMs - last > CLOCK_LOST_MS
            ? 'coupe'
            : times.length <= WINDOW
              ? 'mesure'
              : 'ok'
      return { state, bpm, min, max, jitterMs, holes }
    },
    reset() {
      times = []
      bpm = min = max = jitterMs = null
      holes = 0
      suspect = null
    }
  }
}
