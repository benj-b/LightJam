import type {
  Beat,
  Clip,
  Fixture,
  FixtureRole,
  FixtureTypeId,
  Id,
  Keyframe,
  ParamId,
  ParamValue,
  Project,
  Track
} from '../model/types'
import { AUTO_SALVO } from '../autoprog/pyro'
import { sectionSpot } from '../autoprog/spots'
import { EFFECTS } from '../effects/registry'
import { FIXTURE_TYPES } from '../fixtures/library'

/** A copied clip, with the lane it was copied from. */
export interface ClipboardClip {
  trackId: Id
  param: ParamId
  clip: Clip
}
/** A copied curve point, with the lane it was copied from. */
export interface ClipboardKeyframe {
  trackId: Id
  param: ParamId
  keyframe: Keyframe
}
/** What the lights of a copied track are, to find similar ones in another project. */
export interface ClipboardTrack {
  id: Id
  target: Track['target']
  name: string
  /** Role and type of its first light; null when it has none, or one this version ignores. */
  role: FixtureRole | null
  typeId: FixtureTypeId | null
  /** A single light that belongs to a group (a solo, a spot on the singer). */
  grouped: boolean
}
/** What « Copier » takes from the timeline. */
export interface TimelineClipboard {
  projectId: Id
  /** The tracks of the clips and points, once each. */
  tracks: ClipboardTrack[]
  clips: ClipboardClip[]
  keyframes: ClipboardKeyframe[]
  /** Set when it is the whole lighting of a section: where it was, and how long. */
  part?: { start: Beat; length: Beat }
}

type Target = Track['target']

const FORMAT = 'lightjam-timeline'
const VERSION = 1
const EPS = 1e-6
/** Beats: longer than any song. */
const MAX_PART = 100_000

const PARAMS: readonly ParamId[] = [
  'intensity',
  'color',
  'colorTemp',
  'movement',
  'zoom',
  'strobe',
  'tir'
]
const CURVES: readonly Keyframe['curve'][] = ['linear', 'step', 'ease', 'end']

/** The lights of a target: the fixture itself, or those of the group. */
function fixturesOf(project: Project, target: Target): Fixture[] {
  const ids =
    target.kind === 'fixture'
      ? [target.id]
      : (project.groups.find((g) => g.id === target.id)?.fixtureIds ?? [])
  return project.fixtures.filter((f) => ids.includes(f.id))
}

export function describeTrack(project: Project, { id, target }: Track): ClipboardTrack {
  const named = target.kind === 'group' ? project.groups : project.fixtures
  const first = fixturesOf(project, target)[0]
  return {
    id,
    target: { ...target },
    name: named.find((x) => x.id === target.id)?.name ?? '',
    role: first?.role ?? null,
    typeId: first?.typeId ?? null,
    grouped:
      target.kind === 'fixture' && project.groups.some((g) => g.fixtureIds.includes(target.id))
  }
}

/** Whether one of the lights of `target` has this setting. */
export function supportsParam(project: Project, target: Target, param: ParamId): boolean {
  return fixturesOf(project, target).some((f) => FIXTURE_TYPES[f.typeId].params.includes(param))
}

const same = (a: Target, b: Target): boolean => a.kind === b.kind && a.id === b.id

/** Ways two tracks are alike, closest first. Special effects only match their own kind. */
const ALIKE: ((a: ClipboardTrack, b: ClipboardTrack) => boolean)[] = [
  (a, b) => a.name === b.name && a.typeId === b.typeId,
  (a, b) => a.typeId === b.typeId && a.role === b.role,
  (a, b) => a.role === b.role && a.role !== 'pyro',
  (a, b) => a.typeId === b.typeId
]

/**
 * Where each copied track goes in `project`: its own track or lights when they are there;
 * in another project, else, the lights most like them, each taken once. A single light goes to
 * a single light, never to a whole group; a group goes to a group, else to all the lights
 * alike outside the groups. The tracks that go nowhere are left out.
 */
