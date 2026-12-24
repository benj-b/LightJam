import { MOODS } from '../analysis/mood'
import type { Id, MoodId, RGB, Section, SectionKind, Song } from '../model/types'
import { sectionEnergyClasses, type EnergyClass } from './energy'
import { suggestedMainColor } from './genres'

/** Moods a song can mix. */
export const MAX_MOODS = 3

/** The moods of a song, the main one first. */
export function songMoods({ mood, moreMoods }: Pick<Song, 'mood' | 'moreMoods'>): MoodId[] {
  return [...new Set([mood, ...(moreMoods ?? [])])]
}

/** From the gentlest to the strongest; two alike stay in the order they were chosen in. */
export function byStrength(moods: MoodId[]): MoodId[] {
  return [...moods].sort((a, b) => MOODS[a].crowdEnergy - MOODS[b].crowdEnergy)
}

type Place = 'calm' | 'between' | 'strong'

/** The type of part goes first, so that all the verses are alike, and all the choruses. */
const PLACES: Record<Exclude<SectionKind, 'autre'>, Place> = {
  intro: 'calm',
  couplet: 'calm',
  silence: 'calm',
  outro: 'calm',
  'pre-refrain': 'between',
  pont: 'between',
  solo: 'between',
  refrain: 'strong',
  breakdown: 'strong'
}
const ENERGY_PLACES: Record<EnergyClass, Place> = {
  basse: 'calm',
  moyenne: 'between',
  haute: 'strong'
}

/** The mood the song gives to a section by itself. `sorted`: `byStrength`. */
function autoMood(sorted: MoodId[], { kind }: Section, energy: EnergyClass): MoodId {
  const strongest = sorted[sorted.length - 1]
  const place = kind === 'autre' ? ENERGY_PLACES[energy] : PLACES[kind]
  if (place === 'calm') return sorted[0]
  if (place === 'strong') return strongest
  if (sorted.length > 2) return sorted[1]
  // Two moods only: the energy says which.
  return energy === 'haute' ? strongest : sorted[0]
}

/** The mood each section would have if none was chosen for it. */
export function autoMoods(song: Song): Record<Id, MoodId> {
  const moods = songMoods(song)
  if (moods.length === 1) return Object.fromEntries(song.sections.map((s) => [s.id, song.mood]))
  const sorted = byStrength(moods)
  const energy = sectionEnergyClasses(song)
  return Object.fromEntries(song.sections.map((s) => [s.id, autoMood(sorted, s, energy[s.id])]))
}

/** The mood of each section: the one chosen for it, else its share of those of the song. */
export function sectionMoods(song: Song): Record<Id, MoodId> {
  const auto = autoMoods(song)
  return Object.fromEntries(song.sections.map((s) => [s.id, s.mood ?? auto[s.id]]))
}

/** Main colour of a mood of the song: the song's own for its main mood, else the proposed one. */
export function moodColor(song: Pick<Song, 'mood' | 'genre' | 'mainColor'>, mood: MoodId): RGB {
  return mood === song.mood ? song.mainColor : suggestedMainColor(song.genre, mood)
}

/** The song as a section of this mood sees it. */
export function songInMood(song: Song, mood: MoodId): Song {
  if (mood === song.mood) return song
  return { ...song, mood, mainColor: moodColor(song, mood), mainColorCustom: false }
}
