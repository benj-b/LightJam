import { withTrack } from '@core/project/soloTracks'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type {
  AutoEffectId, Beat, Clip, CrowdMode, Fixture, FixtureGroup, FixtureTypeId, Id, Keyframe, Lane, Member, MoodId, ParamId,
  Program, Project, Quality, RGB, Section, SectionPlace, SectionShot, SectionKind, Song, Stage, TabId, TempoMarker, Track, Vec3, SpotColor, SpotEffect
} from '@core/model/types'
import { aimAtMusicians, refreshAims } from '@core/stage/aimMusicians'
import { restOfShot } from '@core/camera/pose'
import { copyName, copyPositions, mirrorPan, mirrorPlaces, withFixtures, withMirrored } from '@core/stage/arrange'
import { createEmptyProject } from '@core/model/defaults'
import { newId } from '@core/model/ids'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { isPyro } from '@core/effects/pyro'
import { EFFECTS } from '@core/effects/registry'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { barAt, barStartBeat, feltRatioAt, removeMeterChange, setMeterFrom, withBarLineAt } from '@core/time/beatGrid'
import { retimeProject } from '@core/time/retime'
import { shiftGrid, type GridShift } from '@core/time/shiftGrid'
import type { AudioTrim } from '@core/analysis/trim'
import { suggestedMainColor } from '@core/autoprog/genres'
import { songMoods } from '@core/autoprog/moods'
import { generateProgram } from '@core/autoprog/generate'
import { generateSection } from '@core/autoprog/generateSection'
import { generateLine } from '@core/autoprog/generateLine'
import { insertSection } from '@core/model/insertSection'
import { changeKind, namesFromKinds } from '@core/model/sectionNames'

export const MAX_HISTORY = 200

/** `trim`: what is kept of the file; absent = all of it. */
export interface AudioData { name: string; bytes: Uint8Array; trim?: AudioTrim }

/** One undo step: the project and the song audio travel together, so they never mismatch. */
export interface HistoryEntry { project: Project; audio: AudioData | null }

export interface ProjectState {
  project: Project
  audio: AudioData | null
  filePath: string | null
  dirty: boolean
  past: HistoryEntry[]
  future: HistoryEntry[]
  /** Incremented by each `loadFrom`: lets the UI reset itself for the newly loaded project. */
  loadGeneration: number

