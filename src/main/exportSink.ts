import { basename, dirname, extname, join } from 'path'

/** The part of a `fs/promises` FileHandle the sink uses. */
export interface SinkFileHandle {
  write(
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number
  ): Promise<{ bytesWritten: number }>
  close(): Promise<void>
}

/** The part of `fs/promises` the sink uses (real in the app, replaceable in tests). */
export interface SinkFs {
  open(path: string, flags: string): Promise<SinkFileHandle>
  unlink(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  /** Resolves when `path` exists (used to find a free file name). */
  access(path: string): Promise<void>
}

export interface SinkOptions {
  /** Waits `ms` milliseconds between two tries of the final rename (replaceable in tests). */
  sleep?: (ms: number) => Promise<void>
}

/** Messages of the errors the renderer may see: they never hold a path. */
export const EXPORT_CREATE_ERROR = 'Impossible de créer le fichier vidéo.'
export const EXPORT_WRITE_ERROR = "Impossible d'écrire le fichier vidéo."
export const EXPORT_SAVE_ERROR = "Impossible d'enregistrer le fichier vidéo."

/** Suffix of the file written during the export, renamed onto the target when it closes. */
export const PARTIAL_SUFFIX = '.partial'

/** No export file grows past 64 GiB: a write ending further is refused. */
export const MAX_EXPORT_BYTES = 64 * 2 ** 30

/** The final rename is tried this many times, this far apart, while the target is locked. */
const RENAME_TRIES = 5
const RENAME_RETRY_MS = 200
/** Errors of a file held by another program (a player, the antivirus, the indexer). */
const LOCKED_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])
/** How many numbered names are tried for the temporary file and for a locked target. */
const MAX_NAME_TRIES = 1000

export interface ExportSink {
  /**
   * Creates `<path>.partial` and returns its handle id. The temporary file is created
   * exclusively: when `<path>.partial` exists already, `<path>.1.partial`, `<path>.2.partial`…
   * The target itself is not touched until `close`, so cancelling over an existing video keeps it.
   */
  open(path: string): Promise<number>
  /**
   * Writes `bytes` at byte offset `position`. Rejects an unknown id, a position that is not a
   * non-negative integer, a write ending past `MAX_EXPORT_BYTES` and bytes that are not a
   * Uint8Array (IPC arguments are untrusted).
   * A failed write deletes the partial file, then rejects.
   */
  write(id: unknown, position: unknown, bytes: unknown): Promise<void>
  /**
   * Closes the partial file and renames it onto the target (replacing it), then resolves the
   * base name of the saved file. A target held by another program is tried again a few times;
   * if it stays locked the video is kept under the first free name `<nom> (2).mp4`,
   * `<nom> (3).mp4`… On any other failure the partial file is deleted, the target is left as it
   * was, and the call rejects.
   */
  close(id: unknown): Promise<string>
  /** Closes the partial file, then deletes it. A no-op for a closed or unknown id. */
  abort(id: unknown): Promise<void>
  /** Aborts every file still open (window closed, renderer gone). */
  abortAll(): Promise<void>
  /** Calls `show` with the final path of a file closed by `close`; false when there is none. */
  reveal(id: unknown, show: (path: string) => void): boolean
}

interface OpenFile {
  /** The target chosen in the dialog. */
  path: string
  /** The file actually written: `<path>.partial` (or `<path>.<n>.partial`). */
  partial: string
  handle: SinkFileHandle
  /** Every operation on the file runs after the previous one: writes stay in arrival order. */
  queue: Promise<unknown>
}

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0

const errorCode = (e: unknown): unknown => (e as { code?: unknown } | null)?.code

