import { FIXTURE_TYPES } from '../fixtures/library'
import type {
  Beat, Clip, Fixture, FixtureState, Id, Keyframe, Lane, PanTilt, ParamId, ParamValue, Project, RGB, Track
} from '../model/types'
import { beatsPerBarAt, feltBeat } from '../time/beatGrid'
import { aimAt, memberTarget } from '../autoprog/aim'
import { moveAt } from '../stage/moves'
import { leadSinger } from '../model/memberLook'
import { EFFECTS, type EffectCtx } from './registry'

const NO_KICKS: Beat[] = []

function isRGB(v: ParamValue): v is RGB {
  return typeof v === 'object' && 'r' in v
}
function isPanTilt(v: ParamValue): v is PanTilt {
  return typeof v === 'object' && 'pan' in v
}

function ease(u: number): number {
  return u * u * (3 - 2 * u)
}

function lerp(a: ParamValue, b: ParamValue, u: number): ParamValue {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * u
  if (isRGB(a) && isRGB(b)) return { r: a.r + (b.r - a.r) * u, g: a.g + (b.g - a.g) * u, b: a.b + (b.b - a.b) * u }
  if (isPanTilt(a) && isPanTilt(b)) return { pan: a.pan + (b.pan - a.pan) * u, tilt: a.tilt + (b.tilt - a.tilt) * u }
  return a
}

/** Keyframe value at `beat`; undefined before the first keyframe, after an end one, or without any. */
export function keyframeValue(keyframes: Keyframe[], beat: Beat): ParamValue | undefined {
  let prev: Keyframe | undefined
  let next: Keyframe | undefined
  for (const k of keyframes) {
    if (k.beat <= beat) {
      if (!prev || k.beat >= prev.beat) prev = k
    } else if (!next || k.beat < next.beat) next = k
  }
  if (!prev || prev.curve === 'end') return undefined
  if (!next || prev.curve === 'step') return prev.value
  const u = (beat - prev.beat) / (next.beat - prev.beat)
  return lerp(prev.value, next.value, prev.curve === 'ease' ? ease(u) : u)
}

/** Value of a clip at `beat`; undefined for an unknown effect (a file from elsewhere): it is skipped. */
function clipValue(
  project: Project, clip: Clip, beat: Beat, index: number, count: number
): ParamValue | undefined {
  if (!Object.hasOwn(EFFECTS, clip.effectId)) return undefined
  const def = EFFECTS[clip.effectId]
  const song = project.song
  let kicks = NO_KICKS
  if (song && clip.effectId === 'strobe-kicks') {
    const end = clip.start + clip.length
    kicks = []
    for (const k of song.kicks) if (k >= clip.start && k < end) kicks.push(k - clip.start)
  }
  // Rhythmic effects count in felt beats (half-time / double-time); the others use grid beats.
  const grid = song ? song.grid : null
  const felt = (b: Beat): number => (grid && def.rhythmic ? feltBeat(grid, b) : b)
  const clipStart = felt(clip.start)
  if (def.rhythmic && kicks !== NO_KICKS) kicks = kicks.map((k) => felt(k + clip.start) - clipStart)
  const ctx: EffectCtx = {
    t: felt(beat) - clipStart,
    length: felt(clip.start + clip.length) - clipStart,
    gridLength: clip.length,
    beatsPerBar: song ? beatsPerBarAt(song.grid, clip.start) : 4,
    index,
    count,
    kicksInClip: kicks,
    params: { ...def.defaults, ...clip.params }
  }
  return def.evaluate(ctx)
}

/** Pan / tilt of a light put on a musician, wherever they go (the singer when none is chosen); undefined without them. */
function aimedAt(
  project: Project, { params }: Clip, fixture: Fixture, beat: Beat
): PanTilt | undefined {
  const { members } = project
  const m = params.membre
    ? members.find((x) => x.id === params.membre)
    : (leadSinger(members) ?? members[0])
  return m && aimAt(fixture, memberTarget(m, moveAt(project, m.id, beat) ?? undefined))
}