  setStage(patch: Partial<Stage>): void
  addMember(m: Member): void
  updateMember(id: Id, patch: Partial<Member>): void
  removeMember(id: Id): void
  /**
   * « Joue » of a section: whether the member plays its second instrument there (adds or removes
   * the section in `second.sections`). One undo step; nothing when the member has no second
   * instrument, when nothing changes, or (to add) when the song has no such section.
   */
  setMemberPlaysSecond(memberId: Id, sectionId: Id, second: boolean): void
  addFixture(typeId: FixtureTypeId, position: Vec3): Id
  updateFixture(id: Id, patch: Partial<Fixture>): void
  removeFixture(id: Id): void
  /** Changes several lights in one undo step; nothing when none changes. */
  updateFixtures(ids: Id[], change: (f: Fixture) => Partial<Fixture>): void
  /**
   * Whether lights are aimed at the musicians, the singer first. The fixed ones then follow them;
   * the moving ones find them again when the whole lighting is made again. Turning a light by hand
   * ends it.
   */
  followMusicians(ids: Id[], on: boolean): void
  removeFixtures(ids: Id[]): void
  /**
   * Copies lights next to their originals (see `copyPositions`): same settings, same groups, and
   * the lights of their own line, so that a copy lights like its original. Returns the new ids.
   */
  duplicateFixtures(ids: Id[]): Id[]
  /** The same on the other side of the stage, turned the other way; none where a light already is. */
  mirrorFixtures(ids: Id[]): Id[]
  /** Puts several items of the stage at the given places. One undo step. */
  moveItems(moves: { kind: 'member' | 'fixture'; id: Id; position: Vec3 }[]): void
  applyKit(level: KitLevel): void
  createGroup(name: string, fixtureIds: Id[]): Id
  updateGroup(id: Id, patch: Partial<FixtureGroup>): void
  removeGroup(id: Id): void
  setSong(song: Song | null, audio: AudioData | null): void
  updateSong(patch: Partial<Song>): void
  renameSection(id: Id, name: string): void
  moveSectionBoundary(id: Id, newStart: Beat): void
  splitSection(atBeat: Beat): void
  removeSection(id: Id): void
  setSectionFree(id: Id, free: boolean): void
  /** The name follows the kind, unless the user wrote it (see `changeKind`). */
  setSectionKind(id: Id, kind: SectionKind): void
  /** Names every section after its kind, except those the user named (see `namesFromKinds`). */
  nameSectionsFromKinds(): void
  /** What the crowd does in a section; null = automatic. */
  setSectionCrowd(id: Id, mode: CrowdMode | null): void
  /** Mood of a section; null = its share of those of the song. */
  setSectionMood(id: Id, mood: MoodId | null): void
  /** Who the spots of a section are on: a member, 'personne' (nobody) or null (automatic). */
  setSectionSpot(id: Id, spot: Id | null): void
  /** The light of these spots; null = automatic, left out = unchanged. */
  setSectionSpotLook(id: Id, look: { color?: SpotColor | null; effect?: SpotEffect | null }): void
  /** Where a musician goes in a section; null = automatic. */
  setSectionMove(id: Id, memberId: Id, place: SectionPlace | null): void
  /** Colour of the given sections in the timeline; null = that of the list. One undo step. */
  setSectionColor(ids: Id[], color: RGB | null): void
  /** The user's shot of the given sections in the video; null = automatic. One undo step. */
  setSectionShots(ids: Id[], shot: SectionShot | null): void
  /** The moods the song mixes, the main one first (at least one). */
  setMoods(moods: MoodId[]): void
  /** `null` goes back to the colour proposed for the genre and mood (automatic following). */
  setMainColor(rgb: RGB | null): void
  /** Draws a new program seed: the next regeneration gives another variant. */
  newProgramSeed(): void
  setMeter(atBeat: number, beatsPerBar: number, denominator: 2 | 4 | 8): void
  /** Removes a meter change; the meter before it goes on (see `removeMeterChange`). */
  removeMeter(atBeat: number): void
  /** Moves the grid, and all that is placed on it, over the sound (see `shiftGrid`). One undo step. */
  shiftGrid(by: GridShift): void
  addTempoMarker(atBeat: Beat, ratio: number): Id
  removeTempoMarker(id: Id): void
  /**
   * Sets the felt tempo (x0.5 / x2, or 1 to clear it) of a section: a `feel` marker at its start,
   * and a ratio-1 one at its end unless the next section has its own. One undo step.
   */
  setSectionFeel(sectionId: Id, ratio: 0.5 | 1 | 2): void
  /**
   * Same as `setSectionFeel` for any beat range: `hasNext` tells whether something follows
   * `endBeat` (a ratio-1 marker then ends the felt tempo, unless one is already there).
   */
  setRangeFeel(startBeat: Beat, endBeat: Beat, ratio: 0.5 | 1 | 2, hasNext: boolean): void
  /** Moves a tempo marker (`atBeat` >= 0). The grid is untouched. One undo step. */
  moveTempoMarker(id: Id, atBeat: Beat): void
  /** Changes the ratio of a `feel` marker (x0.5 / x1 / x2). One undo step. */
  setTempoMarkerFeel(id: Id, ratio: 0.5 | 1 | 2): void
  /**
   * Replaces the beats of a section by `rangeBeatTimes` (seconds) at tempo `bpm`: everything
   * placed in beats keeps its instant in seconds, and `tempo` markers delimit the section.
   * One undo step.
   */
  applySectionRetrack(sectionId: Id, rangeBeatTimes: number[], bpm: number): void
  /**
   * Same as `applySectionRetrack` for any beat range [startBeat, endBeat), rounded to whole beats.
   * The old beats at both ends stay; the new ones are kept strictly between them, at least half a
   * new beat away. When the new beat count shifts the bar lines after the range, a short bar puts
   * them back (see `withBarLineAt`). `placeStartMarker: false` leaves no `tempo` marker at the
   * start (used when deleting a marker). One undo step.
   */
  applyRangeRetrack(
    startBeat: Beat,
    endBeat: Beat,
    rangeBeatTimes: number[],
    bpm: number,
    opts?: { placeStartMarker?: boolean }
  ): void
  setProgram(p: Program): void
  /** Allows or refuses effects to the automatic lighting; the lights change when regenerated. */
  setAutoEffects(ids: AutoEffectId[], allowed: boolean): void
  regenerateProgram(): void
  /**
   * Inserts a section of `kind` over [startBeat, endBeat) (see `insertSection`: neighbours
   * shortened, covered sections removed, named per kind) and generates the lights of that section
   * only. The « Joue » choices follow the cut (see `inheritPlaysSecond`). One undo step. Returns
   * the new section id, or null (nothing changed) when the range is shorter than one bar.
   */
  addSectionWithLights(startBeat: Beat, endBeat: Beat, kind: SectionKind): Id | null
  /** Generates the lights of one section only (see `generateSection`). One undo step. */
  regenerateSection(id: Id): void
  /**
   * Gives one group or light its automatic lighting, and a line when it has none (see
   * `generateLine`); an empty line when there is no lighting for it. One undo step.
   */
  regenerateLine(target: Track['target']): void
  addClip(trackId: Id, param: ParamId, clip: Clip): void
  updateClip(clipId: Id, patch: Partial<Clip>): void
  /** Gives a setting the same value on several clips (those whose effect has it). One undo step. */
  setClipsParam(clipIds: Id[], key: string, value: Clip['params'][string]): void
  removeClip(clipId: Id): void
  addKeyframe(trackId: Id, param: ParamId, kf: Keyframe): void
  updateKeyframe(id: Id, patch: Partial<Keyframe>): void
  removeKeyframe(id: Id): void
  /**
   * Moves clips and keyframes by `shift` beats; `values`: new values of keyframes, by id. One
   * undo step; nothing when nothing changes.
   */
  shiftTimelineItems(ids: Id[], shift: Beat, values?: Record<Id, number>): void
  /** Display setting: neither dirty nor in the undo history (folding a track is not an edit). */
  toggleTrackExpanded(trackId: Id): void
  addTrackFor(target: Track['target']): Id
  /**
   * Whether a single light, or lights programmed together, follow only that track, or their
   * groups where it says nothing.
   */
  setTrackSolo(trackId: Id, solo: boolean): void
  removeTrack(trackId: Id): void
  /** Display setting: marks the project dirty but is not part of the undo history. */
  setQuality(q: Quality): void
  /** Remembers the open tab: neither dirty nor in the undo history (switching tabs is not an edit). */
  setLastTab(tab: TabId): void
  /**
   * Runs several actions as one undo step. Nothing is recorded when they change nothing;
   * if `fn` throws, the project and the audio are restored and the error is rethrown.
   */
  batch(fn: () => void): void
  undo(): void
  redo(): void
  loadFrom(project: Project, audio: AudioData | null, filePath: string | null): void
  /**
   * Records the saved file path. The project is marked clean unless `saved` (the project that
   * was written) is given and is no longer the current one.
   */
  markSaved(filePath: string | null, saved?: Project): void
}

export type ProjectStore = StoreApi<ProjectState>

const CANCELLED = Symbol('cancelled')

/** Aborts the current mutation: no history entry, project not dirty. */
function cancel(): never {
  throw CANCELLED
}

/** Beat positions closer than this are the same position (positions go through float retiming). */
const BEAT_EPS = 0.01
/** Tempos closer than this (BPM) are the same tempo. */
const BPM_EPS = 0.5

/** Measured tempo (BPM) of the beats `from`..`to` (indices), 0 when there are fewer than two. */
function measuredBpm(beatTimes: number[], from: number, to: number): number {
  const a = Math.max(0, from)
  const b = Math.min(beatTimes.length - 1, to)
  if (b <= a) return 0
  return (60 * (b - a)) / (beatTimes[b] - beatTimes[a])
}

