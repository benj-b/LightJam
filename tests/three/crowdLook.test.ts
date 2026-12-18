import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { mulberry32 } from '@core/anim/dance'
import {
  MAX_HEIGHT,
  MIN_HEIGHT,
  MODEL_HEIGHT,
  pickClothing,
  pickHair,
  pickLegs,
  personScale
} from '../../src/renderer/src/three/crowdLook'

const luminance = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
const maxChannel = (c: THREE.Color): number => Math.max(c.r, c.g, c.b)

function draws(pick: (rand: () => number, out: THREE.Color) => THREE.Color): THREE.Color[] {
  const rand = mulberry32(11)
  return Array.from({ length: 2000 }, () => pick(rand, new THREE.Color()))
}

describe('crowd colours (linear albedo)', () => {
  it('clothing is dark: about 0.02–0.06 linear, never bright', () => {
    for (const c of draws(pickClothing)) {
      expect(maxChannel(c)).toBeLessThanOrEqual(0.075)
      expect(luminance(c)).toBeGreaterThanOrEqual(0.015)
    }
  })

  it('clothing is desaturated (sRGB HSL saturation at most 0.3)', () => {
    const hsl = { h: 0, s: 0, l: 0 }
    for (const c of draws(pickClothing)) {
      c.getHSL(hsl, THREE.SRGBColorSpace)
      expect(hsl.s).toBeLessThanOrEqual(0.3)
    }
  })

  it('legs are darker than the clothing, hair stays dark', () => {
    for (const c of draws(pickLegs)) expect(maxChannel(c)).toBeLessThanOrEqual(0.045)
    for (const c of draws(pickHair)) expect(maxChannel(c)).toBeLessThanOrEqual(0.075)
  })
})

describe('personScale', () => {
  it('maps to heights between 1.60 and 1.90 m', () => {
    expect(MIN_HEIGHT).toBe(1.6)
    expect(MAX_HEIGHT).toBe(1.9)
    expect(personScale(0) * MODEL_HEIGHT).toBeCloseTo(1.6, 9)
    expect(personScale(1) * MODEL_HEIGHT).toBeCloseTo(1.9, 9)
  })
})
