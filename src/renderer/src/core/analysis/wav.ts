export interface MonoAudio {
  samples: Float32Array
  sampleRate: number
}

const FORMAT_PCM = 1
const FORMAT_FLOAT = 3
const FORMAT_EXTENSIBLE = 0xfffe

function unsupported(): Error {
  return new Error('Format audio non reconnu')
}

function tag(view: DataView, at: number): string {
  return String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3)
  )
}

interface FmtChunk {
  format: number
  channels: number
  sampleRate: number
  blockAlign: number
  bits: number
}

function readFmt(view: DataView, at: number, size: number): FmtChunk {
  if (size < 16) throw unsupported()
  let format = view.getUint16(at, true)
  const fmt: FmtChunk = {
    format,
    channels: view.getUint16(at + 2, true),
    sampleRate: view.getUint32(at + 4, true),
    blockAlign: view.getUint16(at + 12, true),
    bits: view.getUint16(at + 14, true)
  }
  if (format === FORMAT_EXTENSIBLE) {
    // cbSize(2) validBits(2) channelMask(4) then the sub-format GUID, whose first 2 bytes are the format code.
    if (size < 26) throw unsupported()
    format = view.getUint16(at + 24, true)
    fmt.format = format
  }
  return fmt
}

/**
 * Decodes a RIFF/WAVE file (PCM 16/24 bit, float 32, any channel count, also
 * WAVE_FORMAT_EXTENSIBLE) to mono by averaging the channels. Non-finite float
 * samples (NaN, ±Inf) are read as 0.
 */
export function decodeWav(bytes: Uint8Array): MonoAudio {
  if (bytes.length < 12) throw unsupported()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') throw unsupported()

  let fmt: FmtChunk | null = null
  let dataStart = -1
  let dataLen = 0
  let p = 12
  while (p + 8 <= bytes.length) {
    const id = tag(view, p)
    const size = view.getUint32(p + 4, true)
    const body = p + 8
    if (id === 'fmt ') {
      if (body + size > bytes.length) throw unsupported()
      fmt = readFmt(view, body, size)
    } else if (id === 'data') {
      dataStart = body
      dataLen = Math.min(size, bytes.length - body) // tolerate truncated files
      if (fmt) break // otherwise keep looking for a trailing fmt chunk
    }
    p = body + size + (size & 1) // chunks are padded to an even size
  }
  if (!fmt || dataStart < 0) throw unsupported()

  const { format, channels, bits, sampleRate } = fmt
  const isPcm = format === FORMAT_PCM && (bits === 16 || bits === 24)
  const isFloat = format === FORMAT_FLOAT && bits === 32
  if ((!isPcm && !isFloat) || channels < 1 || sampleRate <= 0) throw unsupported()
  const bytesPer = bits / 8
  const blockAlign = Math.max(fmt.blockAlign, channels * bytesPer)

  const frames = Math.floor(dataLen / blockAlign)
  const samples = new Float32Array(frames)
  const read =
    bits === 16
      ? (at: number): number => view.getInt16(at, true) / 32768
      : bits === 24
        ? (at: number): number =>
            (view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)) /
            8388608
        : (at: number): number => {
            const v = view.getFloat32(at, true)
            return Number.isFinite(v) ? v : 0 // NaN/±Inf would poison every later computation
          }
  for (let f = 0; f < frames; f++) {
    const base = dataStart + f * blockAlign
    let sum = 0
    for (let c = 0; c < channels; c++) sum += read(base + c * bytesPer)
    samples[f] = sum / channels
  }
  return { samples, sampleRate }
}

/** Encodes mono audio as a 16-bit PCM WAV file (values are clamped to [-1, 1]). */
export function encodeWav16(audio: MonoAudio): Uint8Array {
  const n = audio.samples.length
  const buf = new ArrayBuffer(44 + n * 2)
  const view = new DataView(buf)
  const ascii = (at: number, s: string): void => {
    for (let i = 0; i < 4; i++) view.setUint8(at + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + n * 2, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, FORMAT_PCM, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, audio.sampleRate, true)
  view.setUint32(28, audio.sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const v = Math.round(audio.samples[i] * 32768)
    view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, v)), true)
  }
  return new Uint8Array(buf)
}
