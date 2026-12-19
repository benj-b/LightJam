import type { MonoAudio } from '@core/analysis/wav'

const DEFAULT_RATE = 44100
const KICK_SEC = 0.08
const KICK_HZ = 60
const HAT_SEC = 0.03
// Default hat level relative to the kick: every beat gets an onset comparable to the kick,
// like a real drum loop where hats or snares mark each beat.
const DEFAULT_HAT_GAIN = 0.8
const HAT_ATTACK_SEC = 0.002
// Gain of the beat-3 kick relative to the downbeat kick when accentDownbeat is on.
const OFFBEAT_KICK_GAIN = 0.5

/** Deterministic PRNG (mulberry32) returning values in [-1, 1). */
function noiseSource(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1
  }
}

function addKick(out: Float32Array, start: number, sampleRate: number, gain: number): void {
  const len = Math.round(KICK_SEC * sampleRate)
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / sampleRate
    const env = Math.exp((-5 * t) / KICK_SEC) * (1 - i / len)
    out[start + i] += gain * env * Math.sin(2 * Math.PI * KICK_HZ * t)
  }
}

function addHat(
  out: Float32Array,
  start: number,
  sampleRate: number,
  gain: number,
  rnd: () => number
): void {
  const len = Math.round(HAT_SEC * sampleRate)
  const attack = Math.round(HAT_ATTACK_SEC * sampleRate)
  // Full-band white noise through a [1, -3, 3, -1] / 8 third-order difference: a steep high-pass
  // that keeps the hat out of the kick band, with most of its energy near Nyquist (so the
  // analysis must low-pass before downsampling). The envelope is smooth at both ends to avoid
  // low-frequency splatter.
  const raw = Array.from({ length: len + 3 }, rnd)
  for (let i = 0; i < len && start + i < out.length; i++) {
    const band = (raw[i + 3] - 3 * raw[i + 2] + 3 * raw[i + 1] - raw[i]) / 8
    const rise = i < attack ? 0.5 * (1 - Math.cos((Math.PI * i) / attack)) : 1
    const env = rise * (1 - i / len) ** 4
    out[start + i] += gain * env * band
  }
}

function render(o: {
  bpm: number
  bars: number
  beatsPerBar: number
  sampleRate: number
  accentDownbeat: boolean
  hatGain: number
  amplitudeOfBar: (bar: number) => number
}): MonoAudio {
  const beatSec = 60 / o.bpm
  const beats = o.bars * o.beatsPerBar
  const out = new Float32Array(Math.round(beats * beatSec * o.sampleRate))
  const rnd = noiseSource(12345)
  for (let b = 0; b < beats; b++) {
    const start = Math.round(b * beatSec * o.sampleRate)
    const amp = o.amplitudeOfBar(Math.floor(b / o.beatsPerBar))
    const inBar = b % o.beatsPerBar
    if (inBar === 0) addKick(out, start, o.sampleRate, amp)
    else if (o.beatsPerBar === 4 && inBar === 2) {
      addKick(out, start, o.sampleRate, amp * (o.accentDownbeat ? OFFBEAT_KICK_GAIN : 1))
    }
    addHat(out, start, o.sampleRate, amp * o.hatGain, rnd)
  }
  return { samples: out, sampleRate: o.sampleRate }
}

/**
 * Synthetic drum loop: a kick (damped 60 Hz sine, 80 ms) on beat 1 (and 3 in 4/4)
 * and a hi-hat (high-passed noise, 30 ms) on every beat. The first sample is beat 1.
 */
export function clickTrack(o: {
  bpm: number
  bars: number
  beatsPerBar?: number
  sampleRate?: number
  accentDownbeat?: boolean
  amplitude?: number
  /** Hi-hat level relative to the kick (default 0.8). */
  hatGain?: number
}): MonoAudio {
  const amplitude = o.amplitude ?? 0.8
  return render({
    bpm: o.bpm,
    bars: o.bars,
    beatsPerBar: o.beatsPerBar ?? 4,
    sampleRate: o.sampleRate ?? DEFAULT_RATE,
    accentDownbeat: o.accentDownbeat ?? true,
    hatGain: o.hatGain ?? DEFAULT_HAT_GAIN,
    amplitudeOfBar: () => amplitude
  })
}

export function silence(sec: number, sampleRate = DEFAULT_RATE): MonoAudio {
  return { samples: new Float32Array(Math.round(sec * sampleRate)), sampleRate }
}

