import { describe, expect, it } from 'vitest'
import { standardMaterial } from '../../src/renderer/src/three/figure/materialCache'

describe('standardMaterial', () => {
  it('returns one shared instance per colour and options', () => {
    const a = standardMaterial('#123456')
    expect(standardMaterial('#123456')).toBe(a)
    expect(standardMaterial('#123456', { flat: true })).toBe(
      standardMaterial('#123456', { flat: true })
    )
    expect(a.color.getHexString()).toBe('123456')
  })

  it('different colours or options give different instances', () => {
    expect(standardMaterial('#123456')).not.toBe(standardMaterial('#654321'))
    expect(standardMaterial('#123456', { flat: true })).not.toBe(standardMaterial('#123456'))
    expect(standardMaterial('#123456', { metal: 0.5 })).not.toBe(standardMaterial('#123456'))
  })

  it('applies the options', () => {
    const m = standardMaterial('#abcdef', { flat: true, metal: 0.3, rough: 0.4 })
    expect(m.flatShading).toBe(true)
    expect(m.metalness).toBeCloseTo(0.3)
    expect(m.roughness).toBeCloseTo(0.4)
  })
})
