import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let dir: string

const tab = (name: string): Locator =>
  page.getByRole('tablist', { name: 'Espaces de travail' }).getByRole('tab', { name })
const button = (name: string): Locator =>
  page.getByRole('tabpanel', { name: 'Setlist' }).getByRole('button', { name, exact: true })
const rows = (): Locator => page.getByRole('list', { name: 'Morceaux de la setlist' }).getByRole('listitem')

async function answerOpen(...files: string[]): Promise<void> {
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as never
  }, files)
}
async function answerSave(filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, filePath)
}
async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
async function shot(name: string): Promise<void> {
  const base = process.env.SETLIST_SHOT
  if (base) await page.screenshot({ path: `${base}-${name}.png` })
}

/** Imports the short song as `title` and saves it as `<title>.show`. */
async function makeSong(title: string): Promise<void> {
  await answerOpen(path.join(dir, 'clics.wav'))
  await fileMenu(title === 'Alpha' ? 'Importer un morceau…' : 'Nouveau morceau avec la même scène…')
  const questions = page.getByRole('dialog', { name: 'Le morceau', exact: true })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill(title)
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  if (title === 'Alpha') await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(questions).toBeHidden()
  await expect(tab('Rendu')).toBeEnabled()
  await answerSave(path.join(dir, 'concert', `${title}.show`))
  await fileMenu('Enregistrer sous…')
  await expect(page.locator('.tb-file')).toHaveText(`${title}.show`)
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-setlist-'))
  fs.mkdirSync(path.join(dir, 'concert'))
  // 4 bars at 120 BPM: 8 s.
  fs.writeFileSync(path.join(dir, 'clics.wav'), clickTrackWav(4))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  // « Ne pas enregistrer » to every question.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})
test.afterAll(async () => {
  await app?.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('two songs follow each other, and the open project comes back unsaved as it was', async () => {
  test.setTimeout(120_000)
  await makeSong('Alpha')
  await makeSong('Beta')
  const shows = ['Alpha', 'Beta'].map((n) => path.join(dir, 'concert', `${n}.show`))
  const before = shows.map((p) => fs.readFileSync(p))
  // An edit of the open project, not saved.
  await page.getByLabel('Qualité').selectOption('basse')
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')

  await tab('Setlist').click()
  await answerOpen(...shows)
  await button('Ajouter des morceaux…').click()
  await expect(rows()).toHaveCount(2)
  await expect(rows().first()).toContainText('0:08')
  await expect(page.getByText(/par rapport au premier morceau/)).toHaveCount(0)
  const gap = page.getByLabel('Noir après Alpha (secondes)')
  await gap.fill('2')
  await gap.press('Enter')
  await shot('liste')

  const curtain = page.locator('.setlist-curtain')
  await page.locator('.setlist-stage').hover()
  await button('Lancer').click()
  await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible()
  await expect(button('Pause')).toBeEnabled({ timeout: 10_000 })
  await expect(tab('Scène')).toBeDisabled()
  await expect(curtain).toHaveCSS('opacity', '0')
  await shot('joue')
  // The end of Alpha: dark, then Beta by itself.
  await expect(page.getByRole('heading', { name: 'Beta' })).toBeVisible({ timeout: 15_000 })
  const dark = Date.now()
  await expect(curtain).toHaveCSS('opacity', '1')
  await shot('noir')
  await expect(button('Pause')).toBeEnabled({ timeout: 10_000 })
  expect(Date.now() - dark).toBeGreaterThan(1500)
  expect(Date.now() - dark).toBeLessThan(4000)
  // The end of the last one gives everything back.
  await expect(button('Lancer')).toBeVisible({ timeout: 20_000 })
  await expect(tab('Scène')).toBeEnabled()
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')
  await expect(page.getByLabel('Qualité')).toHaveValue('basse')
  await expect(curtain).toHaveCSS('opacity', '0')
  // The songs' files were only read.
  shows.forEach((p, i) => expect(fs.readFileSync(p).equals(before[i])).toBe(true))
})

test('the setlist is found again when its folder moves; a missing song is said, and located', async () => {
  const file = path.join(dir, 'concert', 'Concert.setlist')
  await answerSave(file)
  await button('Enregistrer').click()
  await expect(page.getByText('Concert.setlist', { exact: true })).toBeVisible()
  const moved = path.join(dir, 'ailleurs')
  fs.renameSync(path.join(dir, 'concert'), moved)
  fs.renameSync(path.join(moved, 'Beta.show'), path.join(dir, 'Beta bis.show'))

  await answerOpen(path.join(moved, 'Concert.setlist'))
  await button('Ouvrir…').click()
  await expect(rows().first()).toContainText('0:08')
  await expect(rows().nth(1)).toContainText('Fichier introuvable')
  await expect(page.getByLabel('Noir après Alpha (secondes)')).toHaveValue('2')
  await shot('introuvable')
  await answerOpen(path.join(dir, 'Beta bis.show'))
  await button('Retrouver…').click()
  await expect(rows().nth(1)).toContainText('0:08')

  // Dragging a line with the mouse changes the order.
  await rows().nth(1).locator('.setlist-title').dragTo(rows().first().locator('.setlist-title'))
  await expect(rows().first()).toContainText('Beta')
})
