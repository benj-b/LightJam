import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE, type SectionScene } from '@core/anim/crowdScenes'
import { bandLean, headbangDrop, sceneMix, type BandLean } from '@core/anim/headbang'
import type { Instrument } from '@core/model/types'

const scene = (o: Partial<SectionScene>): SectionScene => ({ ...DEFAULT_SCENE, ...o })
const at = (
  felt: number,
  o: { scene?: SectionScene; prevScene?: SectionScene | null; instrument?: Instrument; mic?: boolean } = {}
): BandLean =>
  bandLean(
    { felt, sectionFeltStart: 16, sectionFeltEnd: 48, scene: o.scene ?? DEFAULT_SCENE, prevScene: o.prevScene ?? null },
    o.instrument ?? 'guitare',
    o.mic ?? false,
    1
  )

describe('headbangDrop', () => {
  it('is down on the beat and up halfway', () => {
    expect(headbangDrop(8, 1)).toBeCloseTo(1, 6)
    expect(headbangDrop(8.5, 1)).toBeCloseTo(0, 6)
    expect(headbangDrop(8, 2)).toBeCloseTo(1, 6)
    expect(headbangDrop(9, 2)).toBeCloseTo(0, 6)
  })
})

describe('sceneMix', () => {
  it('goes from 0 to 1 over 2 felt beats, and is 1 without a previous scene', () => {
    const c = { felt: 16, sectionFeltStart: 16, sectionFeltEnd: 48, scene: DEFAULT_SCENE, prevScene: DEFAULT_SCENE }
    expect(sceneMix(c)).toBe(0)
    expect(sceneMix({ ...c, felt: 17 })).toBeCloseTo(0.5, 6)
    expect(sceneMix({ ...c, felt: 18 })).toBe(1)
    expect(sceneMix({ ...c, prevScene: null })).toBe(1)
    // A shorter section still ends in its own scene.
    expect(sceneMix({ ...c, felt: 17, sectionFeltEnd: 17 })).toBe(1)
  })
})

describe('bandLean', () => {
  const loud = scene({ band: 1 })
  it('keeps the usual nod without headbang', () => {
    expect(at(20)).toEqual({ pitch: 0.28, bend: 0, lift: 1 })
  })
  it('a guitarist bends with its head on the beat, and bounces less', () => {
    const down = at(20, { scene: loud })
    expect(down.pitch).toBeCloseTo(0.9, 6)
    expect(down.bend).toBeCloseTo(0.35, 6)
    expect(down.lift).toBeCloseTo(0.4, 6)
    expect(at(20.5, { scene: loud }).bend).toBeCloseTo(0, 6)
  })
  it('is lighter in a lighter scene and for a keyboardist', () => {
    expect(at(20, { scene: scene({ band: 0.45 }) }).bend).toBeCloseTo(0.35 * 0.45, 6)
    expect(at(20, { scene: loud, instrument: 'clavier' }).bend).toBeCloseTo(0.2, 6)
  })
  it('drummer: head only; singer and anyone at a microphone: the usual nod', () => {
    expect(at(20, { scene: loud, instrument: 'batterie' })).toMatchObject({ pitch: 0.45, bend: 0 })
    for (const o of [{ instrument: 'chant' as const }, { mic: true }, { instrument: 'batterie' as const, mic: true }]) {
      expect(at(20, { scene: loud, ...o })).toEqual({ pitch: 0.28, bend: 0, lift: 1 })
    }
  })
  it('does not jump at a section start, whatever the two scenes', () => {
    const a = scene({ band: 1, nodBeats: 1 })
    const b = scene({ band: 0.45, nodBeats: 2 })
    for (const [from, to] of [[a, b], [b, a], [DEFAULT_SCENE, a], [a, DEFAULT_SCENE]] as const) {
      const before = at(16, { scene: from })
      const after = at(16, { scene: to, prevScene: from })
      expect(after.bend).toBeCloseTo(before.bend, 6)
      expect(after.pitch).toBeCloseTo(before.pitch, 6)
      for (let f = 16; f < 20; f += 0.02) {
        const d = at(f + 0.02, { scene: to, prevScene: from }).bend - at(f, { scene: to, prevScene: from }).bend
        expect(Math.abs(d)).toBeLessThan(0.05)
      }
    }
  })
})
