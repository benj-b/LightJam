import { soloFixtures, soloGroups, withTrack } from '../project/soloTracks'
import { isPyro, type PyroKind } from '../effects/pyro'
import { EFFECTS } from '../effects/registry'
import { FIXTURE_TYPES } from '../fixtures/library'
import { newId } from '../model/ids'
import { leadGuitarist, leadSinger } from '../model/memberLook'
import type {
  Beat,
  BeatGrid,
  Clip,
  Fixture,
  FixtureRole,
  Lane,
  Member,
  MoodId,
  ParamId,
  Program,
  Project,
  Section,
  Song,
  Track,
  Vec3
} from '../model/types'
import { barAt, barStartBeat, beatsPerBarAt, feltBeat } from '../time/beatGrid'
import { aimAt, DOUCHE_AIM_HEIGHT, SEATED_AIM_HEIGHT, SOLO_AIM_HEIGHT } from './aim'
import { allowedCell, allowedClips, type AllowCtx } from './allowed'
import { sectionEnergyClasses, type EnergyClass } from './energy'
import { sectionMoods, songInMood } from './moods'
import { paletteFor, type Palette } from './palette'
import { pyroClips } from './pyro'
import { hashString, mixSeeds, seeded } from './random'
import { chorusRank, signedCell } from './signatures'
import {
  accentBefore,
  color,
  GENRE_STYLES,
  KIND_RULES,
  level,
  phraseBars,
  type Accent,
  type ClipSpec,
  type GenreStyle,
  type KindCell,
  type SpecCtx
} from './styles'

const EPS = 1e-6

// ---------------------------------------------------------------------------------------------
// Phase 1 energy rules, still used by sections of kind 'autre'.

interface RuleCell {
  clips: ClipSpec[]
  /** Level used when a rhythmic intensity effect is replaced in a free section. */
  freeLevel?: number
}

const NONE: RuleCell = { clips: [] }

