import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'fs'
import { open, rm, unlink } from 'fs/promises'
import os from 'os'
import path from 'path'
import { createExportSink } from '../../src/main/exportSink'

let dir: string
const realFs = { open, unlink }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-sink-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const bytes = (...v: number[]): Uint8Array => Uint8Array.from(v)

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

  it('abort deletes the file', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'b.mp4')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1, 2, 3))
    await sink.abort(id)
    expect(fs.existsSync(file)).toBe(false)
    await expect(sink.write(id, 3, bytes(4))).rejects.toThrow()
  })

  it('abort after close is a no-op', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'c.mp4')
    const id = await sink.open(file)
    await sink.write(id, 0, bytes(1))
    await sink.close(id)
    await expect(sink.abort(id)).resolves.toBeUndefined()
    expect(fs.existsSync(file)).toBe(true)
    expect(sink.closedPath(id)).toBe(file)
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

  it('a failed write (disk full) deletes the file and rejects', async () => {
    const failing = {
      open: async (p: string, flags: string) => {
        const h = await open(p, flags)
        return {
          write: async () => {
            throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
          },
          close: () => h.close()
        }
      },
      unlink
    }
    const sink = createExportSink(failing)
    const file = path.join(dir, 'e.mp4')
    const id = await sink.open(file)
    await expect(sink.write(id, 0, bytes(1))).rejects.toThrow(/ENOSPC/)
    expect(fs.existsSync(file)).toBe(false)
    await expect(sink.abort(id)).resolves.toBeUndefined()
  })

  it('abortAll deletes every open file, not the closed ones', async () => {
    const sink = createExportSink(realFs)
    const open1 = path.join(dir, 'f.mp4')
    const done = path.join(dir, 'g.mp4')
    const a = await sink.open(open1)
    const b = await sink.open(done)
    await sink.write(a, 0, bytes(1))
    await sink.write(b, 0, bytes(2))
    await sink.close(b)
    await sink.abortAll()
    expect(fs.existsSync(open1)).toBe(false)
    expect(fs.existsSync(done)).toBe(true)
  })

  it('abort waits for a write in flight before deleting', async () => {
    const sink = createExportSink(realFs)
    const file = path.join(dir, 'h.mp4')
    const id = await sink.open(file)
    const w = sink.write(id, 0, new Uint8Array(1 << 20))
    const a = sink.abort(id)
    await Promise.allSettled([w])
    await a
    expect(fs.existsSync(file)).toBe(false)
  })
})
