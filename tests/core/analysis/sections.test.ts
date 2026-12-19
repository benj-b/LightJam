import { describe, it, expect } from 'vitest'
import type { SectionKind } from '@core/model/types'
import { analyzeSong, type AnalysisResult } from '@core/analysis/analyzeSong'
import { segmentSections } from '@core/analysis/sections'
import { clusterSegments, novelty, pickBoundaries, selfSimilarity } from '@core/analysis/similarity'
import { barCount, barStartBeat, beatToSeconds, beatsPerBarAt } from '@core/time/beatGrid'
import { clickTrack, silence, songForm, type FormTexture } from '../../helpers/synth'

type Part = { kind: SectionKind; bars: number; texture: FormTexture; halfTime?: boolean }

const BPM = 120
const BAR_SEC = (4 * 60) / BPM

/** Sections cover the whole grid, without gap or overlap, each at least 1 bar long. */
function expectValid(r: AnalysisResult): void {
  const last = r.grid.beatTimes.length - 1
  expect(r.sections.length).toBeGreaterThanOrEqual(1)
  expect(r.sections[0].start).toBe(0)
  expect(r.sections[r.sections.length - 1].end).toBe(last)
  const barLines = new Set(
    Array.from({ length: barCount(r.grid) }, (_, b) => barStartBeat(r.grid, b))
  )
  for (let i = 0; i < r.sections.length; i++) {
    const s = r.sections[i]
    if (i > 0) expect(s.start).toBe(r.sections[i - 1].end)
    expect(barLines.has(s.start)).toBe(true)
    // At least one bar, unless the grid itself is shorter.
    expect(s.end - s.start).toBeGreaterThanOrEqual(Math.min(beatsPerBarAt(r.grid, s.start), last))
  }
}

/** Start of each part, in bars. */
function partStarts(parts: Part[]): number[] {
  const out: number[] = []
  let bar = 0
  for (const p of parts) {
    out.push(bar)
    bar += p.bars
  }
  return out
}

describe('segmentation par répétitions (songForm)', () => {
  const FORM: Part[] = [
    { kind: 'intro', bars: 4, texture: 'quiet' },
    { kind: 'couplet', bars: 8, texture: 'a' },
    { kind: 'pre-refrain', bars: 4, texture: 'b' },
    { kind: 'refrain', bars: 8, texture: 'c' },
    { kind: 'couplet', bars: 8, texture: 'a' },
    { kind: 'pre-refrain', bars: 4, texture: 'b' },
    { kind: 'refrain', bars: 8, texture: 'c' },
    { kind: 'silence', bars: 2, texture: 'silence' },
    { kind: 'breakdown', bars: 8, texture: 'd', halfTime: true },
    { kind: 'refrain', bars: 8, texture: 'c' },
    { kind: 'outro', bars: 4, texture: 'quiet' }
  ]
  const r = analyzeSong(songForm(FORM, BPM))
  const startsSec = r.sections.map((s) => beatToSeconds(r.grid, s.start))

  it('les sections sont valides et la première commence au Beat 0, à 0 s ou avant', () => {
    expect(r.usedFallback).toBe(false)
    expectValid(r)
    expect(beatToSeconds(r.grid, r.sections[0].start)).toBeLessThanOrEqual(0.05)
  })

  it('une coupure à ±1 mesure de chaque frontière', () => {
    for (const bar of partStarts(FORM).slice(1)) {
      const sec = bar * BAR_SEC
      const near = startsSec.some((t) => Math.abs(t - sec) <= BAR_SEC + 0.05)
      expect(near, `frontière à la mesure ${bar}`).toBe(true)
    }
  })

  it('les types de la forme, dans l’ordre', () => {
    expect(r.sections.map((s) => s.kind)).toEqual(FORM.map((p) => p.kind))
  })

  it('les parties qui reviennent sont numérotées', () => {
    expect(r.sections.map((s) => s.name)).toEqual([
      'Intro',
      'Couplet 1',
      'Pré-refrain 1',
      'Refrain 1',
      'Couplet 2',
      'Pré-refrain 2',
      'Refrain 2',
      'Silence',
      'Breakdown',
      'Refrain 3',
      'Outro'
    ])
  })
})

