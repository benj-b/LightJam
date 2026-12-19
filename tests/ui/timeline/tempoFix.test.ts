import { describe, expect, it, vi } from 'vitest'
import {
  clampBpm, doubleBpm, halveBpm, estimateBpm, correctTempo, MIN_BPM, MAX_BPM
} from '../../../src/renderer/src/ui/timeline/tempoFix'
import { createProjectStore } from '../../../src/renderer/src/store/projectStore'
import { constantGrid } from '@core/time/beatGrid'
import { encodeWav16 } from '@core/analysis/wav'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { Song } from '@core/model/types'

describe('tempo correction math', () => {
  it('clamps the BPM to [30, 300]', () => {
    expect([MIN_BPM, MAX_BPM]).toEqual([30, 300])
    expect(clampBpm(128)).toBe(128)
    expect(clampBpm(12)).toBe(30)
    expect(clampBpm(1e9)).toBe(300)
    expect(clampBpm(-5)).toBe(30)
    expect(clampBpm(Number.NaN)).toBe(120)
  })

  it('×2 and ÷2 stay inside the range', () => {
    expect(doubleBpm(70)).toBe(140)
    expect(halveBpm(140)).toBe(70)
    expect(doubleBpm(180)).toBe(300)
    expect(halveBpm(50)).toBe(30)
    expect(halveBpm(97)).toBe(48.5)
  })

  it('estimates the BPM from the grid', () => {
    expect(estimateBpm(constantGrid(128, 30))).toBeCloseTo(128, 6)
  })
})

describe('correctTempo', () => {
  it('re-analyses with the forced BPM then updates the song and regenerates the program', async () => {
    const store = createProjectStore()
    const song: Song = {
      kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
      durationSec: 4, grid: constantGrid(120, 4),
      sections: [{ id: 'A', name: 'A', start: 0, end: 8, free: false }],
      energyPerBeat: Array(8).fill(0.5), kicks: [], mode: 'majeur'
    }
    const bytes = encodeWav16({ samples: new Float32Array(400), sampleRate: 100 })
    store.getState().setSong(song, { name: 'a.wav', bytes })
    store.getState().applyKit('debutant')

    const result: AnalysisResult = {
      durationSec: 4, grid: constantGrid(60, 4),
      sections: [{ id: 'N', name: 'Partie 1', start: 0, end: 4, free: false }],
      energyPerBeat: [0.1, 0.2, 0.3], kicks: [1], mode: 'mineur',
      suggestedMood: 'sombre', bpm: 60, usedFallback: false
    }
    const analyze = vi.fn(async () => result)
    await correctTempo(400, { store, analyze })

    expect(analyze).toHaveBeenCalledTimes(1)
    const [mono, opts] = analyze.mock.calls[0] as unknown as [{ samples: Float32Array; sampleRate: number }, { forcedBpm: number }]
    expect(mono.sampleRate).toBe(100)
    expect(mono.samples.length).toBe(400)
    expect(opts).toEqual({ forcedBpm: 300 }) // clamped
    const s = store.getState().project.song!
    expect(s.grid).toEqual(result.grid)
    expect(s.sections).toEqual(result.sections)
    expect(s.energyPerBeat).toEqual([0.1, 0.2, 0.3])
    expect(s.kicks).toEqual([1])
    expect(s.mode).toBe('mineur')
    expect(s.mood).toBe('energique') // the user's answer is kept
    expect(store.getState().project.program.tracks.length).toBeGreaterThan(0)
    expect(store.getState().audio!.bytes).toBe(bytes) // stored audio untouched
  })
})
