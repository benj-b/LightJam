import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

/** Two running LightJam, sharing the real clipboard of the computer. */
const apps: ElectronApplication[] = []
let tmpDir: string
/** The text the user had copied, put back at the end. */
let userText = ''
const errors: string[] = []

test.beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-copier-'))
  fs.writeFileSync(path.join(tmpDir, 'click.wav'), clickTrackWav())
})

test.afterAll(async () => {
  try {
    await apps[0]?.evaluate(({ clipboard }, text) => clipboard.writeText(text), userText)
  } finally {
    for (const app of apps) await app.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

/** A new LightJam with the click song and a kit, on the Studio tab. */
async function openSong(kitName: string): Promise<Page> {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  const app = await launchApp()
  apps.push(app)
  if (apps.length === 1) userText = await app.evaluate(({ clipboard }) => clipboard.readText())
  const page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(
    ({ dialog }, wav) => {
      dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [wav] })) as never
    },
    path.join(tmpDir, 'click.wav')
  )
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…', exact: true }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Choisir un autre kit' }).click()
  await kit.getByRole('button', { name: kitName, exact: true }).click()
  await expect(kit).toBeHidden()
  await page.getByRole('tab', { name: 'Studio' }).click()
  await expect(page.locator('.tl-track').first()).toBeVisible({ timeout: 30_000 })
  return page
}

/** The lane of `param` on the track named `name`, unfolded and in view. */
async function laneOf(
  page: Page,
  name: string,
  param: string
): Promise<ReturnType<Page['locator']>> {
  const track = page.locator('.tl-track', { has: page.getByText(name, { exact: false }) }).first()
  const unfold = track.getByRole('button', { name: 'Déplier la piste' })
  if ((await unfold.count()) > 0) await unfold.click()
  const lane = track.locator(`.tl-lane[data-param="${param}"]`)
  await lane.scrollIntoViewIfNeeded()
  return lane
}

const switchTo = (page: Page): Promise<unknown> =>
  page.evaluate(() => window.dispatchEvent(new Event('focus')))

/** Copies in a window, and waits until the computer's clipboard has it: it is written after. */
async function copyIn(page: Page, copy: () => Promise<void>): Promise<void> {
  const inClipboard = (): Promise<string | null> =>
    page.evaluate(() => window.api.readTimelineClipboard())
  const before = await inClipboard()
  await copy()
  await expect.poll(async () => (await inClipboard()) !== before).toBe(true)
}

const BEAT = 24

test('blocks and curve points go from one LightJam window to the other', async () => {
  const [a, b] = [await openSong('Intermédiaire'), await openSong('Débutant')]

  // Window A: a curve of three points drawn on the PAR, then copied from its menu.
  const from = await laneOf(a, 'PAR LED', 'intensity')
  // The automatic lighting's blocks give way first.
  for (let left = await from.locator('.tl-clip').count(); left > 0; left--) {
    await from
      .locator('.tl-clip')
      .first()
      .click({ position: { x: 20, y: 5 } })
    await a.keyboard.press('Delete')
    await expect(from.locator('.tl-clip')).toHaveCount(left - 1)
  }
  for (const [beat, y] of [
    [2, 20],
    [4, 6],
    [6, 20]
  ])
    await from.click({ position: { x: BEAT * beat, y }, modifiers: ['Alt'] })
  await expect(from.locator('.tl-kf-point')).toHaveCount(3)
  await from.locator('.tl-kf-point').first().click({ button: 'right' })
  if (process.env.COPIER_SHOT) await a.screenshot({ path: process.env.COPIER_SHOT })
  await a.getByRole('menuitem', { name: 'Sélectionner toute la courbe' }).click()
  await copyIn(a, () => a.keyboard.press('ControlOrMeta+c'))

  // Window B, another kit. Ctrl+V: on the PAR of this window, at the playhead.
  await switchTo(b)
  await b.keyboard.press('ControlOrMeta+v')
  const par = await laneOf(b, 'PAR LED', 'intensity')
  await expect(par.locator('.tl-kf-point')).toHaveCount(3)
  await expect(par.locator('.tl-kf-point[data-selected="true"]')).toHaveCount(3)
  await b.keyboard.press('ControlOrMeta+z')
  await expect(par.locator('.tl-kf-point')).toHaveCount(0)

  // A block for moving heads and one for the PAR: the small kit has no moving heads.
  const moves = (await laneOf(a, 'Lyres wash', 'movement')).locator('.tl-clip').first()
  await moves.click({ position: { x: 20, y: 5 } })
  const level = (await laneOf(a, 'PAR LED', 'color')).locator('.tl-clip').first()
  await level.click({ position: { x: 20, y: 5 }, modifiers: ['ControlOrMeta'] })
  await copyIn(a, () => a.keyboard.press('ControlOrMeta+c'))
  const colors = (await laneOf(b, 'PAR LED', 'color')).locator('.tl-clip')
  const before = await colors.count()
  await switchTo(b)
  await b.keyboard.press('ControlOrMeta+v')
  await expect(colors).toHaveCount(before + 1)
  await expect(b.getByText("1 élément n'a pas été collé")).toBeVisible()
  if (process.env.COPIER_SHOT)
    await b.screenshot({ path: process.env.COPIER_SHOT.replace('.png', '-b.png') })

  // Text copied in another program: B still pastes the blocks.
  await apps[0].evaluate(({ clipboard }) => clipboard.writeText('bonjour'))
  await switchTo(b)
  await b.keyboard.press('ControlOrMeta+v')
  await expect(colors).toHaveCount(before + 2)

  // The lighting of a whole section, from A to B.
  await a.locator('.tl-section').first().click({ button: 'right', position: { x: BEAT * 6, y: 8 } })
  if (process.env.COPIER_SHOT) await a.screenshot({ path: process.env.COPIER_SHOT.replace('.png', '-c.png') })
  await copyIn(a, () => a.getByRole('menuitem', { name: "Copier l'éclairage" }).click())
  await switchTo(b)
  const replace = b.getByRole('menuitem', { name: "Remplacer par l'éclairage copié" })
  await expect(async () => {
    await b.keyboard.press('Escape')
    await b.locator('.tl-section').first().click({ button: 'right', position: { x: BEAT * 6, y: 8 } })
    await expect(replace).toBeEnabled({ timeout: 500 })
  }).toPass({ timeout: 10_000 })
  await replace.click()
  // A's hand-drawn curve took the place of B's blocks; the extra colours pasted above are gone.
  await expect(par.locator('.tl-kf-point').first()).toBeVisible()
  await expect(par.locator('.tl-clip')).toHaveCount(0)
  await expect(colors).toHaveCount(1)
  expect(errors).toEqual([])
})
