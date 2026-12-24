import { zipSync, unzipSync, strToU8, strFromU8, type Zippable } from 'fflate'
import type { GenreId, MoodId, Project, Quality, RGB, SectionPlace, TabId, SectionShot } from '../model/types'
import { sanitizeShot } from '../camera/pose'
import { newId } from '../model/ids'
import type { AudioTrim } from '../analysis/trim'
import { estimateBpm } from '../time/beatGrid'
import { isSectionKind, kindFromName } from '../model/sectionKinds'
import { isAutoEffectId } from '../autoprog/allowed'
import { isGenreId, suggestedMainColor } from '../autoprog/genres'
import { MOODS } from '../analysis/mood'
import { MAX_MOODS } from '../autoprog/moods'
import { isSpotColorId, isSpotEffect } from '../autoprog/spotLook'
import { isPyro } from '../effects/pyro'
import { isCrowdMode } from '../anim/crowdScenes'
import { lookFromId, sanitizeLook, sanitizeSecond } from '../model/memberLook'

export const CURRENT_SCHEMA_VERSION = 3
/**
 * Version of a file whose song is shortened: the same project, plus `audioTrim`. A LightJam that
 * does not know it would play the song whole, away from its lights: it must refuse the file.
 */
const TRIMMED_SCHEMA_VERSION = 4

const MESSAGES = {
  corrompu: "Ce fichier est endommagé ou n'est pas un projet LightJam.",
  'version-future':
    'Ce projet a été créé avec une version plus récente de LightJam. Mettez l\'application à jour pour l\'ouvrir.',
  'audio-manquant': 'Le fichier audio du projet est introuvable dans le fichier.'
} as const

type ShowErrorCode = keyof typeof MESSAGES

export class ShowFileError extends Error {
  constructor(
    public code: ShowErrorCode,
    message: string = MESSAGES[code]
  ) {
    super(message)
    this.name = 'ShowFileError'
  }
}

const PROJECT_ENTRY = 'project.json'
const AUDIO_PREFIX = 'audio/'

type Audio = { name: string; bytes: Uint8Array; trim?: AudioTrim }

export function serializeShow(project: Project, audio: Audio | null): Uint8Array {
  const written = audio?.trim
    ? { ...project, schemaVersion: TRIMMED_SCHEMA_VERSION, audioTrim: audio.trim }
    : project
  const entries: Zippable = {
    [PROJECT_ENTRY]: strToU8(JSON.stringify(written))
  }
  // Stored, not deflated: WAV data hardly compresses, and deflating it froze the UI on save.
  if (audio) entries[AUDIO_PREFIX + audio.name] = [audio.bytes, { level: 0 }]
  return zipSync(entries)
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const DEFAULT_GENRE: GenreId = 'autre'
const DEFAULT_MOOD: MoodId = 'energique'

/** FNV-1a hash of a string, as a non-negative 32-bit integer. */
function hashId(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function isMood(v: unknown): v is MoodId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(MOODS, v)
}

function isFeelRatio(ratio: unknown): boolean {
  return ratio === 0.5 || ratio === 2
}

/** v1 → v2: genre, main colour, section kinds, felt-tempo markers, program seed, base tempo. */
function migrateV1(raw: Record<string, unknown>): Record<string, unknown> {
  const song = raw.song
  if (!isRecord(song)) return raw
  const mood = isMood(song.mood) ? song.mood : DEFAULT_MOOD
  const grid = isRecord(song.grid) ? song.grid : null
  const beatTimes = grid && Array.isArray(grid.beatTimes) ? grid.beatTimes : []
  return {
    ...raw,
    song: {
      ...song,
      genre: DEFAULT_GENRE,
      mainColor: suggestedMainColor(DEFAULT_GENRE, mood),
      mainColorCustom: false,
      programSeed: hashId(typeof raw.id === 'string' ? raw.id : ''),
      baseBpm: estimateBpm({ beatTimes: numbers(beatTimes), meters: [], tempoMarkers: [] }),
      sections: Array.isArray(song.sections)
        ? song.sections.map((s) =>
            isRecord(s) ? { ...s, kind: kindFromName(typeof s.name === 'string' ? s.name : '') } : s
          )
        : song.sections,
      grid: grid
        ? {
            ...grid,
            tempoMarkers: Array.isArray(grid.tempoMarkers)
              ? grid.tempoMarkers.map((m) =>
                  isRecord(m) ? { ...m, kind: isFeelRatio(m.ratio) ? 'feel' : 'tempo' } : m
                )
              : grid.tempoMarkers
          }
        : song.grid
    }
  }
}

/** v2 → v3: members get `sings`, `second` and a look derived from their id. */
function migrateV2(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.members)) return raw
  return {
    ...raw,
    members: raw.members.map((m) =>
      isRecord(m) ? { ...m, sings: false, second: null, look: lookFromId(typeof m.id === 'string' ? m.id : '') } : m
    )
  }
}

