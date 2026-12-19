import { describe, expect, it, vi } from 'vitest'
import { importSong } from '../../src/renderer/src/audio/importSong'
import { encodeWav16 } from '../../src/renderer/src/core/analysis/wav'
import type { AnalysisResult } from '../../src/renderer/src/core/analysis/analyzeSong'
import { clickTrack } from '../helpers/synth'

const fakeResult = { bpm: 120, usedFallback: false } as unknown as AnalysisResult

describe('importSong', () => {
  it('analyzes the decoded audio and keeps the file name', async () => {
    const audio = clickTrack({ bpm: 120, bars: 2 })
    const bytes = encodeWav16(audio)
    const analyze = vi.fn(async () => fakeResult)
    const out = await importSong({ name: 'morceau.wav', bytes }, analyze)
    expect(out.analysis).toBe(fakeResult)
    expect(out.audio.name).toBe('morceau.wav')
    expect(out.audio.bytes).toBe(bytes)
    expect(analyze).toHaveBeenCalledOnce()
    const arg = (analyze.mock.calls[0] as unknown as [{ sampleRate: number }])[0]
    expect(arg.sampleRate).toBe(audio.sampleRate)
  })

  it('rejects invalid bytes without analyzing', async () => {
    const analyze = vi.fn(async () => fakeResult)
    await expect(
      importSong({ name: 'x.wav', bytes: new Uint8Array([1, 2, 3]) }, analyze)
    ).rejects.toThrow('Format audio non reconnu')
    expect(analyze).not.toHaveBeenCalled()
  })
})
