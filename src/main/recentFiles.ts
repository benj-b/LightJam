import { readFile, rename, writeFile } from 'fs/promises'
import { extname, resolve } from 'path'

export interface RecentFiles {
  /** Paths, the latest first. */
  list(): Promise<string[]>
  /** Opened or saved: goes first. Never rejects: the file itself was handled. */
  add(path: string): Promise<void>
  remove(path: string): Promise<void>
}

const MAX = 8

const isShow = (path: unknown): path is string =>
  typeof path === 'string' && extname(path).toLowerCase() === '.show'

/** Windows and macOS do not tell upper from lower case in file names. */
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/**
 * The .show files used last, kept in `file`. Read again each time: several LightJam may run at
 * once, and share it.
 */
export function createRecentFiles(file: string): RecentFiles {
  let last: Promise<void> = Promise.resolve()

  const list = async (): Promise<string[]> => {
    try {
      const paths: unknown = JSON.parse(await readFile(file, 'utf8'))
      return Array.isArray(paths) ? paths.filter(isShow).slice(0, MAX) : []
    } catch {
      // None yet, or a damaged file: the next one opened starts it again.
      return []
    }
  }

  const change = (edit: (paths: string[]) => string[]): Promise<void> => {
    last = last.then(async () => {
      try {
        const part = `${file}.${process.pid}`
        await writeFile(part, JSON.stringify(edit(await list()).slice(0, MAX)), 'utf8')
        await rename(part, file)
      } catch {
        // Only the menu misses it.
      }
    })
    return last
  }

  return {
    list: () => last.then(list),
    add: (path) => change((paths) => [path, ...paths.filter((p) => !same(p, path))]),
    remove: (path) => change((paths) => paths.filter((p) => !same(p, path)))
  }
}

/** The .show file LightJam was started with (double-click on Windows); null when none. */
export function showInArgs(args: string[], cwd: string): string | null {
  const path = args.find((a) => !a.startsWith('-') && isShow(a))
  return path ? resolve(cwd, path) : null
}
