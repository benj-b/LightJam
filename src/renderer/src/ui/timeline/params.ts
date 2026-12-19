import type { Beat, ParamId, ParamValue, Project, Track } from '@core/model/types'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { evaluateFixtureState } from '@core/effects/evaluate'

export const PARAM_ORDER: ParamId[] = [
  'intensity',
  'color',
  'colorTemp',
  'movement',
  'zoom',
  'strobe'
]

export const PARAM_LABELS: Record<ParamId, string> = {
  intensity: 'Intensité',
  color: 'Couleur',
  colorTemp: 'Température',
  movement: 'Mouvement',
  zoom: 'Zoom',
  strobe: 'Strobe'
}

/** Display range of numeric params (keyframe curves are drawn inside it). */
export const PARAM_RANGES: Partial<Record<ParamId, { min: number; max: number }>> = {
  intensity: { min: 0, max: 1 },
  colorTemp: { min: 2000, max: 9000 },
  zoom: { min: 0, max: 60 },
  strobe: { min: 0, max: 25 }
}

const PARAM_DEFAULTS: Record<ParamId, ParamValue> = {
  intensity: 1,
  color: { r: 1, g: 1, b: 1 },
  colorTemp: 4000,
  movement: { pan: 0, tilt: 0 },
  zoom: 20,
  strobe: 0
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
  }
}
