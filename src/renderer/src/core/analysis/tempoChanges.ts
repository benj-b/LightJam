import { trackBeatChain } from './beats'
import { makeAutocorrelation, parabolicPeak, valueNear } from './tempo'

/**
 * A change point of the tempo: from `startBeat` (a bar line of the input grid) on, a `tempo`
 * entry gives the real tempo as a ratio of the grid's tempo (1 = back to the grid's tempo), a
 * `feel` entry the felt tempo (0.5 = half-time, 1 = back to normal). Each entry holds until the
 * next one of the same kind.
 */
export interface TempoSegment {
  startBeat: number
  kind: 'tempo' | 'feel'
  ratio: number
}

/** Each bar is measured over the bars [bar − 4, bar + 5) (about 8 bars, centred on it), clamped to the song. */
const HALF_WINDOW_BARS = 4
/** A segment bound found on the 8-bar windows is refined within ± this many bars. */
const REFINE_BARS = 4
/** A tempo change or a half-time passage lasts at least this many bars. */
const MIN_SEGMENT_BARS = 4
/** A local tempo further than this from the grid's tempo is a tempo change. */
const TEMPO_DEVIATION = 0.08
/** The local tempo is searched within grid tempo ÷ 1.5 … × 1.5, which leaves out ×½ and ×2. */
const TEMPO_SEARCH_FACTOR = 1.5
/** Minimum autocorrelation of the local tempo's period. */
const TEMPO_MIN_PEAK = 0.2
/**
 * The local tempo's periodicity must be this many times stronger than that of the grid's
 * period, its double and its half: a passage that merely accents a subdivision (triplets over a
 * half-time feel…) keeps the grid's tempo.
 */
const TEMPO_DOMINANCE = 1.5
/** Consecutive bars whose local tempos differ by more than this belong to different segments. */
const TEMPO_RUN_TOLERANCE = 0.06
/** A local tempo whose double is in range and has at least this share of its periodicity is that double (the faster pulse is the one played). */
const TEMPO_FASTER_OCTAVE = 0.5
/**
 * A dotted or triplet riff over a steady beat has a tempo of its own, at one of these ratios of the
 * song's (within RIFF_TOLERANCE). It is a real tempo change only when the song's beat has stopped:
 * the hits on its beats, away from those of the riff, fall below BEAT_GONE times the mean of the
 * passage. Measured: 0 to 0.2 for real changes, 1.0 to 1.2 under the riffs of three songs.
 */
const RIFF_RATIOS = [2 / 3, 3 / 4, 4 / 3, 3 / 2]
const RIFF_TOLERANCE = 0.02
const BEAT_GONE = 0.5
/** Beats of the song and of the riff closer than this are the same hit. */
const SAME_HIT_SEC = 0.06
/** Pulse levels of the hits, in beats: every beat, every other beat, every 4 beats. */
const PULSE_LEVELS = [1, 2, 4]
/** The pulse level of a window: the fastest whose periodicity reaches this share of the strongest level's. */
const LEVEL_SHARE = 0.5
/** Minimum autocorrelation at the slower level (and of the strongest level) for a window to count. */
const FEEL_MIN_PEAK = 0.15
/**
 * Half-time: the periodicity at the song's usual pulse level, relative to that at twice its
 * period, falls to at most this fraction of its median over the song — the hits come half as
 * often as usual.
 */
const FEEL_DROP = 0.75
/** A half-time passage hits at least this hard: median bar strength, relative to the song's median. */
const FEEL_MIN_STRENGTH = 0.8

type Autocorrelation = (lag: number) => number

interface BarWindow {
  r: Autocorrelation | null
  /** Beat period of the grid in this window, in frames. */
  gridLag: number
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Tempo of the whole grid (BPM): least-squares slope of beat time against beat index. */
function gridBpm(beatTimes: number[]): number {
  const n = beatTimes.length
  const meanI = (n - 1) / 2
  const meanT = beatTimes.reduce((s, t) => s + t, 0) / n
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (i - meanI) * (beatTimes[i] - meanT)
    den += (i - meanI) * (i - meanI)
  }
  return 60 / (num / den)
}

function barWindows(
  onset: Float32Array,
  hopSec: number,
  beatTimes: number[],
  bpb: number,
  bars: number
): BarWindow[] {
  const last = beatTimes.length - 1
  const out: BarWindow[] = []
  for (let bar = 0; bar < bars; bar++) {
    const from = Math.max(0, bar - HALF_WINDOW_BARS) * bpb
    const to = Math.min(last, (bar + 1 + HALF_WINDOW_BARS) * bpb)
    const f0 = Math.max(0, Math.floor(beatTimes[from] / hopSec))
    const f1 = Math.min(onset.length, Math.ceil(beatTimes[to] / hopSec))
    const gridLag = (beatTimes[to] - beatTimes[from]) / (to - from) / hopSec
    // The longest lag compared (the slowest pulse level) must fit twice in the window.
    const longest = PULSE_LEVELS[PULSE_LEVELS.length - 1] * gridLag
    const r = f1 - f0 > 2 * longest ? makeAutocorrelation(onset.subarray(f0, f1)) : null
    out.push({ r, gridLag })
  }
  return out
}

