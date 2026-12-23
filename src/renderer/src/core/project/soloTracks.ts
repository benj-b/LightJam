import type { FixtureGroup, Id, Program, Track } from '../model/types'

/** The lights in solo: they follow only their own track, and the automatic lighting skips them. */
export function soloFixtures({ tracks }: Program): Set<Id> {
  return new Set(tracks.filter((t) => t.solo).map((t) => t.target.id))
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
