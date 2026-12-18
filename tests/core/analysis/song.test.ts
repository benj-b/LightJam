import { describe, it, expect } from 'vitest'
import type { MoodId } from '@core/model/types'
import type { MonoAudio } from '@core/analysis/wav'
import { MOODS, suggestMood } from '@core/analysis/mood'
import { detectMode } from '@core/analysis/keyMode'
import { segmentSections } from '@core/analysis/sections'
import { analyzeSong, loudnessEnergy, type AnalysisResult } from '@core/analysis/analyzeSong'
import { clickTrack, loudnessSteps, silence } from '../../helpers/synth'

const C = 0,
  D = 2,
  E = 4,
  F = 5,
  G = 7,
  A = 9,
  B = 11

/** Chroma frames stressing a triad (root, third, fifth) over a diatonic scale. */
function chroma(weights: Record<number, number>, frames = 20): Float32Array[] {
  return Array.from({ length: frames }, () => {
    const c = new Float32Array(12)
    for (const [k, v] of Object.entries(weights)) c[Number(k)] = v
    return c
  })
}

function expectContiguous(r: AnalysisResult): void {
  const last = r.grid.beatTimes.length - 1
  expect(r.sections.length).toBeGreaterThanOrEqual(1)
  expect(r.sections[0].start).toBe(0)
  for (let i = 1; i < r.sections.length; i++) {
    expect(r.sections[i].start).toBe(r.sections[i - 1].end)
    expect(r.sections[i].start).toBeGreaterThan(r.sections[i - 1].start)
  }
  expect(r.sections[r.sections.length - 1].end).toBe(last)
  for (const s of r.sections) {
    expect(s.end).toBeGreaterThan(s.start)
    expect(s.free).toBe(false)
    expect(typeof s.id).toBe('string')
  }
  expect(new Set(r.sections.map((s) => s.id)).size).toBe(r.sections.length)
}

describe('suggestMood', () => {
  it.each<[number, number, 'majeur' | 'mineur', MoodId]>([
    [0.8, 150, 'mineur', 'agressif'],
    [0.8, 120, 'mineur', 'sombre'],
    [0.8, 120, 'majeur', 'energique'],
    [0.8, 100, 'majeur', 'joyeux'],
    [0.2, 80, 'mineur', 'melancolique'],
    [0.2, 120, 'mineur', 'sombre'],
    [0.2, 80, 'majeur', 'planant'],
    [0.2, 100, 'majeur', 'romantique']
  ])('énergie %f, %i BPM, %s → %s', (meanEnergy, bpm, mode, expected) => {
    expect(suggestMood({ meanEnergy, bpm, mode })).toBe(expected)
  })

  it('seuils inclusifs : énergie 0,5 est forte, 140 BPM agressif, 110 BPM énergique', () => {
    expect(suggestMood({ meanEnergy: 0.5, bpm: 140, mode: 'mineur' })).toBe('agressif')
    expect(suggestMood({ meanEnergy: 0.5, bpm: 110, mode: 'majeur' })).toBe('energique')
    expect(suggestMood({ meanEnergy: 0.49, bpm: 100, mode: 'mineur' })).toBe('sombre')
    expect(suggestMood({ meanEnergy: 0.49, bpm: 90, mode: 'majeur' })).toBe('romantique')
  })
})

describe('MOODS', () => {
  it('libellés et énergie de foule', () => {
    expect(Object.fromEntries(Object.values(MOODS).map((m) => [m.id, m.label]))).toEqual({
      energique: 'Énergique',
      sombre: 'Sombre',
      melancolique: 'Mélancolique',
      joyeux: 'Joyeux',
      planant: 'Planant',
      agressif: 'Agressif',
      romantique: 'Romantique'
    })
    expect(MOODS.agressif.crowdEnergy).toBe(1)
    expect(MOODS.energique.crowdEnergy).toBe(0.9)
    expect(MOODS.joyeux.crowdEnergy).toBe(0.8)
    expect(MOODS.sombre.crowdEnergy).toBe(0.5)
    expect(MOODS.romantique.crowdEnergy).toBe(0.4)
    expect(MOODS.melancolique.crowdEnergy).toBe(0.3)
    expect(MOODS.planant.crowdEnergy).toBe(0.3)
    for (const m of Object.values(MOODS)) {
      for (const c of [m.palette.base, m.palette.accent, m.palette.peak]) {
        for (const v of [c.r, c.g, c.b]) {
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(1)
        }
      }
    }
  })
})

