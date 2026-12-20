const TIGHTNESS = 100
/** Leading/trailing beats whose onset is below this fraction of the beats' RMS onset are dropped. */
const EDGE_TRIM_RATIO = 0.25
/** Frames searched on each side of a beat when reading an envelope at that beat. */
const BEAT_NEIGHBOURHOOD = 2

function peakAround(env: Float32Array, frame: number, radius: number): number {
  let v = 0
  for (let f = Math.max(0, frame - radius); f <= Math.min(env.length - 1, frame + radius); f++) {
    if (env[f] > v) v = env[f]
  }
  return v
}

/**
 * Beat tracking by dynamic programming (Ellis 2007). With P = 60/bpm/hopSec frames:
 * score[t] = onset[t] + max_{τ∈[t−2P, t−P/2]} (score[τ] − 100·log((t−τ)/P)²),
 * backtracked from the best score within the last period. A chain only links to a
 * predecessor whose contribution is positive, so leading silence starts no beats;
 * leading/trailing beats with no onset are trimmed. Returns ascending times in seconds
 * (none for an envelope without any positive value).
 */
export function trackBeats(onset: Float32Array, hopSec: number, bpm: number): number[] {
  const n = onset.length
  if (n === 0 || !(bpm > 0) || !(hopSec > 0)) return []
  if (!onset.some((v) => v > 0)) return [] // silent envelope: no beat at all
  const period = 60 / bpm / hopSec
  const minGap = Math.max(1, Math.round(period / 2))
  const maxGap = Math.max(minGap, Math.round(2 * period))
  const penalty = new Float64Array(maxGap + 1)
  for (let d = minGap; d <= maxGap; d++) penalty[d] = TIGHTNESS * Math.log(d / period) ** 2

  const score = new Float64Array(n)
  const back = new Int32Array(n).fill(-1)
  for (let t = 0; t < n; t++) {
    let best = 0
    let from = -1
    for (let d = minGap; d <= maxGap && t - d >= 0; d++) {
      const v = score[t - d] - penalty[d]
      if (v > best) {
        best = v
        from = t - d
      }
    }
    score[t] = onset[t] + best
    back[t] = from
  }

  let end = Math.max(0, n - Math.round(period))
  for (let t = end + 1; t < n; t++) if (score[t] > score[end]) end = t
  const frames: number[] = []
  for (let t = end; t >= 0; t = back[t]) frames.push(t)
  frames.reverse()

  const strength = frames.map((f) => peakAround(onset, f, 1))
  const rms = Math.sqrt(strength.reduce((s, v) => s + v * v, 0) / Math.max(1, strength.length))
  const floor = EDGE_TRIM_RATIO * rms
  let first = 0
  let last = frames.length - 1
  while (first <= last && strength[first] < floor) first++
  while (last >= first && strength[last] < floor) last--
  return frames.slice(first, last + 1).map((f) => f * hopSec)
}

/**
 * Beat chain tracked at a forced tempo around [startSec, endSec): it starts on the tracked beat
 * closest to `startSec` (the chain is anchored on the range's strongest onsets), which may fall
 * slightly before it, and stops before `endSec`. The analysis uses it to replace the grid's beat
 * at a tempo segment start. Returns ascending times in seconds, [] for an empty or silent range.
 */
export function trackBeatChain(
  onset: Float32Array,
  hopSec: number,
  bpm: number,
  startSec: number,
  endSec: number
): number[] {
  if (!(hopSec > 0) || !(bpm > 0) || !(endSec > startSec)) return []
  const period = 60 / bpm
  // Track a little beyond both ends so that the chain is settled inside the range.
  const margin = 2 * period
  const from = Math.max(0, Math.floor((startSec - margin) / hopSec))
  const to = Math.min(onset.length, Math.ceil((endSec + margin) / hopSec))
  if (to <= from) return []
  const offset = from * hopSec
  const tracked = trackBeats(onset.subarray(from, to), hopSec, bpm).map((t) => t + offset)
  if (tracked.length === 0) return []
  // Slide the tracked chain by whole beats to the one nearest startSec, then walk it to endSec.
  let nearest = 0
  for (let i = 1; i < tracked.length; i++) {
    if (Math.abs(tracked[i] - startSec) < Math.abs(tracked[nearest] - startSec)) nearest = i
  }
  return tracked.slice(nearest).filter((t) => t < endSec)
}

/**
 * Beat tracking over [startSec, endSec) at a forced tempo: every returned beat is >= `startSec`
 * and < `endSec` (see `trackBeatChain`; a chain beat just before `startSec` is left out).
 * Returns ascending times in seconds, [] for an empty range or a silent one.
 */
export function trackBeatsInRange(
  onset: Float32Array,
  hopSec: number,
  bpm: number,
  startSec: number,
  endSec: number
): number[] {
  return trackBeatChain(onset, hopSec, bpm, startSec, endSec).filter((t) => t >= startSec)
}

/**
 * Index (0..beatsPerBar-1) of the beat phase carrying the most low-frequency flux
 * (30–150 Hz, i.e. kick drum): beats i ≡ phase (mod beatsPerBar) are bar downbeats.
 */
export function findDownbeatPhase(
  beatTimes: number[],
  lowFlux: Float32Array,
  hopSec: number,
  beatsPerBar: number
): number {
  if (beatsPerBar <= 1 || beatTimes.length === 0) return 0
  const sums = new Float64Array(beatsPerBar)
  const counts = new Float64Array(beatsPerBar)
  beatTimes.forEach((t, i) => {
    const phase = i % beatsPerBar
    sums[phase] += peakAround(lowFlux, Math.round(t / hopSec), BEAT_NEIGHBOURHOOD)
    counts[phase]++
  })
  let best = 0
  let bestMean = -Infinity
  for (let k = 0; k < beatsPerBar; k++) {
    const mean = counts[k] ? sums[k] / counts[k] : -Infinity
    if (mean > bestMean) {
      bestMean = mean
      best = k
    }
  }
  return best
}
