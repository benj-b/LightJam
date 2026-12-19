import type { Beat, Clip, Id, Lane, Program, Project, Section, Track } from '../model/types'
import { carve, generateProgram } from './generate'
import { accentBefore, GENRE_STYLES } from './styles'

const EPS = 1e-6

/** True when `next` directly follows `prev` and starts with a blackout beat (accent 'coupure'). */
function ownsBlackoutBefore(prev: Section | undefined, next: Section, project: Project): boolean {
  if (!prev || Math.abs(prev.end - next.start) > EPS || prev.kind === next.kind) return false
  return accentBefore(next.kind, GENRE_STYLES[project.song!.genre]) === 'coupure'
}

/**
 * Beat range whose lights belong to a section. A section preceded by a blackout beat (a breakdown
 * when the genre asks for it, a silence, an outro) owns that beat, so its range starts one beat
 * earlier, and the section before it ends one beat earlier: the ranges of the sections never overlap.
 */
export function sectionWriteRange(project: Project, sectionId: Id): { start: Beat; end: Beat } {
  const song = project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const sections = song.sections.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start)
  const i = sections.findIndex((s) => s.id === sectionId)
  if (i < 0) throw new Error('Section introuvable')
  const section = sections[i]
  const prev = sections[i - 1]
  const next = sections[i + 1]
  // Same blackout beat as the generator: one beat, inside the section before.
  const start = ownsBlackoutBefore(prev, section, project)
    ? Math.max(prev.start, section.start - 1)
    : section.start
  const end =
    next && ownsBlackoutBefore(section, next, project)
      ? Math.max(section.start, next.start - 1)
      : section.end
  return { start, end }
}

/** Pieces of `clips` inside [from, to), cut at its bounds. */
function inside(clips: Clip[], from: Beat, to: Beat): Clip[] {
  const out: Clip[] = []
  for (const c of clips) {
    const start = Math.max(c.start, from)
    const end = Math.min(c.start + c.length, to)
    if (end - start > EPS) out.push({ ...structuredClone(c), start, length: end - start })
  }
  return out
}

const sameTarget = (a: Track, b: Track): boolean =>
  a.target.kind === b.target.kind && a.target.id === b.target.id

/**
 * Generates the lights of one section only (spec §11.3): on every lane of the current program,
 * the clips and keyframes inside the section's range (`sectionWriteRange`) are replaced by what
 * the full generation gives there; clips across its bounds are cut at the bound, and everything
 * outside is left as it is. A track the full generation has and the program lacks (the douche of
 * a silence, for instance) is added with the clips of the range. Returns the new program; the
 * project is not modified.
 */
export function generateSection(project: Project, sectionId: Id): Program {
  const { start, end } = sectionWriteRange(project, sectionId)
  const full = generateProgram(project)
  const used = new Set<Track>()
  const tracks = project.program.tracks.map((track) => {
    const generated = full.tracks.find((t) => !used.has(t) && sameTarget(t, track))
    if (generated) used.add(generated)
    const touched = track.lanes.some(
      (l) =>
        l.clips.some((c) => c.start + c.length > start + EPS && c.start < end - EPS) ||
        l.keyframes.some((k) => k.beat >= start - EPS && k.beat < end - EPS)
    )
    if (!generated && !touched) return track
    const lanes: Lane[] = track.lanes.map((lane) => {
      const next: Lane = {
        ...lane,
        clips: [...lane.clips],
        keyframes: lane.keyframes.filter((k) => k.beat < start - EPS || k.beat >= end - EPS)
      }
      carve(next, start, end)
      const g = generated?.lanes.find((l) => l.param === lane.param)
      if (g) next.clips.push(...inside(g.clips, start, end))
      next.clips.sort((a, b) => a.start - b.start)
      return next
    })
    for (const g of generated?.lanes ?? []) {
      const clips = inside(g.clips, start, end)
      if (clips.length && !lanes.some((l) => l.param === g.param))
        lanes.push({ param: g.param, clips, keyframes: [] })
    }
    return { ...track, lanes }
  })
  for (const g of full.tracks) {
    if (used.has(g)) continue
    const lanes = g.lanes.map((l) => ({ ...l, clips: inside(l.clips, start, end) }))
    if (lanes.some((l) => l.clips.length > 0)) tracks.push({ ...g, lanes })
  }
  return { ...project.program, tracks }
}
