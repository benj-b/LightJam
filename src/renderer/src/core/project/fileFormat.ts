import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import type { Project } from '../model/types'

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
  const entries: Record<string, Uint8Array> = {
    [PROJECT_ENTRY]: strToU8(JSON.stringify(project))
  }
  if (audio) entries[AUDIO_PREFIX + audio.name] = audio.bytes
  return zipSync(entries)
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// Each step upgrades a raw project from version N to N + 1. None yet.
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {}

export function migrate(raw: unknown): Project {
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
  const program = current.program
  if (
    !isRecord(current.stage) ||
    !Array.isArray(current.fixtures) ||
    !isRecord(program) ||
    !Array.isArray(program.tracks)
  ) {
    throw new ShowFileError('corrompu')
  }
  return current as unknown as Project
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
  const project = migrate(raw)
  const audioKey = Object.keys(files).find((k) => k.startsWith(AUDIO_PREFIX) && k.length > AUDIO_PREFIX.length)
  if (project.song && !audioKey) throw new ShowFileError('audio-manquant')
  const audio = audioKey ? { name: audioKey.slice(AUDIO_PREFIX.length), bytes: files[audioKey] } : null
  return { project, audio }
}
