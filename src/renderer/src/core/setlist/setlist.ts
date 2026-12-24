import type { Id } from '../model/types'
import { newId } from '../model/ids'

/** Light between two songs: none, dim and warm, in the next song's colour, or on the audience. */
export const TRANSITION_KINDS = ['noir', 'tamisee', 'couleur', 'public'] as const
export type TransitionKind = (typeof TRANSITION_KINDS)[number]

/** What happens between a song and the next one. */
export interface Transition {
  kind: TransitionKind
  /** From the end of a song's sound to the start of the next one. */
  sec: number
  /** The musicians go off the stage, and come back for the next song. */
  leave?: boolean
}

export interface SetlistSong {
  /** Of this line: the same song may be there twice. */
  id: Id
  path: string
  /** As last read in the file; its name before that. */
  title: string
  transition: Transition
}

export interface Setlist {
  songs: SetlistSong[]
  /** The musicians walk onto the stage before the first song. */
  entrance: boolean
  /** They walk off it after the last one. */
  exit: boolean
}

export const TRANSITION_SEC = { min: 1, max: 60, default: 4 } as const
/** Time given to a transition when the musicians are to leave the stage during it. */
export const LEAVE_SEC = 12

const FORMAT = 'lightjam-setlist'
const VERSION = 1

export class SetlistFileError extends Error {}

/** « C:\Shows\Morceau.show » → « Morceau ». */
export function titleOfPath(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.replace(/\.show$/i, '') || 'Sans titre'
}

export function newSetlistSong(path: string): SetlistSong {
  return {
    id: newId(),
    path,
    title: titleOfPath(path),
    transition: { kind: 'noir', sec: TRANSITION_SEC.default }
  }
}

export function clampTransitionSec(sec: number): number {
  return Math.min(TRANSITION_SEC.max, Math.max(TRANSITION_SEC.min, sec))
}

export function serializeSetlist({ songs, entrance, exit }: Setlist): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, entrance, exit, songs }, null, 2)
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Reads a .setlist file; what cannot be read of a song falls back, a song without a path is left out. */
export function parseSetlist(text: string): Setlist {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    raw = null
  }
  if (!isRecord(raw) || raw.format !== FORMAT || !Array.isArray(raw.songs))
    throw new SetlistFileError("Ce fichier est endommagé ou n'est pas une setlist LightJam.")
  if (typeof raw.version === 'number' && raw.version > VERSION)
    throw new SetlistFileError(
      "Cette setlist a été créée avec une version plus récente de LightJam. Mettez l'application à jour pour l'ouvrir."
    )
  const ids = new Set<Id>()
  const songs: SetlistSong[] = []
  for (const s of raw.songs as unknown[]) {
    if (!isRecord(s) || typeof s.path !== 'string' || !s.path) continue
    const song = newSetlistSong(s.path)
    if (typeof s.id === 'string' && s.id && !ids.has(s.id)) song.id = s.id
    ids.add(song.id)
    if (typeof s.title === 'string' && s.title) song.title = s.title
    const { kind, sec, leave } = isRecord(s.transition) ? s.transition : {}
    song.transition.kind = TRANSITION_KINDS.find((k) => k === kind) ?? 'noir'
    if (typeof sec === 'number' && Number.isFinite(sec))
      song.transition.sec = clampTransitionSec(sec)
    if (leave === true) song.transition.leave = true
    songs.push(song)
  }
  // Not said in the lists of LightJam up to 1.1: as in a new one.
  return { songs, entrance: raw.entrance !== false, exit: raw.exit !== false }
}
