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
}

/** Messages of the errors the renderer may see: they never hold a path. */
export const EXPORT_CREATE_ERROR = 'Impossible de créer le fichier vidéo.'
export const EXPORT_WRITE_ERROR = "Impossible d'écrire le fichier vidéo."
export const EXPORT_SAVE_ERROR = "Impossible d'enregistrer le fichier vidéo."

/** Suffix of the file written during the export, renamed onto the target when it closes. */
export const PARTIAL_SUFFIX = '.partial'

export interface ExportSink {
  /**
   * Creates `<path>.partial` and returns its handle id. The target itself is not touched until
   * `close`, so cancelling over an existing video keeps it.
   */
  open(path: string): Promise<number>
  /**
   * Writes `bytes` at byte offset `position`. Rejects an unknown id, a position that is not a
   * non-negative integer and bytes that are not a Uint8Array (IPC arguments are untrusted).
   * A failed write deletes the partial file, then rejects.
   */
  write(id: unknown, position: unknown, bytes: unknown): Promise<void>
  /**
   * Closes the partial file and renames it onto the target (replacing it). On failure the
   * partial file is deleted, the target is left as it was, and the call rejects.
   */
  close(id: unknown): Promise<void>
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
  /** The file actually written: `<path>.partial`. */
  partial: string
  handle: SinkFileHandle
  /** Every operation on the file runs after the previous one: writes stay in arrival order. */
  queue: Promise<unknown>
}

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0

/** An error for the renderer: a fixed French message, the original (with its path) as cause. */
const userError = (message: string, cause: unknown): Error => new Error(message, { cause })

/**
 * Files the export writes as it goes. The renderer only knows the ids: main chose the paths in
 * its own dialog. A file not closed by `close` is deleted (cancel, error, window closed).
 */
export function createExportSink(fs: SinkFs): ExportSink {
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
      const partial = path + PARTIAL_SUFFIX
      let handle: SinkFileHandle
      try {
        handle = await fs.open(partial, 'w')
      } catch (e) {
        throw userError(EXPORT_CREATE_ERROR, e)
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
      try {
        await enqueue(file, async () => {
          await file.handle.close()
          await fs.rename(file.partial, file.path)
        })
      } catch (e) {
        // A second close of the handle fails harmlessly; the partial file is deleted.
        await abort(fileId)
        throw userError(EXPORT_SAVE_ERROR, e)
      }
      files.delete(fileId)
      closed.set(fileId, file.path)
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