/** Value of one lane at `beat`: last covering clip wins, else keyframes; undefined when the lane does not respond. */
function laneValue(
  project: Project, lane: Lane, beat: Beat, index: number, count: number, fixture: Fixture | null
): ParamValue | undefined {
  for (let i = lane.clips.length - 1; i >= 0; i--) {
    const c = lane.clips[i]
    if (beat >= c.start && beat < c.start + c.length) {
      if (c.effectId === 'viser') {
        const at = fixture && aimedAt(project, c, fixture, beat)
        if (at) return at
        continue
      }
      const v = clipValue(project, c, beat, index, count)
      if (v === undefined) continue
      // Movement clips are offsets from the rest aim; keyframes are absolute.
      if (fixture && isPanTilt(v))
        return { pan: fixture.aim.pan + v.pan, tilt: fixture.aim.tilt + v.tilt }
      return v
    }
  }
  return keyframeValue(lane.keyframes, beat)
}

interface Source { track: Track; index: number; count: number }

function resolve(
  project: Project, sources: Source[], param: ParamId, beat: Beat, fixture: Fixture | null
): ParamValue | undefined {
  // Sources are ordered by priority (ascending); the last one that responds wins.
  for (let s = sources.length - 1; s >= 0; s--) {
    const { track, index, count } = sources[s]
    for (let l = track.lanes.length - 1; l >= 0; l--) {
      const lane = track.lanes[l]
      if (lane.param !== param) continue
      const v = laneValue(project, lane, beat, index, count, fixture)
      if (v !== undefined) return v
    }
  }
  return undefined
}

export function evaluateFixtureState(project: Project, fixtureId: Id, beat: Beat): FixtureState {
  let fixture: Fixture | undefined
  for (const f of project.fixtures) if (f.id === fixtureId) { fixture = f; break }
  // An unknown fixture type is skipped like a missing fixture.
  if (fixture && !Object.hasOwn(FIXTURE_TYPES, fixture.typeId)) fixture = undefined
  const beam = fixture ? FIXTURE_TYPES[fixture.typeId].beamAngle : { min: 0, max: 0 }
  const aim = fixture ? fixture.aim : { pan: 0, tilt: 0 }
  const state: FixtureState = {
    intensity: 0,
    color: { r: 1, g: 1, b: 1 },
    colorTemp: null,
    pan: aim.pan,
    tilt: aim.tilt,
    zoom: (beam.min + beam.max) / 2,
    strobeHz: 0,
    tir: 0
  }
  if (!fixture) return state

  // Group tracks first (in program order), then the fixture's own tracks: later = higher priority.
  const group: Source[] = []
  const own: Source[] = []
  let solo = false
  let soloGroup = false
  for (const track of project.program.tracks) {
    if (track.target.kind === 'fixture') {
      if (track.target.id !== fixtureId) continue
      own.push({ track, index: 0, count: 1 })
      if (track.solo) solo = true
    } else {
      const g = project.groups.find((x) => x.id === track.target.id)
      if (!g) continue
      const index = g.fixtureIds.indexOf(fixtureId)
      if (index < 0) continue
      group.push({ track, index, count: g.fixtureIds.length })
      if (track.solo) soloGroup = true
    }
  }
  if (group.length === 0 && own.length === 0) return state
  // In solo, alone or with others: nothing comes from its other groups.
  const sources = solo
    ? own
    : (soloGroup ? group.filter((s) => s.track.solo) : group).concat(own)

  const intensity = resolve(project, sources, 'intensity', beat, null)
  if (typeof intensity === 'number') state.intensity = intensity
  const color = resolve(project, sources, 'color', beat, null)
  if (color && isRGB(color)) state.color = color
  const temp = resolve(project, sources, 'colorTemp', beat, null)
  if (typeof temp === 'number') state.colorTemp = temp
  const move = resolve(project, sources, 'movement', beat, fixture)
  if (move && isPanTilt(move)) { state.pan = move.pan; state.tilt = move.tilt }
  const zoom = resolve(project, sources, 'zoom', beat, null)
  if (typeof zoom === 'number') state.zoom = zoom
  const strobe = resolve(project, sources, 'strobe', beat, null)
  if (typeof strobe === 'number') state.strobeHz = strobe
  const tir = resolve(project, sources, 'tir', beat, null)
  if (typeof tir === 'number') state.tir = tir
  return state
}