export function findTargets(project: Project, clipboard: TimelineClipboard): Map<Id, Target[]> {
  const exists = (t: Target): boolean =>
    (t.kind === 'group' ? project.groups : project.fixtures).some((x) => x.id === t.id)
  const found = new Map<Id, Target[]>()
  for (const t of clipboard.tracks) {
    const track = project.program.tracks.find((x) => x.id === t.id)
    if (track) found.set(t.id, [track.target])
    else if (exists(t.target)) found.set(t.id, [t.target])
  }
  if (clipboard.projectId !== project.id) {
    const missing = clipboard.tracks.filter((t) => !found.has(t.id) && t.typeId !== null)
    // The groups first: a light outside them must not land inside one that is pasted too.
    findAlike(
      project,
      clipboard,
      missing.filter((t) => t.target.kind === 'group'),
      found
    )
    findAlike(
      project,
      clipboard,
      missing.filter((t) => t.target.kind === 'fixture'),
      found
    )
  }
  // In the order of the copied tracks.
  return new Map(
    clipboard.tracks.filter((t) => found.has(t.id)).map((t) => [t.id, found.get(t.id)!])
  )
}

/** Adds to `found` the lights of `project` most like each of `tracks` (all groups, or none). */
function findAlike(
  project: Project,
  { clips, keyframes }: TimelineClipboard,
  tracks: ClipboardTrack[],
  found: Map<Id, Target[]>
): void {
  const taken = [...found.values()].flat()
  const pastedGroups = project.groups.filter((g) => taken.some((t) => t.id === g.id))
  const describe = (target: Target): ClipboardTrack =>
    describeTrack(project, { id: '', target, lanes: [], expanded: false })
  const isFree = (t: ClipboardTrack): boolean =>
    t.typeId !== null && !taken.some((x) => same(x, t.target))
  const groups = project.groups.map((g) => describe({ kind: 'group', id: g.id })).filter(isFree)
  let lights = project.fixtures.map((f) => describe({ kind: 'fixture', id: f.id })).filter(isFree)
  const inPastedGroup = (t: ClipboardTrack): boolean =>
    pastedGroups.some((g) => g.fixtureIds.includes(t.target.id))

  for (const alike of ALIKE) {
    for (const t of tracks) {
      if (found.has(t.id)) continue
      const params = [...clips, ...keyframes].filter((x) => x.trackId === t.id).map((x) => x.param)
      const fits = (x: ClipboardTrack): boolean =>
        alike(t, x) &&
        (params.length === 0 || params.some((param) => supportsParam(project, x.target, param)))
      let to: ClipboardTrack[]
      if (t.target.kind === 'group') {
        const group = groups.find(fits)
        if (group) groups.splice(groups.indexOf(group), 1)
        to = group ? [group] : lights.filter((x) => !x.grouped && fits(x))
      } else {
        to = lights.filter((x) => fits(x) && (t.grouped || !inPastedGroup(x))).slice(0, 1)
      }
      if (to.length === 0) continue
      lights = lights.filter((x) => !to.includes(x))
      found.set(
        t.id,
        to.map((x) => x.target)
      )
    }
  }
}

/**
 * The params of a copy of `clip` placed in `project`. A copied generated salvo is hand-placed, so it
 * loses the autoprog marker. A spot on a musician of another band goes to whoever the spots are on
 * where it lands.
 */
export function copiedParams(clip: Clip, { members, song }: Project): Clip['params'] {
  const { membre } = clip.params
  if (clip.effectId === 'viser' && membre && !members.some((m) => m.id === membre)) {
    const { start } = clip
    const section = song?.sections.find((s) => start >= s.start - EPS && start < s.end - EPS)
    const on = section && sectionSpot(section, members)
    return { ...clip.params, membre: on?.id ?? '' }
  }
  if (!(AUTO_SALVO in clip.params)) return clip.params
  const params = { ...clip.params }
  delete params[AUTO_SALVO]
  return params
}

/** Where an item goes, from `findTargets`: only to the lights that have its setting. */
export function targetsFor(
  project: Project,
  found: Map<Id, Target[]>
): (trackId: Id, param: ParamId) => Target[] {
  const own = new Set(project.program.tracks.map((t) => t.id))
  return (trackId, param) =>
    (found.get(trackId) ?? []).filter((t) => own.has(trackId) || supportsParam(project, t, param))
}

