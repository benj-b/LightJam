import type { Beat, Clip, Id, Lane, ParamId, Program, Project, Track } from '../model/types'
import { blackoutStart, carve, generateProgram } from './generate'
import { isAutoSalvo } from './pyro'
import { GENRE_STYLES } from './styles'

const EPS = 1e-6

interface BeatRange {
  start: Beat
  end: Beat
}

/** Beat ranges whose lights belong to a section: its own extent, and that of its intensity lanes. */
export interface SectionWriteRange extends BeatRange {
  intensity: BeatRange
}

/**
 * Beat ranges whose lights belong to a section. A section preceded by a blackout beat (a breakdown
 * when the genre asks for it, a silence, an outro) owns that beat on the intensity lanes, where the
 * blackout lives: their range starts one beat earlier, and that of the section before ends one beat
 * earlier. The other lanes keep the section's own extent. The ranges of the sections never overlap.
 * The blackout beat is `blackoutStart`, the generator's own rule.
 */
export function sectionWriteRange(project: Project, sectionId: Id): SectionWriteRange {
  const song = project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const style = GENRE_STYLES[song.genre]
  const sections = song.sections.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start)
  const i = sections.findIndex((s) => s.id === sectionId)
  if (i < 0) throw new Error('Section introuvable')
  const section = sections[i]
  const before = i > 0 ? blackoutStart(sections[i - 1], section, style) : null
  const after = blackoutStart(section, sections[i + 1], style)
  return {
    start: section.start,
    end: section.end,
    intensity: { start: before ?? section.start, end: after ?? section.end }
  }
}

function laneRange(range: SectionWriteRange, param: ParamId): BeatRange {
  return param === 'intensity' ? range.intensity : range
}

/** Pieces of `clips` inside [from, to), cut at its bounds. */
export function inside(clips: Clip[], { start: from, end: to }: BeatRange): Clip[] {
  const out: Clip[] = []
  for (const c of clips) {
    const start = Math.max(c.start, from)
    const end = Math.min(c.start + c.length, to)
    if (end - start > EPS) out.push({ ...structuredClone(c), start, length: end - start })
  }
  return out
}

function touches(lane: Lane, { start, end }: BeatRange): boolean {
  return (
    lane.clips.some((c) => c.start + c.length > start + EPS && c.start < end - EPS) ||
    lane.keyframes.some((k) => k.beat >= start - EPS && k.beat < end - EPS)
  )
}

const sameTarget = (a: Track, b: Track): boolean =>
  a.target.kind === b.target.kind && a.target.id === b.target.id

/**
 * Generates the lights of one section only (spec §11.3): on every lane of the current program,
 * the clips and keyframes inside the section's range for that lane (`sectionWriteRange`) are
 * replaced by what the full generation gives there; clips across its bounds are cut at the bound,
 * and everything outside is left as it is (the clips outside keep their order in the lane). A
 * track the full generation has and the program lacks (the douche of a silence, for instance) is
 * added with the clips of the range. When the range gets the generated confetti salvo, the
 * generated salvos outside it are removed from the confetti tracks (one salvo per song, even after
 * the song's structure changed); hand-placed confetti clips stay. The lights in solo keep
 * theirs. Returns the new program; the
 * project is not modified.
 */
export function generateSection(project: Project, sectionId: Id): Program {
  const range = sectionWriteRange(project, sectionId)
  const full = generateProgram(project)
  const used = new Set<Track>()
  const tracks = project.program.tracks.map((track) => {
    const generated = full.tracks.find((t) => !used.has(t) && sameTarget(t, track))
    if (generated) used.add(generated)
    if (track.solo) return track
    if (!generated && !track.lanes.some((l) => touches(l, laneRange(range, l.param)))) return track
    const lanes: Lane[] = track.lanes.map((lane) => {
      const { start, end } = laneRange(range, lane.param)
      const next: Lane = {
        ...lane,
        clips: [...lane.clips],
        // The end of a curve that stops where the section starts belongs to that curve.
        keyframes: lane.keyframes.filter(
          (k) =>
            k.beat < start - EPS ||
            k.beat >= end - EPS ||
            (k.curve === 'end' && k.beat < start + EPS)
        )
      }
      if (lane.param === 'tir' && drivesConfetti(project, track)) {
        // A confetti clip fires at its start only: it is kept whole when it starts outside the range,
        // and goes with the range when it starts inside (carving would leave a piece starting at the bound).
        next.clips = next.clips.filter((c) => !within(c.start, { start, end }))
      } else carve(next, start, end)
      const g = generated?.lanes.find((l) => l.param === lane.param)
      const added = g ? inside(g.clips, { start, end }) : []
      if (added.length > 0) {
        // Before the first clip that starts after the range: the other clips keep their order.
        const at = next.clips.findIndex((c) => c.start >= end - EPS)
        next.clips.splice(at < 0 ? next.clips.length : at, 0, ...added)
      }
      return next
    })
    for (const g of generated?.lanes ?? []) {
      const clips = inside(g.clips, laneRange(range, g.param))
      if (clips.length && !lanes.some((l) => l.param === g.param))
        lanes.push({ param: g.param, clips, keyframes: [] })
    }
    return { ...track, lanes }
  })
  for (const g of full.tracks) {
    if (used.has(g)) continue
    const lanes = g.lanes.map((l) => ({ ...l, clips: inside(l.clips, laneRange(range, l.param)) }))
    if (lanes.some((l) => l.clips.length > 0)) tracks.push({ ...g, lanes })
  }
  const salvoInRange = full.tracks.some((t) =>
    t.lanes.some(
      (l) => l.param === 'tir' && l.clips.some((c) => isAutoSalvo(c) && within(c.start, range))
    )
  )
  return {
    ...project.program,
    tracks: salvoInRange ? dropSalvosOutside(project, tracks, range) : tracks
  }
}

const within = (beat: Beat, { start, end }: BeatRange): boolean =>
  beat >= start - EPS && beat < end - EPS

/** True when the track drives a confetti cannon (alone or through its group). */
export function drivesConfetti(project: Project, track: Track): boolean {
  const ids =
    track.target.kind === 'fixture'
      ? [track.target.id]
      : (project.groups.find((g) => g.id === track.target.id)?.fixtureIds ?? [])
  return ids.some((id) => project.fixtures.some((f) => f.id === id && f.typeId === 'confettis'))
}

/** Removes the generated confetti salvos starting outside `range` from the confetti tracks. */
function dropSalvosOutside(project: Project, tracks: Track[], range: BeatRange): Track[] {
  const cannons = new Set(project.fixtures.filter((f) => f.typeId === 'confettis').map((f) => f.id))
  return tracks.map((track) => {
    if (track.solo) return track
    const ids =
      track.target.kind === 'fixture'
        ? [track.target.id]
        : (project.groups.find((g) => g.id === track.target.id)?.fixtureIds ?? [])
    if (!ids.some((id) => cannons.has(id))) return track
    const stale = (c: Clip): boolean => isAutoSalvo(c) && !within(c.start, range)
    if (!track.lanes.some((l) => l.param === 'tir' && l.clips.some(stale))) return track
    return {
      ...track,
      lanes: track.lanes.map((l) =>
        l.param === 'tir' && l.clips.some(stale)
          ? { ...l, clips: l.clips.filter((c) => !stale(c)) }
          : l
      )
    }
  })
}
