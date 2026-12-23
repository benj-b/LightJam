import type { MonoAudio } from '@core/analysis/wav'
import { decodeAudioFile } from './decode'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import { likelyTempo } from '@core/analysis/tempo'
import { cutMono, findBlanks } from '@core/analysis/trim'
import type { AudioData } from '../store/projectStore'
import { computePeaks, type Peaks } from './peaks'

export interface AudioFile { name: string; bytes: Uint8Array }

/** The whole file, to choose what is kept of it. */
export interface WholeSound { peaks: Peaks; durationSec: number }

export interface ImportedSong {
  /** Analysis at the most likely tempo (see `likelyTempo`). */
  analysis: AnalysisResult
  /** Analysis at the tempo found, when it is another one. */
  found?: AnalysisResult
  /** Without its blanks (see `findBlanks`): only the rest was analysed. */
  audio: AudioData
  sound: WholeSound
}

/** Decodes the audio (throws the « non pris en charge » error if undecodable) then analyzes it. */
export async function importSong(
  file: AudioFile,
  analyze: (a: MonoAudio, opts?: { forcedBpm: number }) => Promise<AnalysisResult>,
  decode: (bytes: Uint8Array) => Promise<MonoAudio> = decodeAudioFile
): Promise<ImportedSong> {
  const whole = await decode(file.bytes)
  const sound = {
    peaks: computePeaks(whole),
    durationSec: whole.samples.length / whole.sampleRate
  }
  const trim = findBlanks(whole)
  const audio = { name: file.name, bytes: file.bytes, ...(trim ? { trim } : {}) }
  const mono = trim ? cutMono(whole, trim) : whole
  // The analysis may take the samples away (they are transferred to its worker): it gets a copy.
  const found = await analyze({ ...mono, samples: mono.samples.slice() })
  const likely = likelyTempo(found.bpm)
  if (found.usedFallback || likely === found.bpm) return { analysis: found, audio, sound }
  return { analysis: await analyze(mono, { forcedBpm: likely }), found, audio, sound }
}

/** Keeps only the base name so a .show entry can never contain a path. */
export function baseName(name: string): string {
  return name.split(/[\\/]/).pop() ?? name
}

export function stripExtension(name: string): string {
  return name.replace(/\.[^.]*$/, '')
}
