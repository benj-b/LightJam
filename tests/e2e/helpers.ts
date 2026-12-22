import { _electron as electron } from '@playwright/test'
import type { ElectronApplication } from '@playwright/test'
import path from 'path'
import { clickTrack } from '../helpers/synth'

/** Starts the built app, or the installed one named by LIGHTJAM_APP (its executable). */
export function launchApp(args: string[] = []): Promise<ElectronApplication> {
  const installed = process.env.LIGHTJAM_APP
  if (installed) return electron.launch({ executablePath: installed, args })
  return electron.launch({ args: [path.join(__dirname, '../../out/main/index.js'), ...args] })
}

/** Encodes mono float samples as a 16-bit PCM WAV file (standalone: no renderer alias needed). */
export function wavBytes(samples: Float32Array, sampleRate: number): Buffer {
  const data = Buffer.alloc(44 + samples.length * 2)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + samples.length * 2, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20) // PCM
  data.writeUInt16LE(1, 22) // mono
  data.writeUInt32LE(sampleRate, 24)
  data.writeUInt32LE(sampleRate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
  }
  return data
}

/** A 120 BPM, 32-bar click track as WAV bytes. */
export function clickTrackWav(bars = 32): Buffer {
  const audio = clickTrack({ bpm: 120, bars, sampleRate: 22050 })
  return wavBytes(audio.samples, audio.sampleRate)
}
