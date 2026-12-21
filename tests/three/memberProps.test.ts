import { describe, expect, it } from 'vitest'
import { micPlacement } from '../../src/renderer/src/three/figure/memberProps'
import { secondInstrumentPlacement } from '@core/stage/memberSpots'

describe('secondInstrumentPlacement', () => {
  it("puts the instrument about 0.9 m on the musician's side (left = +x)", () => {
    expect(secondInstrumentPlacement('gauche').x).toBeGreaterThan(0.8)
    expect(secondInstrumentPlacement('droite').x).toBeLessThan(-0.8)
    expect(Math.abs(secondInstrumentPlacement('gauche').x)).toBeLessThan(1.0)
  })

  it('turns it slightly toward the musician (its player side, local -z, points at -x on the left)', () => {
    for (const side of ['gauche', 'droite'] as const) {
      const p = secondInstrumentPlacement(side)
      // Local -z in the figure frame: (-sin θ, -cos θ). Its x must point back toward x = 0.
      const towardX = -Math.sin(p.rotationY)
      expect(Math.sign(towardX)).toBe(-Math.sign(p.x))
      const deg = (Math.abs(p.rotationY) * 180) / Math.PI
      expect(deg).toBeGreaterThan(15)
      expect(deg).toBeLessThan(35)
    }
  })

  it('stays clear of the drum kit for a drummer', () => {
    expect(secondInstrumentPlacement('gauche', 'batterie').x).toBeGreaterThan(1.1)
    expect(secondInstrumentPlacement('droite', 'batterie').x).toBeLessThan(-1.1)
  })
})

describe('micPlacement', () => {
  it('a standing guitarist (or bassist, or other) gets a stand in front of them', () => {
    for (const instrument of ['guitare', 'basse', 'autre'] as const) {
      const p = micPlacement(instrument, false)
      expect(p.kind).toBe('stand')
      expect(p.base[2]).toBeGreaterThan(0.3)
      expect(p.base[2]).toBeLessThan(0.6)
      expect(Math.abs(p.mouth[1] - 1.56)).toBeLessThan(0.1)
    }
  })

  it('keyboard: a boom from the side, its base outside the keyboard', () => {
    const p = micPlacement('clavier', false)
    expect(p.kind).toBe('boom')
    expect(Math.abs(p.base[0])).toBeGreaterThanOrEqual(0.6)
    expect(Math.abs(p.mouth[1] - 1.56)).toBeLessThan(0.1)
  })

  it('drums: a boom from the side, its base outside the kit, at the seated mouth height', () => {
    const p = micPlacement('batterie', true)
    expect(p.kind).toBe('boom')
    expect(Math.abs(p.base[0])).toBeGreaterThanOrEqual(0.75)
    expect(Math.abs(p.mouth[1] - 1.14)).toBeLessThan(0.1)
  })

  it('the boom moves to the other side when the second instrument stands on its side', () => {
    const right = micPlacement('clavier', false)
    const avoid = right.base[0] < 0 ? 'droite' : 'gauche'
    const moved = micPlacement('clavier', false, avoid)
    expect(Math.sign(moved.base[0])).toBe(-Math.sign(right.base[0]))
    expect(Math.abs(moved.base[0])).toBeGreaterThanOrEqual(0.6)
  })
})
