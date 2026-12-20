import type { MonoAudio } from '@core/analysis/wav'
import { decodeAudioFile } from './decode'
import type { AnalysisResult } from '@core/analysis/analyzeSong'

export interface AudioFile { name: string; bytes: Uint8Array }

/** Decodes the audio (throws the « non pris en charge » error if undecodable) then analyzes it. */
export async function importSong(
  file: AudioFile,
  analyze: (a: MonoAudio) => Promise<AnalysisResult>,
  decode: (bytes: Uint8Array) => Promise<MonoAudio> = decodeAudioFile
): Promise<{ analysis: AnalysisResult; audio: AudioFile }> {
  const mono = await decode(file.bytes)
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