describe('detectMode', () => {
  it('do majeur → majeur', () => {
    expect(
      detectMode(chroma({ [C]: 1, [E]: 0.8, [G]: 0.9, [D]: 0.3, [F]: 0.3, [A]: 0.3, [B]: 0.3 }))
    ).toBe('majeur')
  })

  it('la mineur → mineur', () => {
    expect(
      detectMode(chroma({ [A]: 1, [C]: 0.8, [E]: 0.9, [B]: 0.3, [D]: 0.3, [F]: 0.3, [G]: 0.3 }))
    ).toBe('mineur')
  })
})

describe('segmentSections', () => {
  it('un morceau uniforme donne une seule section', () => {
    const bars = Array.from({ length: 32 }, () => [0.5, 0.2, ...new Array(12).fill(0.1)])
    const out = segmentSections(bars, new Array(32).fill(0.5))
    expect(out.map((s) => s.startBar)).toEqual([0])
  })

  it('Intro / Couplet / Refrain / Outro', () => {
    // 8 segments of 8 bars, each with its own dominant pitch class so every boundary is novel;
    // the energies alone decide the names (median 0.6).
    const levels = [0.2, 0.5, 1, 0.5, 1, 0.7, 1, 0.1]
    const barEnergy = levels.flatMap((l) => new Array(8).fill(l))
    const bars = barEnergy.map((e, bar) => {
      const pitch = new Array(12).fill(0)
      pitch[Math.floor(bar / 8)] = 1
      return [e, 0.2, ...pitch]
    })
    const out = segmentSections(bars, barEnergy)
    expect(out.map((s) => s.startBar)).toEqual([0, 8, 16, 24, 32, 40, 48, 56])
    expect(out.map((s) => s.name)).toEqual([
      'Intro',
      'Couplet 1',
      'Refrain 1',
      'Couplet 2',
      'Refrain 2',
      'Refrain 3',
      'Refrain 4',
      'Outro'
    ])
  })

  it('pas de frontière à moins de 4 mesures du début ou de la fin', () => {
    const barEnergy = [1, 1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 1]
    const bars = barEnergy.map((e) => [e, 0.2, ...new Array(12).fill(0.1)])
    const out = segmentSections(bars, barEnergy)
    for (let i = 0; i < out.length; i++) {
      const end = i + 1 < out.length ? out[i + 1].startBar : bars.length
      expect(end - out[i].startBar).toBeGreaterThanOrEqual(4)
    }
  })
})

describe('loudnessEnergy', () => {
  it('reflète le niveau absolu : 0,8 plus énergique que 0,05', () => {
    const loud = loudnessEnergy(clickTrack({ bpm: 120, bars: 4, amplitude: 0.8 }))
    const quiet = loudnessEnergy(clickTrack({ bpm: 120, bars: 4, amplitude: 0.05 }))
    expect(loud).toBeGreaterThan(quiet)
    expect(loud).toBeGreaterThan(0)
    expect(loud).toBeLessThanOrEqual(1)
    expect(quiet).toBeGreaterThanOrEqual(0)
  })

  it('−30 dBFS → 0, −8 dBFS → 1, silence → 0', () => {
    const square = (db: number): MonoAudio => ({
      samples: Float32Array.from({ length: 1000 }, (_, i) => (i % 2 ? 1 : -1) * 10 ** (db / 20)),
      sampleRate: 44100
    })
    expect(loudnessEnergy(square(-30))).toBeCloseTo(0, 4)
    expect(loudnessEnergy(square(-19))).toBeCloseTo(0.5, 4)
    expect(loudnessEnergy(square(-8))).toBeCloseTo(1, 4)
    expect(loudnessEnergy(square(-40))).toBe(0)
    expect(loudnessEnergy(square(0))).toBe(1)
    expect(loudnessEnergy(silence(1))).toBe(0)
  })
})

