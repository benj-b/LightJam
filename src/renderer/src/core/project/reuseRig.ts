import type { Project } from '../model/types'
import { newId } from '../model/ids'

/** New song project reusing another project's rig. Member, fixture and group ids are kept on purpose. */
export function newSongProjectFromRig(source: Project, name: string): Project {
  const rig = structuredClone({
    stage: source.stage,
    members: source.members,
    fixtures: source.fixtures,
    groups: source.groups
  })
  return {
    schemaVersion: source.schemaVersion,
    id: newId(),
    name,
    ...rig,
    song: null,
    program: { tracks: [] },
    ui: { lastTab: 'scene', quality: source.ui.quality }
  }
}
