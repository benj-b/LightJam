import type { Beat, ParamId, ParamValue, Project, Track } from '@core/model/types'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { EFFECTS } from '@core/effects/registry'

export const PARAM_ORDER: ParamId[] = [
  'intensity',
  'color',
  'colorTemp',
  'movement',
  'zoom',
  'strobe',
  'tir'
]

export const PARAM_LABELS: Record<ParamId, string> = {
  intensity: 'Intensité',
  color: 'Couleur',
  colorTemp: 'Température',
  movement: 'Mouvement',
  zoom: 'Zoom',
  strobe: 'Strobe',
  tir: 'Tir'
}

/** Display range of numeric params (keyframe curves are drawn inside it). */
export const PARAM_RANGES: Partial<Record<ParamId, { min: number; max: number }>> = {
  intensity: { min: 0, max: 1 },
  colorTemp: { min: 2000, max: 9000 },
  zoom: { min: 0, max: 60 },
  strobe: { min: 0, max: 25 },
  tir: { min: 0, max: 1 }
}

const PARAM_DEFAULTS: Record<ParamId, ParamValue> = {
  intensity: 1,
  color: { r: 1, g: 1, b: 1 },
  colorTemp: 4000,
  movement: { pan: 0, tilt: 0 },
  zoom: 20,
  strobe: 0,
  tir: 0
}

/** Fixtures a track drives: the fixture itself or the members of the group. */
export function trackFixtureIds(project: Project, track: Track): string[] {
  if (track.target.kind === 'fixture') return [track.target.id]
  return project.groups.find((g) => g.id === track.target.id)?.fixtureIds ?? []
}

export function trackLabel(project: Project, track: Track): string {
  const { kind, id } = track.target
  const name =
    kind === 'group'
      ? project.groups.find((g) => g.id === id)?.name
      : project.fixtures.find((f) => f.id === id)?.name
  return name ?? '?'
}

/** Params shown as lanes: those the target fixtures support plus the lanes that already exist. */
export function trackParams(project: Project, track: Track): ParamId[] {
  const set = new Set<ParamId>(track.lanes.map((l) => l.param))
  for (const id of trackFixtureIds(project, track)) {
    const f = project.fixtures.find((x) => x.id === id)
    if (f) for (const p of FIXTURE_TYPES[f.typeId].params) set.add(p)
  }
  return PARAM_ORDER.filter((p) => set.has(p))
}

/** Current value of `param` for the track's (first) fixture at `beat`, or a default. */
export function evaluatedValue(
  project: Project,
  track: Track,
  param: ParamId,
  beat: Beat
): ParamValue {
  const fixtureId = trackFixtureIds(project, track)[0]
  if (!fixtureId || !project.fixtures.some((f) => f.id === fixtureId))
    return structuredClone(PARAM_DEFAULTS[param])
  const s = evaluateFixtureState(project, fixtureId, beat)
  switch (param) {
    case 'intensity':
      return s.intensity
    case 'color':
      return { ...s.color }
    case 'colorTemp':
      return s.colorTemp ?? (PARAM_DEFAULTS.colorTemp as number)
    case 'movement':
      return { pan: s.pan, tilt: s.tilt }
    case 'zoom':
      return s.zoom
    case 'strobe':
      return s.strobeHz
    case 'tir':
      return s.tir
  }
}

/** A block of a collapsed track: the clips of all lanes sharing one span. */
export interface SummaryBlock {
  start: Beat
  length: Beat
  /** Params of the merged clips, in PARAM_ORDER. */
  params: ParamId[]
  /** Effect labels joined with « · ». */
  label: string
  clipIds: string[]
}

/**
 * Clips of every lane of a track as full-height blocks for the collapsed row. Clips with
 * the same span (as the auto-programming makes per section) merge into one labelled block.
 */
export function summaryBlocks(track: Track): SummaryBlock[] {
  const bySpan = new Map<string, SummaryBlock & { labels: string[] }>()
  const lanes = [...track.lanes].sort(
    (a, b) => PARAM_ORDER.indexOf(a.param) - PARAM_ORDER.indexOf(b.param)
  )
  for (const lane of lanes) {
    for (const c of lane.clips) {
      const key = `${c.start}:${c.length}`
      let block = bySpan.get(key)
      if (!block) {
        block = { start: c.start, length: c.length, params: [], label: '', labels: [], clipIds: [] }
        bySpan.set(key, block)
      }
      if (!block.params.includes(lane.param)) block.params.push(lane.param)
      block.labels.push(EFFECTS[c.effectId].label)
      block.clipIds.push(c.id)
    }
  }
  return [...bySpan.values()]
    .sort((a, b) => a.start - b.start || b.length - a.length)
    .map(({ labels, ...b }) => ({ ...b, label: labels.join(' · ') }))
}