describe('analyzeSong', () => {
  const steps = analyzeSong(loudnessSteps({ bpm: 120, barsPerStep: 16, levels: [0.2, 1, 0.2, 1] }))

  it('trouve 4 sections aux mesures 16, 32 et 48', () => {
    expect(steps.usedFallback).toBe(false)
    expect(steps.sections).toHaveLength(4)
    const boundaries = steps.sections.slice(1).map((s) => s.start / 4)
    ;[16, 32, 48].forEach((bar, i) => expect(Math.abs(boundaries[i] - bar)).toBeLessThanOrEqual(1))
    expect(steps.sections.map((s) => s.name)).toEqual([
      'Intro',
      'Refrain 1',
      'Couplet',
      'Refrain 2'
    ])
  })

  it('tempo dans [119, 121], grille 4/4', () => {
    expect(steps.bpm).toBeGreaterThanOrEqual(119)
    expect(steps.bpm).toBeLessThanOrEqual(121)
    expect(steps.grid.meters).toEqual([{ atBeat: 0, beatsPerBar: 4, denominator: 4 }])
    expect(steps.grid.tempoMarkers).toEqual([])
    expect(steps.durationSec).toBeCloseTo(128, 2)
  })

  it('les sections couvrent [0, dernière pulsation] sans trou ni chevauchement', () => {
    expectContiguous(steps)
  })

  it('énergie par pulsation normalisée et kicks en temps', () => {
    const beats = steps.grid.beatTimes.length
    expect(steps.energyPerBeat).toHaveLength(beats - 1)
    expect(Math.max(...steps.energyPerBeat)).toBeCloseTo(1, 6)
    for (const e of steps.energyPerBeat) expect(e).toBeGreaterThanOrEqual(0)
    // Kicks on beats 1 and 3 of each bar: close to even beat positions.
    expect(steps.kicks.length).toBeGreaterThan(100)
    for (const k of steps.kicks) {
      expect(k).toBeGreaterThanOrEqual(0)
      expect(k).toBeLessThanOrEqual(beats - 1)
    }
    const onEven = steps.kicks.filter((k) => Math.abs(k / 2 - Math.round(k / 2)) < 0.1).length
    expect(onEven / steps.kicks.length).toBeGreaterThanOrEqual(0.9)
  })

  it('le silence se replie sur une grille à 120 BPM', () => {
    const r = analyzeSong(silence(20))
    expect(r.usedFallback).toBe(true)
    expect(r.bpm).toBe(120)
    expect(r.mode).toBe('majeur')
    expect(r.suggestedMood).toBe('planant')
    expect(r.sections.length).toBeGreaterThanOrEqual(1)
    expect(r.sections[0].name).toBe('Partie 1')
    expect(r.energyPerBeat.every((e) => e === 0)).toBe(true)
    expectContiguous(r)
  })

  it('repli : parties de 8 mesures', () => {
    const r = analyzeSong(silence(40)) // 80 beats = 20 bars → 3 parts
    expect(r.sections.map((s) => s.name)).toEqual(['Partie 1', 'Partie 2', 'Partie 3'])
    expect(r.sections.map((s) => s.start)).toEqual([0, 32, 64])
    expectContiguous(r)
  })

  it('tempo forcé : les pulsations sont suivies à ce tempo', () => {
    const r = analyzeSong(clickTrack({ bpm: 120, bars: 16 }), { forcedBpm: 120 })
    expect(r.usedFallback).toBe(false)
    expect(r.bpm).toBe(120)
    const t = r.grid.beatTimes
    expect(Math.abs(t[0])).toBeLessThan(0.03)
    expect(Math.abs((t[t.length - 1] - t[0]) / (t.length - 1) - 0.5)).toBeLessThan(0.002)
  })

  it.each([NaN, 0, -60, Infinity])(
    'tempo forcé invalide (%s) ignoré : grille valide',
    (forcedBpm) => {
      for (const audio of [silence(1), clickTrack({ bpm: 120, bars: 8 })]) {
        const r = analyzeSong(audio, { forcedBpm })
        const t = r.grid.beatTimes
        expect(t.length).toBeGreaterThanOrEqual(2)
        for (const x of t) expect(Number.isFinite(x)).toBe(true)
        for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1])
        expect(Number.isFinite(r.bpm) && r.bpm > 0).toBe(true)
        expectContiguous(r)
      }
    }
  )

  it('tempo forcé : grille de repli au tempo demandé sur du silence', () => {
    const r = analyzeSong(silence(20), { forcedBpm: 90 })
    expect(r.usedFallback).toBe(true)
    expect(r.bpm).toBe(90)
    expect(r.grid.beatTimes[1] - r.grid.beatTimes[0]).toBeCloseTo(60 / 90, 9)
  })

  it('intro très calme (−30 dB) : la grille couvre l’intro', () => {
    const r = analyzeSong(loudnessSteps({ bpm: 120, barsPerStep: 8, levels: [0.03, 1] }))
    expect(r.usedFallback).toBe(false)
    expect(r.grid.beatTimes[0]).toBeLessThan(0.6)
    // The DP tracks nothing in the 8-bar intro: those 32 beats are extrapolated and must stay
    // within 20 ms of the true clicks (every 0.5 s from 0 s).
    const intro = r.grid.beatTimes.filter((t) => t < 16)
    expect(intro.length).toBeGreaterThanOrEqual(32)
    for (const t of intro) expect(Math.abs(t - Math.round(t / 0.5) * 0.5)).toBeLessThan(0.02)
    expect(Math.abs(r.grid.beatTimes[0])).toBeLessThan(0.02) // the true first downbeat is at 0 s
    expect(r.bpm).toBeGreaterThanOrEqual(119)
    expect(r.bpm).toBeLessThanOrEqual(121)
    expect(r.grid.beatTimes[r.grid.beatTimes.length - 1]).toBeGreaterThanOrEqual(
      r.durationSec - 0.01
    )
    expectContiguous(r)
  })
})