/** Beats averaged to measure the tempo that follows a retracked section. */
const FOLLOWING_TEMPO_BEATS = 8

/** Places the `tempo` markers around a retracked section of a retimed project (mutates `song`). */
function placeTempoBoundaries(
  song: Song,
  section: { start: Beat; end: Beat },
  bpm: number,
  followingBpm: number,
  placeStart = true
): void {
  const markers = song.grid.tempoMarkers
  const base = song.baseBpm
  const startAt = Math.round(section.start)
  const endAt = Math.round(section.end)
  const isTempo = (m: TempoMarker): boolean => m.kind === 'tempo'
  // Tempo before the section: the last tempo marker before it, else the song's base tempo.
  const before = markers.filter((m) => isTempo(m) && Math.round(m.atBeat) < startAt).pop()
  const beforeBpm = before ? before.ratio * base : base
  // Tempo markers inside the section are obsolete (the section now has a single tempo).
  song.grid.tempoMarkers = markers.filter(
    (m) => !isTempo(m) || Math.round(m.atBeat) < startAt || Math.round(m.atBeat) >= endAt
  )
  if (placeStart && Math.abs(bpm - beforeBpm) > BPM_EPS)
    song.grid.tempoMarkers.push({ id: newId(), atBeat: section.start, ratio: bpm / base, kind: 'tempo' })
  const hasEnd = song.grid.tempoMarkers.some((m) => isTempo(m) && Math.round(m.atBeat) === endAt)
  if (!hasEnd && followingBpm > 0 && Math.abs(followingBpm - bpm) > BPM_EPS)
    song.grid.tempoMarkers.push({ id: newId(), atBeat: section.end, ratio: followingBpm / base, kind: 'tempo' })
  song.grid.tempoMarkers.sort((a, b) => a.atBeat - b.atBeat)
}

/**
 * The « Joue » choice follows a section cut: every member that plays its second instrument in
 * all the `sources` sections (at least one) also plays it in `target`, a new section carved out
 * of them, so that the cut changes nothing on stage.
 */
function inheritPlaysSecond(p: Project, sources: Id[], target: Id): void {
  if (sources.length === 0) return
  for (const m of p.members) {
    const played = m.second?.sections
    if (played && sources.every((id) => played.includes(id)) && !played.includes(target)) played.push(target)
  }
}

function sameTarget(a: Track['target'], b: Track['target']): boolean {
  return a.kind === b.kind && a.id === b.id
}

/** Removes tracks whose target fixture/group no longer exists. */
function pruneTracks(p: Project): void {
  p.program.tracks = p.program.tracks.filter((t) =>
    t.target.kind === 'fixture'
      ? p.fixtures.some((f) => f.id === t.target.id)
      : p.groups.some((g) => g.id === t.target.id)
  )
}

/**
 * Returns `p` with the display settings of `current` (quality, last tab, folded tracks):
 * they are not undoable.
 */
function keepDisplay(p: Project, current: Project): Project {
  let out = p
  if (p.ui.quality !== current.ui.quality || p.ui.lastTab !== current.ui.lastTab) {
    out = { ...out, ui: { ...current.ui } }
  }
  const expanded = new Map(current.program.tracks.map((t) => [t.id, t.expanded]))
  if (p.program.tracks.some((t) => expanded.has(t.id) && expanded.get(t.id) !== t.expanded)) {
    out = {
      ...out,
      program: {
        ...p.program,
        tracks: p.program.tracks.map((t) => {
          const e = expanded.get(t.id)
          return e === undefined || e === t.expanded ? t : { ...t, expanded: e }
        })
      }
    }
  }
  return out
}

function nextFreeAddress(p: Project): number {
  let next = 1
  for (const f of p.fixtures) {
    if (f.dmx.universe !== 1) continue
    const type = FIXTURE_TYPES[f.typeId]
    const mode = type.dmxModes.find((m) => m.id === f.dmx.modeId) ?? type.dmxModes[0]
    const width = mode.channels.length
    next = Math.max(next, f.dmx.address + width)
  }
  return next
}

/**
 * Adds a copy of each light as given (its id is the one of the original), with the lights of its
 * own line, `change`d. Returns original → copy; the groups are left to the caller.
 */
function addCopies(p: Project, lights: Fixture[], change?: (lanes: Lane[]) => void): Map<Id, Id> {
  const copies = new Map<Id, Id>()
  for (const f of lights) {
    const id = newId()
    copies.set(f.id, id)
    p.fixtures.push({
      ...structuredClone(f),
      id,
      name: copyName(f.name, p.fixtures.map((x) => x.name)),
      dmx: { ...f.dmx, universe: 1, address: nextFreeAddress(p) }
    })
  }
  for (const track of [...p.program.tracks]) {
    const copy = track.target.kind === 'fixture' ? copies.get(track.target.id) : undefined
    if (!copy) continue
    const own = structuredClone(track)
    own.id = newId()
    own.target.id = copy
    for (const lane of own.lanes)
      for (const x of [...lane.clips, ...lane.keyframes]) x.id = newId()
    change?.(own.lanes)
    p.program.tracks = withTrack(p.program.tracks, own, p.groups)
  }
  return copies
}

/** Where the light is sent, turned the other way. The movements to and fro stay as they are. */
function mirrorLanes(lanes: Lane[]): void {
  for (const lane of lanes) {
    for (const { params } of lane.clips)
      if (typeof params.pan === 'number') params.pan = -params.pan + 0
    for (const k of lane.keyframes)
      if (typeof k.value === 'object' && 'pan' in k.value) k.value = { ...k.value, pan: -k.value.pan + 0 }
  }
}

function findClip(p: Project, clipId: Id): { lane: Lane; index: number } | null {
  for (const t of p.program.tracks) {
    for (const lane of t.lanes) {
      const index = lane.clips.findIndex((c) => c.id === clipId)
      if (index >= 0) return { lane, index }
    }
  }
  return null
}

