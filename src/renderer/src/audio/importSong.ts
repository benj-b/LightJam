import type { MonoAudio } from '@core/analysis/wav'
import { decodeAudioFile } from './decode'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import { likelyTempo } from '@core/analysis/tempo'

export interface AudioFile { name: string; bytes: Uint8Array }

export interface ImportedSong {
  /** Analysis at the most likely tempo (see `likelyTempo`). */
  analysis: AnalysisResult
  /** Analysis at the tempo found, when it is another one. */
  found?: AnalysisResult
  audio: AudioFile
}

/** Decodes the audio (throws the « non pris en charge » error if undecodable) then analyzes it. */
export async function importSong(
  file: AudioFile,
  analyze: (a: MonoAudio, opts?: { forcedBpm: number }) => Promise<AnalysisResult>,
  decode: (bytes: Uint8Array) => Promise<MonoAudio> = decodeAudioFile
): Promise<ImportedSong> {
  const mono = await decode(file.bytes)
  const audio = { name: file.name, bytes: file.bytes }
  // The analysis may take the samples away (they are transferred to its worker): it gets a copy.
  const found = await analyze({ ...mono, samples: mono.samples.slice() })
  const likely = likelyTempo(found.bpm)
  if (found.usedFallback || likely === found.bpm) return { analysis: found, audio }
  return { analysis: await analyze(mono, { forcedBpm: likely }), found, audio }
}

/** Keeps only the base name so a .show entry can never contain a path. */
export function baseName(name: string): string {
  return name.split(/[\\/]/).pop() ?? name
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^.]*$/, '')
}
