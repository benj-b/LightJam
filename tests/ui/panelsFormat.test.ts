import { describe, expect, it } from 'vitest'
import { formatNumber, hexToRgb, parseNumber, rgbToHex } from '../../src/renderer/src/ui/panels/format'

const hex2 = (v: number): string => v.toString(16).padStart(2, '0')

describe('rgbToHex / hexToRgb', () => {
  it('round-trips every 0..255 value of each channel exactly', () => {
    for (let v = 0; v <= 255; v++) {
      for (const hex of [`#${hex2(v)}0000`, `#00${hex2(v)}00`, `#0000${hex2(v)}`, `#${hex2(v)}${hex2(255 - v)}${hex2(v)}`]) {
        const rgb = hexToRgb(hex)!
        expect(rgbToHex(rgb)).toBe(hex)
      }
      expect(hexToRgb(rgbToHex({ r: v / 255, g: 0, b: 1 }))).toEqual({ r: v / 255, g: 0, b: 1 })
    }
  })

  it('accepts upper case and a missing #, clamps out-of-range channels', () => {
    expect(hexToRgb('FF8000')).toEqual({ r: 1, g: 128 / 255, b: 0 })
    expect(rgbToHex({ r: 1.5, g: -0.2, b: 0.5 })).toBe('#ff0080')
  })

  it('returns null for invalid hex', () => {
    for (const bad of ['', '#', '#fff', '#12345', '#1234567', '#gg0000', 'rouge', '#12 345'])
      expect(hexToRgb(bad)).toBeNull()
  })
})

describe('formatNumber / parseNumber', () => {
  it('shows a decimal comma and reads comma or dot', () => {
    expect(formatNumber(1.256)).toBe('1,26')
    expect(formatNumber(3, 0)).toBe('3')
    expect(parseNumber(' 1,5 ')).toBe(1.5)
    expect(parseNumber('1.5')).toBe(1.5)
    expect(parseNumber('')).toBeNaN()
    expect(parseNumber('abc')).toBeNaN()
  })
})