/** The clipboard as text, for the other LightJam windows. */
export function clipboardText(clipboard: TimelineClipboard): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, ...clipboard })
}

type Raw = Record<string, unknown>
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBeat = (v: unknown): v is number => isNumber(v) && v >= 0
const isColor = (v: unknown): boolean => isRaw(v) && isNumber(v.r) && isNumber(v.g) && isNumber(v.b)
const raws = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : [])

function isValueOf(param: ParamId, v: unknown): v is ParamValue {
  if (param === 'color') return isColor(v)
  if (param === 'movement') return isRaw(v) && isNumber(v.pan) && isNumber(v.tilt)
  return isNumber(v)
}

function isClip(param: ParamId, c: unknown): c is Clip {
  return (
    isRaw(c) &&
    typeof c.id === 'string' &&
    typeof c.effectId === 'string' &&
    Object.hasOwn(EFFECTS, c.effectId) &&
    EFFECTS[c.effectId as Clip['effectId']].param === param &&
    isBeat(c.start) &&
    isNumber(c.length) &&
    c.length > 0 &&
    isRaw(c.params) &&
    Object.values(c.params).every((v) => isNumber(v) || typeof v === 'string' || isColor(v))
  )
}

function isKeyframe(param: ParamId, k: unknown): k is Keyframe {
  return (
    isRaw(k) &&
    typeof k.id === 'string' &&
    isBeat(k.beat) &&
    CURVES.includes(k.curve as Keyframe['curve']) &&
    isValueOf(param, k.value)
  )
}

function readTrack(t: Raw): ClipboardTrack | null {
  const { id, target, name, role, typeId } = t
  if (typeof id !== 'string' || !isRaw(target) || typeof target.id !== 'string') return null
  if (target.kind !== 'group' && target.kind !== 'fixture') return null
  return {
    id,
    target: { kind: target.kind, id: target.id },
    name: typeof name === 'string' ? name : '',
    role: typeof role === 'string' ? (role as FixtureRole) : null,
    typeId:
      typeof typeId === 'string' && Object.hasOwn(FIXTURE_TYPES, typeId)
        ? (typeId as FixtureTypeId)
        : null,
    grouped: t.grouped === true
  }
}

/**
 * Reads a text made by `clipboardText`, maybe by another version: what cannot be used is left
 * out. Null when nothing is left, or when it is something else.
 */
export function parseClipboard(text: string): TimelineClipboard | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRaw(raw) || raw.format !== FORMAT || raw.version !== VERSION) return null
  if (typeof raw.projectId !== 'string') return null
  const tracks = raws(raw.tracks)
    .map(readTrack)
    .filter((t) => t !== null)
  const known = new Set(tracks.map((t) => t.id))
  const onLane = (x: Raw): x is Raw & { trackId: Id; param: ParamId } =>
    known.has(x.trackId as Id) && PARAMS.includes(x.param as ParamId)
  const clips: ClipboardClip[] = []
  for (const x of raws(raw.clips)) {
    if (onLane(x) && isClip(x.param, x.clip))
      clips.push({ trackId: x.trackId, param: x.param, clip: x.clip })
  }
  const keyframes: ClipboardKeyframe[] = []
  for (const x of raws(raw.keyframes)) {
    if (onLane(x) && isKeyframe(x.param, x.keyframe))
      keyframes.push({ trackId: x.trackId, param: x.param, keyframe: x.keyframe })
  }
  const board = { projectId: raw.projectId, tracks, clips, keyframes }
  if (raw.part === undefined) return clips.length + keyframes.length > 0 ? board : null
  // An unlit part is worth pasting: it puts the lights out.
  const { part } = raw
  if (!isRaw(part) || !isBeat(part.start) || !isNumber(part.length)) return null
  if (part.length < 1 || part.length > MAX_PART) return null
  const from = part.start - EPS
  const to = part.start + part.length + EPS
  if (clips.some(({ clip: c }) => c.start < from || c.start > to)) return null
  if (keyframes.some(({ keyframe: k }) => k.beat < from || k.beat > to)) return null
  return { ...board, part: { start: part.start, length: part.length } }
}
