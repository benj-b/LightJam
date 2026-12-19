import { decodeWav, type MonoAudio } from '@core/analysis/wav'
import type { AnalysisResult } from '@core/analysis/analyzeSong'

export interface AudioFile { name: string; bytes: Uint8Array }

/** Decodes the WAV (throws 'Format audio non reconnu' if invalid) then analyzes it. */
export async function importSong(
  file: AudioFile,
  analyze: (a: MonoAudio) => Promise<AnalysisResult>
): Promise<{ analysis: AnalysisResult; audio: AudioFile }> {
  let mono: MonoAudio
  try {
    mono = decodeWav(file.bytes)
  } catch {
    throw new Error('Format audio non reconnu')
  }
  const analysis = await analyze(mono)
  return { analysis, audio: { name: file.name, bytes: file.bytes } }
}

/** Keeps only the base name so a .show entry can never contain a path. */
export function baseName(name: string): string {
  return name.split(/[\\/]/).pop() ?? name
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^.]*$/, '')
}
