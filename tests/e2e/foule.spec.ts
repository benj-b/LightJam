import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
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

const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

/** Selects the first section and returns its « Foule » setting. */
async function crowdSetting(): Promise<Locator> {
  await page.locator('.tl-section').first().click()
  const select = page
    .getByRole('region', { name: 'Inspecteur' })
    .getByRole('combobox', { name: 'Foule' })
  await expect(select).toBeVisible()
  return select
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-foule-'))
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

test('crowd of a section: chosen, undone, played, saved and reopened', async () => {
  const wavPath = path.join(tmpDir, 'click.wav')
  const showPath = path.join(tmpDir, 'foule.show')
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
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  // Chosen, undone, chosen again.
  const select = await crowdSetting()
  await expect(select).toHaveValue('auto')
  await expect(select.locator('option').first()).toHaveText(/^Automatique \(.+\)$/)
  await select.selectOption({ label: 'Circle pit' })
  await expect(select).toHaveValue('circle-pit')
  await blurFocus()
  await page.keyboard.press('Control+z')
  await expect(select).toHaveValue('auto')
  await select.selectOption({ label: 'Circle pit' })

  // Every behaviour draws without an error while the song plays.
  await blurFocus()
  await page.keyboard.press('Space')
  for (const label of ['Mosh pit', 'Wall of death', 'Lumières', 'Headbang', 'Calme', 'Circle pit']) {
    await select.selectOption({ label })
    await page.waitForTimeout(400)
  }
  await blurFocus()
  await page.keyboard.press('Space')

  // Kept in the file.
  await page.keyboard.press('Control+s')
  await expect.poll(() => fs.existsSync(showPath), { timeout: 30_000 }).toBe(true)
  await fileMenu('Nouveau')
  await expect(page.locator('.tl-section')).toHaveCount(0)
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, showPath)
  await fileMenu('Ouvrir…')
  await expect(page.locator('.tl-section').first()).toBeVisible({ timeout: 30_000 })
  await expect(await crowdSetting()).toHaveValue('circle-pit')
  expect(errors).toEqual([])
})
