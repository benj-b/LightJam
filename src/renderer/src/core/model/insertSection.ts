import { restOfShot } from '../camera/pose'
import { kindName } from '../analysis/sections'
import { beatsPerBarAt } from '../time/beatGrid'
import { newId } from './ids'
import type { Beat, BeatGrid, Section, SectionKind } from './types'

const EPS = 1e-6

/** True when [start, end) lasts at least one bar of the meter at `start`. */
function atLeastOneBar(grid: BeatGrid, start: Beat, end: Beat): boolean {
  return end - start >= beatsPerBarAt(grid, start) - EPS
}

/** True when `name` is an automatic name of `kind`: its label, possibly numbered (« Refrain 2 »). */
function isAutomaticName(name: string, kind: SectionKind): boolean {
  const label = kindName(kind, 1, 1)
  if (!name.startsWith(label)) return false
  return /^( \d+)?$/.test(name.slice(label.length))
}

/**
 * Inserts a section of `kind` over [startBeat, endBeat), clamped to the song (the extent of
 * `sections`). The sections it overlaps are shortened, those it covers entirely disappear, and a
 * section cut in two keeps its id on the left (the right part is « <name> (suite) », as a split).
 * A neighbour piece shorter than one bar is absorbed by the new section, so every section it
 * touches stays at least one bar long. The new section is not free. A null `name` names it per
 * kind, as the analysis does: the sections of that kind with an automatic name (« Refrain »,
 * « Refrain 2 »), the new one included, are numbered again in time order; other names are kept.
 * Pure: returns new sections, in time order.
 * Throws when the new section would be shorter than one bar.
 */
export function insertSection(
  sections: Section[],
  startBeat: Beat,
  endBeat: Beat,
  kind: SectionKind,
  name: string | null,
  grid: BeatGrid
): Section[] {
  const sorted = sections.map((s) => ({ ...s })).sort((a, b) => a.start - b.start)
  if (sorted.length === 0) throw new Error('Aucune section')
  let start = Math.max(startBeat, sorted[0].start)
  let end = Math.min(endBeat, sorted[sorted.length - 1].end)
  if (!(end > start) || !atLeastOneBar(grid, start, end)) throw new Error("Moins d'une mesure")

  const left = sorted.find((s) => s.start < start - EPS && s.end > start + EPS)
  if (left && !atLeastOneBar(grid, left.start, start)) start = left.start
  const right = sorted.find((s) => s.start < end - EPS && s.end > end + EPS)
  if (right && !atLeastOneBar(grid, end, right.end)) end = right.end

  const fresh: Section = { id: newId(), name: name ?? '', kind, start, end, free: false }
  const out: Section[] = []
  for (const s of sorted) {
    if (s.end <= start + EPS || s.start >= end - EPS) {
      out.push(s)
      continue
    }
    if (s.start < start - EPS) out.push({ ...s, end: start })
    if (s.end > end + EPS) {
      const cut = s.start < start - EPS
      out.push(
        cut
          ? {
              ...s,
              id: newId(),
              name: `${s.name} (suite)`,
              start: end,
              ...(s.shot ? { shot: restOfShot(s.shot) } : {})
            }
          : { ...s, start: end }
      )
    }
  }
  out.push(fresh)
  out.sort((a, b) => a.start - b.start)
  if (name === null) {
    const auto = out.filter(
      (s) => s.kind === kind && (s === fresh || isAutomaticName(s.name, kind))
    )
    auto.forEach((s, i) => {
      s.name = kindName(kind, i + 1, auto.length)
    })
  }
  return out
}