/** `<dir>/<nom> (n)<ext>` for `<dir>/<nom><ext>`. */
function numberedName(path: string, n: number): string {
  const ext = extname(path)
  return join(dirname(path), `${basename(path, ext)} (${n})${ext}`)
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** An error for the renderer: a fixed French message, the original (with its path) as cause. */
const userError = (message: string, cause: unknown): Error => new Error(message, { cause })

/**
 * Files the export writes as it goes. The renderer only knows the ids: main chose the paths in
 * its own dialog. A file not closed by `close` is deleted (cancel, error, window closed).
 */
export function createExportSink(fs: SinkFs, options: SinkOptions = {}): ExportSink {
  const sleep = options.sleep ?? defaultSleep
  let nextId = 1
  const files = new Map<number, OpenFile>()
  const closed = new Map<number, string>()
  const aborting = new Set<Promise<void>>()

  /** Runs `op` after the file's pending operations. */
  function enqueue<T>(file: OpenFile, op: () => Promise<T>): Promise<T> {
    const run = file.queue.then(op, op)
    file.queue = run.catch(() => undefined)
    return run
  }

  function openFile(id: unknown): OpenFile {
    const file = isId(id) ? files.get(id) : undefined
    if (!file) throw new Error(`Export : fichier ${String(id)} inconnu ou déjà fermé`)
    return file
  }

  /** Renames `from` onto `to`, trying again while `to` (or `from`) is locked. */
  async function renameRetrying(from: string, to: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await fs.rename(from, to)
        return
      } catch (e) {
        if (attempt >= RENAME_TRIES || !LOCKED_CODES.has(errorCode(e) as string)) throw e
        await sleep(RENAME_RETRY_MS)
      }
    }
  }

  /** Whether nothing exists at `path`. */
  const isFree = (path: string): Promise<boolean> =>
    fs.access(path).then(
      () => false,
      (e) => errorCode(e) === 'ENOENT'
    )

  /**
   * Renames the finished partial file onto the target; if the target stays locked, onto the
   * first free `<nom> (n).mp4`. Resolves the path the video was saved at.
   */
  async function save(file: OpenFile): Promise<string> {
    try {
      await renameRetrying(file.partial, file.path)
      return file.path
    } catch (e) {
      if (!LOCKED_CODES.has(errorCode(e) as string)) throw e
      for (let n = 2; n < MAX_NAME_TRIES; n++) {
        const sibling = numberedName(file.path, n)
        if (!(await isFree(sibling))) continue
        await renameRetrying(file.partial, sibling)
        return sibling
      }
      throw e
    }
  }

  function abort(id: number): Promise<void> {
    const file = files.get(id)
    if (!file) return Promise.resolve()
    files.delete(id)
    const done = file.queue
      .then(() => file.handle.close())
      .catch(() => undefined)
      .then(() => fs.unlink(file.partial))
      .catch(() => undefined)
    aborting.add(done)
    void done.finally(() => aborting.delete(done))
    return done
  }

  return {
    async open(path) {
      let partial = ''
      let handle: SinkFileHandle | null = null
      // Exclusive creation: a file of the user's that happens to bear the name is never touched.
      for (let n = 0; !handle; n++) {
        partial = n === 0 ? path + PARTIAL_SUFFIX : `${path}.${n}${PARTIAL_SUFFIX}`
        try {
          handle = await fs.open(partial, 'wx')
        } catch (e) {
          if (errorCode(e) !== 'EEXIST' || n + 1 >= MAX_NAME_TRIES) {
            throw userError(EXPORT_CREATE_ERROR, e)
          }
        }
      }
      const id = nextId++
      files.set(id, { path, partial, handle, queue: Promise.resolve() })
      return id
    },

    async write(id, position, bytes) {
      const file = openFile(id)
      if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < 0) {
        throw new Error(`Export : position invalide ${String(position)}`)
      }
      if (!(bytes instanceof Uint8Array)) throw new Error('Export : données invalides')
      if (position + bytes.length > MAX_EXPORT_BYTES) {
        throw new Error(`Export : écriture au-delà de ${MAX_EXPORT_BYTES} octets`)
      }
      const fileId = id as number
      try {
        await enqueue(file, async () => {
          let done = 0
          while (done < bytes.length) {
            const { bytesWritten } = await file.handle.write(
              bytes,
              done,
              bytes.length - done,
              position + done
            )
            if (bytesWritten <= 0) throw new Error('write returned 0 bytes')
            done += bytesWritten
          }
        })
      } catch (e) {
        await abort(fileId)
        throw userError(EXPORT_WRITE_ERROR, e)
      }
    },

    async close(id) {
      const file = openFile(id)
      const fileId = id as number
      let saved: string
      try {
        saved = await enqueue(file, async () => {
          await file.handle.close()
          return save(file)
        })
      } catch (e) {
        // A second close of the handle fails harmlessly; the partial file is deleted.
        await abort(fileId)
        throw userError(EXPORT_SAVE_ERROR, e)
      }
      files.delete(fileId)
      closed.set(fileId, saved)
      return basename(saved)
    },

    abort: (id) => (isId(id) ? abort(id) : Promise.resolve()),

    async abortAll() {
      for (const id of [...files.keys()]) void abort(id)
      await Promise.all([...aborting])
    },

    reveal(id, show) {
      const path = isId(id) ? closed.get(id) : undefined
      if (!path) return false
      show(path)
      return true
    }
  }
}
