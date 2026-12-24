import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

const selected = (): Locator => page.locator('.tl-clip[data-selected="true"]')
const box = async (l: Locator): Promise<{ x: number; y: number; width: number; height: number }> =>
  (await l.boundingBox())!
const drag = async (
  from: { x: number; y: number },
  to: { x: number; y: number },
  key?: 'Shift' | 'Alt'
): Promise<void> => {
  if (key) await page.keyboard.down(key)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 6; i++)
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6)
  await page.mouse.up()
  if (key) await page.keyboard.up(key)
}

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-rectangle-'))
  app = await launchApp()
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

test('rectangle in the timeline, then all its blocks dragged together', async () => {
  test.setTimeout(90_000)
  const wav = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wav, clickTrackWav())
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, wav)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…', exact: true }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()
  await page.getByRole('tab', { name: 'Programmation' }).click()
  await page.getByRole('button', { name: 'Déplier la piste' }).first().click()

  const track = page.locator('.tl-track').first()
  const rows = track.locator('.tl-lane')
  const filled = rows.filter({ has: page.locator('.tl-clip') })
  await expect(filled.first()).toBeVisible()
  const first = await box(filled.first().locator('.tl-clip').first())
  const second = await box(filled.nth(1).locator('.tl-clip').first())

  // Maj from inside a block, down to the next filled row.
  await drag({ x: first.x + 20, y: first.y + 8 }, { x: second.x + 40, y: second.y + 10 }, 'Shift')
  await expect(page.locator('.tl-marquee')).toHaveCount(0)
  const count = await selected().count()
  expect(count).toBeGreaterThanOrEqual(2)
  expect((await box(filled.first().locator('.tl-clip').first())).x).toBe(first.x)

  // A plain drag of one of them takes them all, four beats (24 px each) to the right.
  const before = await selected().evaluateAll((els) =>
    els.map((e) => (e as HTMLElement).style.left)
  )
  await drag({ x: first.x + 30, y: first.y + 8 }, { x: first.x + 30 + 96, y: first.y + 8 })
  const after = await selected().evaluateAll((els) => els.map((e) => (e as HTMLElement).style.left))
  expect(after.map((l, i) => parseFloat(l) - parseFloat(before[i]))).toEqual(before.map(() => 96))
  await page.keyboard.press('Control+z')
  await expect
    .poll(() => selected().evaluateAll((els) => els.map((e) => (e as HTMLElement).style.left)))
    .toEqual(before)

  // From an empty row, without a key: a new selection. A click there clears it, and a
  // double-click still opens the menu of effects.
  const empty = rows.filter({ hasNot: page.locator('.tl-clip') }).first()
  const e = await box(empty)
  await drag({ x: e.x + 300, y: e.y + 15 }, { x: e.x + 5, y: first.y + 5 })
  expect(await selected().count()).toBeGreaterThanOrEqual(1)
  await page.mouse.click(e.x + 200, e.y + 15)
  await expect(selected()).toHaveCount(0)
  await page.waitForTimeout(600)
  await page.mouse.dblclick(e.x + 200, e.y + 15)
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')

  // Held past the right edge, the timeline scrolls and the rectangle grows.
  const scrolled = (): Promise<number> =>
    page.locator('.tl-hscroll').evaluate((el) => el.scrollLeft)
  expect(await scrolled()).toBe(0)
  await page.mouse.move(e.x + 200, e.y + 15)
  await page.mouse.down()
  await page.mouse.move(e.x + 300, first.y + 8)
  await page.mouse.move(e.x + e.width + 5, first.y + 8)
  await expect.poll(scrolled).toBeGreaterThan(50)
  await expect(page.locator('.tl-marquee')).toBeVisible()
  await page.mouse.up()
  const at = await scrolled()
  await page.waitForTimeout(200)
  expect(await scrolled()).toBe(at)
  await page.locator('.tl-hscroll').evaluate((el) => (el.scrollLeft = 0))
  await expect.poll(scrolled).toBe(0)

  // « Sélection »: from inside a block, without a key; then Suppr and Ctrl+Z act on all of them.
  await page.getByRole('button', { name: 'Sélection', exact: true }).click()
  await page.mouse.click(e.x + 200, e.y + 15)
  await expect(selected()).toHaveCount(0)
  await drag({ x: first.x + 20, y: first.y + 8 }, { x: second.x + 40, y: second.y + 10 })
  expect(await selected().count()).toBe(count)
  if (process.env.LIGHTJAM_SHOTS)
    await page.screenshot({ path: path.join(process.env.LIGHTJAM_SHOTS, 'selection.png') })
  const all = await page.locator('.tl-clip').count()
  await page.keyboard.press('Delete')
  await expect(page.locator('.tl-clip')).toHaveCount(all - count)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.tl-clip')).toHaveCount(all)
  await page.getByRole('button', { name: 'Sélection', exact: true }).click()

  // Folded, a track full of blocks lets the rectangle start on them.
  await page.getByRole('button', { name: 'Replier la piste' }).first().click()
  const folded = await box(page.locator('.tl-block').first())
  await drag({ x: folded.x + 10, y: folded.y + 8 }, { x: folded.x + 150, y: folded.y + 70 })
  await expect
    .poll(() => page.locator('.tl-block[data-selected="true"]').count())
    .toBeGreaterThanOrEqual(2)
  await page.locator('.tl-block[data-selected="true"]').first().click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Supprimer' })).toBeVisible()
  await page.keyboard.press('Escape')
})
