import type { Clip, Project, RGB } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'
import { rgbToHex } from './panels/format'

/** Labels of the colour settings of the effects (inspector fields, context menus). */
export const COLOR_LABELS: Record<string, string> = {
  color: 'Couleur',
  from: 'Couleur de départ',
  to: "Couleur d'arrivée",
  color2: 'Deuxième couleur',
  color3: 'Troisième couleur'
}

export function isRGB(v: unknown): v is RGB {
  return typeof v === 'object' && v !== null && 'r' in v && 'g' in v && 'b' in v
}

/**
 * The colour settings of a clip, in the order of its effect's defaults. « Troisième couleur »
 * is left out when the clip uses two colours (the inspector hides it too).
 */
export function clipColorKeys(clip: Clip): string[] {
  if (!Object.prototype.hasOwnProperty.call(EFFECTS, clip.effectId)) return []
  const defaults = EFFECTS[clip.effectId].defaults
  const nombre = clip.params.nombre ?? defaults.nombre
  return Object.keys(defaults).filter(
    (k) => isRGB(defaults[k]) && !(k === 'color3' && nombre === '2')
  )
}

/** The colour a clip uses for `key`: its own setting, else the effect default. */
export function clipColor(clip: Clip, key: string): RGB | null {
  const own = clip.params[key]
  if (isRGB(own)) return own
  if (!Object.prototype.hasOwnProperty.call(EFFECTS, clip.effectId)) return null
  const def = EFFECTS[clip.effectId].defaults[key]
  return isRGB(def) ? def : null
}

export function sameColor(a: RGB, b: RGB): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b
}

/**
 * Colours already used by the song, for the « Couleurs du morceau » row: the main colour
 * first, then the colours of the colour lanes (tracks in program order; in each lane its
 * clips by start, then its keyframes by beat). One per hex value, at most `max`.
 */
export function programColors(project: Project, max = 12): RGB[] {
  const out: RGB[] = []
  const seen = new Set<string>()
  const add = (c: RGB | null): void => {
    if (!c || out.length >= max) return
    const hex = rgbToHex(c)
    if (seen.has(hex)) return
    seen.add(hex)
    out.push(c)
  }
  if (project.song) add(project.song.mainColor)
  for (const track of project.program.tracks) {
    for (const lane of track.lanes) {
      if (lane.param !== 'color') continue
      for (const clip of [...lane.clips].sort((a, b) => a.start - b.start))
        for (const key of clipColorKeys(clip)) add(clipColor(clip, key))
      for (const kf of [...lane.keyframes].sort((a, b) => a.beat - b.beat))
        if (isRGB(kf.value)) add(kf.value)
    }
  }
  return out
}
