import type { AudioFeed } from './encoder'
import { EXPORT_CHANNELS, EXPORT_SAMPLE_RATE } from './audioRange'

/** The sound of a concert, song after song, with silence in between. In audio frames. */
export interface ConcertSound extends AudioFeed {
  /** The sound of a song starts at `at`. */
  put(at: number, buffer: AudioBuffer): void
  /** The concert goes at least to `to`: what is before can be read. */
  extend(to: number): void
  /** Songs kept in memory. */
  held(): number
}

const silence = (length: number): AudioBuffer =>
  new AudioBuffer({ length, numberOfChannels: EXPORT_CHANNELS, sampleRate: EXPORT_SAMPLE_RATE })

/** Read in order, once: a song is let go when the reading has passed it. */
export function createConcertSound(make: (length: number) => AudioBuffer = silence): ConcertSound {
  let songs: { at: number; buffer: AudioBuffer }[] = []
  let end = 0
  return {
    put: (at, buffer) => void songs.push({ at, buffer }),
    extend: (to) => {
      end = Math.max(end, to)
    },
    frames: () => end,
    held: () => songs.length,
    read(from, count) {
      const out = make(count)
      for (const { at, buffer } of songs) {
        const start = Math.max(from, at)
        const stop = Math.min(from + count, at + buffer.length)
        for (let c = 0; c < out.numberOfChannels; c++) {
          const to = out.getChannelData(c)
          const own = buffer.getChannelData(c)
          for (let i = start; i < stop; i++) to[i - from] += own[i - at]
        }
      }
      songs = songs.filter((s) => s.at + s.buffer.length > from + count)
      return out
    }
  }
}