/** 4/4 click track whose amplitude changes every `barsPerStep` bars, following `levels`. */
export function loudnessSteps(o: {
  bpm: number
  barsPerStep: number
  levels: number[]
}): MonoAudio {
  return render({
    bpm: o.bpm,
    bars: o.barsPerStep * o.levels.length,
    beatsPerBar: 4,
    sampleRate: DEFAULT_RATE,
    accentDownbeat: true,
    hatGain: DEFAULT_HAT_GAIN,
    amplitudeOfBar: (bar) =>
      o.levels[Math.min(o.levels.length - 1, Math.floor(bar / o.barsPerStep))]
  })
}

const SNARE_SEC = 0.12
const SNARE_BODY_HZ = 190
const SNARE_GAIN = 0.7
const PATTERN_HAT_GAIN = 0.35
// Kick on beat 3 of the rock pattern, relative to the downbeat kick (keeps the downbeat findable).
const PATTERN_BEAT3_KICK_GAIN = 0.7

function addSnare(
  out: Float32Array,
  start: number,
  sampleRate: number,
  gain: number,
  rnd: () => number
): void {
  const len = Math.round(SNARE_SEC * sampleRate)
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / sampleRate
    const env = Math.exp((-6 * t) / SNARE_SEC) * (1 - i / len)
    out[start + i] += gain * env * (0.6 * rnd() + 0.4 * Math.sin(2 * Math.PI * SNARE_BODY_HZ * t))
  }
}

/**
 * Rock drum pattern in 4/4: kick on beats 1 and 3, snare on 2 and 4, hi-hat on every eighth.
 * Bars in `halfTimeBars` [from, to) are played half-time: kick on 1, snare on 3, hi-hat on
 * every beat (half as many kick and snare hits). The first sample is beat 1 of bar 0.
 */
export function drumPattern(o: {
  bpm: number
  bars: number
  halfTimeBars?: [number, number]
  sampleRate?: number
}): MonoAudio {
  const sampleRate = o.sampleRate ?? DEFAULT_RATE
  const beatSec = 60 / o.bpm
  const out = new Float32Array(Math.round(o.bars * 4 * beatSec * sampleRate))
  const rnd = noiseSource(54321)
  const at = (beat: number): number => Math.round(beat * beatSec * sampleRate)
  for (let bar = 0; bar < o.bars; bar++) {
    const half = o.halfTimeBars !== undefined && bar >= o.halfTimeBars[0] && bar < o.halfTimeBars[1]
    const b0 = bar * 4
    addKick(out, at(b0), sampleRate, 0.8)
    if (half) {
      addSnare(out, at(b0 + 2), sampleRate, SNARE_GAIN, rnd)
      for (let k = 0; k < 4; k++) addHat(out, at(b0 + k), sampleRate, PATTERN_HAT_GAIN, rnd)
    } else {
      addKick(out, at(b0 + 2), sampleRate, 0.8 * PATTERN_BEAT3_KICK_GAIN)
      addSnare(out, at(b0 + 1), sampleRate, SNARE_GAIN, rnd)
      addSnare(out, at(b0 + 3), sampleRate, SNARE_GAIN, rnd)
      for (let k = 0; k < 8; k++) addHat(out, at(b0 + k / 2), sampleRate, PATTERN_HAT_GAIN, rnd)
    }
  }
  return { samples: out, sampleRate }
}

/** Click track (see clickTrack) at `bpmA` for `barsA` bars, then at `bpmB` for `barsB` bars. */
export function tempoChange(o: {
  bpmA: number
  bpmB: number
  barsA: number
  barsB: number
  beatsPerBar?: number
}): MonoAudio {
  const beatsPerBar = o.beatsPerBar ?? 4
  const a = clickTrack({ bpm: o.bpmA, bars: o.barsA, beatsPerBar })
  const b = clickTrack({ bpm: o.bpmB, bars: o.barsB, beatsPerBar })
  const samples = new Float32Array(a.samples.length + b.samples.length)
  samples.set(a.samples)
  samples.set(b.samples, a.samples.length)
  return { samples, sampleRate: a.sampleRate }
}

/**
 * Click tracks (see clickTrack, downbeats accented) joined end to end, each part `beats` beats
 * long at its own `bpm`. Every part starts on a downbeat, so a part whose beat count is not a
 * multiple of 4 ends on an incomplete bar.
 */
export function tempoSequence(parts: { bpm: number; beats: number }[]): MonoAudio {
  const pieces = parts.map((p) => {
    const click = clickTrack({ bpm: p.bpm, bars: Math.ceil(p.beats / 4) })
    return click.samples.subarray(0, Math.round((p.beats * 60 * click.sampleRate) / p.bpm))
  })
  const samples = new Float32Array(pieces.reduce((n, s) => n + s.length, 0))
  let at = 0
  for (const s of pieces) {
    samples.set(s, at)
    at += s.length
  }
  return { samples, sampleRate: DEFAULT_RATE }
}