function findKeyframe(p: Project, id: Id): { lane: Lane; index: number } | null {
  for (const t of p.program.tracks) {
    for (const lane of t.lanes) {
      const index = lane.keyframes.findIndex((k) => k.id === id)
      if (index >= 0) return { lane, index }
    }
  }
  return null
}

function ensureLane(p: Project, trackId: Id, param: ParamId): Lane | null {
  const track = p.program.tracks.find((t) => t.id === trackId)
  if (!track) return null
  let lane = track.lanes.find((l) => l.param === param)
  if (!lane) {
    lane = { param, clips: [], keyframes: [] }
    track.lanes.push(lane)
  }
  return lane
}

export function createProjectStore(initial?: Project): ProjectStore {
  return createStore<ProjectState>()((set, get) => {
    /** The open `batch`: its starting point, and whether an action changed the project. */
    let tx: { base: HistoryEntry; dirty: boolean; changed: boolean } | null = null

    const current = (): HistoryEntry => ({ project: get().project, audio: get().audio })

    /**
     * Applies `fn` to a deep copy of the project. Calling `cancel()` in `fn`
     * aborts the change (no history entry, not dirty). Inside a `batch`, the
     * history entry is recorded once, by the batch.
     */
    const mutate = (fn: (draft: Project) => void): boolean => {
      const prev = current()
      const draft = structuredClone(prev.project)
      try {
        fn(draft)
        // The fixed lights that follow the musicians, wherever either has gone.
        aimAtMusicians(draft)
      } catch (e) {
        if (e === CANCELLED) return false
        throw e
      }
      if (tx) {
        tx.changed = true
        set({ project: draft, dirty: true })
        return true
      }
      set((s) => ({
        project: draft,
        past: [...s.past, prev].slice(-MAX_HISTORY),
        future: [],
        dirty: true
      }))
      return true
    }

    return {
      project: initial ?? createEmptyProject('Sans titre'),
      audio: null,
      filePath: null,
      dirty: false,
      past: [],
      future: [],
      loadGeneration: 0,

      setStage: (patch) => { mutate((p) => { Object.assign(p.stage, patch) }) },

      addMember: (m) => { mutate((p) => { p.members.push(structuredClone(m)) }) },
      updateMember: (id, patch) => {
        mutate((p) => {
          const m = p.members.find((x) => x.id === id)
          if (!m) return cancel()
          Object.assign(m, structuredClone(patch))
          if (m.second && m.second.instrument === m.instrument) m.second = null
        })
      },
      setMemberPlaysSecond: (memberId, sectionId, second) => {
        mutate((p) => {
          const m = p.members.find((x) => x.id === memberId)
          if (!m?.second) return cancel()
          const has = m.second.sections.includes(sectionId)
          if (has === second) return cancel()
          if (second) {
            if (!p.song?.sections.some((s) => s.id === sectionId)) return cancel()
            m.second.sections.push(sectionId)
          } else {
            m.second.sections = m.second.sections.filter((s) => s !== sectionId)
          }
        })
      },
      removeMember: (id) => {
        mutate((p) => {
          if (!p.members.some((m) => m.id === id)) return cancel()
          p.members = p.members.filter((m) => m.id !== id)
        })
      },

      addFixture: (typeId, position) => {
        const id = newId()
        mutate((p) => {
          const type = FIXTURE_TYPES[typeId]
          const count = p.fixtures.filter((f) => f.typeId === typeId).length
          const mount = position.y > 1 && !isPyro(typeId) ? 'pont' : 'sol'
          p.fixtures.push({
            id,
            typeId,
            name: `${type.label} ${count + 1}`,
            role: type.defaultRole,
            position: { ...position },
            // Special effects shoot straight up (their aim is not editable).
            aim: isPyro(typeId) ? { pan: 0, tilt: 90 } : mount === 'pont' ? { pan: 0, tilt: -90 } : { pan: 0, tilt: -45 },
            mount,
            dmx: { universe: 1, address: nextFreeAddress(p), modeId: type.dmxModes[0].id }
          })
        })
        return id
      },
      updateFixture: (id, patch) => {
        mutate((p) => {
          const f = p.fixtures.find((x) => x.id === id)
          if (!f) return cancel()
          Object.assign(f, structuredClone(patch))
          // Turned by hand.
          if (patch.aim) delete f.follow
          // Special effects stand on the floor.
          if (isPyro(f.typeId)) f.mount = 'sol'
        })
      },
      removeFixture: (id) => get().removeFixtures([id]),
      updateFixtures: (ids, change) => {
        mutate((p) => {
          let changed = false
          for (const f of p.fixtures) {
            if (!ids.includes(f.id)) continue
            const before = JSON.stringify(f)
            const patch = change(f)
            Object.assign(f, structuredClone(patch))
            // Turned by hand.
            if (patch.aim) delete f.follow
            if (isPyro(f.typeId)) f.mount = 'sol'
            if (JSON.stringify(f) !== before) changed = true
          }
          if (!changed) return cancel()
        })
      },
      followMusicians: (ids, on) => {
        mutate((p) => {
          const lights = p.fixtures.filter(
            (f) => ids.includes(f.id) && !isPyro(f.typeId) && (f.follow === true) !== on
          )
          if (lights.length === 0) return cancel()
          for (const f of lights) {
            if (on) f.follow = true
            else delete f.follow
          }
          aimAtMusicians(p, (f) => ids.includes(f.id))
        })
      },
      removeFixtures: (ids) => {
        mutate((p) => {
          if (!p.fixtures.some((f) => ids.includes(f.id))) return cancel()
          p.fixtures = p.fixtures.filter((f) => !ids.includes(f.id))
          p.groups = p.groups.map((g) =>
            withFixtures(g, g.fixtureIds.filter((x) => !ids.includes(x)))
          )
          pruneTracks(p)
        })
      },
      duplicateFixtures: (ids) => {
        let copies = new Map<Id, Id>()
        mutate((p) => {
          const originals = p.fixtures.filter((f) => ids.includes(f.id))
          if (originals.length === 0) return cancel()
          const at = copyPositions(originals, p.fixtures, p.stage)
          copies = addCopies(p, originals.map((f, i) => ({ ...f, position: at[i] })))
          // Each copy right after its original: the effects that run along the group stay in order.
          p.groups = p.groups.map((g) =>
            withFixtures(g, g.fixtureIds.flatMap((id) => [id, ...(copies.get(id) ? [copies.get(id)!] : [])]))
          )
        })
        return [...copies.values()]
      },
      mirrorFixtures: (ids) => {
        let copies = new Map<Id, Id>()
        mutate((p) => {
          const places = mirrorPlaces(p.fixtures.filter((f) => ids.includes(f.id)), p.fixtures)
          if (places.size === 0) return cancel()
          const mirrored = p.fixtures
            .filter((f) => places.has(f.id))
            .map((f) => ({ ...f, position: places.get(f.id)!, aim: { ...f.aim, pan: mirrorPan(f.aim.pan) } }))
          copies = addCopies(p, mirrored, mirrorLanes)
          p.groups = p.groups.map((g) => withFixtures(g, withMirrored(g.fixtureIds, copies, p.fixtures)))
        })
        return [...copies.values()]
      },
      moveItems: (moves) => {
        mutate((p) => {
          let changed = false
          for (const { kind, id, position } of moves) {
            const items: (Member | Fixture)[] = kind === 'member' ? p.members : p.fixtures
            const item = items.find((x) => x.id === id)
            if (!item) continue
            const { x, y, z } = item.position
            if (x === position.x && y === position.y && z === position.z) continue
            item.position = { ...position }
            changed = true
          }
          if (!changed) return cancel()
        })
      },

      applyKit: (level) => {
        mutate((p) => {
          const kit = buildKit(level, p.stage)
          p.fixtures = structuredClone(kit.fixtures)
          p.groups = structuredClone(kit.groups)
          aimAtMusicians(p, () => true)
          pruneTracks(p)
        })
      },

      createGroup: (name, fixtureIds) => {
        const id = newId()
        mutate((p) => { p.groups.push({ id, name, fixtureIds: [...fixtureIds] }) })
        return id
      },
      updateGroup: (id, patch) => {
        mutate((p) => {
          const g = p.groups.find((x) => x.id === id)
          if (!g) return cancel()
          Object.assign(g, structuredClone(patch))
        })
      },
      removeGroup: (id) => {
        mutate((p) => {
          if (!p.groups.some((g) => g.id === id)) return cancel()
          p.groups = p.groups.filter((g) => g.id !== id)
          pruneTracks(p)
        })
      },

      setSong: (song, audio) => {
        // One batch: the history entry holds the previous song with its audio.
        get().batch(() => {
          mutate((p) => { p.song = song ? structuredClone(song) : null })
          set({ audio })
        })
      },
      updateSong: (patch) => {
        mutate((p) => {
          if (!p.song) return cancel()
          Object.assign(p.song, structuredClone(patch))
          if (('genre' in patch || 'mood' in patch) && !('mainColor' in patch) && !p.song.mainColorCustom) {
            p.song.mainColor = suggestedMainColor(p.song.genre, p.song.mood)
          }
        })
      },

      renameSection: (id, name) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s) return cancel()
          s.name = name
        })
      },
      moveSectionBoundary: (id, newStart) => {
        mutate((p) => {
          const sections = p.song?.sections
          if (!sections) return cancel()
          const i = sections.findIndex((s) => s.id === id)
          if (i <= 0) return cancel()
          const prev = sections[i - 1]
          const cur = sections[i]
          const clamped = Math.min(Math.max(newStart, prev.start + 1), cur.end - 1)
          if (clamped === cur.start) return cancel()
          prev.end = clamped
          cur.start = clamped
        })
      },
      splitSection: (atBeat) => {
        mutate((p) => {
          const sections = p.song?.sections
          if (!sections) return cancel()
          const i = sections.findIndex((s) => atBeat >= s.start && atBeat < s.end)
          if (i < 0) return cancel()
          const sec = sections[i]
          const at = Math.round(atBeat)
          if (at <= sec.start || at >= sec.end) return cancel()
          const right: Section = { id: newId(), name: `${sec.name} (suite)`, kind: sec.kind, start: at, end: sec.end, free: sec.free }
          if (sec.crowd) right.crowd = sec.crowd
          if (sec.mood) right.mood = sec.mood
          if (sec.spot) right.spot = sec.spot
          if (sec.spotColor) right.spotColor = structuredClone(sec.spotColor)
          if (sec.spotEffect) right.spotEffect = sec.spotEffect
          if (sec.moves) right.moves = structuredClone(sec.moves)
          if (sec.color) right.color = { ...sec.color }
          if (sec.shot) right.shot = restOfShot(sec.shot)
          sec.end = at
          sections.splice(i + 1, 0, right)
          inheritPlaysSecond(p, [sec.id], right.id)
        })
      },
      removeSection: (id) => {
        mutate((p) => {
          const sections = p.song?.sections
          if (!sections || sections.length < 2) return cancel()
          const i = sections.findIndex((s) => s.id === id)
          if (i < 0) return cancel()
          if (i === 0) sections[1].start = sections[0].start
          else sections[i - 1].end = sections[i].end
          sections.splice(i, 1)
        })
      },
      setSectionFree: (id, free) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s) return cancel()
          s.free = free
        })
      },

      setSectionKind: (id, kind) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s || s.kind === kind) return cancel()
          changeKind(p.song!.sections, id, kind)
        })
      },
      nameSectionsFromKinds: () => {
        mutate((p) => {
          const sections = p.song?.sections ?? []
          const names = namesFromKinds(sections)
          if (sections.every((s, i) => s.name === names[i])) return cancel()
          sections.forEach((s, i) => {
            s.name = names[i]
          })
        })
      },
      setSectionCrowd: (id, mode) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s || (s.crowd ?? null) === mode) return cancel()
          if (mode) s.crowd = mode
          else delete s.crowd
        })
      },
      setSectionMood: (id, mood) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s || (s.mood ?? null) === mood) return cancel()
          if (mood) s.mood = mood
          else delete s.mood
        })
      },
      setSectionSpot: (id, spot) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s || (s.spot ?? null) === spot) return cancel()
          if (spot) s.spot = spot
          else delete s.spot
        })
      },
      setSectionMove: (id, memberId, place) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s || !p.members.some((m) => m.id === memberId)) return cancel()
          const { [memberId]: before, ...others } = s.moves ?? {}
          if (JSON.stringify(before ?? null) === JSON.stringify(place)) return cancel()
          const moves = place ? { ...others, [memberId]: place } : others
          if (Object.keys(moves).length > 0) s.moves = moves
          else delete s.moves
        })
      },
      setSectionSpotLook: (id, { color, effect }) => {
        mutate((p) => {
          const s = p.song?.sections.find((x) => x.id === id)
          if (!s) return cancel()
          const before = JSON.stringify([s.spotColor, s.spotEffect])
          if (color) s.spotColor = structuredClone(color)
          else if (color === null) delete s.spotColor
          if (effect) s.spotEffect = effect
          else if (effect === null) delete s.spotEffect
          if (JSON.stringify([s.spotColor, s.spotEffect]) === before) return cancel()
        })
      },
      setMoods: ([mood, ...more]) => {
        mutate((p) => {
          const song = p.song
          if (!song || !mood || songMoods(song).join() === [mood, ...more].join()) return cancel()
          song.mood = mood
          if (more.length > 0) song.moreMoods = more
          else delete song.moreMoods
          if (!song.mainColorCustom) song.mainColor = suggestedMainColor(song.genre, mood)
        })
      },
      setSectionColor: (ids, color) => {
        mutate((p) => {
          let changed = false
          for (const s of p.song?.sections ?? []) {
            if (!ids.includes(s.id)) continue
            if (JSON.stringify(s.color ?? null) === JSON.stringify(color)) continue
            changed = true
            if (color) s.color = { ...color }
            else delete s.color
          }
          if (!changed) return cancel()
        })
      },
      setSectionShots: (ids, shot) => {
        mutate((p) => {
          let changed = false
          for (const s of p.song?.sections ?? []) {
            if (!ids.includes(s.id)) continue
            if (JSON.stringify(s.shot ?? null) === JSON.stringify(shot)) continue
            changed = true
            if (shot) s.shot = structuredClone(shot)
            else delete s.shot
          }
          if (!changed) return cancel()
        })
      },
      setMainColor: (rgb) => {
        mutate((p) => {
          if (!p.song) return cancel()
          p.song.mainColor = rgb ? { ...rgb } : suggestedMainColor(p.song.genre, p.song.mood)
          p.song.mainColorCustom = rgb !== null
        })
      },
      setAutoEffects: (ids, allowed) => {
        mutate((p) => {
          if (!p.song) return cancel()
          const before = p.song.autoExcluded ?? []
          const after = allowed ? before.filter((e) => !ids.includes(e)) : [...new Set([...before, ...ids])]
          if (after.length === before.length) return cancel()
          if (after.length > 0) p.song.autoExcluded = after
          else delete p.song.autoExcluded
        })
      },
      newProgramSeed: () => {
        mutate((p) => {
          if (!p.song) return cancel()
          p.song.programSeed = Math.floor(Math.random() * 2 ** 31)
        })
      },

      setMeter: (atBeat, beatsPerBar, denominator) => {
        mutate((p) => {
          if (!p.song) return cancel()
          p.song.grid = setMeterFrom(p.song.grid, atBeat, beatsPerBar, denominator)
        })
      },
      removeMeter: (atBeat) => {
        mutate((p) => {
          if (!p.song || !p.song.grid.meters.some((m, i) => i > 0 && m.atBeat === atBeat)) return cancel()
          p.song.grid = removeMeterChange(p.song.grid, atBeat)
        })
      },
      shiftGrid: (by) => {
        mutate((p) => {
          const moved = shiftGrid(p, by)
          if (moved === p) return cancel()
          p.song = moved.song
          p.program = moved.program
        })
      },
      addTempoMarker: (atBeat, ratio) => {
        const id = newId()
        mutate((p) => {
          if (!p.song) return cancel()
          p.song.grid.tempoMarkers.push({ id, atBeat, ratio, kind: ratio === 0.5 || ratio === 2 ? 'feel' : 'tempo' })
          p.song.grid.tempoMarkers.sort((a, b) => a.atBeat - b.atBeat)
        })
        return id
      },
      removeTempoMarker: (id) => {
        mutate((p) => {
          if (!p.song || !p.song.grid.tempoMarkers.some((m) => m.id === id)) return cancel()
          p.song.grid.tempoMarkers = p.song.grid.tempoMarkers.filter((m) => m.id !== id)
        })
      },

      setSectionFeel: (sectionId, ratio) => {
        const song = get().project.song
        const section = song?.sections.find((x) => x.id === sectionId)
        if (!song || !section) return
        const hasNext = song.sections.some((x) => Math.abs(x.start - section.end) < BEAT_EPS)
        get().setRangeFeel(section.start, section.end, ratio, hasNext)
      },
      setRangeFeel: (startBeat, endBeat, ratio, hasNext) => {
        mutate((p) => {
          const song = p.song
          if (!song) return cancel()
          const before = JSON.stringify(song.grid.tempoMarkers)
          const at = (m: TempoMarker, beat: Beat): boolean => m.kind === 'feel' && Math.abs(m.atBeat - beat) < BEAT_EPS
          let markers = song.grid.tempoMarkers.filter((m) => !at(m, startBeat))
          // Ratio 1 still needs a marker when the previous range's felt ratio would leak in.
          const inherited = feltRatioAt({ ...song.grid, tempoMarkers: markers }, startBeat - BEAT_EPS)
          if (ratio !== 1 || inherited !== 1) markers.push({ id: newId(), atBeat: startBeat, ratio, kind: 'feel' })
          const ownsEnd = markers.some((m) => at(m, endBeat))
          if (ratio !== 1 && hasNext && !ownsEnd)
            markers.push({ id: newId(), atBeat: endBeat, ratio: 1, kind: 'feel' })
          if (ratio === 1) {
            // A reset left at the end of the range is useless once the felt tempo is 1 before it.
            const reset = markers.find((m) => at(m, endBeat) && m.ratio === 1)
            if (reset) {
              const without = markers.filter((m) => m !== reset)
              if (feltRatioAt({ ...song.grid, tempoMarkers: without }, endBeat - BEAT_EPS) === 1) markers = without
            }
          }
          markers.sort((a, b) => a.atBeat - b.atBeat)
          if (JSON.stringify(markers) === before) return cancel()
          song.grid.tempoMarkers = markers
        })
      },
      moveTempoMarker: (id, atBeat) => {
        mutate((p) => {
          const m = p.song?.grid.tempoMarkers.find((x) => x.id === id)
          const to = Math.max(0, atBeat)
          if (!p.song || !m || m.atBeat === to) return cancel()
          m.atBeat = to
          p.song.grid.tempoMarkers.sort((a, b) => a.atBeat - b.atBeat)
        })
      },
      setTempoMarkerFeel: (id, ratio) => {
        mutate((p) => {
          const m = p.song?.grid.tempoMarkers.find((x) => x.id === id)
          if (!m || m.kind !== 'feel' || m.ratio === ratio) return cancel()
          m.ratio = ratio
        })
      },
      applySectionRetrack: (sectionId, rangeBeatTimes, bpm) => {
        const section = get().project.song?.sections.find((x) => x.id === sectionId)
        if (section) get().applyRangeRetrack(section.start, section.end, rangeBeatTimes, bpm)
      },
      applyRangeRetrack: (startBeat, endBeat, rangeBeatTimes, bpm, opts) => {
        get().batch(() => {
          mutate((p) => {
            const song = p.song
            if (!song) return cancel()
            const oldGrid = song.grid
            const old = oldGrid.beatTimes
            const last = old.length - 1
            // The old beats at both ends of the range stay as anchors: the range keeps whole-beat
            // bounds at the same instants. New beats too close to an anchor would be a doubled beat.
            const startIdx = Math.min(last, Math.max(0, Math.round(startBeat)))
            const endIdx = Math.min(last, Math.max(0, Math.round(endBeat)))
            if (endIdx <= startIdx) return cancel()
            const gap = 30 / bpm
            const inner = rangeBeatTimes.filter((t) => t > old[startIdx] + gap && t < old[endIdx] - gap)
            // Tempo that follows the range, measured on the grid before it changes.
            const followingBpm = measuredBpm(old, endIdx, endIdx + FOLLOWING_TEMPO_BEATS)
            const newTimes = [...old.slice(0, startIdx + 1), ...inner, ...old.slice(endIdx)]
            const retimed = retimeProject(p, newTimes)
            p.song = retimed.song
            p.program = retimed.program
            const newEnd = startIdx + 1 + inner.length
            // Meter changes inside the range (short bars of an earlier re-track) no longer fit its
            // beats: the range keeps the meter in force at its start (a change on the start itself
            // is kept). One at its end is dropped too when it only repeats that meter.
            const grid = p.song!.grid
            const own = grid.meters.filter((m) => m.atBeat <= startIdx).pop() ?? grid.meters[0]
            const fits = grid.meters.filter(
              (m) =>
                m.atBeat <= startIdx ||
                m.atBeat > newEnd ||
                (m.atBeat === newEnd && (m.beatsPerBar !== own.beatsPerBar || m.denominator !== own.denominator))
            )
            grid.meters = fits.length > 0 ? fits : [own]
            if (endIdx < last) {
              // The bar lines after the range keep their beats: the first one at or after the
              // range end is put back on a bar line (a short bar ends there when needed).
              const { bar, beatInBar } = barAt(oldGrid, endIdx)
              const barLine = beatInBar === 0 ? endIdx : barStartBeat(oldGrid, bar + 1)
              p.song!.grid.meters = withBarLineAt(p.song!.grid.meters, barLine - endIdx + newEnd)
            }
            placeTempoBoundaries(p.song!, { start: startIdx, end: newEnd }, bpm, followingBpm, opts?.placeStartMarker ?? true)
          })
        })
      },

      setProgram: (program) => { mutate((p) => { p.program = structuredClone(program) }) },
      regenerateProgram: () => {
        mutate((p) => {
          if (!p.song) return cancel()
          refreshAims(p)
          p.program = structuredClone(generateProgram(p))
        })
      },
      addSectionWithLights: (startBeat, endBeat, kind) => {
        let added: Id | null = null
        mutate((p) => {
          const song = p.song
          if (!song) return cancel()
          let sections: Section[]
          try {
            sections = insertSection(song.sections, startBeat, endBeat, kind, null, song.grid)
          } catch {
            return cancel()
          }
          // The new section is the first new id: a section cut in two gets its new id after it.
          const old = song.sections
          const before = new Set(old.map((s) => s.id))
          const fresh = sections.find((s) => !before.has(s.id))!
          // « Joue » choices: the « (suite) » piece keeps those of the section it was cut from;
          // the new section those common to every section it covers (it replaces their music).
          for (const s of sections) {
            if (before.has(s.id) || s === fresh) continue
            const from = old.find((o) => o.start < s.start - BEAT_EPS && Math.abs(o.end - s.end) < BEAT_EPS)
            if (from) inheritPlaysSecond(p, [from.id], s.id)
          }
          const covered = old.filter((o) => o.start < fresh.end - BEAT_EPS && o.end > fresh.start + BEAT_EPS)
          inheritPlaysSecond(p, covered.map((o) => o.id), fresh.id)
          song.sections = sections
          p.program = structuredClone(generateSection(p, fresh.id))
          added = fresh.id
        })
        return added
      },
      regenerateSection: (id) => {
        mutate((p) => {
          if (!p.song?.sections.some((s) => s.id === id)) return cancel()
          p.program = structuredClone(generateSection(p, id))
        })
      },
      regenerateLine: (target) => {
        const { song, program } = get().project
        if (!song) return
        const next = generateLine(get().project, target)
        if (next === program) {
          get().addTrackFor(target)
          return
        }
        mutate((p) => {
          p.program = structuredClone(next)
        })
      },
      addClip: (trackId, param, clip) => {
        mutate((p) => {
          const lane = ensureLane(p, trackId, param)
          if (!lane) return cancel()
          lane.clips.push(structuredClone(clip))
        })
      },
      updateClip: (clipId, patch) => {
        mutate((p) => {
          const hit = findClip(p, clipId)
          if (!hit) return cancel()
          Object.assign(hit.lane.clips[hit.index], structuredClone(patch))
        })
      },
      setClipsParam: (clipIds, key, value) => {
        mutate((p) => {
          let changed = false
          for (const t of p.program.tracks)
            for (const lane of t.lanes)
              for (const c of lane.clips) {
                if (!clipIds.includes(c.id) || !(key in (EFFECTS[c.effectId]?.defaults ?? {}))) continue
                if (JSON.stringify(c.params[key]) === JSON.stringify(value)) continue
                c.params[key] = structuredClone(value)
                changed = true
              }
          if (!changed) return cancel()
        })
      },
      removeClip: (clipId) => {
        mutate((p) => {
          const hit = findClip(p, clipId)
          if (!hit) return cancel()
          hit.lane.clips.splice(hit.index, 1)
        })
      },
      addKeyframe: (trackId, param, kf) => {
        mutate((p) => {
          const lane = ensureLane(p, trackId, param)
          if (!lane) return cancel()
          lane.keyframes.push(structuredClone(kf))
          lane.keyframes.sort((a, b) => a.beat - b.beat)
        })
      },
      updateKeyframe: (id, patch) => {
        mutate((p) => {
          const hit = findKeyframe(p, id)
          if (!hit) return cancel()
          Object.assign(hit.lane.keyframes[hit.index], structuredClone(patch))
          hit.lane.keyframes.sort((a, b) => a.beat - b.beat)
        })
      },
      shiftTimelineItems: (ids, shift, values = {}) => {
        const moved = new Set(ids)
        mutate((p) => {
          let changed = false
          for (const { clips, keyframes } of p.program.tracks.flatMap((t) => t.lanes)) {
            for (const c of clips) {
              if (!moved.has(c.id) || shift === 0) continue
              c.start = Math.max(0, c.start + shift)
              changed = true
            }
            for (const k of keyframes) {
              if (!moved.has(k.id)) continue
              const value = values[k.id] ?? k.value
              if (shift === 0 && value === k.value) continue
              k.beat = Math.max(0, k.beat + shift)
              k.value = value
              changed = true
            }
            keyframes.sort((a, b) => a.beat - b.beat)
          }
          if (!changed) return cancel()
        })
      },
      removeKeyframe: (id) => {
        mutate((p) => {
          const hit = findKeyframe(p, id)
          if (!hit) return cancel()
          hit.lane.keyframes.splice(hit.index, 1)
        })
      },
      toggleTrackExpanded: (trackId) => {
        set((s) => {
          const tracks = s.project.program.tracks
          if (!tracks.some((t) => t.id === trackId)) return s
          return {
            project: {
              ...s.project,
              program: {
                ...s.project.program,
                tracks: tracks.map((t) => (t.id === trackId ? { ...t, expanded: !t.expanded } : t))
              }
            }
          }
        })
      },
      addTrackFor: (target) => {
        const existing = get().project.program.tracks.find((t) => sameTarget(t.target, target))
        if (existing) return existing.id
        const id = newId()
        mutate((p) => {
          const track: Track = { id, target: { ...target }, lanes: [], expanded: true }
          p.program.tracks = withTrack(p.program.tracks, track, p.groups)
        })
        return id
      },
      setTrackSolo: (trackId, solo) => {
        mutate((p) => {
          const t = p.program.tracks.find((x) => x.id === trackId)
          if (!t || (t.solo === true) === solo) return cancel()
          if (solo) t.solo = true
          else delete t.solo
        })
      },
      removeTrack: (trackId) => {
        mutate((p) => {
          if (!p.program.tracks.some((t) => t.id === trackId)) return cancel()
          p.program.tracks = p.program.tracks.filter((t) => t.id !== trackId)
        })
      },

      setQuality: (q) => {
        set((s) =>
          s.project.ui.quality === q
            ? s
            : { project: { ...s.project, ui: { ...s.project.ui, quality: q } }, dirty: true }
        )
      },
      setLastTab: (tab) => {
        set((s) =>
          s.project.ui.lastTab === tab
            ? s
            : { project: { ...s.project, ui: { ...s.project.ui, lastTab: tab } } }
        )
      },

      batch: (fn) => {
        if (tx) {
          fn()
          return
        }
        const open = { base: current(), dirty: get().dirty, changed: false }
        tx = open
        try {
          fn()
        } catch (e) {
          set({ project: open.base.project, audio: open.base.audio, dirty: open.dirty })
          throw e
        } finally {
          tx = null
        }
        if (!open.changed) return
        set((s) => ({ past: [...s.past, open.base].slice(-MAX_HISTORY), future: [] }))
      },

      undo: () => {
        const { past, future } = get()
        if (past.length === 0) return
        const now = current()
        const entry = past[past.length - 1]
        set({
          project: keepDisplay(entry.project, now.project),
          audio: entry.audio,
          past: past.slice(0, -1),
          future: [...future, now],
          dirty: true
        })
      },
      redo: () => {
        const { past, future } = get()
        if (future.length === 0) return
        const now = current()
        const entry = future[future.length - 1]
        set({
          project: keepDisplay(entry.project, now.project),
          audio: entry.audio,
          future: future.slice(0, -1),
          past: [...past, now].slice(-MAX_HISTORY),
          dirty: true
        })
      },

      loadFrom: (project, audio, filePath) => {
        set((s) => ({
          project,
          audio,
          filePath,
          dirty: false,
          past: [],
          future: [],
          loadGeneration: s.loadGeneration + 1
        }))
      },
      markSaved: (filePath, saved) => {
        set((s) => ({ filePath, dirty: saved !== undefined && s.project !== saved ? s.dirty : false }))
      }
    }
  })
}

export const projectStore = createProjectStore()

export function useProjectStore<T>(selector: (s: ProjectState) => T): T {
  return useStore(projectStore, selector)
}
