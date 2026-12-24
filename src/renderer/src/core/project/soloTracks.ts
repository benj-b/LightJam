import type { FixtureGroup, Id, Project, Track } from '../model/types'

/** The groups whose track is in solo: their lights follow it, and none of their other groups. */
export function soloGroups({ program }: Pick<Project, 'program'>): Set<Id> {
  return new Set(
    program.tracks.filter((t) => t.solo && t.target.kind === 'group').map((t) => t.target.id)
  )
}

/** The lights in solo, alone or together: the automatic lighting skips them. */
export function soloFixtures(project: Pick<Project, 'program' | 'groups'>): Set<Id> {
  const groups = soloGroups(project)
  return new Set([
    ...project.program.tracks
      .filter((t) => t.solo && t.target.kind === 'fixture')
      .map((t) => t.target.id),
    ...project.groups.filter((g) => groups.has(g.id)).flatMap((g) => g.fixtureIds)
  ])
}

/** The lights of a group that a group before it has too. */
function sharedLights(groups: FixtureGroup[], groupId: Id): { shared: number; all: number } {
  const at = groups.findIndex((g) => g.id === groupId)
  if (at < 0) return { shared: 0, all: 0 }
  const before = new Set(groups.slice(0, at).flatMap((g) => g.fixtureIds))
  const { fixtureIds } = groups[at]
  return { shared: fixtureIds.filter((id) => before.has(id)).length, all: fixtureIds.length }
}

/** Whether lights of this group also belong to one before it: lights programmed together. */
export function isTogether(groups: FixtureGroup[], groupId: Id): boolean {
  return sharedLights(groups, groupId).shared > 0
}

/** Whether the automatic lighting has a line for this group: not when others have all its lights. */
export function hasAutoLine(groups: FixtureGroup[], groupId: Id): boolean {
  const { shared, all } = sharedLights(groups, groupId)
  return shared < all
}

/** `tracks` with `track` added: a single light goes under its group and the lights already there. */
export function withTrack(tracks: Track[], track: Track, groups: FixtureGroup[]): Track[] {
  const { kind, id } = track.target
  const at =
    kind === 'fixture'
      ? tracks.findIndex(
          (t) =>
            t.target.kind === 'group' &&
            groups.some((g) => g.id === t.target.id && g.fixtureIds.includes(id))
        )
      : -1
  if (at < 0) return [...tracks, track]
  const members = groups.find((g) => g.id === tracks[at].target.id)!.fixtureIds
  let end = at + 1
  while (
    end < tracks.length &&
    tracks[end].target.kind === 'fixture' &&
    members.includes(tracks[end].target.id)
  )
    end++
  return [...tracks.slice(0, end), track, ...tracks.slice(end)]
}
