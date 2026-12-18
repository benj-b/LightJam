import { EFFECTS } from '../effects/registry'
import { FIXTURE_TYPES } from '../fixtures/library'
import { MOODS } from '../analysis/mood'
import { newId } from '../model/ids'
import type {
  Clip,
  EffectId,
  Fixture,
  FixtureRole,
  Lane,
  ParamId,
  Program,
  Project,
  RGB,
  Section,
  Track
} from '../model/types'
import { sectionEnergyClasses, type EnergyClass } from './energy'

type Palette = { base: RGB; accent: RGB; peak: RGB }

/** One effect to place in a rule cell; the lane is given by the effect itself. */
interface ClipSpec {
  effectId: EffectId
  params: (p: Palette) => Clip['params']
  /** 'section' (default) covers the whole section; 'first-beat' only its first beat. */
  span?: 'section' | 'first-beat'
}

interface RuleCell {
  clips: ClipSpec[]
  /** Level used when a rhythmic intensity effect is replaced in a free section. */
  freeLevel?: number
}

const level = (v: number): ClipSpec => ({ effectId: 'niveau', params: () => ({ level: v }) })
const color = (key: keyof Palette): ClipSpec => ({
  effectId: 'couleur-fixe',
  params: (p) => ({ color: p[key] })
})
const NONE: RuleCell = { clips: [] }

export const RULES: Record<FixtureRole, Record<EnergyClass, RuleCell>> = {
  face: {
    basse: { clips: [level(0.5), color('base')] },
    moyenne: { clips: [level(0.7), color('base')] },
    haute: {
      clips: [level(0.9), { effectId: 'fondu-couleur', params: (p) => ({ from: p.base, to: p.accent }) }]
    }
  },
  'contre-jour': {
    basse: { clips: [level(0.4), color('accent')] },
    moyenne: { clips: [level(0.6), color('accent')] },
    haute: { clips: [level(1), color('peak')] }
  },
  'mobile-wash': {
    basse: {
      clips: [level(0.4), color('accent'), { effectId: 'position-fixe', params: () => ({ pan: 0, tilt: 0 }) }]
    },
    moyenne: {
      clips: [level(0.7), color('accent'), { effectId: 'cercle', params: () => ({ barsPerTurn: 1 }) }]
    },
    haute: { clips: [level(1), color('peak'), { effectId: 'croises', params: () => ({}) }] }
  },
  'mobile-spot': mobileBeam(),
  'mobile-beam': mobileBeam(),
  strobe: {
    basse: NONE,
    moyenne: NONE,
    haute: { clips: [{ effectId: 'strobe-kicks', params: () => ({}) }, level(1)] }
  },
  blinder: {
    basse: NONE,
    moyenne: NONE,
    haute: { clips: [{ effectId: 'flash', params: () => ({}), span: 'first-beat' }] }
  },
  decor: {
    basse: { clips: [level(0.3), color('base')] },
    moyenne: {
      clips: [{ effectId: 'chenillard', params: () => ({ direction: 'g-d', beatsPerStep: 1 }) }, color('accent')],
      freeLevel: 0.5
    },
    haute: {
      clips: [{ effectId: 'pulsation-temps', params: () => ({}) }, color('peak')],
      freeLevel: 0.8
    }
  }
}

function mobileBeam(): Record<EnergyClass, RuleCell> {
  return {
    basse: NONE,
    moyenne: {
      clips: [level(0.7), color('base'), { effectId: 'balayage', params: () => ({ barsPerSweep: 2 }) }]
    },
    haute: { clips: [level(1), color('peak'), { effectId: 'croises', params: () => ({}) }] }
  }
}

const LANE_ORDER: ParamId[] = ['intensity', 'color', 'colorTemp', 'movement', 'zoom', 'strobe']

/** Rhythmic effects have no clip at all in a free section unless they have a non-rhythmic stand-in. */
function freeSubstitute(spec: ClipSpec, cell: RuleCell): ClipSpec | null {
  if (!EFFECTS[spec.effectId].rhythmic) return spec
  switch (EFFECTS[spec.effectId].param) {
    case 'movement':
      return { effectId: 'position-fixe', params: () => ({ pan: 0, tilt: 0 }) }
    case 'intensity':
      return spec.effectId === 'flash' ? null : level(cell.freeLevel ?? 0.5)
    default:
      return null
  }
}

function buildClip(spec: ClipSpec, section: Section, palette: Palette): Clip {
  const effect = EFFECTS[spec.effectId]
  const length = spec.span === 'first-beat' ? Math.min(1, section.end - section.start) : section.end - section.start
  return {
    id: newId(),
    effectId: spec.effectId,
    start: section.start,
    length,
    params: { ...effect.defaults, ...spec.params(palette) }
  }
}

function makeTrack(
  target: Track['target'],
  members: Fixture[],
  sections: Section[],
  classes: Record<string, EnergyClass>,
  palette: Palette
): Track {
  const role = members[0].role
  const supported = new Set<ParamId>(members.flatMap((f) => FIXTURE_TYPES[f.typeId].params))
  const lanes: Lane[] = LANE_ORDER.filter((p) => supported.has(p)).map((param) => ({
    param,
    clips: [],
    keyframes: []
  }))
  for (const section of sections) {
    if (section.end <= section.start) continue
    const cell = RULES[role][classes[section.id]]
    for (const original of cell.clips) {
      const spec = section.free ? freeSubstitute(original, cell) : original
      if (!spec) continue
      const lane = lanes.find((l) => l.param === EFFECTS[spec.effectId].param)
      if (lane) lane.clips.push(buildClip(spec, section, palette))
    }
  }
  return { id: newId(), target, lanes, expanded: false }
}

export function generateProgram(project: Project): Program {
  const song = project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const palette = MOODS[song.mood].palette
  const classes = sectionEnergyClasses(song)
  const byId = new Map(project.fixtures.map((f) => [f.id, f]))
  const grouped = new Set<string>()
  const tracks: Track[] = []

  for (const group of project.groups) {
    const members = group.fixtureIds
      .filter((id) => !grouped.has(id))
      .map((id) => byId.get(id))
      .filter((f): f is Fixture => f !== undefined)
    members.forEach((f) => grouped.add(f.id))
    if (members.length === 0) continue
    tracks.push(makeTrack({ kind: 'group', id: group.id }, members, song.sections, classes, palette))
  }
  for (const f of project.fixtures) {
    if (grouped.has(f.id)) continue
    tracks.push(makeTrack({ kind: 'fixture', id: f.id }, [f], song.sections, classes, palette))
  }
  return { tracks }
}
