import { describe, expect, it } from 'vitest'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { trackBeatsInRange } from '@core/analysis/beats'
import type { MonoAudio } from '@core/analysis/wav'
import { barAt, barStartBeat, beatToSeconds, constantGrid } from '@core/time/beatGrid'
import { sectionPhrases } from '@core/autoprog/generate'
import type { Section, Song } from '@core/model/types'
import { createProjectStore } from '../../src/renderer/src/store/projectStore'
import {
  setSectionTempo,
  setSectionTempoLikeSong,
  type SectionTempoDeps
} from '../../src/renderer/src/ui/timeline/sectionTempo'
import { tempoSequence } from '../helpers/synth'

/** Real re-tracking (the worker's functions) of `audio`, with the store loaded with `song`. */
function setup(audio: MonoAudio, song: Song): SectionTempoDeps {
  const spectra = computeSpectra(audio)
  const onset = spectralFlux(spectra)
  const store = createProjectStore()
  store.getState().setSong(song, { name: 'a.wav', bytes: new Uint8Array(4) })
  return {
    store,
    retrack: async (_a, bpm, startSec, endSec) => trackBeatsInRange(onset, spectra.hopSec, bpm, startSec, endSec),
    decode: async () => audio
  }
}

/** A 120 BPM grid over 50 s; B covers beats 32..68 (16 s..34 s). */
function song(): Song {
  return {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 50, grid: constantGrid(120, 50),
    sections: [
      { id: 'A', name: 'A', kind: 'couplet', start: 0, end: 32, free: false },
      { id: 'B', name: 'B', kind: 'pont', start: 32, end: 68, free: false },
      { id: 'C', name: 'C', kind: 'refrain', start: 68, end: 100, free: false }
    ],
    energyPerBeat: Array(100).fill(0.5), kicks: [], mode: 'majeur',
    genre: 'autre', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
}

const sectionOf = (deps: SectionTempoDeps, id: string): Section =>
  deps.store.getState().project.song!.sections.find((s) => s.id === id)!

/**
 * Checks the beats of section `id`: whole-beat bounds at `startSec` / `endSec`, every inner
 * interval within ±10 % of `period`, both edge intervals within ±35 %, tempo markers on whole beats.
 */
function expectCleanRange(deps: SectionTempoDeps, id: string, period: number, startSec: number, endSec: number): void {
  const { grid } = deps.store.getState().project.song!
  const s = sectionOf(deps, id)
  expect(Number.isInteger(s.start)).toBe(true)
  expect(Number.isInteger(s.end)).toBe(true)
  expect(beatToSeconds(grid, s.start)).toBeCloseTo(startSec, 9)
  expect(beatToSeconds(grid, s.end)).toBeCloseTo(endSec, 9)
  const t = grid.beatTimes
  for (let i = s.start; i < s.end; i++) {
    const tolerance = i === s.start || i === s.end - 1 ? 0.35 : 0.1
    expect(Math.abs(t[i + 1] - t[i] - period), `interval ${i}→${i + 1}`).toBeLessThanOrEqual(tolerance * period)
  }
  for (const m of grid.tempoMarkers) expect(Number.isInteger(m.atBeat), `marker at ${m.atBeat}`).toBe(true)
}

describe('section re-tracking with the real beat tracker (final review I1)', () => {
  // Clicks at 120 BPM for 16 s, 100 BPM for 18 s (30 beats), then 120 BPM again.
  const audio = tempoSequence([{ bpm: 120, beats: 32 }, { bpm: 100, beats: 30 }, { bpm: 120, beats: 32 }])

  it('120 → 100: no missing or doubled beat at the edges, whole-beat bounds, a whole-beat marker', async () => {
    const deps = setup(audio, song())
    await setSectionTempo('B', 100, deps)
    expectCleanRange(deps, 'B', 0.6, 16, 34)
    const b = sectionOf(deps, 'B')
    expect(b.end - b.start).toBe(30)
    const markers = deps.store.getState().project.song!.grid.tempoMarkers
    expect(markers.find((m) => m.kind === 'tempo' && m.atBeat === b.start)?.ratio).toBeCloseTo(100 / 120, 6)
  })

  it('« Même tempo que le morceau » after it: back to 120 with clean edges and no start marker', async () => {
    // Clicks at 120 BPM all along: the 100 BPM re-tracking was a mistake, ×1 undoes it.
    const steady = tempoSequence([{ bpm: 120, beats: 100 }])
    const deps = setup(steady, song())
    await setSectionTempo('B', 100, deps)
    await setSectionTempoLikeSong('B', deps)
    expectCleanRange(deps, 'B', 0.5, 16, 34)
    const b = sectionOf(deps, 'B')
    expect(b.end - b.start).toBe(36)
    const markers = deps.store.getState().project.song!.grid.tempoMarkers
    expect(markers.filter((m) => m.kind === 'tempo' && m.atBeat === b.start)).toEqual([])
  })
})

describe('bar phase after a section re-track (final review, Task 4)', () => {
  const audio = tempoSequence([{ bpm: 120, beats: 32 }, { bpm: 100, beats: 30 }, { bpm: 120, beats: 32 }])

  it('36 beats at 120 → 30 at 100: a short bar ends on the range end, the next section starts on a bar line', async () => {
    const deps = setup(audio, song())
    const past = deps.store.getState().past.length
    const before = deps.store.getState().project
    await setSectionTempo('B', 100, deps)
    const { grid } = deps.store.getState().project.song!
    const b = sectionOf(deps, 'B')
    const c = sectionOf(deps, 'C')
    expect(c.start).toBe(b.end)
    const { bar, beatInBar } = barAt(grid, c.start)
    expect(beatInBar).toBe(0)
    for (let k = 0; k < 4; k++) expect(barStartBeat(grid, bar + k)).toBe(c.start + 4 * k)
    // The short bar is the last bar of B: B keeps whole bars before it.
    expect(grid.meters).toEqual([
      { atBeat: 0, beatsPerBar: 4, denominator: 4 },
      { atBeat: b.end - 2, beatsPerBar: 2, denominator: 4 },
      { atBeat: b.end, beatsPerBar: 4, denominator: 4 }
    ])
    expect(sectionPhrases(grid, c, 4)).toEqual([[c.start, c.start + 16], [c.start + 16, c.end]])
    // Re-track and realignment are one undo step.
    expect(deps.store.getState().past).toHaveLength(past + 1)
    deps.store.getState().undo()
    expect(deps.store.getState().project).toEqual(before)
  })
})

describe('short bars left by an earlier re-track (re-review follow-up)', () => {
  /** Ideal tracker: a beat every 60/bpm s from startSec. */
  function idealDeps(): SectionTempoDeps {
    const store = createProjectStore()
    store.getState().setSong(song(), { name: 'a.wav', bytes: new Uint8Array(4) })
    return {
      store,
      retrack: async (_a, bpm, startSec, endSec) => {
        const out: number[] = []
        for (let t = startSec; t < endSec - 1e-9; t += 60 / bpm) out.push(t)
        return out
      },
      decode: async () => ({ samples: new Float32Array(10), sampleRate: 100 })
    }
  }

  /** The bar lines after B are those of the original grid, from B's end on. */
  function expectBarLinesAfter(deps: SectionTempoDeps): void {
    const { grid } = deps.store.getState().project.song!
    const c = sectionOf(deps, 'C')
    const { bar, beatInBar } = barAt(grid, c.start)
    expect(beatInBar).toBe(0)
    for (let k = 0; k < 4; k++) expect(barStartBeat(grid, bar + k)).toBe(c.start + 4 * k)
  }

  it('120 → 100 → « Même tempo »: plain 4/4 bars again, no meter change inside or at the end of B', async () => {
    const deps = idealDeps()
    await setSectionTempo('B', 100, deps)
    await setSectionTempoLikeSong('B', deps)
    const b = sectionOf(deps, 'B')
    expect(b.end - b.start).toBe(36)
    expect(deps.store.getState().project.song!.grid.meters).toEqual([{ atBeat: 0, beatsPerBar: 4, denominator: 4 }])
    expectBarLinesAfter(deps)
  })

  it('120 → 100 → 90: exactly one short bar of 3 beats, ending on the end of B', async () => {
    const deps = idealDeps()
    await setSectionTempo('B', 100, deps)
    await setSectionTempo('B', 90, deps)
    const b = sectionOf(deps, 'B')
    expect(b.end - b.start).toBe(27)
    expect(deps.store.getState().project.song!.grid.meters).toEqual([
      { atBeat: 0, beatsPerBar: 4, denominator: 4 },
      { atBeat: b.end - 3, beatsPerBar: 3, denominator: 4 },
      { atBeat: b.end, beatsPerBar: 4, denominator: 4 }
    ])
    expectBarLinesAfter(deps)
  })
})
