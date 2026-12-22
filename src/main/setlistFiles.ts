import { dirname, relative, resolve, win32 } from 'path'

/**
 * Network paths (`\\server\share\…`) written in a setlist file: only on a share the user picked
 * a file from during the session. Opening someone else's setlist must not contact a server.
 */
export function createShareGuard(): { grant(path: string): void; allows(path: string): boolean } {
  const shares = new Set<string>()
  /** The share of a network path; null for a local one. */
  const shareOf = (path: string): string | null => {
    const p = win32.normalize(path)
    if (process.platform !== 'win32' || !p.startsWith('\\\\')) return null
    return p.split('\\').slice(0, 4).join('\\').toLowerCase()
  }
  return {
    grant: (path) => {
      const share = shareOf(path)
      if (share) shares.add(share)
    },
    allows: (path) => {
      const share = shareOf(path)
      return share === null || shares.has(share)
    }
  }
}

type Song = Record<string, unknown> & { path: string }

/** Rewrites the songs of a setlist file; a text that is not one is given back as it is. */
function mapSongs(text: string, map: (songs: Song[]) => void): string {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    return text
  }
  const songs = (file as { songs?: unknown } | null)?.songs
  if (!Array.isArray(songs)) return text
  map(songs.filter((s): s is Song => typeof (s as Partial<Song> | null)?.path === 'string'))
  return JSON.stringify(file, null, 2)
}

/** Adds to each song its path from the setlist file, so that a folder can be moved whole. */
export function packSetlist(text: string, file: string): string {
  return mapSongs(text, (songs) => {
    for (const s of songs) s.relative = relative(dirname(file), s.path)
  })
}

/** Points each song to where it is now: beside the setlist as it was saved, else its old place. */
export async function unpackSetlist(
  text: string,
  file: string,
  shares: { allows(path: string): boolean },
  exists: (path: string) => Promise<boolean>
): Promise<string> {
  const found = new Map<string, string>()
  const wanted: { from: string; path: string }[] = []
  mapSongs(text, (songs) => {
    for (const s of songs)
      if (typeof s.relative === 'string' && s.relative)
        wanted.push({ from: s.relative, path: resolve(dirname(file), s.relative) })
  })
  for (const { from, path } of wanted)
    if (shares.allows(path) && (await exists(path))) found.set(from, path)
  return mapSongs(text, (songs) => {
    for (const s of songs) {
      const now = found.get(String(s.relative))
      if (now) s.path = now
      delete s.relative
    }
  })
}
