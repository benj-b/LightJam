import type { MonoAudio } from '@core/analysis/wav'
import type { SectionKind } from '@core/model/types'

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

export type FormTexture = 'a' | 'b' | 'c' | 'd' | 'quiet' | 'silence'

/** Rate of the songForm signals: the analysis rate, so no resampling is needed. */
const FORM_RATE = 22050
/** Bars of one texture loop: a song part repeats it, cut to the part's length. */
const FORM_LOOP_BARS = 2

const midiHz = (m: number): number => 440 * 2 ** ((m - 69) / 12)

interface TextureVoice {
  /** One chord (MIDI notes) per bar of the loop. */
  chords: number[][]
  /** Harmonic amplitudes (index 0 = fundamental). */
  harmonics: number[]
  /** Peak level of the chord. */
  level: number
  /** Note onsets per bar: 1 = one sustained chord per bar, 8 = repeated eighth-note chords. */
  strikes: number
  /** Arpeggiate the chord, one note per strike, instead of striking it whole. */
  arpeggio: boolean
  /** Drum pattern: kicks, snares and hats as beat offsets within a 4-beat bar. */
  drums: { kick: number[]; snare: number[]; hat: number[]; gain: number } | null
}

const TEXTURES: Record<Exclude<FormTexture, 'silence'>, TextureVoice> = {
  // A minor / F major, soft round tone, sustained; rock beat.
  a: {
    chords: [
      [57, 60, 64],
      [53, 57, 60]
    ],
    harmonics: [1, 0.4, 0.15],
    level: 0.12,
    strikes: 2,
    arpeggio: false,
    drums: { kick: [0, 2], snare: [1, 3], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], gain: 0.7 }
  },
  // D / E major, hollow square-like tone, eighth-note arpeggio; four-on-the-floor.
  b: {
    chords: [
      [62, 66, 69, 74],
      [64, 68, 71, 76]
    ],
    harmonics: [1, 0, 0.33, 0, 0.2, 0, 0.14],
    level: 0.12,
    strikes: 8,
    arpeggio: true,
    drums: { kick: [0, 1, 2, 3], snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5], gain: 0.75 }
  },
  // C / G major, bright saw-like tone, loud repeated chords; driving beat.
  c: {
    chords: [
      [48, 60, 64, 67, 72],
      [43, 55, 59, 62, 67]
    ],
    harmonics: [1, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12],
    level: 0.16,
    strikes: 4,
    arpeggio: false,
    drums: { kick: [0, 1.5, 2], snare: [1, 3], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], gain: 1 }
  },
  // Low E power chord, dense harmonics, one hit per bar; heavy beat.
  d: {
    chords: [
      [40, 47, 52],
      [40, 47, 52]
    ],
    harmonics: [1, 0.8, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15, 0.1],
    level: 0.18,
    strikes: 1,
    arpeggio: false,
    drums: { kick: [0, 0.5, 2, 2.5], snare: [1, 3], hat: [0, 1, 2, 3], gain: 1 }
  },
  // Soft A minor sine pad with a faint downbeat pulse.
  quiet: {
    chords: [
      [57, 64],
      [57, 64]
    ],
    harmonics: [1],
    level: 0.02,
    strikes: 1,
    arpeggio: false,
    drums: { kick: [0], snare: [], hat: [0, 1, 2, 3], gain: 0.04 }
  }
}

/** Half-time drums: kick on 1, snare on 3, hi-hat only with them (hits every other beat). */
const HALF_TIME_DRUMS = { kick: [0], snare: [2], hat: [0, 2] }

function addTone(
  out: Float32Array,
  start: number,
  len: number,
  hz: number,
  harmonics: number[],
  level: number
): void {
  const attack = Math.round(0.01 * FORM_RATE)
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / FORM_RATE
    const env = Math.min(1, i / attack) * Math.exp((-1.5 * i) / len) * (1 - i / len)
    let v = 0
    for (let h = 0; h < harmonics.length; h++) {
      if (harmonics[h] && hz * (h + 1) < FORM_RATE / 2)
        v += harmonics[h] * Math.sin(2 * Math.PI * hz * (h + 1) * t)
    }
    out[start + i] += level * env * v
  }
}

/** One loop (FORM_LOOP_BARS bars of 4 beats) of a texture, identical each time it is rendered. */
function textureLoop(
  texture: Exclude<FormTexture, 'silence'>,
  halfTime: boolean,
  bpm: number
): Float32Array {
  const voice = TEXTURES[texture]
  const beatLen = (60 / bpm) * FORM_RATE
  const barLen = 4 * beatLen
  const out = new Float32Array(Math.round(FORM_LOOP_BARS * barLen))
  const seed = texture.charCodeAt(0) * 7919 + (halfTime ? 1 : 0)
  const rnd = noiseSource(seed)
  for (let bar = 0; bar < FORM_LOOP_BARS; bar++) {
    const b0 = bar * barLen
    const chord = voice.chords[bar % voice.chords.length]
    const strikeLen = Math.round(barLen / voice.strikes)
    for (let s = 0; s < voice.strikes; s++) {
      const at = Math.round(b0 + s * (barLen / voice.strikes))
      const notes = voice.arpeggio ? [chord[s % chord.length]] : chord
      for (const n of notes) addTone(out, at, strikeLen, midiHz(n), voice.harmonics, voice.level)
    }
    if (!voice.drums) continue
    const drums = halfTime ? { ...HALF_TIME_DRUMS, gain: voice.drums.gain } : voice.drums
    const at = (beat: number): number => Math.round(b0 + beat * beatLen)
    for (const k of drums.kick) addKick(out, at(k), FORM_RATE, 0.8 * drums.gain)
    for (const k of drums.snare) addSnare(out, at(k), FORM_RATE, SNARE_GAIN * drums.gain, rnd)
    for (const k of drums.hat) addHat(out, at(k), FORM_RATE, PATTERN_HAT_GAIN * drums.gain, rnd)
  }
  return out
}

/**
 * Synthetic song with a known form, in 4/4 at `bpm`, at 22050 Hz. Each texture has its own
 * chords, timbre and rhythm ('quiet' is a faint pad, 'silence' is digital silence), and the same
 * texture is the same audio every time it comes back. `halfTime` plays the part's drums in
 * half-time (kick on 1, snare on 3). The first sample is beat 1 of bar 0.
 */
export function songForm(
  parts: { kind: SectionKind; bars: number; texture: FormTexture; halfTime?: boolean }[],
  bpm: number
): MonoAudio {
  const barLen = ((4 * 60) / bpm) * FORM_RATE
  const totalBars = parts.reduce((n, p) => n + p.bars, 0)
  const out = new Float32Array(Math.round(totalBars * barLen))
  const loops = new Map<string, Float32Array>()
  let bar = 0
  for (const p of parts) {
    if (p.texture !== 'silence') {
      const key = `${p.texture}${p.halfTime ? 'h' : ''}`
      if (!loops.has(key)) loops.set(key, textureLoop(p.texture, p.halfTime ?? false, bpm))
      const loop = loops.get(key)!
      const start = Math.round(bar * barLen)
      const len = Math.min(Math.round(p.bars * barLen), out.length - start)
      for (let i = 0; i < len; i++) out[start + i] += loop[i % loop.length]
    }
    bar += p.bars
  }
  return { samples: out, sampleRate: FORM_RATE }
}
