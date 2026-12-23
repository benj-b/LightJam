import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createWorkingCopies,
  type CopyToKeep,
  type WorkingCopies
} from '../../src/main/workingCopies'

let dir: string
let clock: number
/** Numbers of the processes running « now ». */
let running: Set<number>

const START = 1_000_000

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-copies-'))
  clock = START + 1000
  running = new Set()
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

function lightjam(pid: number, startedAt = START): WorkingCopies {
  running.add(pid)
  return createWorkingCopies({
    dir: path.join(dir, 'copies'),
    pid,
    isRunning: (p) => running.has(p),
    startedAt,
    now: () => clock++
  })
}
const bytes = (...n: number[]): Uint8Array => new Uint8Array(n)
const copy = (n: number, sound: Uint8Array | 'same' | null = bytes(9, 9)): CopyToKeep => ({
  show: bytes(n),
  sound,
  name: 'Hysteria',
  path: null
})
const files = (): string[] =>
  fs.existsSync(path.join(dir, 'copies'))
    ? (fs.readdirSync(path.join(dir, 'copies'), { recursive: true }) as string[])
    : []

describe('working copies', () => {
  it('a copy left by a LightJam that died is found, with its latest state and its sound', async () => {
    const dead = lightjam(1)
    await dead.keep(copy(1))
    await dead.keep(copy(2, 'same'))
    // The folder, its card, one project and one sound: nothing piles up.
    expect(files()).toHaveLength(4)
    running.delete(1)

    const next = lightjam(2)
    const found = (await next.find())!
    expect(found.name).toBe('Hysteria')
    expect(await next.take(found.id)).toEqual({ show: bytes(2), sound: bytes(9, 9), path: null })
  })

  it('a copy is left alone while its LightJam runs, unless the computer restarted since', async () => {
    await lightjam(1).keep(copy(1))
    const other = lightjam(2)
    expect(await other.find()).toBeNull()
    const [id] = fs.readdirSync(path.join(dir, 'copies'))
    expect(await other.take(id)).toBeNull()
    await other.forget(id)
    expect(files()).toHaveLength(4)
    expect(await lightjam(3, clock + 1000).find()).not.toBeNull()
  })

  it('the page that crashed finds its own copy', async () => {
    const app = lightjam(1)
    expect(await app.kept()).toBe(false)
    await app.keep(copy(1))
    expect(await app.kept()).toBe(true)
    expect(await app.find()).not.toBeNull()
  })

  it('saving drops the copy, a taken one included', async () => {
    const dead = lightjam(1)
    await dead.keep(copy(1))
    await dead.drop()
    expect(files()).toEqual([])
    await dead.keep(copy(3))
    running.delete(1)
    const next = lightjam(2)
    await next.take((await next.find())!.id)
    await next.keep(copy(4, 'same'))
    expect(files()).toHaveLength(4)
    await next.drop()
    expect(files()).toEqual([])
    expect(await next.find()).toBeNull()
  })

  it('a drop asked while a copy is being written comes after it', async () => {
    const app = lightjam(1)
    void app.keep(copy(1))
    void app.drop()
    await app.idle()
    expect(files()).toEqual([])
  })

  it('offers the latest first; forgetting it leaves the older one', async () => {
    for (const pid of [1, 2]) {
      await lightjam(pid).keep({ ...copy(pid), name: `Morceau ${pid}` })
      running.delete(pid)
    }
    const next = lightjam(3)
    const found = (await next.find())!
    expect(found.name).toBe('Morceau 2')
    await next.forget(found.id)
    expect((await next.find())!.name).toBe('Morceau 1')
  })

  it('gives back the file of the project only when it has not changed since', async () => {
    const show = path.join(dir, 'a.show')
    fs.writeFileSync(show, 'x')
    const at = async (seconds: number): Promise<string | null> => {
      const app = lightjam(1)
      await app.keep({ ...copy(1), path: show })
      fs.utimesSync(show, seconds, seconds)
      const id = (await app.find())!.id
      return (await app.take(id))!.path
    }
    expect(await at(1)).toBe(show)
    expect(await at(9_999_999)).toBeNull()
    fs.rmSync(show)
    const app = lightjam(1)
    await app.keep({ ...copy(1), path: show })
    expect((await app.take((await app.find())!.id))!.path).toBeNull()
  })

  it('ignores what is not a copy, and an id that leaves its folder', async () => {
    fs.mkdirSync(path.join(dir, 'copies', 'vide'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'copies', 'casse'))
    fs.writeFileSync(path.join(dir, 'copies', 'casse', 'copie.json'), '{"pid":')
    fs.writeFileSync(path.join(dir, 'precieux'), 'x')
    const app = lightjam(1)
    expect(await app.find()).toBeNull()
    expect(await app.take('../precieux')).toBeNull()
    await app.forget('..')
    expect(fs.existsSync(path.join(dir, 'precieux'))).toBe(true)
  })

  it('clears the folder of a first copy that was never finished', async () => {
    const half = path.join(dir, 'copies', '123-7')
    fs.mkdirSync(half, { recursive: true })
    fs.writeFileSync(path.join(half, 'son-123'), 'x')
    running.add(7)
    expect(await lightjam(1).find()).toBeNull()
    expect(fs.existsSync(half)).toBe(true)
    running.delete(7)
    expect(await lightjam(1).find()).toBeNull()
    expect(fs.existsSync(half)).toBe(false)
  })

  it("'same' without a previous copy is refused: the sound would be missing", async () => {
    const app = lightjam(1)
    await expect(app.keep(copy(1, 'same'))).rejects.toThrow()
    await app.keep(copy(1))
    expect(await app.kept()).toBe(true)
  })
})
