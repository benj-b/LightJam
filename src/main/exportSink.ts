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
}

export interface ExportSink {
  /** Creates (or truncates) the file and returns its handle id. */
  open(path: string): Promise<number>
  /**
   * Writes `bytes` at byte offset `position`. Rejects an unknown id, a position that is not a
   * non-negative integer and bytes that are not a Uint8Array (IPC arguments are untrusted).
   * A failed write deletes the file, then rejects.
   */
  write(id: unknown, position: unknown, bytes: unknown): Promise<void>
  /** Closes the file, which is kept. */
  close(id: unknown): Promise<void>
  /** Closes the file, then deletes it. A no-op for a closed or unknown id. */
  abort(id: unknown): Promise<void>
  /** Aborts every file still open (window closed, renderer gone). */
  abortAll(): Promise<void>
  /** Path of a file closed by `close`, or null. */
  closedPath(id: unknown): string | null
}

interface OpenFile {
  path: string
  handle: SinkFileHandle
  /** Every operation on the file runs after the previous one: writes stay in arrival order. */
  queue: Promise<unknown>
}

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0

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
      .then(() => fs.unlink(file.path))
      .catch(() => undefined)
    aborting.add(done)
    void done.finally(() => aborting.delete(done))
    return done
  }

  return {
    async open(path) {
      const handle = await fs.open(path, 'w')
      const id = nextId++
      files.set(id, { path, handle, queue: Promise.resolve() })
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
            if (bytesWritten <= 0) throw new Error('Export : écriture impossible')
            done += bytesWritten
          }
        })
      } catch (e) {
        await abort(fileId)
        throw e
      }
    },

    async close(id) {
      const file = openFile(id)
      const fileId = id as number
      try {
        await enqueue(file, () => file.handle.close())
      } catch (e) {
        await abort(fileId)
        throw e
      }
      files.delete(fileId)
      closed.set(fileId, file.path)
    },

    abort: (id) => (isId(id) ? abort(id) : Promise.resolve()),

    async abortAll() {
      for (const id of [...files.keys()]) void abort(id)
      await Promise.all([...aborting])
    },

    closedPath: (id) => (isId(id) ? (closed.get(id) ?? null) : null)
  }
}