/** Local tempo (beat period in frames) of a window when it clearly departs from the grid's, else null. */
function localTempoLag({ r, gridLag }: BarWindow): number | null {
  if (!r) return null
  const lo = Math.max(2, Math.ceil(gridLag / TEMPO_SEARCH_FACTOR))
  const hi = Math.floor(gridLag * TEMPO_SEARCH_FACTOR)
  let best = -1
  for (let lag = lo; lag <= hi; lag++) {
    if (r(lag) >= r(lag - 1) && r(lag) >= r(lag + 1) && (best < 0 || r(lag) > r(best))) best = lag
  }
  if (best < 0 || r(best) < TEMPO_MIN_PEAK) return null
  const halfLag = Math.round(best / 2)
  if (halfLag >= lo && valueNear(r, best / 2) >= TEMPO_FASTER_OCTAVE * r(best)) {
    best = halfLag
    for (const d of [-1, 1]) if (r(halfLag + d) > r(best)) best = halfLag + d
  }
  const lag = parabolicPeak(r, best)
  if (Math.abs(gridLag / lag - 1) <= TEMPO_DEVIATION) return null
  const grid = Math.max(
    0,
    valueNear(r, gridLag),
    valueNear(r, 2 * gridLag),
    valueNear(r, gridLag / 2)
  )
  return r(best) >= TEMPO_DOMINANCE * grid ? lag : null
}

/** True for a riff at a simple ratio of the song's tempo while the song's own beat is still played. */
function isRiffOverBeat(
  onset: Float32Array,
  hopSec: number,
  beatTimes: number[],
  startBeat: number,
  endBeat: number,
  ratio: number,
  baseBpm: number
): boolean {
  if (!RIFF_RATIOS.some((r) => Math.abs(ratio / r - 1) <= RIFF_TOLERANCE)) return false
  const from = beatTimes[startBeat]
  const to = beatTimes[endBeat]
  const riff = trackBeatChain(onset, hopSec, ratio * baseBpm, from, to)
  const own = beatTimes
    .slice(startBeat, endBeat)
    .filter((t) => riff.every((q) => Math.abs(q - t) > SAME_HIT_SEC))
  if (own.length === 0) return false
  const hit = (frame: number): number => {
    let v = 0
    for (let f = Math.max(0, frame - 2); f <= Math.min(onset.length - 1, frame + 2); f++)
      if (onset[f] > v) v = onset[f]
    return v
  }
  const mean = (values: number[]): number => values.reduce((s, v) => s + v, 0) / values.length
  const f0 = Math.max(0, Math.round(from / hopSec))
  const all = Array.from({ length: Math.max(1, Math.round(to / hopSec) - f0) }, (_, i) =>
    hit(f0 + i)
  )
  return mean(own.map((t) => hit(Math.round(t / hopSec)))) >= BEAT_GONE * mean(all)
}

interface Run {
  start: number
  end: number
}

/** Maximal runs [start, end) of at least MIN_SEGMENT_BARS consecutive labelled bars accepted by `same(previous, current)`. */
function runs<T>(labels: (T | null)[], same: (a: T, b: T) => boolean): Run[] {
  const out: Run[] = []
  let start = -1
  for (let i = 0; i <= labels.length; i++) {
    const cur = i < labels.length ? labels[i] : null
    const continues = start >= 0 && cur !== null && same(labels[i - 1] as T, cur)
    if (continues) continue
    if (start >= 0 && i - start >= MIN_SEGMENT_BARS) out.push({ start, end: i })
    start = cur !== null ? i : -1
  }
  return out
}

/** How hard each bar hits, whatever the number of hits: its strongest onset plus its strongest low-band (kick) onset. */
function barStrengths(
  onset: Float32Array,
  low: Float32Array,
  hopSec: number,
  beatTimes: number[],
  bpb: number,
  bars: number
): number[] {
  const peak = (env: Float32Array, f0: number, f1: number): number => {
    let v = 0
    for (let f = Math.max(0, f0); f < Math.min(env.length, f1); f++) if (env[f] > v) v = env[f]
    return v
  }
  const out: number[] = []
  for (let bar = 0; bar < bars; bar++) {
    const f0 = Math.floor(beatTimes[bar * bpb] / hopSec)
    const f1 = Math.ceil(beatTimes[(bar + 1) * bpb] / hopSec)
    out.push(peak(onset, f0, f1) + peak(low, f0, f1))
  }
  return out
}

