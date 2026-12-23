import { describe, it, expect } from 'vitest'
import type { MonoAudio } from '@core/analysis/wav'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import { estimateTempo, likelyTempo, tempoChoices } from '@core/analysis/tempo'
import { trackBeats, findDownbeatPhase } from '@core/analysis/beats'
import { detectKicks } from '@core/analysis/kicks'
import { clickTrack, silence } from '../../helpers/synth'

function rhythm(audio: MonoAudio): { onset: Float32Array; low: Float32Array; hopSec: number } {
  const s = computeSpectra(audio)
  return { onset: spectralFlux(s), low: spectralFlux(s, 30, 150), hopSec: s.hopSec }
}

function nearest(times: number[], t: number): number {
  let best = Infinity
  for (const x of times) best = Math.min(best, Math.abs(x - t))
  return best
}

describe('analyse rythmique', () => {
  const bpm = 120
  const bars = 16
  const track = rhythm(clickTrack({ bpm, bars }))
  const trueBeats = Array.from({ length: bars * 4 }, (_, i) => (i * 60) / bpm)

  it('estime 120 BPM', () => {
    const tempo = estimateTempo(track.onset, track.hopSec)
    expect(tempo).not.toBeNull()
    expect(tempo!).toBeGreaterThanOrEqual(119)
    expect(tempo!).toBeLessThanOrEqual(121)
  })

  it.each([60, 90, 150, 165, 172, 174, 176, 180, 190])('estime %i BPM à ±1,5', (target) => {
    const t = rhythm(clickTrack({ bpm: target, bars: 16 }))
    const tempo = estimateTempo(t.onset, t.hopSec)
    expect(tempo).not.toBeNull()
    expect(Math.abs(tempo! - target)).toBeLessThanOrEqual(1.5)
  })

  it('hi-hat discret à 120 BPM : 120 ou le demi-temps 60', () => {
    // With a quiet hat the kicks on 1 and 3 dominate; half-time is musically acceptable here.
    const t = rhythm(clickTrack({ bpm, bars, hatGain: 0.3 }))
    const tempo = estimateTempo(t.onset, t.hopSec)
    expect(tempo).not.toBeNull()
    const error = Math.min(Math.abs(tempo! - 120), Math.abs(tempo! - 60))
    expect(error).toBeLessThanOrEqual(1.5)
  })

  it('propose la moitié ou le double, et suppose doublé un tempo rapide', () => {
    expect(tempoChoices(186)).toEqual([93, 186])
    expect(tempoChoices(75)).toEqual([75, 150])
    expect(tempoChoices(115)).toEqual([115])
    expect([153, 159, 186].map(likelyTempo)).toEqual([153, 79.5, 93])
  })

  it('renvoie null sur du silence', () => {
    const s = rhythm(silence(10))
    expect(estimateTempo(s.onset, s.hopSec)).toBeNull()
  })

  it('suit les pulsations à moins de 20 ms', () => {
    const beats = trackBeats(track.onset, track.hopSec, 120)
    for (let i = 1; i < beats.length; i++) expect(beats[i]).toBeGreaterThan(beats[i - 1])
    for (const b of beats) expect(nearest(trueBeats, b)).toBeLessThan(0.02)
    const found = trueBeats.filter((t) => nearest(beats, t) < 0.02).length
    expect(found / trueBeats.length).toBeGreaterThanOrEqual(0.95)
  })

  it('aucune pulsation sur une enveloppe nulle', () => {
    expect(trackBeats(new Float32Array(2000), track.hopSec, 120)).toEqual([])
    const s = rhythm(silence(10))
    expect(trackBeats(s.onset, s.hopSec, 120)).toEqual([])
  })

  it('trouve la phase du premier temps sur un clickTrack décalé d’un temps', () => {
    // Drop the first three beats: the track starts on beat 4, so the first downbeat is tracked beat 1.
    const full = clickTrack({ bpm, bars })
    const beatLen = Math.round((60 / bpm) * full.sampleRate)
    const shifted = full.samples.slice(3 * beatLen)
    const t = rhythm({ samples: shifted, sampleRate: full.sampleRate })
    const beats = trackBeats(t.onset, t.hopSec, bpm)
    expect(beats[0]).toBeLessThan(0.02)
    expect(findDownbeatPhase(beats, t.low, t.hopSec, 4)).toBe(1)
  })

  it('la phase du premier temps suit le premier temps réellement suivi', () => {
    const beats = trackBeats(track.onset, track.hopSec, bpm)
    const firstBeatIndex = Math.round(beats[0] / (60 / bpm))
    const expected = (4 - (firstBeatIndex % 4)) % 4
    expect(findDownbeatPhase(beats, track.low, track.hopSec, 4)).toBe(expected)
  })

  it('détecte 2 kicks par mesure (±2)', () => {
    const kicks = detectKicks(track.low, track.hopSec)
    expect(Math.abs(kicks.length - 2 * bars)).toBeLessThanOrEqual(2)
  })
})
