import type {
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
}
/** What « Copier » takes from the timeline. */
export interface TimelineClipboard {
  projectId: Id
  /** The tracks of the clips and points, once each. */
  tracks: ClipboardTrack[]
  clips: ClipboardClip[]
  keyframes: ClipboardKeyframe[]
}

type Target = Track['target']

const FORMAT = 'lightjam-timeline'
const VERSION = 1

const PARAMS: readonly ParamId[] = [
  'intensity',
  'color',
  'colorTemp',
  'movement',
  'zoom',
  'strobe',
  'tir'
]
const CURVES: readonly Keyframe['curve'][] = ['linear', 'step', 'ease']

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
    typeId: first?.typeId ?? null
  }
}

/** Whether one of the lights of `target` has this setting. */
export function supportsParam(project: Project, target: Target, param: ParamId): boolean {
  return fixturesOf(project, target).some((f) => FIXTURE_TYPES[f.typeId].params.includes(param))
}

const same = (a: Target, b: Target): boolean => a.kind === b.kind && a.id === b.id

/** Ways two tracks are alike, closest first. Special effects only match their own kind. */
const ALIKE: ((a: ClipboardTrack, b: ClipboardTrack) => boolean)[] = [
  (a, b) => a.name === b.name && a.typeId === b.typeId && a.target.kind === b.target.kind,
  (a, b) => a.typeId === b.typeId && a.role === b.role && a.target.kind === b.target.kind,
  (a, b) => a.typeId === b.typeId && a.role === b.role,
  (a, b) => a.role === b.role && a.role !== 'pyro',
  (a, b) => a.typeId === b.typeId
]

/**
 * Where each copied track goes in `project`: its own track or lights when they are there;
 * in another project, else, the lights most like them, each taken once. The tracks that go
 * nowhere are left out.
 */
export function findTargets(project: Project, clipboard: TimelineClipboard): Map<Id, Target> {
  const exists = (t: Target): boolean =>
    (t.kind === 'group' ? project.groups : project.fixtures).some((x) => x.id === t.id)
  const found = new Map<Id, Target>()
  for (const t of clipboard.tracks) {
    const track = project.program.tracks.find((x) => x.id === t.id)
    if (track) found.set(t.id, track.target)
    else if (exists(t.target)) found.set(t.id, t.target)
  }
  if (clipboard.projectId === project.id) return order(found, clipboard)

  // The groups, the lights outside them, then what else has a track of its own.
  const grouped = new Set(project.groups.flatMap((g) => g.fixtureIds))
  const targets: Target[] = [
    ...project.groups.map((g) => ({ kind: 'group' as const, id: g.id })),
    ...project.fixtures
      .filter((f) => !grouped.has(f.id))
      .map((f) => ({ kind: 'fixture' as const, id: f.id }))
  ]
  for (const { target } of project.program.tracks) {
    if (exists(target) && !targets.some((t) => same(t, target))) targets.push(target)
  }
  const free = targets
    .filter((t) => ![...found.values()].some((f) => same(f, t)))
    .map((target) => describeTrack(project, { id: '', target, lanes: [], expanded: false }))
    .filter((t) => t.typeId !== null)
  for (const alike of ALIKE) {
    for (const t of clipboard.tracks) {
      if (found.has(t.id) || t.typeId === null) continue
      const i = free.findIndex((x) => alike(t, x))
      if (i >= 0) found.set(t.id, free.splice(i, 1)[0].target)
    }
  }
  return order(found, clipboard)
}

/** `found` in the order of the copied tracks. */
function order(found: Map<Id, Target>, { tracks }: TimelineClipboard): Map<Id, Target> {
  return new Map(tracks.filter((t) => found.has(t.id)).map((t) => [t.id, found.get(t.id)!]))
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
        : null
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
  if (clips.length + keyframes.length === 0) return null
  return { projectId: raw.projectId, tracks, clips, keyframes }
}