/** Index in PULSE_LEVELS of the fastest level whose periodicity is close to the strongest's. */
function pulseLevel(periodicity: number[]): number {
  const max = Math.max(...periodicity)
  return periodicity.findIndex((v) => v >= LEVEL_SHARE * max)
}

/** Autocorrelation of each bar alone, widened by half a bar on each side (to place segment bounds). */
function shortWindows(
  env: Float32Array,
  hopSec: number,
  beatTimes: number[],
  bpb: number,
  bars: number
): (Autocorrelation | null)[] {
  const out: (Autocorrelation | null)[] = []
  for (let bar = 0; bar < bars; bar++) {
    const a = beatTimes[bar * bpb]
    const b = beatTimes[(bar + 1) * bpb]
    const f0 = Math.max(0, Math.floor((a - (b - a) / 2) / hopSec))
    const f1 = Math.min(env.length, Math.ceil((b + (b - a) / 2) / hopSec))
    out.push(f1 > f0 ? makeAutocorrelation(env.subarray(f0, f1)) : null)
  }
  return out
}

/** Long (≈ 8-bar) and short (1-bar) windows of an envelope, bar by bar. */
function envelopeWindows(
  env: Float32Array,
  hopSec: number,
  beatTimes: number[],
  bpb: number,
  bars: number
): {
  long: BarWindow[]
  /** Autocorrelation of the short window of `bar` near `lag` (0 when silent). */
  at(bar: number, lag: number): number
} {
  const short = shortWindows(env, hopSec, beatTimes, bpb, bars)
  return {
    long: barWindows(env, hopSec, beatTimes, bpb, bars),
    at: (bar, lag) => {
      const r = short[bar]
      return r ? valueNear(r, lag) : 0
    }
  }
}

/**
 * Change point of a run [start, end) found on the long windows, within ± REFINE_BARS bars of its
 * bounds: the start is moved to where the bars before it say "outside" (evidence < 0) and the
 * bars after it "inside" (evidence > 0) the most, and the end likewise. The run keeps at least
 * MIN_SEGMENT_BARS bars and stays within [min, max).
 */
function refineRun(evidence: number[], run: Run, min: number, max: number): Run {
  // start: argmin of the evidence summed over the bars before it.
  let start = run.start
  if (run.start > min) {
    const lo = Math.max(min, run.start - REFINE_BARS)
    const hi = Math.min(run.end - MIN_SEGMENT_BARS, run.start + REFINE_BARS)
    let sum = 0
    let best = Infinity
    for (let c = lo; c <= hi; c++) {
      if (c > lo) sum += evidence[c - 1]
      if (sum < best) {
        best = sum
        start = c
      }
    }
  }
  // end: argmax of the evidence summed from the start up to it.
  let end = run.end
  if (run.end < max) {
    const lo = Math.max(start + MIN_SEGMENT_BARS, run.end - REFINE_BARS)
    const hi = Math.min(max, run.end + REFINE_BARS)
    let sum = 0
    for (let b = start; b < lo; b++) sum += evidence[b]
    let best = -Infinity
    for (let c = lo; c <= hi; c++) {
      if (c > lo) sum += evidence[c - 1]
      if (sum > best) {
        best = sum
        end = c
      }
    }
  }
  return { start, end }
}

/** Refines consecutive runs in order (evidence of run `i` at `bar`), each one kept after the previous one. */
function refineRuns(
  found: Run[],
  evidence: (i: number, bar: number) => number,
  bars: number
): Run[] {
  const out: Run[] = []
  found.forEach((run, i) => {
    const min = out.length ? out[out.length - 1].end : 0
    const max = i + 1 < found.length ? found[i + 1].start : bars
    const e = Array.from({ length: bars }, (_, bar) => evidence(i, bar))
    out.push(refineRun(e, run, min, max))
  })
  return out
}

