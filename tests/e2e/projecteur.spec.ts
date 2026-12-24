import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, drawn, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface Hook {
  ids(kind: 'fixture'): string[]
  screenPosition(kind: 'fixture', id: string): { x: number; y: number } | null
}

const dot = (id: string): Locator => page.locator(`[data-fixture-id="${id}"]`)
/** Light given by a fixture, as its dot shows it on the plan: 0.3 = out. */
const glow = async (id: string): Promise<number> =>
  Number(await dot(id).locator('circle').last().getAttribute('fill-opacity'))
const item = (name: string): Locator => page.getByRole('menuitem', { name, exact: true })

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-projecteur-'))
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

test('program a single light: from the plan or the 3D, with its group or in solo', async () => {
  test.setTimeout(90_000)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…', exact: true }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Programmation' }).click()

  const ids = await page.evaluate(() =>
    (window as unknown as { __lightjamStage: Hook }).__lightjamStage.ids('fixture')
  )
  // The beginning of the song: a light on with its group.
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click(ruler.x + 24 * 1.1, ruler.y + ruler.height / 2)
  await expect(page.locator('.tl-track').first()).toBeVisible()
  let light = ''
  await expect
    .poll(async () => {
      for (const id of ids) if ((await glow(id)) > 0.35) light = id
      return light
    })
    .not.toBe('')
  const before = await glow(light)
  const tracks = page.locator('.tl-track')
  const count = await tracks.count()

  // « Programmer » from the plan: its line is added and shown, the light still follows its group.
  await dot(light).click({ button: 'right' })
  await item('Programmer').click()
  await expect(tracks).toHaveCount(count + 1)
  const id = await page.locator('.tl-track[data-selected="true"]').getAttribute('data-track-id')
  const line = page.locator(`.tl-track[data-track-id="${id}"]`)
  await expect(line.locator('.tl-track-head')).toBeInViewport({ ratio: 1 })
  expect(await glow(light)).toBe(before)

  // In solo, without instruction: out.
  await line.getByRole('button', { name: 'Groupe', exact: true }).click()
  await expect.poll(() => glow(light)).toBeCloseTo(0.3)
  if (process.env.LIGHTJAM_SHOT) await page.screenshot({ path: process.env.LIGHTJAM_SHOT })

  // An effect on its line lights it again.
  const lane = line.locator('.tl-lane[data-param="intensity"]')
  const height = (await lane.boundingBox())!.height
  await lane.dblclick({ position: { x: 24 * 0.5, y: height / 2 } })
  await item('Niveau').click()
  await expect.poll(() => glow(light)).toBeGreaterThan(0.9)

  // Without its line, it is as before.
  await line.locator('.tl-track-head').click({ button: 'right' })
  await item('Retirer la ligne').click()
  await expect(tracks).toHaveCount(count)
  await expect.poll(() => glow(light)).toBe(before)

  // The same from the 3D; moving the camera with the right button opens no menu.
  await drawn(page)
  const at = (await page.evaluate(
    (id) =>
      (window as unknown as { __lightjamStage: Hook }).__lightjamStage.screenPosition(
        'fixture',
        id
      ),
    light
  ))!
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await item('Programmer').click()
  await expect(tracks).toHaveCount(count + 1)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(at.x + 30, at.y + 12, { steps: 4 })
  await page.mouse.up({ button: 'right' })
  await page.waitForTimeout(300)
  await expect(page.getByRole('menu')).toHaveCount(0)
})
