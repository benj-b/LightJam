import type { Project, Song } from '@core/model/types'
import { parseShow, ShowFileError } from '@core/project/fileFormat'
import type { AudioData } from '../store/projectStore'
import type { SetlistStore } from '../store/setlistStore'
import type { SetlistSong } from '@core/setlist/setlist'

export type ReadSong =
  | { status: 'ok'; project: Project & { song: Song }; audio: AudioData }
  | { status: 'absent' | 'sans-morceau' }
  | { status: 'illisible'; message: string }

/** Reads a song of a setlist as it is on the disk now. */
export async function readSong(path: string): Promise<ReadSong> {
  try {
    const file = await window.api.readSetlistShow(path)
    if (file.status === 'absent') return { status: 'absent' }
    const { project, audio } = parseShow(file.bytes)
    const { song } = project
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
  const { song, fixtures } = read.project
  setInfo(id, path, { status: 'ok', durationSec: song.durationSec, fixtures }, song.title.trim())
}
