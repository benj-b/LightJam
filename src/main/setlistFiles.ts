import { dirname, relative, resolve, sep, win32 } from 'path'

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

/**
 * Adds to each song its path from the setlist file, so that a folder can be moved whole; with
 * `/` on every system, so that it can go from Windows to a Mac and back. A song of `missing`
 * (see `unpackSetlist`) keeps the place it was expected at: its file may still come there.
 */
export function packSetlist(
  text: string,
  file: string,
  missing: ReadonlyMap<string, string> = new Map()
): string {
  return mapSongs(text, (songs) => {
    for (const s of songs) {
      const place = missing.get(s.path) ?? s.path
      s.relative = relative(dirname(file), place).split(sep).join('/')
    }
  })
}

/**
 * The ways a relative path may be spelled here: as written, with the `\\` of Windows (setlists
 * saved before `/` was used), and with accents in one piece or apart, as a Mac may write them.
 */
function spellings(path: string): string[] {
  const slashes = [path, path.replaceAll('\\', '/')]
  return [...new Set(slashes.flatMap((p) => [p, p.normalize('NFC'), p.normalize('NFD')]))]
}

/**
 * Points each song to where it is now: beside the setlist as it was saved, else its old place.
 * `missing` is filled with the songs found at neither, and where they were expected.
 */
export async function unpackSetlist(
  text: string,
  file: string,
  shares: { allows(path: string): boolean },
  exists: (path: string) => Promise<boolean>,
  missing: Map<string, string> = new Map()
): Promise<string> {
  const found = new Map<string, string>()
  const wanted = new Set<string>()
  const old = new Map<string, string>()
  mapSongs(text, (songs) => {
    for (const s of songs)
      if (typeof s.relative === 'string' && s.relative) {
        wanted.add(s.relative)
        old.set(s.path, s.relative)
      }
  })
  for (const from of wanted)
    for (const spelling of spellings(from)) {
      const path = resolve(dirname(file), spelling)
      if (!shares.allows(path) || !(await exists(path))) continue
      found.set(from, path)
      break
    }
  missing.clear()
  for (const [path, from] of old)
    if (!found.has(from) && !(shares.allows(path) && (await exists(path))))
      missing.set(path, resolve(dirname(file), from.replaceAll('\\', '/')))
  return mapSongs(text, (songs) => {
    for (const s of songs) {
      const now = found.get(String(s.relative))
      if (now) s.path = now
      delete s.relative
    }
  })
}