function normalizeMember(m: Record<string, unknown>): Record<string, unknown> {
  const id = typeof m.id === 'string' ? m.id : ''
  return {
    ...m,
    sings: m.sings === true,
    second: sanitizeSecond(m.second, m.instrument),
    look: sanitizeLook(m.look, id)
  }
}

// Each step upgrades a raw project from version N to N + 1.
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  1: migrateV1,
  2: migrateV2
}

const TABS: readonly TabId[] = ['scene', 'studio', 'programmation', 'live', 'rendu']
const QUALITIES: readonly Quality[] = ['basse', 'moyenne', 'haute']
const DEFAULT_METER = { atBeat: 0, beatsPerBar: 4, denominator: 4 }

function corrupt(): never {
  throw new ShowFileError('corrompu')
}

/** `v` when it is an array of records, `fallback` when missing; anything else is corrupt. */
function records(v: unknown, fallback: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (v === undefined || v === null) return fallback
  if (!Array.isArray(v) || !v.every(isRecord)) return corrupt()
  return v
}

/** `v` when it is an array of finite numbers, `[]` when missing; anything else is corrupt. */
function numbers(v: unknown): number[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) return corrupt()
  return v
}

function isRgb(v: unknown): v is RGB {
  return (
    isRecord(v) &&
    ['r', 'g', 'b'].every((k) => typeof v[k] === 'number' && Number.isFinite(v[k]) && v[k] >= 0 && v[k] <= 1)
  )
}

/** The framing of a section; damaged or absent = automatic. */
function shotOf(raw: unknown): { shot?: SectionShot } {
  const shot = sanitizeShot(raw)
  return shot ? { shot } : {}
}

/** Where the musicians go in a section; an unknown place = automatic. */
function readMoves(raw: unknown): { moves?: Record<string, SectionPlace> } {
  if (!isRecord(raw)) return {}
  const moves: Record<string, SectionPlace> = {}
  for (const [id, v] of Object.entries(raw)) {
    if (id === '__proto__') continue
    if (v === 'place' || v === 'devant' || v === 'dehors') moves[id] = v
    else if (isRecord(v) && Number.isFinite(v.x) && Number.isFinite(v.z))
      moves[id] = { x: Number(v.x), z: Number(v.z) }
  }
  return Object.keys(moves).length > 0 ? { moves } : {}
}

function normalizeSong(raw: unknown, projectId: unknown): Record<string, unknown> | null {
  if (raw === undefined || raw === null) return null
  if (!isRecord(raw) || !isRecord(raw.grid) || !Array.isArray(raw.grid.beatTimes)) return corrupt()
  const beatTimes = numbers(raw.grid.beatTimes)
  const meters = records(raw.grid.meters)
  const grid = {
    ...raw.grid,
    beatTimes,
    meters: meters.length > 0 ? meters : [{ ...DEFAULT_METER }],
    tempoMarkers: records(raw.grid.tempoMarkers).map((m) => ({
      ...m,
      kind: m.kind === 'tempo' || m.kind === 'feel' ? m.kind : isFeelRatio(m.ratio) ? 'feel' : 'tempo'
    }))
  }
  const beats = Math.max(1, beatTimes.length)
  const sections = records(raw.sections, [
    { id: newId(), name: 'Partie 1', kind: 'autre', start: 0, end: beats, free: false }
  ]).map(({ crowd, shot, color, mood, spot, spotColor, spotEffect, moves, ...sec }) => ({
    ...sec,
    kind: isSectionKind(sec.kind) ? sec.kind : kindFromName(typeof sec.name === 'string' ? sec.name : ''),
    // Absent = automatic; an unknown choice falls back to it.
    ...(isCrowdMode(crowd) ? { crowd } : {}),
    ...(isRgb(color) ? { color } : {}),
    ...(isMood(mood) ? { mood } : {}),
    ...(typeof spot === 'string' && spot ? { spot } : {}),
    ...(isSpotColorId(spotColor) || isRgb(spotColor) ? { spotColor } : {}),
    ...(isSpotEffect(spotEffect) ? { spotEffect } : {}),
    ...readMoves(moves),
    ...shotOf(shot)
  }))
  const genre = isGenreId(raw.genre) ? raw.genre : DEFAULT_GENRE
  const mood = isMood(raw.mood) ? raw.mood : DEFAULT_MOOD
  const validColor = isRgb(raw.mainColor)
  const { autoExcluded, moreMoods, ...rest } = raw
  const more = Array.isArray(moreMoods)
    ? [...new Set(moreMoods.filter(isMood))].filter((m) => m !== mood).slice(0, MAX_MOODS - 1)
    : []
  const excluded = Array.isArray(autoExcluded) ? [...new Set(autoExcluded.filter(isAutoEffectId))] : []
  const seed = raw.programSeed
  const bpm = raw.baseBpm
  return {
    ...rest,
    // Absent = every effect allowed.
    ...(excluded.length > 0 ? { autoExcluded: excluded } : {}),
    // Absent = a single mood.
    ...(more.length > 0 ? { moreMoods: more } : {}),
    genre,
    mainColor: validColor ? raw.mainColor : suggestedMainColor(genre, mood),
    mainColorCustom: validColor && raw.mainColorCustom === true,
    programSeed:
      typeof seed === 'number' && Number.isInteger(seed) && seed >= 0
        ? seed
        : hashId(typeof projectId === 'string' ? projectId : ''),
    baseBpm: typeof bpm === 'number' && Number.isFinite(bpm) && bpm > 0 ? bpm : estimateBpm({ beatTimes, meters: [], tempoMarkers: [] }),
    grid,
    sections,
    energyPerBeat: numbers(raw.energyPerBeat),
    kicks: numbers(raw.kicks)
  }
}