describe('segmentation : cas limites', () => {
  it('un morceau sans répétition reste valide', () => {
    const r = analyzeSong(
      songForm(
        [
          { kind: 'autre', bars: 8, texture: 'a' },
          { kind: 'autre', bars: 8, texture: 'b' },
          { kind: 'autre', bars: 8, texture: 'c' },
          { kind: 'autre', bars: 8, texture: 'd' }
        ],
        BPM
      )
    )
    expectValid(r)
  })

  it('un morceau de 12 mesures donne 1 à 3 sections valides', () => {
    const r = analyzeSong(
      songForm(
        [
          { kind: 'autre', bars: 4, texture: 'a' },
          { kind: 'autre', bars: 4, texture: 'b' },
          { kind: 'autre', bars: 4, texture: 'c' }
        ],
        BPM
      )
    )
    expectValid(r)
    expect(r.sections.length).toBeLessThanOrEqual(3)
  })

  it('un morceau uniforme donne une seule section « Autre »', () => {
    const r = analyzeSong(clickTrack({ bpm: BPM, bars: 32 }))
    expectValid(r)
    expect(r.sections.map((s) => [s.name, s.kind])).toEqual([['Autre', 'autre']])
  })

  it('un silence complet donne 1 section « autre »', () => {
    const bars = 20
    const out = segmentSections({
      features: Array.from({ length: bars }, () => new Array(40).fill(0)),
      loudness: new Array(bars).fill(-120),
      halfTimeBars: new Array(bars).fill(false)
    })
    expect(out).toEqual([{ startBar: 0, kind: 'autre', name: 'Autre' }])
  })

  it('aucune mesure : 1 section « autre »', () => {
    expect(segmentSections({ features: [], loudness: [], halfTimeBars: [] })).toEqual([
      { startBar: 0, kind: 'autre', name: 'Autre' }
    ])
  })

  it('la grille commence à 0 s ou avant quand le premier temps fort arrive après 0 s', () => {
    // One beat of silence, then clicks: the first downbeat is at 0.5 s.
    const lead = silence(0.5, 44100)
    const click = clickTrack({ bpm: BPM, bars: 16 })
    const samples = new Float32Array(lead.samples.length + click.samples.length)
    samples.set(click.samples, lead.samples.length)
    const r = analyzeSong({ samples, sampleRate: 44100 })
    expectValid(r)
    expect(r.grid.beatTimes[0]).toBeLessThanOrEqual(0.05)
    // The grid still has its bar lines on the clicks' downbeats (0.5 s + k × 2 s).
    for (let bar = 1; bar < 8; bar++) {
      const t = beatToSeconds(r.grid, barStartBeat(r.grid, bar))
      const k = Math.round((t - 0.5) / BAR_SEC)
      expect(Math.abs(t - (0.5 + k * BAR_SEC))).toBeLessThan(0.05)
    }
  })
})

describe('similarité', () => {
  /** Bars of feature vectors: one random direction per letter. */
  function features(pattern: string, barsPerLetter: number): number[][] {
    const dirs = new Map<string, number[]>()
    let seed = 1
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647 - 0.5
    }
    for (const ch of new Set(pattern)) dirs.set(ch, Array.from({ length: 16 }, rnd))
    return [...pattern].flatMap((ch) =>
      Array.from({ length: barsPerLetter }, () => [...dirs.get(ch)!])
    )
  }

  it('selfSimilarity : 1 sur la diagonale, symétrique', () => {
    const S = selfSimilarity(features('ABA', 4))
    expect(S).toHaveLength(12)
    for (let i = 0; i < 12; i++) {
      expect(S[i][i]).toBeCloseTo(1, 5)
      for (let j = 0; j < 12; j++) expect(S[i][j]).toBeCloseTo(S[j][i], 5)
    }
    expect(S[0][9]).toBeCloseTo(1, 5) // A against A
  })

  it('novelty : un pic à chaque changement', () => {
    const nov = novelty(selfSimilarity(features('ABA', 8)), 4)
    const top2 = [...nov.keys()].sort((a, b) => nov[b] - nov[a]).slice(0, 2)
    expect(top2.sort((a, b) => a - b)).toEqual([8, 16])
  })

  it('pickBoundaries : coupures aux changements, au moins 4 mesures d’écart', () => {
    const S = selfSimilarity(features('ABCA', 8))
    const out = pickBoundaries([novelty(S, 4), novelty(S, 8)], new Array(32).fill(-10))
    expect(out).toHaveLength(4)
    expect(out[0]).toBe(0)
    ;[8, 16, 24].forEach((bar, i) => expect(Math.abs(out[i + 1] - bar)).toBeLessThanOrEqual(1))
  })

  it('pickBoundaries : un passage silencieux de 2 mesures est toujours isolé', () => {
    const f = features('A', 20)
    const loud = new Array(20).fill(-10)
    loud[9] = loud[10] = -120
    const S = selfSimilarity(f)
    expect(pickBoundaries([novelty(S, 4), novelty(S, 8)], loud)).toEqual([0, 9, 11])
  })

  it('clusterSegments : les segments identiques sont regroupés', () => {
    const S = selfSimilarity(features('ABAB', 8))
    const labels = clusterSegments(S, [
      { start: 0, end: 8 },
      { start: 8, end: 16 },
      { start: 16, end: 24 },
      { start: 24, end: 32 }
    ])
    expect(labels[0]).toBe(labels[2])
    expect(labels[1]).toBe(labels[3])
    expect(labels[0]).not.toBe(labels[1])
  })
})
