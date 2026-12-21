import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs'
import { open, rename, rm, unlink } from 'fs/promises'
import os from 'os'
import path from 'path'
import {
  EXPORT_CREATE_ERROR,
  EXPORT_SAVE_ERROR,
  EXPORT_WRITE_ERROR,
  createExportSink
} from '../../src/main/exportSink'

let dir: string
const realFs = { open, unlink, rename }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-sink-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const bytes = (...v: number[]): Uint8Array => Uint8Array.from(v)
/** Names of the files left in the temp dir, sorted. */
const listing = (): string[] => fs.readdirSync(dir).sort()

describe('createExportSink', () => {
  it('writes chunks at their positions', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'a.mp4')
    const id = await sink.open(file)
    await sink.write(id, 4, bytes(5, 6, 7))
    await sink.write(id, 0, bytes(1, 2, 3, 4))
    await sink.write(id, 1, bytes(9)) // a region written twice keeps the last bytes
    await sink.close(id)
    expect(Array.from(fs.readFileSync(file))).toEqual([1, 9, 3, 4, 5, 6, 7])
  })

  it('writes to <path>.partial and leaves the target untouched until close', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'old.mp4')
    fs.writeFileSync(file, 'old video')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1, 2))
    expect(fs.readFileSync(file, 'utf8')).toBe('old video')
    expect(listing()).toEqual(['old.mp4', 'old.mp4.partial'])
    await sink.close(id)
    expect(Array.from(fs.readFileSync(file))).toEqual([1, 2])
    expect(listing()).toEqual(['old.mp4'])
  })

  it('abort deletes the partial file', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'b.mp4')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1, 2, 3))
    await sink.abort(id)
    expect(listing()).toEqual([])
    await expect(sink.write(id, 3, bytes(4))).rejects.toThrow()
  })

  it('an existing target survives abort', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'keep.mp4')
    fs.writeFileSync(file, 'old video')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1, 2, 3))
    await sink.abort(id)
    expect(fs.readFileSync(file, 'utf8')).toBe('old video')
    expect(listing()).toEqual(['keep.mp4'])
  })

  it('abort after close is a no-op', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'c.mp4')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1))
    await sink.close(id)
    await expect(sink.abort(id)).resolves.toBeUndefined()
    expect(fs.existsSync(file)).toBe(true)
  })

  it('reveal shows the final file once closed, and nothing before', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'r.mp4')
    const show = vi.fn()
    const id = await sink.open(file)
    expect(sink.reveal(id, show)).toBe(false)
    await sink.close(id)
    expect(sink.reveal(id, show)).toBe(true)
    expect(sink.reveal(99, show)).toBe(false)
    expect(sink.reveal('1' as unknown as number, show)).toBe(false)
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(file)
  })

  it('write on an unknown id rejects', async () => {
    const sink = createExportSink(realFs)
    await expect(sink.write(42, 0, bytes(1))).rejects.toThrow()
  })

  it('rejects invalid write arguments', async () => {
    const sink = createExportSink(realFs)
    const id = await sink.open(path.join(dir, 'd.mp4'))
    await expect(sink.write(1.5, 0, bytes(1))).rejects.toThrow()
    await expect(sink.write(id, -1, bytes(1))).rejects.toThrow()
    await expect(sink.write(id, 0.5, bytes(1))).rejects.toThrow()
    await expect(sink.write(id, 0, [1] as unknown as Uint8Array)).rejects.toThrow()
    await sink.abort(id)
  })

  it('an open failure rejects with a French message holding no path', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'missing-dir', 'x.mp4')
    const err = await sink.open(file).catch((e: Error) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toBe(EXPORT_CREATE_ERROR)
    expect((err as Error).message).not.toContain(dir)
  })

  it('a failed write (disk full) deletes the partial file and rejects without the path', async () => {
    const failing = {
      ...realFs,
      open: async (p: string, flags: string) => {
        const h = await open(p, flags)
        return {
          write: async () => {
            throw Object.assign(new Error(`ENOSPC: no space left on device, write '${p}'`), {
              code: 'ENOSPC'
            })
          },
          close: () => h.close()
        }
      }
    }
    const sink = createExportSink(failing)
    const file = path.join(dir, 'e.mp4')
    const id = await sink.open(file)
    const err = await sink.write(id, 0, bytes(1)).catch((e: Error) => e)
    expect((err as Error).message).toBe(EXPORT_WRITE_ERROR)
    expect(listing()).toEqual([])
    await expect(sink.abort(id)).resolves.toBeUndefined()
  })

  it('a rename failure removes the .partial, keeps the old target and rejects', async () => {
    const sink = createExportSink({
      ...realFs,
      rename: async (from: string) => {
        throw new Error(`EPERM: operation not permitted, rename '${from}'`)
      }
    })
    const file = path.join(dir, 'locked.mp4')
    fs.writeFileSync(file, 'old video')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1, 2))
    const err = await sink.close(id).catch((e: Error) => e)
    expect((err as Error).message).toBe(EXPORT_SAVE_ERROR)
    expect(listing()).toEqual(['locked.mp4'])
    expect(fs.readFileSync(file, 'utf8')).toBe('old video')
    const show = vi.fn()
    expect(sink.reveal(id, show)).toBe(false)
  })

  it('abortAll deletes every partial file, not the closed ones', async () => {
    const sink = createExportSink(realFs)
    const open1 = path.join(dir, 'f.mp4')
    const done = path.join(dir, 'g.mp4')
    const a = await sink.open(open1)
    const b = await sink.open(done)
    await sink.write(a, 0, bytes(1))
    await sink.write(b, 0, bytes(2))
    await sink.close(b)
    await sink.abortAll()
    expect(listing()).toEqual(['g.mp4'])
  })

  it('abort waits for a write in flight before deleting', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'h.mp4')
    const id = await sink.open(file)
    const w = sink.write(id, 0, new Uint8Array(1 << 20))
    const a = sink.abort(id)
    await Promise.allSettled([w])
    await a
    expect(listing()).toEqual([])
  })
})
