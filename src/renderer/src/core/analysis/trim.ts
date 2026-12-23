import type { MonoAudio } from './wav'

/** What is kept of a song's audio file, in seconds of that file. The rest is never heard nor analysed. */
export interface AudioTrim {
  start: number
  end: number
}

const WINDOW_SEC = 0.05
/** Below this share of the loudest moment (-50 dB) nothing is heard: hiss, or the end of a fade. */
const QUIET = 10 ** (-50 / 20)
/** Music goes on: a lone click in the blank has fewer sounding windows than this around it. */
const MUSIC_WINDOWS = 3
const MUSIC_SPAN = Math.round(2 / WINDOW_SEC)
/** Air left before the first sound and after the last one. */
const AIR_BEFORE_SEC = 0.2
const AIR_AFTER_SEC = 0.5
/** A shorter cut than this is not worth it. */
const MIN_CUT_SEC = 0.5

/** Loudness of each window of `size` samples. */
function windowLevels(samples: Float32Array, size: number): number[] {
  const levels: number[] = []
  for (let from = 0; from < samples.length; from += size) {
    const to = Math.min(samples.length, from + size)
    let sum = 0
    for (let i = from; i < to; i++) sum += samples[i] * samples[i]
    levels.push(Math.sqrt(sum / (to - from)))
  }
  return levels
}

/** First window where the music starts; -1 without any. */
function firstMusic(sounding: boolean[]): number {
  return sounding.findIndex(
    (on, i) => on && sounding.slice(i, i + MUSIC_SPAN).filter(Boolean).length >= MUSIC_WINDOWS
  )
}

/** `start` to `end` of a file of `durationSec`; null when that is all of it. */
export function trimOf(start: number, end: number, durationSec: number): AudioTrim | null {
  return start > 0 || end < durationSec ? { start, end } : null
}

export function sameTrim(a: AudioTrim | null, b: AudioTrim | null): boolean {
  return a?.start === b?.start && a?.end === b?.end
}

/** The song without the blanks at its start and end; null when it has none. */
export function findBlanks(audio: MonoAudio): AudioTrim | null {
  const { samples, sampleRate } = audio
  const size = Math.max(1, Math.round(WINDOW_SEC * sampleRate))
  const levels = windowLevels(samples, size)
  const loudest = levels.reduce((m, v) => Math.max(m, v), 0)
  const sounding = levels.map((v) => v > loudest * QUIET)
  const first = firstMusic(sounding)
  if (first < 0) return null
  const last = levels.length - firstMusic(sounding.reverse())
  const duration = samples.length / sampleRate
  const start = (first * size) / sampleRate - AIR_BEFORE_SEC
  const end = (last * size) / sampleRate + AIR_AFTER_SEC
  return trimOf(
    start >= MIN_CUT_SEC ? start : 0,
    duration - end >= MIN_CUT_SEC ? end : duration,
    duration
  )
}

/** What is kept of `audio` (all of it without `trim`), as its own copy. */
export function cutMono(audio: MonoAudio, trim?: AudioTrim): MonoAudio {
  const { samples, sampleRate } = audio
  const at = (sec: number): number => Math.round(sec * sampleRate)
  return {
    samples: trim ? samples.slice(at(trim.start), at(trim.end)) : samples.slice(),
    sampleRate
  }
}
