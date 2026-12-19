import { zipSync, unzipSync, strToU8, strFromU8, type Zippable } from 'fflate'
import type { Project, Quality, TabId } from '../model/types'
import { newId } from '../model/ids'

export const CURRENT_SCHEMA_VERSION = 1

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

type Audio = { name: string; bytes: Uint8Array }

export function serializeShow(project: Project, audio: Audio | null): Uint8Array {
  const entries: Zippable = {
    [PROJECT_ENTRY]: strToU8(JSON.stringify(project))
  }
  // Stored, not deflated: WAV data hardly compresses, and deflating it froze the UI on save.
  if (audio) entries[AUDIO_PREFIX + audio.name] = [audio.bytes, { level: 0 }]
  return zipSync(entries)
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// Each step upgrades a raw project from version N to N + 1. None yet.
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {}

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

function normalizeSong(raw: unknown): Record<string, unknown> | null {
  if (raw === undefined || raw === null) return null
  if (!isRecord(raw) || !isRecord(raw.grid) || !Array.isArray(raw.grid.beatTimes)) return corrupt()
  const beatTimes = numbers(raw.grid.beatTimes)
  const meters = records(raw.grid.meters)
  const grid = {
    ...raw.grid,
    beatTimes,
    meters: meters.length > 0 ? meters : [{ ...DEFAULT_METER }],
    tempoMarkers: records(raw.grid.tempoMarkers)
  }
  const beats = Math.max(1, beatTimes.length)
  const sections = records(raw.sections, [
    { id: newId(), name: 'Partie 1', start: 0, end: beats, free: false }
  ])
  return {
    ...raw,
    grid,
    sections,
    energyPerBeat: numbers(raw.energyPerBeat),
    kicks: numbers(raw.kicks)
  }
}

function normalizeTrack(t: Record<string, unknown>): Record<string, unknown> {
  const target = t.target
  if (!isRecord(target) || (target.kind !== 'fixture' && target.kind !== 'group') || typeof target.id !== 'string') {
    return corrupt()
  }
  return {
    ...t,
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
    members: records(current.members),
    groups: records(current.groups).map((g) => ({
      ...g,
      fixtureIds: Array.isArray(g.fixtureIds) ? g.fixtureIds.filter((x) => typeof x === 'string') : []
    })),
    song: normalizeSong(current.song),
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
  if (version > CURRENT_SCHEMA_VERSION) throw new ShowFileError('version-future')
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
  const current = upgrade(raw)
  const audioKey = Object.keys(files).find((k) => k.startsWith(AUDIO_PREFIX) && k.length > AUDIO_PREFIX.length)
  if (current.song && !audioKey) throw new ShowFileError('audio-manquant')
  const project = normalize(current)
  const audio = audioKey ? { name: audioKey.slice(AUDIO_PREFIX.length), bytes: files[audioKey] } : null
  return { project, audio }
}
