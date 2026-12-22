import type { Id } from '@core/model/types'
import type { SetlistSong } from '@core/setlist/setlist'
import type { SongInfo } from '../../store/setlistStore'

/** Length of the concert: a song that cannot be played is passed over, with the time after it. */
export function concertSeconds(songs: SetlistSong[], infos: Record<Id, SongInfo>): number {
  let total = 0
  let gap = 0
  for (const s of songs) {
    const info = infos[s.id]
    if (info?.status !== 'ok') continue
    total += gap + info.durationSec
    gap = s.transition.sec
  }
  return total
}
