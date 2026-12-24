import type { CrowdMode, GenreId, Id, Section, Song } from '../model/types'
import { CALM_MOODS } from '../analysis/mood'
import { sectionEnergyClasses } from '../autoprog/energy'
import { sectionMoods } from '../autoprog/moods'
import { beatToSeconds, feelMarkers, feltBeatWith } from '../time/beatGrid'

/** What the crowd and the band do in each section, from the genre, the mood and the section. */

export const CROWD_MODES: { id: CrowdMode; label: string }[] = [
  { id: 'danse', label: 'Danse' },
  { id: 'headbang', label: 'Headbang' },
  { id: 'mosh-pit', label: 'Mosh pit' },
  { id: 'circle-pit', label: 'Circle pit' },
  { id: 'wall-of-death', label: 'Wall of death' },
  { id: 'lumieres', label: 'Lumières' },
  { id: 'calme', label: 'Calme' }
]

const MODE_IDS: ReadonlySet<string> = new Set(CROWD_MODES.map((m) => m.id))

export function isCrowdMode(v: unknown): v is CrowdMode {
  return typeof v === 'string' && MODE_IDS.has(v)
}

export interface SectionScene {
  /** What the crowd does: the user's choice, else `auto`. */
  crowd: CrowdMode
  /** The automatic choice. */
  auto: CrowdMode
  /** People carried over the heads toward the stage. */
  slams: boolean
  /** Headbang of the band: 0 (none), 0.45, 0.75 or 1. */
  band: number
  /** Felt beats per head stroke: 2 on a fast song. */
  nodBeats: 1 | 2
  /** Felt beats before the section during which the crowd splits (0 unless `wall-of-death`). */
  wallLead: number
}

export const DEFAULT_SCENE: Readonly<SectionScene> = {
  crowd: 'danse',
  auto: 'danse',
  slams: false,
  band: 0,
  nodBeats: 1,
  wallLead: 0
}

/** Above this felt tempo a head nods every other beat. */
const FAST_BPM = 150
/** The crowd splits this many felt beats before a wall of death; under the minimum it cannot. */
const WALL_LEAD = 8
const WALL_MIN_LEAD = 4

const headbangs = (genre: GenreId): genre is 'metal' | 'rock' => genre === 'metal' || genre === 'rock'

/** One scene per section, by section id. */
export function sectionScenes(song: Song): Record<Id, SectionScene> {
  const energy = sectionEnergyClasses(song)
  const moods = sectionMoods(song)
  const feel = feelMarkers(song.grid)
  const felt = (beat: number): number => feltBeatWith(feel, beat)
  const usable = song.grid.beatTimes.length >= 2
  const sections = [...song.sections].sort((a, b) => a.start - b.start)
  const out: Record<Id, SectionScene> = {}
  let breakdowns = 0
  let refrains = 0
  let prev: Section | null = null

  for (const s of sections) {
    const before = prev && prev.end >= s.start - 1e-9 ? felt(s.start) - felt(prev.start) : 0
    const lead = before >= WALL_MIN_LEAD ? Math.min(WALL_LEAD, before) : 0
    const loud = energy[s.id] === 'haute'
    const scene: SectionScene = { ...DEFAULT_SCENE }

    if (!s.free && headbangs(song.genre)) {
      const metal = song.genre === 'metal'
      if (s.kind === 'breakdown') {
        breakdowns++
        scene.auto = !metal
          ? 'mosh-pit'
          : breakdowns === 1
            ? 'wall-of-death'
            : breakdowns % 2 === 0
              ? 'circle-pit'
              : 'mosh-pit'
        scene.band = metal ? 1 : 0.75
      } else if (loud && (metal || s.kind === 'refrain')) {
        if (!metal) refrains++
        scene.auto = metal || refrains % 2 === 1 ? 'headbang' : 'danse'
        scene.band = metal ? 0.75 : 0.45
        scene.slams = true
      }
    }
    if (scene.auto === 'danse' && scene.band === 0 && !loud && CALM_MOODS.has(moods[s.id])) {
      scene.auto = 'lumieres'
    }
    // Nobody to run at the other side without a few beats to split.
    if (scene.auto === 'wall-of-death' && lead === 0) scene.auto = 'mosh-pit'

    scene.crowd = isCrowdMode(s.crowd) ? s.crowd : scene.auto
    if (scene.crowd === 'wall-of-death' && lead === 0) scene.crowd = 'mosh-pit'
    if (scene.crowd === 'wall-of-death') scene.wallLead = lead
    if (scene.crowd !== 'danse' && scene.crowd !== 'headbang') scene.slams = false

    const seconds = usable ? beatToSeconds(song.grid, s.end) - beatToSeconds(song.grid, s.start) : 0
    if (!s.free && seconds > 0 && ((felt(s.end) - felt(s.start)) * 60) / seconds > FAST_BPM) {
      scene.nodBeats = 2
    }
    out[s.id] = scene
    prev = s
  }
  return out
}