export const RULES: Record<FixtureRole, Record<EnergyClass, RuleCell>> = {
  face: {
    basse: { clips: [level(0.5), color('base')] },
    moyenne: { clips: [level(0.7), color('base')] },
    haute: {
      clips: [
        level(0.9),
        { effectId: 'fondu-couleur', params: (c) => ({ from: c.palette.base, to: c.palette.accent }) }
      ]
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
  },
  // Special effects: never by these rules (their shots are added separately).
  pyro: { basse: NONE, moyenne: NONE, haute: NONE }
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

/** Rhythmic effects have no clip at all in a free section unless they have a non-rhythmic stand-in. */
function freeSubstitute(spec: ClipSpec, freeLevel: number): ClipSpec | null {
  if (!EFFECTS[spec.effectId].rhythmic) return spec
  switch (EFFECTS[spec.effectId].param) {
    case 'movement':
      return { effectId: 'position-fixe', params: () => ({ pan: 0, tilt: 0 }) }
    case 'intensity':
      return spec.effectId === 'flash' ? null : level(freeLevel)
    default:
      return null
  }
}

// ---------------------------------------------------------------------------------------------
// Phrases.

/** Grid beat whose felt position is `felt`, searched in [lo, hi] (felt beats grow with grid beats). */
function gridBeatAtFelt(grid: BeatGrid, felt: number, lo: Beat, hi: Beat): Beat {
  if (feltBeat(grid, lo) >= felt) return lo
  if (feltBeat(grid, hi) <= felt) return hi
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (feltBeat(grid, mid) < felt) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Grid bars of a section, clipped to it. */
function sectionBars(grid: BeatGrid, section: Section): [Beat, Beat][] {
  const cuts = [section.start]
  let bar = barAt(grid, section.start).bar + 1
  for (let b = barStartBeat(grid, bar); b < section.end - EPS; b = barStartBeat(grid, ++bar)) {
    if (b > section.start + EPS) cuts.push(b)
  }
  cuts.push(section.end)
  const bars: [Beat, Beat][] = []
  for (let i = 0; i + 1 < cuts.length; i++) bars.push([cuts[i], cuts[i + 1]])
  return bars
}

/**
 * Cuts a section into phrases of `bars` felt bars, following the grid's meters. A felt bar is
 * `beatsPerBar` felt beats of the meter where the phrase starts (spec §9: a half-time section
 * counts one felt beat for two grid beats). Phrases start on grid bars. A bar shorter than that
 * meter (a downbeat realignment, a bar cut by the section edge) counts for its share, and right
 * after a full phrase it stays in it. The last phrase may be shorter.
 */
export function sectionPhrases(grid: BeatGrid, section: Section, bars: number): [Beat, Beat][] {
  const list = sectionBars(grid, section)
  const phrases: [Beat, Beat][] = []
  let i = 0
  while (i < list.length) {
    const from = list[i][0]
    const bpb = beatsPerBarAt(grid, from)
    let count = 0
    while (i < list.length && count < bars - EPS) {
      const [a, b] = list[i++]
      count += (feltBeat(grid, b) - feltBeat(grid, a)) / bpb
    }
    while (i < list.length && list[i][1] - list[i][0] < bpb - EPS) i++
    phrases.push([from, list[i - 1][1]])
  }
  return phrases
}

/** Start of the last felt bar of a section; null when the section is not longer than one bar. */
function lastBarStart(grid: BeatGrid, section: Section): Beat | null {
  const bpb = beatsPerBarAt(grid, section.end - EPS)
  const at = gridBeatAtFelt(grid, feltBeat(grid, section.end) - bpb, section.start, section.end)
  // The search is approximate: land exactly on a grid beat when it is one.
  const snapped = Math.abs(at - Math.round(at)) < 1e-4 ? Math.round(at) : at
  return snapped > section.start + EPS ? snapped : null
}

// ---------------------------------------------------------------------------------------------
// Tracks.

const LANE_ORDER: ParamId[] = ['intensity', 'color', 'colorTemp', 'movement', 'zoom', 'strobe', 'tir']

interface Plan {
  track: Track
  role: FixtureRole
  /**
   * Gets the rules of its role (group tracks and fixtures outside any group), and one random draw
   * per phrase. Never a special effect's track: adding special effects leaves the other lights as
   * they are.
   */
  regular: boolean
  /** Drives a single fixture. */
  alone: boolean
  /** Set on the track of special effects (keyed on its first fixture's type): gets their shots. */
  pyro?: PyroKind
  /** Set on a fixture's own track. */
  fixture?: Fixture
}

function makeLanes(members: Fixture[]): Lane[] {
  const supported = new Set<ParamId>(members.flatMap((f) => FIXTURE_TYPES[f.typeId].params))
  return LANE_ORDER.filter((p) => supported.has(p)).map((param) => ({ param, clips: [], keyframes: [] }))
}

function place(plan: Plan, spec: ClipSpec, from: Beat, to: Beat, ctx: SpecCtx): void {
  const effect = EFFECTS[spec.effectId]
  const lane = plan.track.lanes.find((l) => l.param === effect.param)
  if (!lane || to - from <= EPS) return
  lane.clips.push({
    id: newId(),
    effectId: spec.effectId,
    start: from,
    length: spec.span === 'first-beat' ? Math.min(1, to - from) : to - from,
    params: { ...effect.defaults, ...spec.params(ctx) }
  })
}

/** Removes [from, to) from a lane: overlapping clips are shortened (or split). */
export function carve(lane: Lane, from: Beat, to: Beat): void {
  const out: Clip[] = []
  for (const c of lane.clips) {
    const end = c.start + c.length
    if (end <= from + EPS || c.start >= to - EPS) {
      out.push(c)
      continue
    }
    if (c.start < from - EPS) out.push({ ...c, length: from - c.start })
    if (end > to + EPS) out.push({ ...c, id: newId(), start: to, length: end - to })
  }
  lane.clips = out
}

function intensityLane(plan: Plan): Lane | undefined {
  return plan.track.lanes.find((l) => l.param === 'intensity')
}

/** Effects whose look depends on the clip length: two back-to-back copies differ from one long clip. */
const LENGTH_DEPENDENT = new Set(['montee', 'descente', 'fondu-couleur', 'flash'])

/** Joins back-to-back identical clips inside a section (a motif repeated over phrases). */
function mergeLane(lane: Lane, sectionStarts: Set<number>): void {
  lane.clips.sort((a, b) => a.start - b.start)
  const out: Clip[] = []
  for (const c of lane.clips) {
    const prev = out[out.length - 1]
    if (
      prev &&
      prev.effectId === c.effectId &&
      !LENGTH_DEPENDENT.has(c.effectId) &&
      Math.abs(prev.start + prev.length - c.start) < EPS &&
      !sectionStarts.has(c.start) &&
      JSON.stringify(prev.params) === JSON.stringify(c.params)
    ) {
      prev.length += c.length
    } else out.push(c)
  }
  lane.clips = out
}

/** Pan / tilt offset (from the rest aim) pointing a fixture at a member, at the given height. */
function aimSpec(fixture: Fixture, m: Member, height: number): ClipSpec {
  const target: Vec3 = { x: m.position.x, y: height, z: m.position.z }
  const a = aimAt(fixture, target)
  return {
    effectId: 'position-fixe',
    params: () => ({ pan: a.pan - fixture.aim.pan, tilt: a.tilt - fixture.aim.tilt })
  }
}

const MONTEE_ROLES: ReadonlySet<FixtureRole> = new Set(['contre-jour', 'mobile-wash', 'mobile-spot', 'mobile-beam', 'decor'])
const FLASH_ROLES: ReadonlySet<FixtureRole> = new Set(['contre-jour', 'strobe', 'blinder'])

// ---------------------------------------------------------------------------------------------

/** Accent at the end of `section` before `next`; null unless `next` follows it with another kind. */
export function endAccent(
  section: Section,
  next: Section | undefined,
  style: GenreStyle
): Accent | null {
  if (!next || Math.abs(next.start - section.end) > EPS || next.kind === section.kind) return null
  return accentBefore(next.kind, style)
}

/**
 * Start of the blackout beat between `section` and `next` (its last beat, never before its
 * start), or null when there is none. The single rule shared by the generator and the per-section
 * write ranges (`sectionWriteRange`).
 */
export function blackoutStart(
  section: Section,
  next: Section | undefined,
  style: GenreStyle
): Beat | null {
  if (!next || endAccent(section, next, style) !== 'coupure') return null
  return Math.max(section.start, next.start - 1)
}

/** Seed of the random draws of one section: the program seed mixed with the section id. */
export function sectionSeed(programSeed: number, sectionId: string): number {
  return mixSeeds(programSeed, hashString(sectionId))
}

/** Picks a motif index for one phrase from one draw, never repeating the previous one. */
function chooseMotif(draw: number, count: number, previous: number): number {
  if (count <= 1) return 0
  if (previous < 0) return Math.floor(draw * count)
  const i = Math.floor(draw * (count - 1))
  return i >= previous ? i + 1 : i
}

export function generateProgram(project: Project): Program {
  const song = project.song
  if (!song) throw new Error('Aucun morceau chargé')
  const grid = song.grid
  const moods = sectionMoods(song)
  const inMood = new Map<MoodId, { song: Song; palette: Palette }>()
  /** The song and its colours in the mood of a section. */
  const seen = ({ id }: Section): { song: Song; palette: Palette } => {
    const mood = moods[id]
    let view = inMood.get(mood)
    if (!view) {
      const own = songInMood(song, mood)
      inMood.set(mood, (view = { song: own, palette: paletteFor(own) }))
    }
    return view
  }
  const style: GenreStyle = GENRE_STYLES[song.genre]
  const classes = sectionEnergyClasses(song)
  const sections = song.sections.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start)

  const refused: ReadonlySet<string> = new Set(song.autoExcluded)
  const allowCtx = ({ role, alone }: Plan, section: Section): AllowCtx => ({
    refused, palette: seen(section).palette, style, role, alone, chorus: section.kind === 'refrain'
  })

  const ranks = chorusRank(sections)
  const rig = new Set(project.fixtures.map((f) => f.role))

  const singer = leadSinger(project.members)
  const guitarist = leadGuitarist(project.members)
  const solo = soloFixtures(project)
  const together = soloGroups(project)
  const free = project.fixtures.filter((f) => !solo.has(f.id))
  const douche =
    singer && sections.some((s) => s.kind === 'silence')
      ? (free.find((f) => f.role === 'mobile-spot') ??
        free.find((f) => f.role === 'mobile-wash'))
      : undefined
  const soloSpots = new Set(
    guitarist && sections.some((s) => s.kind === 'solo')
      ? free.filter((f) => f.role === 'mobile-spot').map((f) => f.id)
      : []
  )

  // Tracks in rig order: groups, then fixtures outside any group, or needing their own aim.
  const byId = new Map(project.fixtures.map((f) => [f.id, f]))
  const grouped = new Set<string>()
  const plans: Plan[] = []
  for (const group of project.groups) {
    if (together.has(group.id)) continue
    const members = group.fixtureIds
      .filter((id) => !grouped.has(id))
      .map((id) => byId.get(id))
      .filter((f): f is Fixture => f !== undefined)
    members.forEach((f) => grouped.add(f.id))
    if (members.length === 0) continue
    plans.push({
      track: { id: newId(), target: { kind: 'group', id: group.id }, lanes: makeLanes(members), expanded: false },
      role: members[0].role,
      regular: !isPyro(members[0].typeId),
      alone: members.length === 1,
      pyro: pyroKind(members[0])
    })
  }
  for (const f of free) {
    const orphan = !grouped.has(f.id)
    if (!orphan && f.id !== douche?.id && !soloSpots.has(f.id)) continue
    plans.push({
      track: { id: newId(), target: { kind: 'fixture', id: f.id }, lanes: makeLanes([f]), expanded: false },
      role: f.role,
      regular: orphan && !isPyro(f.typeId),
      alone: true,
      pyro: orphan ? pyroKind(f) : undefined,
      fixture: f
    })
  }

  // All randomness comes from the project seed and the section: each section draws from its own
  // generator (so its lights do not depend on the other sections, spec §11.3), one draw per phrase
  // for every regular track (in rig order), whatever its rule.
  for (const section of sections) {
    const rng = seeded(sectionSeed(song.programSeed, section.id))
    const { song: own, palette } = seen(section)
    const whole = (k = 0, n = 1): SpecCtx => ({ palette, style, phrase: k, phrases: n })
    const substitute = (spec: ClipSpec, freeLevel = 0.5): ClipSpec | null =>
      section.free ? freeSubstitute(spec, freeLevel) : spec

    if (section.kind === 'autre') {
      for (const plan of plans) {
        if (!plan.regular) continue
        const cell = RULES[plan.role][classes[section.id]]
        for (const original of allowedClips(cell.clips, allowCtx(plan, section))) {
          const spec = substitute(original, cell.freeLevel)
          if (spec) place(plan, spec, section.start, section.end, whole())
        }
      }
      continue
    }

    if (section.kind === 'silence') {
      for (const plan of plans) {
        if (douche && singer && plan.fixture?.id === douche.id) {
          for (const spec of [level(1), color('peak'), aimSpec(douche, singer, singer.instrument === 'batterie' ? SEATED_AIM_HEIGHT : DOUCHE_AIM_HEIGHT)]) {
            place(plan, spec, section.start, section.end, whole())
          }
        } else if (plan.regular) place(plan, level(0), section.start, section.end, whole())
      }
      continue
    }

    const phrases = section.free ? [[section.start, section.end] as [Beat, Beat]] : sectionPhrases(grid, section, phraseBars(section.kind, style))
    const aimSolo = section.kind === 'solo' && guitarist !== undefined && soloSpots.size > 0
    for (const plan of plans) {
      if (aimSolo && guitarist && plan.fixture && soloSpots.has(plan.fixture.id)) {
        place(plan, aimSpec(plan.fixture, guitarist, SOLO_AIM_HEIGHT), section.start, section.end, whole())
      }
      if (!plan.regular) continue
      let cell: KindCell = allowedCell(KIND_RULES[section.kind][plan.role](style), allowCtx(plan, section))
      if (!section.free) {
        const { kind } = section
        cell = signedCell(cell, { ...allowCtx(plan, section), song: own, rig, kind, rank: ranks.get(section.id) })
      }
      if (aimSolo && plan.role === 'mobile-spot') {
        const keep = (s: ClipSpec): boolean => EFFECTS[s.effectId].param !== 'movement'
        cell = { section: cell.section.filter(keep), motifs: cell.motifs.map((m) => m.filter(keep)) }
      }
      for (const original of cell.section) {
        const spec = substitute(original)
        if (spec) place(plan, spec, section.start, section.end, whole())
      }
      let previous = -1
      phrases.forEach(([from, to], k) => {
        const draw = rng()
        if (cell.motifs.length === 0) return
        const count = k === 0 && cell.lead ? cell.lead : cell.motifs.length
        previous = chooseMotif(draw, count, previous)
        for (const original of cell.motifs[previous]) {
          const spec = substitute(original)
          if (spec) place(plan, spec, from, to, whole(k, phrases.length))
        }
      })
    }
  }

  // Section ends: accents on the last bar, then the blackout on the last beat.
  sections.forEach((section, i) => {
    const next = sections[i + 1]
    const { palette } = seen(section)
    let accent = endAccent(section, next, style)
    if (accent === 'flash' && refused.has('flash')) {
      // A rise instead, where the music goes up; nothing elsewhere.
      const up = next?.kind === 'refrain' || next?.kind === 'breakdown'
      accent = up && !section.free ? 'montee' : null
    }
    if (!next || accent === null) return
    const barStart = lastBarStart(grid, section)
    if (section.kind !== 'silence' && barStart !== null) {
      if (accent === 'montee' && section.kind !== 'pre-refrain') {
        for (const plan of plans) {
          const lane = intensityLane(plan)
          if (!plan.regular || !lane || !MONTEE_ROLES.has(plan.role)) continue
          carve(lane, barStart, section.end)
          place(plan, { effectId: 'montee', params: () => ({ from: 0.2, to: 1 }) }, barStart, section.end, {
            palette, style, phrase: 0, phrases: 1
          })
        }
      } else if (accent === 'flash' && !section.free) {
        for (const plan of plans) {
          const lane = intensityLane(plan)
          if (!plan.regular || !lane || !FLASH_ROLES.has(plan.role)) continue
          if (plan.role === 'strobe' && refused.has('strobe-kicks')) continue
          carve(lane, barStart, section.end)
          for (let b = barStart; b < section.end - EPS; b += 1) {
            const spec: ClipSpec = { effectId: 'flash', params: () => ({}) }
            place(plan, spec, b, Math.min(b + 1, section.end), { palette, style, phrase: 0, phrases: 1 })
          }
        }
      }
    }
    const from = blackoutStart(section, next, style)
    if (from !== null) {
      for (const plan of plans) {
        const lane = intensityLane(plan)
        if (!lane) continue
        carve(lane, from, next.start)
        if (plan.regular) place(plan, level(0), from, next.start, { palette, style, phrase: 0, phrases: 1 })
      }
    }
  })

  const sectionStarts = new Set(sections.map((s) => s.start))
  for (const plan of plans) for (const lane of plan.track.lanes) mergeLane(lane, sectionStarts)

  // Special effects, after the regular rules: the shots of each track's kind on its « Tir » lane.
  if (plans.some((p) => p.pyro)) {
    const shots = pyroClips(song)
    for (const plan of plans) {
      const lane = plan.track.lanes.find((l) => l.param === 'tir')
      if (!plan.pyro || !lane) continue
      for (const c of shots) {
        if (c.kind !== plan.pyro || refused.has(c.kind)) continue
        lane.clips.push({
          id: newId(),
          effectId: 'tir',
          start: c.start,
          length: c.length,
          params: { ...c.params }
        })
      }
    }
  }
  // The lights in solo keep what the user gave them.
  const tracks = plans.map((p) => p.track)
  return {
    tracks: project.program.tracks
      .filter((t) => t.solo)
      .reduce((all, t) => withTrack(all, t, project.groups), tracks)
  }
}

function pyroKind(f: Fixture): PyroKind | undefined {
  return isPyro(f.typeId) ? f.typeId : undefined
}
