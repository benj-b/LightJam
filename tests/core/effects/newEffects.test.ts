import { describe, expect, it } from 'vitest'
import { EFFECTS } from '@core/effects/registry'
import type { EffectCtx } from '@core/effects/registry'
import type { EffectId, RGB } from '@core/model/types'

const NEW: [EffectId, string, string][] = [
  ['descente', 'Descente', 'intensity'],
  ['vague', 'Vague', 'intensity'],
  ['scintillement', 'Scintillement', 'intensity'],
  ['pair-impair', 'Pair / impair', 'intensity'],
  ['respiration', 'Respiration', 'intensity'],
  ['arc-en-ciel', 'Arc-en-ciel', 'color'],
  ['chenillard-couleurs', 'Chenillard de couleurs', 'color'],
  ['alternance-couleurs', 'Alternance de deux couleurs', 'color'],
  ['huit', 'Huit', 'movement'],
  ['ballyhoo', 'Ballyhoo', 'movement'],
  ['eventail', 'Éventail', 'movement'],
  ['vague-tilt', 'Vague de tilt', 'movement']
]

function ev(id: EffectId, over: Partial<EffectCtx> & { params?: EffectCtx['params'] } = {}) {
  const def = EFFECTS[id]
  return def.evaluate({
    t: 0, length: 8, gridLength: over.length ?? 8, beatsPerBar: 4, index: 0, count: 4, kicksInClip: [],
    ...over, params: { ...def.defaults, ...(over.params ?? {}) }
  })
}
const n = (v: unknown): number => v as number
const c = (v: unknown): RGB => v as RGB
const m = (v: unknown): { pan: number; tilt: number } => v as { pan: number; tilt: number }

