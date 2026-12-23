import type { Program, Project, Track } from '../model/types'
import { withTrack } from '../project/soloTracks'
import { generateProgram } from './generate'

const sameTarget = (a: Track['target'], b: Track['target']): boolean =>
  a.kind === b.kind && a.id === b.id

/**
 * Gives one group, or one light, the automatic lighting that the full generation gives it, and
 * leaves the lines of the others as they are.
 *
 * A line that exists gets new lanes. A group without a line gets one, unfolded, where its first
 * light had its own: as in a full generation, the lines of its lights go (they would hide the
 * group's), except in solo, and those it needs come (the light on the singer in a silence).
 * Unchanged for a light in solo, or when the full generation has nothing for that target.
 */
export function generateLine(project: Project, target: Track['target']): Program {
  const { program, groups } = project
  const current = program.tracks.find((t) => sameTarget(t.target, target))
  if (current?.solo) return program
  const full = generateProgram(project)
  const line = full.tracks.find((t) => sameTarget(t.target, target))
  if (!line) return program
  if (current) {
    const tracks = program.tracks.map((t) => (t === current ? { ...t, lanes: line.lanes } : t))
    return { ...program, tracks }
  }

  const lights = groups.find((g) => target.kind === 'group' && g.id === target.id)?.fixtureIds ?? []
  const own = (t: Track): boolean =>
    !t.solo && t.target.kind === 'fixture' && lights.includes(t.target.id)
  const at = program.tracks.findIndex(own)
  const others = program.tracks.filter((t) => !own(t))
  const place = at < 0 ? others.length : at
  const tracks = [...others.slice(0, place), { ...line, expanded: true }, ...others.slice(place)]
  return {
    ...program,
    tracks: full.tracks.filter(own).reduce((all, t) => withTrack(all, t, groups), tracks)
  }
}
