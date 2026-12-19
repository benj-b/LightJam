import type { RGB } from '@core/model/types'

/** French display of a number: at most `decimals` decimals, decimal comma. */
export function formatNumber(v: number, decimals = 2): string {
  const f = 10 ** decimals
  return String(Math.round(v * f) / f).replace('.', ',')
}

/** Parses « 1,5 » or « 1.5 »; NaN when invalid. */
export function parseNumber(text: string): number {
  const t = text.trim().replace(',', '.')
  return t === '' ? NaN : Number(t)
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

export function rgbToHex(c: RGB): string {
  const h = (v: number): string =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`
}

/** `#rrggbb` → RGB 0..1, or null when the text is not such a colour. */
export function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return null
  return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 }
}