describe('new effects', () => {
  it('every new effect is registered with its label and param', () => {
    for (const [id, label, param] of NEW) {
      expect(EFFECTS[id]).toMatchObject({ id, label, param })
    }
    const ids = Object.keys(EFFECTS)
    expect(ids.slice(-12)).toEqual(NEW.map(([id]) => id))
    expect(EFFECTS.descente.defaults).toEqual({ from: 1, to: 0 })
    expect(EFFECTS.vague.defaults).toEqual({ barsPerCycle: 1, depth: 1 })
    expect(EFFECTS.scintillement.defaults).toEqual({ density: 0.3, beatsPerStep: 0.25, fond: 0 })
    expect(EFFECTS['pair-impair'].defaults).toEqual({ beatsPerStep: 1, fond: 0 })
    expect(EFFECTS.respiration.defaults).toEqual({ barsPerCycle: 2, depth: 0.8 })
    expect(EFFECTS['arc-en-ciel'].defaults).toEqual({ barsPerCycle: 4, spread: 0.25 })
    expect(EFFECTS['chenillard-couleurs'].defaults).toEqual({
      color: { r: 1, g: 0, b: 0 }, color2: { r: 0, g: 0, b: 1 }, color3: { r: 1, g: 1, b: 1 },
      nombre: '3', beatsPerStep: 1
    })
    expect(EFFECTS['alternance-couleurs'].defaults).toEqual({
      color: { r: 1, g: 0, b: 0 }, color2: { r: 0, g: 0, b: 1 }, beatsPerStep: 1
    })
    expect(EFFECTS.huit.defaults).toEqual({ barsPerTurn: 2, amplitude: 30, spread: 0 })
    expect(EFFECTS.ballyhoo.defaults).toEqual({ barsPerTurn: 1, amplitude: 45, spread: 0.5 })
    expect(EFFECTS.eventail.defaults).toEqual({ amplitude: 30 })
    expect(EFFECTS['vague-tilt'].defaults).toEqual({ barsPerSweep: 1, amplitude: 20 })
    expect(EFFECTS.eventail.rhythmic).toBe(false)
    expect(EFFECTS.descente.rhythmic).toBe(false)
    expect(EFFECTS.huit.rhythmic).toBe(true)
  })

  it('all new effects give finite values for count 1 and count 6, t from 0 to 8', () => {
    for (const [id] of NEW) {
      for (const count of [1, 6]) {
        for (let index = 0; index < count; index++) {
          for (let t = 0; t <= 8; t += 0.125) {
            const v = ev(id, { t, count, index })
            const nums = typeof v === 'number' ? [v] : Object.values(v as object)
            for (const x of nums) expect(Number.isFinite(x)).toBe(true)
          }
        }
      }
    }
  })

  it('vague peaks on index 0 at t = 0 and on the next fixture later', () => {
    expect(n(ev('vague', { t: 0, index: 0, count: 4 }))).toBeCloseTo(1)
    expect(n(ev('vague', { t: 0, index: 1, count: 4 }))).toBeLessThan(0.6)
    // period 4 beats; index 1 of 4 peaks at t = 1
    expect(n(ev('vague', { t: 1, index: 1, count: 4 }))).toBeCloseTo(1)
  })

  it('scintillement is deterministic and lit about density of the steps', () => {
    const a = n(ev('scintillement', { t: 3.1, index: 2 }))
    expect(n(ev('scintillement', { t: 3.1, index: 2 }))).toBe(a)
    let lit = 0
    const N = 2000
    for (let s = 0; s < N; s++) if (n(ev('scintillement', { t: s * 0.25, index: 1, length: 1000 })) > 0) lit++
    expect(lit / N).toBeGreaterThan(0.25)
    expect(lit / N).toBeLessThan(0.35)
  })

  it('« fond » keeps some light between the flashes, none in clips saved without it', () => {
    expect(n(ev('pair-impair', { t: 0, index: 1, params: { beatsPerStep: 1, fond: 0.4 } }))).toBeCloseTo(0.4, 9)
    expect(n(ev('pair-impair', { t: 0, index: 0, params: { beatsPerStep: 1, fond: 0.4 } }))).toBe(1)
    expect(n(ev('scintillement', { t: 3.1, params: { density: 0, beatsPerStep: 1, fond: 0.5 } }))).toBe(0.5)
    expect(n(ev('pair-impair', { t: 0, index: 1, params: { beatsPerStep: 1 } }))).toBe(0)
  })

  it('pair-impair alternates per step', () => {
    expect(n(ev('pair-impair', { t: 0, index: 0 }))).toBe(1)
    expect(n(ev('pair-impair', { t: 1.2, index: 0 }))).toBe(0)
    expect(n(ev('pair-impair', { t: 0, index: 1 }))).toBe(0)
    expect(n(ev('pair-impair', { t: 1.2, index: 1 }))).toBe(1)
  })

  it('respiration is 1 at t = 0 and 1 - depth at half a cycle', () => {
    expect(n(ev('respiration', { t: 0 }))).toBeCloseTo(1)
    expect(n(ev('respiration', { t: 4 }))).toBeCloseTo(0.2) // P = 8 beats, depth 0.8
    expect(n(ev('respiration', { t: 8 }))).toBeCloseTo(1)
  })

  it('arc-en-ciel is pure red at t = 0, index 0', () => {
    const v = c(ev('arc-en-ciel', { t: 0, index: 0 }))
    expect(v.r).toBeCloseTo(1)
    expect(v.g).toBeCloseTo(0)
    expect(v.b).toBeCloseTo(0)
    const w = c(ev('arc-en-ciel', { t: 4 })) // hue 1/4 of a 16-beat cycle = 0.25 -> yellow-green
    expect(w.g).toBeCloseTo(1)
  })

  it("chenillard-couleurs with nombre '2' never shows color3", () => {
    const params = { nombre: '2' }
    for (let t = 0; t < 8; t += 0.5) {
      for (let index = 0; index < 4; index++) {
        const v = c(ev('chenillard-couleurs', { t, index, params }))
        expect(v).not.toEqual({ r: 1, g: 1, b: 1 })
      }
    }
    expect(c(ev('chenillard-couleurs', { t: 0, index: 2 }))).toEqual({ r: 1, g: 1, b: 1 })
  })

  it('alternance-couleurs swaps every beatsPerStep', () => {
    expect(c(ev('alternance-couleurs', { t: 0.5 }))).toEqual({ r: 1, g: 0, b: 0 })
    expect(c(ev('alternance-couleurs', { t: 1.5, index: 3 }))).toEqual({ r: 0, g: 0, b: 1 })
    expect(c(ev('alternance-couleurs', { t: 2.5 }))).toEqual({ r: 1, g: 0, b: 0 })
  })

  it('eventail spreads pan from -amplitude to +amplitude across the group', () => {
    expect(m(ev('eventail', { index: 0, count: 5 }))).toEqual({ pan: -30, tilt: 0 })
    expect(m(ev('eventail', { index: 2, count: 5 })).pan).toBeCloseTo(0)
    expect(m(ev('eventail', { index: 4, count: 5 }))).toEqual({ pan: 30, tilt: 0 })
    expect(m(ev('eventail', { index: 0, count: 1 })).pan).toBe(0)
  })

  it('vague-tilt keeps pan at 0', () => {
    for (let t = 0; t < 8; t += 0.7) expect(m(ev('vague-tilt', { t, index: 1 })).pan).toBe(0)
    expect(m(ev('vague-tilt', { t: 1, index: 0 })).tilt).toBeCloseTo(20)
  })
})
