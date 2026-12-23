import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRecentFiles, showInArgs } from '../../src/main/recentFiles'

let dir: string
let file: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lightjam-recents-'))
  file = join(dir, 'recents.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('recent files', () => {
  it('the latest first, once each, whatever the case', async () => {
    const r = createRecentFiles(file)
    await r.add('C:\\a.show')
    await r.add('C:\\b.show')
    await r.add('C:\\A.show')
    expect(await r.list()).toEqual(['C:\\A.show', 'C:\\b.show'])
    await r.remove('C:\\B.show')
    expect(await createRecentFiles(file).list()).toEqual(['C:\\A.show'])
  })

  it('keeps eight, even when asked for all at once', async () => {
    const r = createRecentFiles(file)
    await Promise.all(Array.from({ length: 10 }, (_, i) => r.add(`/${i}.show`)))
    expect(await r.list()).toEqual([9, 8, 7, 6, 5, 4, 3, 2].map((i) => `/${i}.show`))
  })

  it('two LightJam share the list', async () => {
    const [a, b] = [createRecentFiles(file), createRecentFiles(file)]
    await a.add('/a.show')
    await b.add('/b.show')
    expect(await a.list()).toEqual(['/b.show', '/a.show'])
  })

  it('a damaged list, or something else in it, does no harm', async () => {
    const r = createRecentFiles(file)
    expect(await r.list()).toEqual([])
    writeFileSync(file, '{')
    expect(await r.list()).toEqual([])
    writeFileSync(file, JSON.stringify([3, '/x.exe', '/ok.show']))
    expect(await r.list()).toEqual(['/ok.show'])
    await r.add('/new.show')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(['/new.show', '/ok.show'])
  })

  it('a list that cannot be written is only missed by the menu', async () => {
    const r = createRecentFiles(join(dir, 'absent', 'recents.json'))
    await expect(r.add('/a.show')).resolves.toBeUndefined()
  })
})

describe('showInArgs', () => {
  it.each([
    [['C:\\Mes morceaux\\Été.SHOW'], 'C:\\Mes morceaux\\Été.SHOW'],
    [['--allow-file-access', 'x.show'], 'x.show'],
    [['--log=x.show'], null],
    [['out/main/index.js'], null],
    [[], null]
  ])('%j', (args, path) => {
    expect(showInArgs(args, dir)).toBe(path && resolve(dir, path))
  })
})
