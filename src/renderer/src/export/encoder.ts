import {
  AudioBufferSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  canEncodeAudio,
  canEncodeVideo,
  type StreamTargetChunk
} from 'mediabunny'
import { EXPORT_CHANNELS, EXPORT_SAMPLE_RATE } from './audioRange'

/** Message of `finish`'s rejection when a cancel arrived while it was finishing. */
export const EXPORT_CANCELLED = 'Export annulé'

export const ENCODE_UNSUPPORTED =
  'Cette machine ne sait pas encoder une vidéo de cette taille. Essaie une résolution plus petite.'

/** Size of the writes sent to main (the output is buffered into chunks this large). */
const WRITE_CHUNK_BYTES = 4 * 1024 * 1024
/** Audio is added in blocks this long, kept this far ahead of the video, so the tracks interleave. */
const AUDIO_BLOCK_SEC = 1

const quality = (): Quality => new Quality('high')

/** null when H.264 at this size and frame rate, and AAC 48 kHz stereo, can be encoded; else the message. */
export async function checkEncodable(
  width: number,
  height: number,
  fps: number
): Promise<string | null> {
  try {
    const [video, audio] = await Promise.all([
      canEncodeVideo('avc', { width, height, frameRate: fps, quality: quality() }),
      canEncodeAudio('aac', {
        numberOfChannels: EXPORT_CHANNELS,
        sampleRate: EXPORT_SAMPLE_RATE,
        quality: quality()
      })
    ])
    return video && audio ? null : ENCODE_UNSUPPORTED
  } catch {
    return ENCODE_UNSUPPORTED
  }
}

/** Sound read block after block, in order. In audio frames, at `EXPORT_SAMPLE_RATE`. */
export interface AudioFeed {
  /** How many there are; may grow until the last one is read. */
  frames(): number
  read(from: number, count: number): AudioBuffer
}

export interface VideoEncoderOptions {
  /** Canvas holding frame `i` when `addFrame(i)` is called. */
  canvas: HTMLCanvasElement | OffscreenCanvas
  width: number
  height: number
  fps: number
  /** Audio of the exported range, starting at video time 0; null for a silent video. */
  audio: AudioBuffer | AudioFeed | null
  /** Handle of the file opened by main (`exportChooseFile`). */
  sinkId: number
}

export interface ExportEncoder {
  /** Encodes the canvas as it is now, as frame `i` (time `i / fps`). */
  addFrame(i: number): Promise<void>
  /**
   * Writes the end of the file and closes it, then resolves the base name main saved it under
   * (another one than chosen when that file stayed locked). Rejects with `EXPORT_CANCELLED`
   * (file deleted) when `cancel` is called while it runs.
   */
  finish(): Promise<string>
  /**
   * Stops and deletes the file. During `finish` it waits for the end of the encoding and the
   * file is deleted instead of kept, unless main was already closing it (the video is then
   * complete and kept). A no-op once finished or cancelled.
   */
  cancel(): Promise<void>
}

/** Copy of `frames` frames of `buffer` from frame `from`. */
function audioSlice(buffer: AudioBuffer, from: number, frames: number): AudioBuffer {
  const out = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length: frames,
    sampleRate: buffer.sampleRate
  })
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    out.copyToChannel(buffer.getChannelData(c).subarray(from, from + frames), c)
  }
  return out
}

const feedOf = (sound: AudioBuffer | AudioFeed): AudioFeed =>
  'read' in sound
    ? sound
    : { frames: () => sound.length, read: (from, count) => audioSlice(sound, from, count) }

/**
 * MP4 encoder (H.264 + AAC) written to main as it goes. The MP4 is not fragmented: its index
 * (`moov`) goes at the end, and the `mdat` header is patched at its position when finishing.
 * Any failure deletes the file before rejecting.
 */
export function createVideoEncoder(o: VideoEncoderOptions): ExportEncoder {
  const api = window.api
  const writable = new WritableStream<StreamTargetChunk>({
    write: (chunk) => api.exportWrite(o.sinkId, chunk.position, chunk.data)
  })
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(writable, { chunked: true, chunkSize: WRITE_CHUNK_BYTES })
  })
  const video = new CanvasSource(o.canvas, { codec: 'avc', quality: quality() })
  output.addVideoTrack(video, { frameRate: o.fps })
  const sound = o.audio ? feedOf(o.audio) : null
  const audio = sound ? new AudioBufferSource({ codec: 'aac', quality: quality() }) : null
  if (audio) output.addAudioTrack(audio)

  let state: 'running' | 'finishing' | 'finished' | 'cancelled' = 'running'
  /** The `finish` in progress, which a `cancel` waits for. */
  let finishing: Promise<string> | null = null
  /** A cancel arrived during `finish`: the file is deleted instead of closed. */
  let cancelRequested = false
  /** Audio frames already given to the encoder. */
  let audioFed = 0
  const started = output.start()
  // Awaited by every step; a cancel before the first step must not leave it unhandled.
  started.catch(() => undefined)

  /** Adds the audio up to `untilSec` (clamped to what there is), in blocks. */
  async function feedAudio(untilSec: number): Promise<void> {
    if (!audio || !sound) return
    const until = Math.min(sound.frames(), Math.ceil(untilSec * EXPORT_SAMPLE_RATE))
    const block = AUDIO_BLOCK_SEC * EXPORT_SAMPLE_RATE
    while (audioFed < until) {
      const frames = Math.min(block, until - audioFed)
      await audio.add(sound.read(audioFed, frames))
      audioFed += frames
    }
  }

  /** Stops the output and deletes the file, once. */
  async function abort(): Promise<void> {
    if (state === 'finished' || state === 'cancelled') return
    state = 'cancelled'
    try {
      await output.cancel()
    } catch {
      // Already failed or finalized: the file is deleted below all the same.
    }
    await api.exportAbort(o.sinkId)
  }

  /** Runs a step; on failure the file is deleted, then the error is passed on. */
  async function step<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run()
    } catch (e) {
      await abort()
      throw e
    }
  }

  const notRunning = (): Error => new Error('Export terminé ou annulé')

  return {
    addFrame: (i) => {
      if (state !== 'running') return Promise.reject(notRunning())
      return step(async () => {
        await started
        const t = i / o.fps
        await feedAudio(t + AUDIO_BLOCK_SEC)
        await video.add(t, 1 / o.fps)
      })
    },

    finish: () => {
      if (state !== 'running') return Promise.reject(notRunning())
      state = 'finishing'
      finishing = step(async () => {
        await started
        await feedAudio(Infinity)
        video.close()
        audio?.close()
        await output.finalize()
        if (cancelRequested) throw new Error(EXPORT_CANCELLED)
        const fileName = await api.exportClose(o.sinkId)
        state = 'finished'
        return fileName
      })
      return finishing
    },

    cancel: async () => {
      if (state === 'finishing') {
        cancelRequested = true
        await finishing?.catch(() => undefined)
        return
      }
      await abort()
    }
  }
}
