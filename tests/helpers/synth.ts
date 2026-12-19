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
