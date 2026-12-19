import type { GenreId } from '@core/model/types'
import { isGenreId } from '@core/autoprog/genres'

const KEY = 'lightjam.lastGenre'

/** Genre chosen at the last import; « autre » when nothing valid is stored. */
export function readLastGenre(): GenreId {
  try {
    const v = localStorage.getItem(KEY)
    return isGenreId(v) ? v : 'autre'
  } catch {
    return 'autre'
  }
}

export function writeLastGenre(genre: GenreId): void {
  try {
    localStorage.setItem(KEY, genre)
  } catch {
    // Storage unavailable: the genre is simply not remembered.
  }
}
