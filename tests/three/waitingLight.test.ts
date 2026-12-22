import { describe, expect, it } from 'vitest'
import type { FixtureState, FixtureTypeId } from '@core/model/types'
import { mixWaiting, type Waiting } from '../../src/renderer/src/three/waitingLight'

const playing = (): FixtureState => ({
  intensity: 1, color: { r: 0, g: 0, b: 1 }, colorTemp: null, pan: 40, tilt: -20, zoom: 50, strobeHz: 8, tir: 0
})
const aim = { pan: 0, tilt: -90 }
const mixed = (k: number, w: Waiting, typeId: FixtureTypeId = 'wash-led', s = playing()): FixtureState =>
  mixWaiting(s, { typeId, aim }, w, k)
const red = { r: 1, g: 0, b: 0 }

describe('the rig while waiting for the next song', () => {
  it('leaves the show alone without it', () => {
    expect(mixed(0, { kind: 'tamisee', color: red })).toEqual(playing())
  })

  it('« tamisée » is low, warm, at the rest aim, without strobe', () => {
    const s = mixed(1, { kind: 'tamisee', color: red })
    expect(s.intensity).toBeGreaterThan(0.05)
    expect(s.intensity).toBeLessThan(0.3)
    expect(s.color.r).toBeGreaterThan(s.color.b)
    expect(s).toMatchObject({ pan: 0, tilt: -90, strobeHz: 0, colorTemp: null })
  })

  it('a beam set wide or narrow by the song comes back to its usual width', () => {
    const at = (zoom: number): number => mixed(1, { kind: 'tamisee', color: red }, 'wash-led', { ...playing(), zoom }).zoom
    expect(at(10)).toBe(at(50))
    expect(mixed(0.5, { kind: 'tamisee', color: red }, 'wash-led', { ...playing(), zoom: 10 }).zoom).toBeCloseTo((10 + at(10)) / 2)
  })

  it('« couleur » is the colour of the next song, stronger; warm until it is known', () => {
    const s = mixed(1, { kind: 'couleur', color: red })
    expect(s.color).toEqual(red)
    expect(s.intensity).toBeGreaterThan(mixed(1, { kind: 'tamisee', color: red }).intensity)
    expect(mixed(1, { kind: 'couleur', color: null }).color.g).toBeGreaterThan(0)
  })

  it('only « public » lights the blinders, which face the audience', () => {
    for (const t of ['blinder', 'strobe'] as const) {
      expect(mixed(1, { kind: 'tamisee', color: red }, t).intensity).toBe(0)
      expect(mixed(1, { kind: 'couleur', color: red }, t).intensity).toBe(0)
    }
    expect(mixed(1, { kind: 'public', color: red }, 'blinder').intensity).toBeGreaterThan(0.2)
  })

  it('a dark lamp takes the waiting colour from the start; a white one keeps its warmth', () => {
    const dark = mixed(0.1, { kind: 'couleur', color: red }, 'wash-led', { ...playing(), intensity: 0 })
    expect(dark.color).toEqual(red)
    const white = mixed(0.01, { kind: 'couleur', color: red }, 'par-led', { ...playing(), colorTemp: 3200 })
    expect(white.colorTemp).toBeNull()
    expect(white.color.r).toBeGreaterThan(0.95)
    expect(white.color.b).toBeLessThan(white.color.g)
    expect(white.color.g).toBeGreaterThan(0.5)
  })
})
