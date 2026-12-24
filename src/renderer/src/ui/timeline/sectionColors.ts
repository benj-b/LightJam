import type { RGB, Section } from '@core/model/types'
import { SECTION_KINDS } from '@core/model/sectionKinds'
import { hexToRgb, rgbToHex } from '../panels/format'

/** Colours of the sections in the timeline, one after the other: they are only a landmark. */
const LIST = ['#3b5b8c', '#6a4c8c', '#2f7a6a', '#8c5a3b', '#4f6f2f', '#8c3b55']
/** Offered with them, to choose from. */
const MORE = ['#2f6fd0', '#8a4fd8', '#1fa38a', '#d9822b', '#c9a227', '#c0392b']

const rgb = (hex: string): RGB => hexToRgb(hex)!
export const SECTION_SWATCHES: RGB[] = [...LIST, ...MORE].map(rgb)

/** Colour of the section at `index` in the song: the one chosen for it, else that of the list. */
export function sectionColor({ color }: Section, index: number): RGB {
  return color ?? rgb(LIST[index % LIST.length])
}

/** Text that reads on `color`. */
export function textOn({ r, g, b }: RGB): string {
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? '#14161b' : '#f4f4f4'
}

/** The other sections of the same type that have not the colour of `section`. */
export function othersToColor(sections: Section[], section: Section): Section[] {
  const hex = (s: Section): string => rgbToHex(sectionColor(s, sections.indexOf(s)))
  return sections.filter((s) => s.kind === section.kind && hex(s) !== hex(section))
}

export function sameColorLabel({ kind }: Section): string {
  return `Même couleur pour les autres « ${SECTION_KINDS.find((k) => k.id === kind)?.label} »`
}
