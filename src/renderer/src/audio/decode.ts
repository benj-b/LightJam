import type { MonoAudio } from '@core/analysis/wav'
import { cutMono, type AudioTrim } from '@core/analysis/trim'

/** Extensions of the audio files LightJam imports (decoded by the browser engine). */
export const AUDIO_EXTENSIONS: readonly string[] = [
  'wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'webm'
]

export const AUDIO_DECODE_ERROR = 'Format audio non pris en charge ou fichier abîmé'

/** True when the file name ends with a supported audio extension (case-insensitive). */
export function isAudioFileName(name: string): boolean {
  const m = /\.([^./\\]+)$/.exec(name)
  return !!m && AUDIO_EXTENSIONS.includes(m[1].toLowerCase())
}

interface DecodingContext {
  decodeAudioData(b: ArrayBuffer): Promise<AudioBuffer>
}

let sharedContext: DecodingContext | null = null

/** Decoding does not need a running context: a tiny offline one is enough (and silent). */
function defaultContext(): DecodingContext {
  sharedContext ??= new OfflineAudioContext(1, 1, 44100)
  return sharedContext
}

/**
 * Decodes any browser-supported audio file to mono (channels averaged). It decodes a copy of
 * the bytes, because decodeAudioData detaches the buffer it is given.
 */
export async function decodeAudioFile(bytes: Uint8Array, ctx?: DecodingContext): Promise<MonoAudio> {
  let buffer: AudioBuffer
  try {
    buffer = await (ctx ?? defaultContext()).decodeAudioData(bytes.slice().buffer)
  } catch {
    throw new Error(AUDIO_DECODE_ERROR)
  }
  const n = buffer.length
  const channels = buffer.numberOfChannels
  const samples = new Float32Array(n)
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) samples[i] += data[i]
  }
  if (channels > 1) for (let i = 0; i < n; i++) samples[i] /= channels
  return { samples, sampleRate: buffer.sampleRate }
}

const cache = new WeakMap<object, Promise<MonoAudio>>()

/**
 * Mono audio of a stored audio object (what is kept of it), decoded once (concurrent callers share the decode).
 * Every call returns its own copy of the samples, which the caller may transfer to a worker.
 */
export async function decodedMono(
  audio: { bytes: Uint8Array; trim?: AudioTrim },
  decode: (bytes: Uint8Array) => Promise<MonoAudio> = decodeAudioFile
): Promise<MonoAudio> {
  let p = cache.get(audio)
  if (!p) {
    p = decode(audio.bytes).then((whole) => (audio.trim ? cutMono(whole, audio.trim) : whole))
    cache.set(audio, p)
    p.catch(() => cache.delete(audio))
  }
  return cutMono(await p)
}
