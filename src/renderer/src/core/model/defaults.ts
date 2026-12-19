import type { Project, Stage, VenueKind } from './types'
import { newId } from './ids'

export const VENUE_PRESETS: Record<
  VenueKind,
  Pick<Stage, 'width' | 'depth' | 'trussHeight'> & { crowdSize: number; audienceDepth: number }
> = {
  club: { width: 6, depth: 4, trussHeight: 3.5, crowdSize: 40, audienceDepth: 6 },
  salle: { width: 10, depth: 7, trussHeight: 6, crowdSize: 150, audienceDepth: 12 },
  'plein-air': { width: 16, depth: 10, trussHeight: 9, crowdSize: 400, audienceDepth: 25 }
}

/** Width of the room (or of the outdoor ground) around a stage. */
export function venueWidth(stage: Pick<Stage, 'width'>): number {
  return Math.max(stage.width + 8, stage.width * 1.8)
}

export function createEmptyProject(name: string, venue: VenueKind = 'salle'): Project {
  const preset = VENUE_PRESETS[venue]
  return {
    schemaVersion: 1,
    id: newId(),
    name,
    stage: {
      venue,
      width: preset.width,
      depth: preset.depth,
      trussHeight: preset.trussHeight,
      haze: 0.4,
      decor: 'noir',
      crowdEnabled: true
    },
    members: [],
    fixtures: [],
    groups: [],
    song: null,
    program: { tracks: [] },
    ui: { lastTab: 'scene', quality: 'moyenne' }
  }
}
