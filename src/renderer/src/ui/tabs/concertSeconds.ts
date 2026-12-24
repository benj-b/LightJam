import type { Id } from '@core/model/types'
import { CLOSING_SEC, OPENING_SEC, OUT_SEC } from '@core/setlist/interlude'
import type { SetlistSong } from '@core/setlist/setlist'
import type { SongInfo } from '../../store/setlistStore'

/**
 * Length of the concert: a song that cannot be played is passed over, with the time after it.
 * `entrance`, `exit`: the musicians walk on first, and off at the end.
 */
export function concertSeconds(
  songs: SetlistSong[],
  infos: Record<Id, SongInfo>,
  entrance = false,
  exit = false
): number {
  let total = 0
  let gap = 0
  let last = 0
  for (const s of songs) {
    const info = infos[s.id]
    if (info?.status !== 'ok') continue
    if (total === 0 && entrance && info.members.length > 0) total = OPENING_SEC - OUT_SEC
    total += gap + info.durationSec
    last = info.members.length
    gap = s.transition.sec
  }
  return total + (exit && last > 0 ? CLOSING_SEC : 0)
}
