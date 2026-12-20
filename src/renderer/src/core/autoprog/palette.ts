import type { RGB, Song } from '../model/types'
import { GENRE_STYLES } from './styles'

export interface Palette {
  /** The song's main colour. */
  base: RGB
  /** Close variants: hue +15°, hue −15°, then a paler and brighter one. */
  near: RGB[]
  /** White or the complementary colour, according to the genre. */
  accent: RGB
  /** White, for strobes, blinders and peaks. */
  peak: RGB
}

const WHITE: RGB = { r: 1, g: 1, b: 1 }
/** Below this saturation a colour has no usable hue: its complementary would be itself. */
const GREY_SATURATION = 0.1

interface HSV { h: number; s: number; v: number }

function toHsv({ r, g, b }: RGB): HSV {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : d / max, v: max }
}

function toRgb({ h, s, v }: HSV): RGB {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = v * s
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = v - c
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return { r: r + m, g: g + m, b: b + m }
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

/** Palette of the generated lighting, derived from the main colour and the genre style (spec §6). */
export function paletteFor(song: Song): Palette {
  const base = { ...song.mainColor }
  const hsv = toHsv(base)
  const near = [
    toRgb({ ...hsv, h: hsv.h + 15 }),
    toRgb({ ...hsv, h: hsv.h - 15 }),
    toRgb({ h: hsv.h, s: clamp01(hsv.s * 0.6), v: clamp01(Math.max(hsv.v, 0.5) * 1.15) })
  ]
  const complementary = hsv.s < GREY_SATURATION ? { ...WHITE } : toRgb({ ...hsv, h: hsv.h + 180 })
  const accent = GENRE_STYLES[song.genre].accent === 'complementaire' ? complementary : { ...WHITE }
  return { base, near, accent, peak: { ...WHITE } }
}
