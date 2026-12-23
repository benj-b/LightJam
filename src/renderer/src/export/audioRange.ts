import type { AudioTrim } from '@core/analysis/trim'

/** Sample rate of the exported audio track. */
export const EXPORT_SAMPLE_RATE = 48000
/** Channel count of the exported audio track. */
export const EXPORT_CHANNELS = 2

/**
 * Where `[startSec, endSec)` of a song is in its audio file. A video may go a little past the end
 * of the song, up to a whole frame: what was cut there stays out.
 */
export function fileRange(
  trim: AudioTrim | undefined,
  startSec: number,
  endSec: number
): [number, number] {
  if (!trim) return [startSec, endSec]
  return [trim.start + startSec, Math.min(trim.end, trim.start + endSec)]
}

/**
 * Copy of `[startSec, endSec)` of `buffer`, with the same sample rate and channels. Times are
 * rounded to the nearest sample; the end is clamped to the buffer.
 */
export function audioRange(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  ctx: BaseAudioContext
): AudioBuffer {
  const rate = buffer.sampleRate
  const start = Math.max(0, Math.round(startSec * rate))
  const end = Math.min(buffer.length, Math.round(endSec * rate))
  if (!(end > start)) throw new Error('Plage audio vide')
  const out = ctx.createBuffer(buffer.numberOfChannels, end - start, rate)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    out.getChannelData(c).set(buffer.getChannelData(c).subarray(start, end))
  }
  return out
}

type MakeContext = (channels: number, length: number, sampleRate: number) => OfflineAudioContext

const offlineContext: MakeContext = (channels, length, sampleRate) =>
  new OfflineAudioContext(channels, length, sampleRate)

/**
 * Decodes the song at 48 kHz stereo (decodeAudioData resamples to the context rate). A buffer
 * with another channel count goes through a stereo offline render, which applies the standard
 * Web Audio up-mix or down-mix. Decodes a copy: decodeAudioData detaches the buffer it gets.
 */
export async function decodeSongAudio(
  bytes: Uint8Array,
  makeContext: MakeContext = offlineContext
): Promise<AudioBuffer> {
  const decoded = await makeContext(EXPORT_CHANNELS, 1, EXPORT_SAMPLE_RATE).decodeAudioData(
    bytes.slice().buffer
  )
  if (decoded.numberOfChannels === EXPORT_CHANNELS) return decoded
  const ctx = makeContext(EXPORT_CHANNELS, decoded.length, EXPORT_SAMPLE_RATE)
  const source = ctx.createBufferSource()
  source.buffer = decoded
  source.connect(ctx.destination)
  source.start(0)
  return ctx.startRendering()
}