function normalizeTrack({ solo, ...t }: Record<string, unknown>): Record<string, unknown> {
  const target = t.target
  if (!isRecord(target) || (target.kind !== 'fixture' && target.kind !== 'group') || typeof target.id !== 'string') {
    return corrupt()
  }
  return {
    ...t,
    ...(solo === true ? { solo } : {}),
    expanded: typeof t.expanded === 'boolean' ? t.expanded : false,
    lanes: records(t.lanes).map((lane) => ({
      ...lane,
      clips: records(lane.clips),
      keyframes: records(lane.keyframes)
    }))
  }
}

/**
 * Checks the shape of an up-to-date raw project and fills the defaults of what may be
 * missing (members, groups, ui, the song lists, track lanes, clips and keyframes).
 * Anything it cannot repair is a ShowFileError('corrompu').
 */
function normalize(current: Record<string, unknown>): Project {
  const program = current.program
  if (
    !isRecord(current.stage) ||
    !Array.isArray(current.fixtures) ||
    !isRecord(program) ||
    !Array.isArray(program.tracks)
  ) {
    return corrupt()
  }
  if (current.ui !== undefined && current.ui !== null && !isRecord(current.ui)) return corrupt()
  const ui = isRecord(current.ui) ? current.ui : {}
  return {
    ...current,
    fixtures: current.fixtures.map((f) =>
      isRecord(f) && typeof f.typeId === 'string' && isPyro(f.typeId as never) && f.mount !== 'sol'
        ? { ...f, mount: 'sol' }
        : f
    ),
    members: records(current.members).map(normalizeMember),
    groups: records(current.groups).map((g) => ({
      ...g,
      fixtureIds: Array.isArray(g.fixtureIds) ? g.fixtureIds.filter((x) => typeof x === 'string') : []
    })),
    song: normalizeSong(current.song, current.id),
    program: { ...program, tracks: records(program.tracks).map(normalizeTrack) },
    ui: {
      lastTab: TABS.includes(ui.lastTab as TabId) ? ui.lastTab : 'scene',
      quality: QUALITIES.includes(ui.quality as Quality) ? ui.quality : 'moyenne'
    }
  } as unknown as Project
}

/** Checks the version and applies the migrations up to the current version. */
function upgrade(raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) throw new ShowFileError('corrompu')
  let version = raw.schemaVersion === undefined ? 1 : raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ShowFileError('corrompu')
  }
  if (version > TRIMMED_SCHEMA_VERSION) throw new ShowFileError('version-future')
  let current: Record<string, unknown> = { ...raw }
  while (version < CURRENT_SCHEMA_VERSION) {
    current = MIGRATIONS[version](current)
    version++
  }
  current.schemaVersion = CURRENT_SCHEMA_VERSION
  return current
}

export function migrate(raw: unknown): Project {
  return normalize(upgrade(raw))
}

/** The two points of a shortened song; without right ones its lights would not match its sound. */
function trimFrom(raw: unknown): { trim?: AudioTrim } {
  if (raw === undefined || raw === null) return {}
  if (!isRecord(raw)) return corrupt()
  const { start, end } = raw
  if (typeof start !== 'number' || typeof end !== 'number' || !(start >= 0 && end > start)) return corrupt()
  return { trim: { start, end } }
}

export function parseShow(bytes: Uint8Array): { project: Project; audio: Audio | null } {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new ShowFileError('corrompu')
  }
  const projectBytes = files[PROJECT_ENTRY]
  if (!projectBytes) throw new ShowFileError('corrompu')
  let raw: unknown
  try {
    raw = JSON.parse(strFromU8(projectBytes))
  } catch {
    throw new ShowFileError('corrompu')
  }
  const { audioTrim, ...current } = upgrade(raw)
  const audioKey = Object.keys(files).find((k) => k.startsWith(AUDIO_PREFIX) && k.length > AUDIO_PREFIX.length)
  if (current.song && !audioKey) throw new ShowFileError('audio-manquant')
  const project = normalize(current)
  const audio = audioKey
    ? { name: audioKey.slice(AUDIO_PREFIX.length), bytes: files[audioKey], ...trimFrom(audioTrim) }
    : null
  return { project, audio }
}
