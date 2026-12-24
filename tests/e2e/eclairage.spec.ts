import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

const library = (): Locator => page.getByRole('region', { name: 'Bibliothèque' })
const inspector = (): Locator => page.getByRole('region', { name: 'Inspecteur' })
const item = (name: string): Locator => page.getByRole('menuitem', { name, exact: true })
const shot = async (name: string): Promise<void> => {
  if (process.env.LIGHTJAM_SHOTS)
    await page.screenshot({ path: path.join(process.env.LIGHTJAM_SHOTS, `${name}.png`) })
}

async function addMember(name: string, instrument: string): Promise<void> {
  await page
    .getByRole('toolbar', { name: 'Outils' })
    .getByRole('button', { name: 'Groupe' })
    .click()
  await library().getByLabel('Nom du membre').fill(name)
  await library()
    .getByRole('combobox', { name: 'Instrument', exact: true })
    .selectOption(instrument)
  await library().getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click()
}

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-eclairage-'))
  app = await launchApp()
  page = await app.firstWindow()
  const wav = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wav, clickTrackWav())
  await app.evaluate(({ dialog }, open) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, wav)
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('two moods, a coloured section, the soloist, and lights programmed together', async () => {
  test.setTimeout(90_000)
  page.setDefaultTimeout(10_000)
  await addMember('Alex', 'chant')
  await addMember('Sam', 'guitare')
  await addMember('Lou', 'basse')

  // Two moods at import.
  await page.getByRole('button', { name: 'Fichier' }).click()
  await item('Importer un morceau…').click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  const moods = questions.getByRole('group', { name: 'Ambiance' })
  await moods.getByRole('checkbox', { name: 'Agressif' }).check()
  await moods.getByRole('checkbox', { name: 'Planant' }).check()
  // The one LightJam proposed, unless it is one of the two.
  const others = moods.locator('label').filter({ hasNotText: /Agressif|Planant/ })
  const proposed = others.getByRole('checkbox', { checked: true })
  if ((await proposed.count()) > 0) await proposed.uncheck()
  await expect(moods.getByText(/^Couplets : Planant\./)).toBeVisible()
  await shot('import')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 30_000 })

  // A solo: its colour in the timeline, and who plays it.
  await page.getByRole('tab', { name: 'Studio' }).click()
  const section = page.locator('[data-section-id]').first()
  await section.click({ button: 'right' })
  await page.getByRole('menuitemradio', { name: '#c0392b' }).click()
  await expect(section).toHaveCSS('background-color', 'rgb(192, 57, 43)')
  await section.click()
  await inspector().getByLabel('Type de partie').selectOption('solo')
  await inspector().getByLabel('Qui fait le solo ?').selectOption('Lou')
  await inspector().getByLabel('Couleur des spots').selectOption('Une autre couleur')
  await inspector().getByLabel('Couleur choisie').fill('#00a0ff')
  await inspector().getByLabel('Effet des spots').selectOption('Clignotement')
  await inspector().getByRole('button', { name: 'Régénérer cette section' }).click()
  await shot('solo')

  // Two lights on one line.
  await page.getByRole('tab', { name: 'Programmation' }).click()
  // On the back truss, where no other light is on top of them.
  const dots = page.locator('[data-fixture-id][transform$="-4.2)"]')
  const tracks = page.locator('.tl-track')
  await expect(tracks.first()).toBeVisible()
  const count = await tracks.count()
  await dots.nth(0).click()
  await dots.nth(1).click({ modifiers: ['ControlOrMeta'] })
  await page.getByRole('button', { name: 'Programmer ensemble' }).click()
  await expect(tracks).toHaveCount(count + 1)
  await shot('ensemble')
})
