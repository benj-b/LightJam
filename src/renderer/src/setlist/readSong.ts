import type { Project, Song } from '@core/model/types'
import { parseShow, ShowFileError } from '@core/project/fileFormat'
import type { AudioData } from '../store/projectStore'
import type { SetlistStore } from '../store/setlistStore'
import type { SetlistSong } from '@core/setlist/setlist'

export type ReadSong =
  | { status: 'ok'; project: Project & { song: Song }; audio: AudioData }
  | { status: 'absent' | 'sans-morceau' }
  | { status: 'illisible'; message: string }

/** Why a song is passed over (`muet`: its sound cannot be decoded). */
export const SKIP_REASONS = {
  absent: 'fichier introuvable',
  illisible: 'fichier illisible',
  'sans-morceau': 'pas de morceau dans ce fichier',
  muet: 'son illisible'
} as const

/** What the setlist needs of a project; LightJam always writes it, a damaged file may lack it. */
function isComplete({ song, fixtures }: Project): boolean {
  return (
    typeof song?.title === 'string' &&
    Number.isFinite(song.durationSec) &&
    fixtures.every(
      (f) => typeof f?.name === 'string' && typeof f.dmx === 'object' && f.dmx !== null
    )
  )
}

/** Reads a song of a setlist as it is on the disk now. */
export async function readSong(path: string): Promise<ReadSong> {
  try {
    const file = await window.api.readSetlistShow(path)
    if (file.status === 'absent') return { status: 'absent' }
    const { project, audio } = parseShow(file.bytes)
    const { song } = project
    if (song && !isComplete(project)) throw new ShowFileError('corrompu')
    return song && audio
      ? { status: 'ok', project: { ...project, song }, audio }
      : { status: 'sans-morceau' }
  } catch (e) {
    return {
      status: 'illisible',
      message: e instanceof ShowFileError ? e.message : 'Impossible de lire le fichier.'
    }
  }
}

/** Shows in the list what was just read of a song. */
export function publishSong(
  setlist: SetlistStore,
  { id, path }: SetlistSong,
  read: ReadSong
): void {
  const { setInfo } = setlist.getState()
  if (read.status !== 'ok') return setInfo(id, path, read)
  const { song, stage, fixtures, members } = read.project
  const { durationSec, mainColor: color } = song
  setInfo(
    id,
    path,
    { status: 'ok', durationSec, stage, fixtures, members, color },
    song.title.trim()
  )
}
