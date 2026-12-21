import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface StageHook {
  ids(kind: 'member' | 'fixture'): string[]
}

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })
const library = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Bibliothèque' })
const sections = (): ReturnType<Page['locator']> => page.locator('.tl-section')

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** Drops keyboard focus so that Ctrl+Z reaches the application, not a field. */
const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

const fixtureCount = (): Promise<number> =>
  page.evaluate(
    () => (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.ids('fixture').length
  )

/** Zooms out until the end of the last section is on screen; capped. */
async function zoomOutToWholeSong(): Promise<void> {
  for (let i = 0; i < 14; i++) {
    const ruler = (await page.locator('[data-ruler]').boundingBox())!
    const last = (await sections().last().boundingBox())!
    if (last.x + last.width <= ruler.x + ruler.width) return
    await page.getByRole('button', { name: 'Dézoomer' }).click()
  }
  throw new Error('the whole song never fitted on screen')
}

/** The timeline track whose name starts with `name`. */
const track = (name: string): ReturnType<Page['locator']> =>
  page.locator('.tl-track', { has: page.locator('.tl-track-name', { hasText: name }) })

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-pyro-'))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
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

test('special effects: pro kit, shots of the automatic lighting on a refrain, library, undo', async () => {
  test.setTimeout(120_000)
  const wavPath = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wavPath, clickTrackWav())

  // 1. The click song, with the « Pro » kit.
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, wavPath)
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Choisir un autre kit' }).click()
  await kit.getByRole('button', { name: 'Pro', exact: true }).click()
  await expect(kit).toBeHidden()

  // 2. The song (one section, so the last one) becomes a « Refrain »; its lights are regenerated.
  await page.getByRole('tab', { name: 'Studio' }).click()
  await expect(sections()).toHaveCount(1, { timeout: 30_000 })
  await sections().first().click()
  await inspector().getByLabel('Type de partie').selectOption({ label: 'Refrain' })
  await inspector().getByRole('button', { name: 'Régénérer cette section' }).click()

  // 3. The special-effect tracks have a « Tir » lane with shots: sparks on the last 4 bars of
  //    the last refrain, one confetti salvo at its start.
  await zoomOutToWholeSong()
  for (const name of ['Étincelles froides', 'Canon à confettis']) {
    const t = track(name)
    await expect(t, name).toHaveCount(1)
    await t.getByRole('button', { name: 'Déplier la piste' }).click()
    await expect(t.locator('.tl-param-head'), name).toHaveText(['Tir'])
    const clips = t.locator('.tl-lane[data-param="tir"] .tl-clip')
    await expect(clips, name).toHaveCount(1)
    await expect(clips.first()).toHaveAttribute('title', 'Tir')
  }

  // 4. The library lists the four special effects; one added from it goes away with Ctrl+Z.
  await page.getByRole('tab', { name: 'Scène' }).click()
  await page.getByRole('toolbar', { name: 'Outils' }).getByRole('button', { name: 'Appareils' }).click()
  await expect(library().getByRole('heading', { name: 'Effets spéciaux' })).toBeVisible()
  const pyro = library().getByRole('list', { name: 'Effets spéciaux' }).getByRole('button')
  await expect(pyro).toHaveCount(4)
  for (const [i, label] of ['Flammes', 'Étincelles froides', 'CO₂', 'Canon à confettis'].entries()) {
    await expect(pyro.nth(i)).toContainText(label)
  }
  await expect.poll(fixtureCount).toBeGreaterThan(0)
  const before = await fixtureCount()
  await pyro.filter({ hasText: 'Flammes' }).click()
  await expect.poll(fixtureCount).toBe(before + 1)
  await blurFocus()
  await page.keyboard.press('Control+z')
  await expect.poll(fixtureCount).toBe(before)
})
