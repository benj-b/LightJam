import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, drawn, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let dir: string

interface Point {
  x: number
  y: number
}
interface Hook {
  screenPosition(kind: 'member', id: string): Point | null
  memberAnimatedPosition(id: string): Point | null
}

const tab = (name: string): Locator => page.getByRole('tab', { name, exact: true })
const moves = (): Locator => page.getByRole('group', { name: 'Déplacements' })
const dot = (id: string): Locator => page.locator(`[data-move-id="${id}"]`)
/** How far from their own place a musician is drawn, in pixels of the 3D view. */
async function away(id: string): Promise<Point> {
  await drawn(page)
  return page.evaluate((i) => {
    const h = (window as unknown as { __lightjamStage: Hook }).__lightjamStage
    const [a, b] = [h.screenPosition('member', i)!, h.memberAnimatedPosition(i)!]
    return { x: b.x - a.x, y: b.y - a.y }
  }, id)
}
async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
async function answer(open: string, save: string): Promise<void> {
  await app.evaluate(
    ({ dialog }, [from, to]) => {
      dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [from] })) as never
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: to })) as never
    },
    [open, save]
  )
}
async function seek(beat: number): Promise<void> {
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click(ruler.x + 24 * beat + 6, ruler.y + ruler.height / 2)
}

test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-deplacements-'))
  fs.writeFileSync(path.join(dir, 'clics.wav'), clickTrackWav(12))
  app = await launchApp()
  page = await app.firstWindow()
})
test.afterAll(async () => {
  await app?.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('a soloist comes forward and goes back; the user sends the others where they want', async () => {
  test.setTimeout(90_000)
  const made = path.join(dir, 'clics.show')
  await answer(path.join(dir, 'clics.wav'), made)
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau', exact: true })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Choisir un autre kit' }).click({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Pro', exact: true }).click()
  await fileMenu('Enregistrer sous…')
  await expect(page.locator('.tb-file')).toHaveText('clics.show')

  // The same song with a band, and three parts of 13 beats, all in view in a small window.
  const files = unzipSync(fs.readFileSync(made))
  const project = JSON.parse(strFromU8(files['project.json']))
  project.members = [
    ['gui', 'Léa', 'guitare', -2.5],
    ['voix', 'Tom', 'chant', 0]
  ].map(([id, name, instrument, x]) => ({
    id,
    name,
    instrument,
    sings: false,
    second: null,
    rotationY: 0,
    position: { x, y: 0, z: -3 }
  }))
  project.song.sections = ['couplet', 'solo', 'refrain'].map((kind, i) => ({
    id: kind,
    name: kind,
    kind,
    start: i * 13,
    end: i * 13 + 13,
    free: false
  }))
  const band = path.join(dir, 'groupe.show')
  fs.writeFileSync(
    band,
    zipSync({ ...files, 'project.json': strToU8(JSON.stringify(project)) }, { level: 0 })
  )
  const saved = path.join(dir, 'sauve.show')
  await answer(band, saved)
  await fileMenu('Ouvrir…')
  await expect(page.locator('.tb-file')).toHaveText('groupe.show')

  // By itself: at their place in the verse, forward in the solo.
  await tab('Studio').click()
  await seek(10)
  await expect.poll(async () => Math.abs((await away('gui')).y)).toBeLessThan(10)
  await seek(24)
  await expect.poll(async () => (await away('gui')).y).toBeGreaterThan(20)
  await seek(32)
  await expect.poll(async () => Math.abs((await away('gui')).y)).toBeLessThan(10)

  // The solo: the singer goes off the stage, dragged on the small plan.
  await page.locator('.tl-section', { hasText: 'solo' }).click()
  await expect(moves().getByRole('combobox', { name: 'Léa', exact: true })).toContainText(
    'Automatique (Devant de la scène)'
  )
  await dot('voix').scrollIntoViewIfNeeded()
  const plan = (await moves().getByRole('img').boundingBox())!
  const from = (await dot('voix').boundingBox())!
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 20, y, { steps: 4 })
  await page.mouse.move(plan.x + plan.width - 4, y, { steps: 6 })
  await page.mouse.up()
  await expect(moves().getByRole('combobox', { name: 'Tom', exact: true })).toHaveValue('dehors')
  await seek(24)
  await expect.poll(async () => (await away('voix')).x).toBeGreaterThan(100)
  const shots = process.env.LIGHTJAM_SHOTS
  if (shots) await page.screenshot({ path: `${shots}/deplacements.png` })
  await moves().getByRole('combobox', { name: 'Léa', exact: true }).selectOption('Sa place')
  await expect.poll(async () => Math.abs((await away('gui')).y)).toBeLessThan(10)

  // Kept in the file.
  await fileMenu('Enregistrer sous…')
  await expect(page.locator('.tb-file')).toHaveText('sauve.show')
  const again = JSON.parse(strFromU8(unzipSync(fs.readFileSync(saved))['project.json']))
  expect(again.song.sections[1].moves).toEqual({ voix: 'dehors', gui: 'place' })
})