/**
 * Tempo changes and half-time passages, from the autocorrelation of the onset envelope measured
 * bar by bar over windows of about 8 bars (steps of 1 bar) of the input grid (`beatTimes` starts
 * on a bar line; bars of `beatsPerBar` beats).
 * - Tempo change: the local tempo (autocorrelation peak within grid tempo ÷ 1.5 … × 1.5) is more
 *   than 8 % away from the grid's tempo and clearly stronger than the grid's period at all its
 *   octaves, for at least 4 bars, and is not a syncopated riff over it (isRiffOverBeat). Entry ratio = local tempo / grid tempo; ratio 1 at its end.
 * - Half-time: density of hits. The song's usual pulse level is the fastest of 1, 2 or 4 beats
 *   (of the local tempo) that carries the hits; a passage where that level weakens against the
 *   next slower one (the hits come every other time) well below the song's median, for at least
 *   4 bars, hitting about as hard as the rest of the song (onset and low-band peaks), is
 *   half-time. Entry ratio 0.5; ratio 1 at its end.
 * Segment bounds are bar lines of the input grid, then placed bar by bar on 1-bar windows; no
 * closing entry for a segment that runs to the end. Entries are sorted by `startBeat`. Silence or
 * a steady pulse gives none.
 */
export function detectTempoSegments(
  onset: Float32Array,
  low: Float32Array,
  hopSec: number,
  beatTimes: number[],
  beatsPerBar: number
): TempoSegment[] {
  const bpb = Math.max(1, Math.round(beatsPerBar))
  const bars = Math.floor((beatTimes.length - 1) / bpb)
  if (!(hopSec > 0) || bars < MIN_SEGMENT_BARS || onset.length === 0) return []
  const win = envelopeWindows(onset, hopSec, beatTimes, bpb, bars)
  const baseBpm = gridBpm(beatTimes)
  const out: TempoSegment[] = []

  // Tempo changes.
  const tempoLags = win.long.map(localTempoLag)
  const lagOf = (run: Run): number => median(tempoLags.slice(run.start, run.end) as number[])
  const found = runs(tempoLags, (a, b) => Math.abs(a / b - 1) <= TEMPO_RUN_TOLERANCE).filter(
    (run) =>
      !isRiffOverBeat(
        onset,
        hopSec,
        beatTimes,
        run.start * bpb,
        run.end * bpb,
        60 / (lagOf(run) * hopSec) / baseBpm,
        baseBpm
      )
  )
  const lags = found.map(lagOf)
  const tempoRuns = refineRuns(
    found,
    (i, bar) => win.at(bar, lags[i]) - win.at(bar, win.long[bar].gridLag),
    bars
  )
  /** Beat period (frames) in effect in each bar: the grid's, or that of its tempo segment. */
  const beatLag = win.long.map((w) => w.gridLag)
  tempoRuns.forEach((run, i) => {
    for (let bar = run.start; bar < run.end; bar++) beatLag[bar] = lags[i]
    out.push({
      startBeat: run.start * bpb,
      kind: 'tempo',
      ratio: 60 / (lags[i] * hopSec) / baseBpm
    })
    const followed = i + 1 < tempoRuns.length && tempoRuns[i + 1].start === run.end
    if (run.end < bars && !followed) out.push({ startBeat: run.end * bpb, kind: 'tempo', ratio: 1 })
  })

  // Half-time passages: the hits come half as often as the song's usual pulse level.
  const periodicity = win.long.map(({ r }, bar) =>
    r ? PULSE_LEVELS.map((k) => Math.max(0, valueNear(r, k * beatLag[bar]))) : null
  )
  const pulsed = periodicity.filter(
    (v): v is number[] => v !== null && Math.max(...v) >= FEEL_MIN_PEAK
  )
  // Lower median of the windows' levels: the song's usual pulse level.
  const level =
    [...pulsed.map(pulseLevel)].sort((x, y) => x - y)[(pulsed.length - 1) >> 1] ?? Infinity
  if (level < PULSE_LEVELS.length - 1) {
    const ratios = periodicity.map((v) =>
      v && v[level + 1] >= FEEL_MIN_PEAK ? v[level] / v[level + 1] : null
    )
    const limit = FEEL_DROP * median(ratios.filter((q): q is number => q !== null))
    const half = ratios.map((q) => (q !== null && q <= limit ? true : null))
    const strengths = barStrengths(onset, low, hopSec, beatTimes, bpb, bars)
    const songStrength = median(strengths)
    const strong = runs(half, () => true).filter(
      (run) => median(strengths.slice(run.start, run.end)) >= FEEL_MIN_STRENGTH * songStrength
    )
    const usual = PULSE_LEVELS[level]
    const feelRuns = refineRuns(
      strong,
      (_, bar) => limit * win.at(bar, 2 * usual * beatLag[bar]) - win.at(bar, usual * beatLag[bar]),
      bars
    )
    for (const run of feelRuns) {
      out.push({ startBeat: run.start * bpb, kind: 'feel', ratio: 0.5 })
      if (run.end < bars) out.push({ startBeat: run.end * bpb, kind: 'feel', ratio: 1 })
    }
  }
  return out.sort((a, b) => a.startBeat - b.startBeat)
}
