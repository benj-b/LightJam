import type { Id, Song } from '../model/types'

export type EnergyClass = 'basse' | 'moyenne' | 'haute'

const CLASSES: EnergyClass[] = ['basse', 'moyenne', 'haute']

function meanEnergy(song: Song, start: number, end: number): number {
  const from = Math.max(0, Math.floor(start))
  const to = Math.min(song.energyPerBeat.length, Math.ceil(end))
  if (to <= from) return 0
  let sum = 0
  for (let i = from; i < to; i++) sum += song.energyPerBeat[i]
  return sum / (to - from)
}

/**
 * Classifies each section by its mean energy rank (ascending, ties share the lower rank):
 * class = ['basse','moyenne','haute'][floor(3 * rank / n)]. A single section, or all-equal means,
 * give 'moyenne'. Every kind is ranked alike (the special effects use these classes as they are).
 */
export function rankedEnergyClasses(song: Song): Record<Id, EnergyClass> {
  const sections = song.sections
  const n = sections.length
  const means = sections.map((s) => meanEnergy(song, s.start, s.end))
  const allEqual = means.every((m) => m === means[0])
  const result: Record<Id, EnergyClass> = {}
  sections.forEach((s, i) => {
    let cls: EnergyClass = 'moyenne'
    if (n > 1 && !allEqual) {
      const rank = means.filter((m) => m < means[i]).length
      cls = CLASSES[Math.floor((3 * rank) / n)]
    }
    result[s.id] = cls
  })
  return result
}

/** `rankedEnergyClasses`, with the sections of kind intro / outro forced to 'basse'. */
export function sectionEnergyClasses(song: Song): Record<Id, EnergyClass> {
  const result = rankedEnergyClasses(song)
  for (const s of song.sections) if (s.kind === 'intro' || s.kind === 'outro') result[s.id] = 'basse'
  return result
}
