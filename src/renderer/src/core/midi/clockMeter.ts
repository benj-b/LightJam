/** Clock messages per beat, fixed by the MIDI standard. */
export const CLOCKS_PER_BEAT = 24
/** Without a clock message for this long, the signal is lost. */
export const CLOCK_LOST_MS = 500
/** The tempo is measured over the last two beats. */
const WINDOW = 2 * CLOCKS_PER_BEAT
/** A gap this many times the usual one is long: a message lost, or just late. */
const LONG = 1.6
/** Beyond this many usual gaps (and CUT_MS), the clock paused: the measure starts again. */
const CUT = 4
const CUT_MS = 100
/** Messages needed to know the usual gap. */
const KNOWN = 6
/** Long gaps this close together (in messages) are one accident. */
const CLUSTER = 8
/** An accident is isolated when this many messages come without another long gap. */
const CALM = 2 * WINDOW
/** Messages kept: enough to look on both sides of an accident once it is known to be isolated. */
const HISTORY = CALM + CLUSTER + WINDOW + 2
/** The two halves of the window agree within this many BPM when the tempo holds. */
const AGREE = 0.25

export interface ClockReading {
  /** `mesure`: signal received, not long enough to tell the tempo. `coupe`: it stopped. */
  state: 'absent' | 'mesure' | 'ok' | 'coupe'
  /** Tempo of the last two beats; kept while the signal is lost. */
  bpm: number | null
  /** Last tempo that held (not the passage from one to another); null after a cut. */
  steady: number | null
  /** How far an uneven clock may throw `steady` off, in BPM (standard error). */
  noise: number
  /** Slowest and fastest tempos that held. */
  min: number | null
  max: number | null
  /** Typical distance of a message from its regular place, in milliseconds, at a held tempo. */
  jitterMs: number | null
  /** Messages that never came, when the clock is otherwise regular enough to tell. */
  lost: number
  /** Pauses of the clock. */
  cuts: number
}

export interface ClockMeter {
  /** A clock message received at `ms`. */
  tick(ms: number): void
  read(nowMs: number): ClockReading
  reset(): void
}

interface Line {
  /** Regular gap between two messages. */
  gap: number
  /** Time of the first and of the last message on the line. */
  start: number
  end: number
  /** Mean square distance from the line. */
  error: number
}

/** Straight line through the times (least squares). */
function fit(times: readonly number[]): Line {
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
  const error = times.reduce((s, t, i) => s + (t - times[0] - mean - gap * (i - mid)) ** 2, 0) / n
  const center = times[0] + mean
  return { gap, start: center - gap * mid, end: center + gap * mid, error }
}

const toBpm = (gap: number): number => 60000 / (gap * CLOCKS_PER_BEAT)

/**
 * Measures the tempo of a MIDI clock (24 messages per beat) and how steady it is. The times are
 * never corrected: an uneven clock must show as uneven, not as another tempo.
 */
export function createClockMeter(): ClockMeter {
  /** Last messages; `count` is the number received since the start or the last cut. */
  let times: number[] = []
  let count = 0
  let bpm: number | null = null
  let steady: number | null = null
  let noise = 0
  let min: number | null = null
  let max: number | null = null
  let jitterMs: number | null = null
  let lost = 0
  let cuts = 0
  /** Long gaps seen close together: the messages (by number) just before and just after. */
  let accident: { before: number; after: number } | null = null
  /** Long gaps keep coming: that is how this clock is, until this message. */
  let unevenUntil = 0

  const restart = (): void => {
    times = []
    count = 0
    steady = null
    accident = null
    unevenUntil = 0
  }

  /** Messages from number `a` to number `b`, those still known. */
  const between = (a: number, b: number): number[] => {
    const first = count - times.length + 1
    return times.slice(Math.max(0, a - first), Math.max(0, b - first + 1))
  }

  /** Once an accident is isolated: compares the clock before and after to count what is gone. */
  const settleAccident = (a: { before: number; after: number }): void => {
    const before = between(a.before - WINDOW, a.before)
    if (before.length <= CLOCKS_PER_BEAT) return
    const [x, y] = [fit(before), fit(between(a.after, a.after + WINDOW))]
    const gap = (x.gap + y.gap) / 2
    // Another tempo afterwards: nothing to compare.
    if (gap <= 0 || Math.abs(x.gap - y.gap) > 0.03 * gap) return
    lost += Math.max(0, Math.round((y.start - x.end) / gap) - (a.after - a.before))
  }

  const watchGap = (gap: number, usual: number): void => {
    if (gap > LONG * usual) {
      if (accident && count - accident.before > CLUSTER) {
        accident = null
        unevenUntil = count + CALM
      } else if (count <= unevenUntil) unevenUntil = count + CALM
      else accident = { before: accident?.before ?? count - 1, after: count }
    } else if (accident && count - accident.after >= CALM) {
      settleAccident(accident)
      accident = null
    }
  }

  const measure = (): void => {
    const window = times.slice(-(WINDOW + 1))
    const all = fit(window)
    const a = fit(window.slice(0, CLOCKS_PER_BEAT + 1))
    const b = fit(window.slice(CLOCKS_PER_BEAT))
    if (all.gap <= 0 || a.gap <= 0 || b.gap <= 0) return
    bpm = toBpm(all.gap)
    // After an accident, wait for a window without it.
    if (accident) return
    // The quieter half tells the clock's own unevenness: a change just entering or leaving the
    // window only shows in the other one.
    const own = Math.sqrt(Math.min(a.error, b.error))
    const error = (bpm * own * Math.sqrt(12 / window.length ** 3)) / all.gap
    // A half is 2√2 times less exact than the whole; three times their difference's error.
    if (Math.abs(toBpm(a.gap) - toBpm(b.gap)) > Math.max(AGREE, 12 * error)) return
    steady = bpm
    noise = error
    jitterMs = own
    min = min === null ? bpm : Math.min(min, bpm)
    max = max === null ? bpm : Math.max(max, bpm)
  }

  return {
    tick(ms) {
      const last = times[times.length - 1]
      const recent = times.slice(-(WINDOW + 1))
      const usual =
        recent.length > KNOWN ? (last - recent[0]) / (recent.length - 1) : Number.POSITIVE_INFINITY
      const gap = last === undefined ? 0 : ms - last
      if (gap > CLOCK_LOST_MS || gap > Math.max(CUT * usual, CUT_MS)) {
        cuts++
        restart()
      }
      times.push(ms)
      count++
      if (times.length > HISTORY) times.shift()
      if (count === 1) return
      watchGap(gap, usual)
      if (count > WINDOW) measure()
    },
    read(nowMs) {
      const last = times[times.length - 1]
      const state =
        last === undefined
          ? 'absent'
          : nowMs - last > CLOCK_LOST_MS
            ? 'coupe'
            : count <= WINDOW
              ? 'mesure'
              : 'ok'
      return { state, bpm, steady, noise, min, max, jitterMs, lost, cuts }
    },
    reset() {
      restart()
      bpm = min = max = jitterMs = null
      noise = lost = cuts = 0
    }
  }
}
