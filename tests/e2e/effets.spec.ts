import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string
const errors: string[] = []

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-effets-'))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('effects refused to the automatic lighting: regenerated without them, saved, reopened', async () => {
  const wavPath = path.join(tmpDir, 'click.wav')
  const showPath = path.join(tmpDir, 'effets.show')
  fs.writeFileSync(wavPath, clickTrackWav())
  await app.evaluate(
    ({ dialog }, [open, save]) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: save })) as never
    },
    [wavPath, showPath] as [string, string]
  )
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  // The song panel: in the Studio, with nothing selected.
  await page.getByRole('tab', { name: 'Studio' }).click()
  const panel = page.getByRole('region', { name: 'Inspecteur' })
  // A folded track sums up its effects.
  const bars = page.getByText('Chenillard · Couleur fixe')
  const moves = page.getByText('Niveau · Couleur fixe · Cercle')
  await expect(bars).toBeVisible()
  await expect(moves).toBeVisible()
  const summary = panel.getByText(/^Effets automatiques/)
  await expect(summary).toHaveText('Effets automatiques : tous')
  await summary.click()
  if (process.env.EFFETS_SHOT) await page.screenshot({ path: process.env.EFFETS_SHOT })
  const box = panel.getByRole('checkbox', { name: 'Chenillard', exact: true })
  await box.uncheck()
  // A click on a box leaves the shortcuts working.
  await page.keyboard.press('Control+z')
  await expect(box).toBeChecked()
  await panel.getByText('Chenillard', { exact: true }).click()
  await expect(box).not.toBeChecked()
  await page.keyboard.press('Control+z')
  await expect(box).toBeChecked()
  await box.uncheck()
  await panel.getByRole('checkbox', { name: 'Mouvement' }).uncheck()
  // Nothing changes before the lights are generated again.
  await expect(bars).toBeVisible()
  await panel.getByRole('button', { name: "Régénérer l'éclairage" }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remplacer' }).click()
  await expect(bars).toHaveCount(0)
  await expect(moves).toHaveCount(0)
  await expect(page.getByText('Vague · Couleur fixe')).toBeVisible()
  await expect(page.getByText('Niveau · Couleur fixe · Position fixe').first()).toBeVisible()
  if (process.env.EFFETS_SHOT) {
    await page.screenshot({ path: process.env.EFFETS_SHOT.replace('.png', '-sans.png') })
  }

  await page.keyboard.press('Control+s')
  await expect.poll(() => fs.existsSync(showPath), { timeout: 30_000 }).toBe(true)
  await fileMenu('Nouveau')
  await expect(page.locator('.tl-section')).toHaveCount(0)
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, showPath)
  await fileMenu('Ouvrir…')
  await expect(page.locator('.tl-section').first()).toBeVisible({ timeout: 30_000 })
  await expect(summary).toHaveText('Effets automatiques : 8 écartés')
  expect(errors).toEqual([])
})
