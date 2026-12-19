import { describe, expect, it, vi } from 'vitest'
import {
  clampBpm, doubleBpm, halveBpm, estimateBpm, correctTempo, MIN_BPM, MAX_BPM
} from '../../../src/renderer/src/ui/timeline/tempoFix'
import { createProjectStore } from '../../../src/renderer/src/store/projectStore'
import { createUiStore } from '../../../src/renderer/src/store/uiStore'
import { constantGrid } from '@core/time/beatGrid'
import { decodeWav, encodeWav16 } from '@core/analysis/wav'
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

  it('is not biased by frame-quantised beats (alternating 0.511 / 0.487 s)', () => {
    const grid = constantGrid(120, 60)
    let t = 0.3
    grid.beatTimes = grid.beatTimes.map((_, i) => {
      const at = t
      t += i % 2 === 0 ? 0.511 : 0.487
      return at
    })
    expect(Math.abs(estimateBpm(grid) - 120)).toBeLessThanOrEqual(0.5)
  })
})

function fixture() {
  const store = createProjectStore()
  const ui = createUiStore()
  const song: Song = {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 4, grid: constantGrid(120, 4),
    sections: [{ id: 'A', name: 'A', kind: 'autre', start: 0, end: 8, free: false }],
    energyPerBeat: Array(8).fill(0.5), kicks: [], mode: 'majeur',
    genre: 'autre', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  const bytes = encodeWav16({ samples: new Float32Array(400), sampleRate: 100 })
  store.getState().setSong(song, { name: 'a.wav', bytes })
  store.getState().applyKit('debutant')
  ui.getState().setLoop({ start: 2, end: 6 })
  return { store, ui, bytes }
}

describe('correctTempo', () => {
  it('re-analyses with the forced BPM then updates the song, regenerates the program, clears the loop', async () => {
    const { store, ui, bytes } = fixture()
    const result: AnalysisResult = {
      durationSec: 4, grid: constantGrid(60, 4),
      sections: [{ id: 'N', name: 'Partie 1', kind: 'autre', start: 0, end: 4, free: false }],
      energyPerBeat: [0.1, 0.2, 0.3], kicks: [1], mode: 'mineur',
      suggestedMood: 'sombre', bpm: 60, baseBpm: 60, tempoMarkers: [], usedFallback: false
    }
    const analyze = vi.fn(async () => result)
    await correctTempo(400, { store, ui, analyze, decode: async (a) => decodeWav(a.bytes) })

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
    expect(s.baseBpm).toBe(60) // the corrected tempo becomes the base tempo
    expect(s.mood).toBe('energique') // the user's answer is kept
    expect(store.getState().project.program.tracks.length).toBeGreaterThan(0)
    expect(store.getState().audio!.bytes).toBe(bytes) // stored audio untouched
    expect(ui.getState().loop).toBeNull()
  })

  it('leaves the project and the loop untouched when the analysis fails', async () => {
    const { store, ui } = fixture()
    const before = store.getState().project
    const past = store.getState().past.length
    const analyze = vi.fn(async () => { throw new Error("Échec de l'analyse") })
    await expect(correctTempo(140, { store, ui, analyze, decode: async (a) => decodeWav(a.bytes) })).rejects.toThrow("Échec de l'analyse")
    expect(store.getState().project).toBe(before)
    expect(store.getState().past).toHaveLength(past)
    expect(ui.getState().loop).toEqual({ start: 2, end: 6 })
  })
})

describe('correctTempo history (final review I7)', () => {
  it('one undo fully reverts a tempo correction', async () => {
    const { store, ui } = fixture()
    store.getState().regenerateProgram()
    const before = store.getState().project
    const past = store.getState().past.length
    const result: AnalysisResult = {
      durationSec: 4, grid: constantGrid(60, 4),
      sections: [{ id: 'N', name: 'Partie 1', kind: 'autre', start: 0, end: 4, free: false }],
      energyPerBeat: [0.1, 0.2, 0.3], kicks: [1], mode: 'mineur',
      suggestedMood: 'sombre', bpm: 60, baseBpm: 60, tempoMarkers: [], usedFallback: false
    }
    await correctTempo(60, { store, ui, analyze: vi.fn(async () => result), decode: async (a) => decodeWav(a.bytes) })
    expect(store.getState().past).toHaveLength(past + 1)
    store.getState().undo()
    expect(store.getState().project).toEqual(before)
  })
})
