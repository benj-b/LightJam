import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-aide-'))
  app = await launchApp()
  page = await app.firstWindow()
  // The very first start on a computer is slow: the 3D is compiled for its graphics card.
  page.setDefaultTimeout(30_000)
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

const button = (name: string): Locator => page.getByRole('button', { name, exact: true })
const tab = (name: string): Locator => page.getByRole('tab', { name, exact: true })
const choose = (name: string): Promise<void> =>
  page.getByRole('menuitem', { name, exact: true }).click()

/** The narrowest window of the app; only a smaller screen, as that of a test Mac, has it narrower. */
const MIN_WIDTH = 1280

/** The help covers nothing: the whole window is still there, and no tab is wider than its place. */
async function fits(): Promise<void> {
  const { width, bar, over } = await page.evaluate(() => {
    const tooWide = (selector: string): number => {
      const box = document.querySelector(selector)!
      return box.scrollWidth - box.clientWidth
    }
    return {
      width: window.innerWidth,
      bar: document.querySelector('.tb')!.scrollWidth,
      over: { row: tooWide('.app-row'), tab: tooWide('.app-tab') }
    }
  })
  expect(bar).toBeLessThanOrEqual(Math.max(MIN_WIDTH, width))
  if (width >= MIN_WIDTH) expect(over).toEqual({ row: 0, tab: 0 })
}

test('the help stays beside the app: its steps can be followed as they are read', async () => {
  test.setTimeout(120_000)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 720))
  await button('Aide').click()
  const help = page.getByRole('complementary', { name: 'Aide' })
  await expect(help).toBeVisible()
  await fits()

  // « Faire mon premier show »: the import, with the help open.
  await button('Fichier').click()
  await choose('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await button("Générer l'éclairage").click()
  await button('Utiliser ce kit').click({ timeout: 30_000 })
  for (const name of ['Rendu', 'Setlist', 'Live', 'Studio', 'Programmation']) {
    await tab(name).click()
    await expect(help).toBeVisible()
    await fits()
  }

  // « Contrôler un seul projecteur », found and followed.
  await help.getByLabel("Chercher dans l'aide").fill('une seule light')
  await help.getByRole('button', { name: /^Contrôler un seul projecteur/ }).click()
  await page
    .locator('[data-fixture-id]')
    .filter({ hasText: 'Lyre wash' })
    .first()
    .click({ button: 'right' })
  await choose('Programmer')
  await button('Groupe').click()
  await expect(button('Solo')).toBeVisible()
  // By its id: the block added is selected in place of the light.
  const track = await page.locator('.tl-track[data-selected="true"]').getAttribute('data-track-id')
  const lane = page.locator(`[data-track-id="${track}"] [data-param="intensity"]`)
  await lane.dblclick({ position: { x: 40, y: 8 } })
  await choose('Niveau')
  await expect(lane.locator('[data-clip-id]')).toHaveCount(1)
  if (process.env.AIDE_SHOTS) await page.screenshot({ path: `${process.env.AIDE_SHOTS}/fiche.png` })

  // The keyboard is the app's again once a topic is open: Espace plays.
  await help
    .getByRole('button', { name: 'Choisir quel projecteur éclaire pendant un silence' })
    .click()
  await page.keyboard.press('Space')
  await expect(page.getByRole('banner').getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await page.keyboard.press('F1')
  await expect(help).toBeVisible()
  if (process.env.AIDE_SHOTS) {
    await tab('Studio').click()
    await page.screenshot({ path: `${process.env.AIDE_SHOTS}/liste.png` })
  }
  // Out of the way of the next tests, which reach far along the timeline.
  await page.keyboard.press('F1')
  await expect(help).toBeHidden()
})

/** Light given by a fixture, as its dot shows it on the plan: 0.3 = out. */
const glow = async (name: RegExp): Promise<number> =>
  Number(await dot(name).locator('circle:not(.pn-plan-ring)').last().getAttribute('fill-opacity'))
const dot = (name: RegExp): Locator => page.locator('[data-fixture-id]').filter({ hasText: name })

test('« Choisir quel projecteur éclaire pendant un silence », to the letter', async () => {
  test.setTimeout(90_000)
  await tab('Studio').click()
  await tab('Groupe').click()
  await page.getByLabel('Nom du membre').fill('Alex')
  await button('Ajouter').click()

  // A silence from bar 3.
  await button('+ Section').click()
  const dialog = page.getByRole('dialog', { name: 'Nouvelle section' })
  await dialog.getByLabel('Type de partie').selectOption('silence')
  await dialog.getByRole('button', { name: 'Placer' }).click()
  const bar = async (n: number): Promise<number> =>
    (await page.locator(`[data-bar="${n}"]`).boundingBox())!.x
  const sections = (await page.locator('.tl-sections').boundingBox())!
  await page.mouse.click((await bar(3)) + 5, sections.y + 8)
  await expect(page.locator('.tl-section', { hasText: 'Silence' })).toBeVisible()

  await tab('Programmation').click()
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click((await bar(4)) + 3, ruler.y + 5)
  // The first of the group which is not in solo.
  const before = /Lyre wash fond 2/
  const wanted = /Lyre wash fond 3/
  await expect.poll(() => glow(wanted)).toBeCloseTo(0.3)

  // The light proposed: the only line of a single light with a block in the silence.
  const proposed = page.locator('.tl-track', { hasText: before })
  await expect.poll(() => glow(before)).toBeGreaterThan(0.9)
  await proposed.locator('[data-block]').last().click()
  await page.keyboard.press('Delete')
  await expect.poll(() => glow(before)).toBeCloseTo(0.3)

  await dot(wanted).click({ button: 'right' })
  await choose('Programmer')
  const line = page.locator('.tl-track', { hasText: wanted })
  const lane = line.locator('[data-param="intensity"]')
  await lane.scrollIntoViewIfNeeded()
  const box = (await lane.boundingBox())!
  await page.mouse.dblclick((await bar(3)) + 2, box.y + 8)
  await choose('Niveau')
  const edge = (await lane.locator('[data-handle="end"]').boundingBox())!
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 5)
  await page.mouse.down()
  await page.mouse.move((await bar(7)) + 1, edge.y + 5, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => glow(wanted)).toBeCloseTo(1)
  await expect.poll(() => glow(before)).toBeCloseTo(0.3)
})

test('« Faire un groupe de projecteurs », to the letter', async () => {
  test.setTimeout(60_000)
  await tab('Programmation').click()
  const group = page.locator('.tl-track-name', { hasText: 'Lyres wash fond' })
  await group.click()
  await button('Supprimer le groupe').click()
  await expect(group).toHaveCount(0)

  await dot(/Lyre wash fond 2/).click()
  await dot(/Lyre wash fond 4/).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: 'Grouper', exact: true }).click()
  const name = await page.getByLabel('Nom', { exact: true }).inputValue()
  const lines = page.locator('.tl-track-name')
  const others = await lines.allTextContents()
  await button('Ajouter sa ligne éclairée').click()
  const line = page.locator('.tl-track', { has: lines.filter({ hasText: name }) })
  await expect(line).toHaveCount(1)
  await expect(line.locator('.tl-clip').first()).toBeAttached()
  expect(await lines.allTextContents()).toEqual(expect.arrayContaining(others))

  // « Refaire l'éclairage d'un seul groupe ».
  await lines.filter({ hasText: name }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Régénérer cette ligne' }).click()
  await expect(line.locator('.tl-clip').first()).toBeAttached()
})

test('« Une mesure est fausse », to the letter', async () => {
  test.setTimeout(60_000)
  await tab('Programmation').click()
  const lane = page.locator('[data-tempo-lane]')
  const y = (await lane.boundingBox())!.y + 10
  const meters = page.locator('.tl-meter')
  await expect(meters).toHaveText(['4/4'])

  // A bar of one beat at bar 3, as a wrong analysis leaves it.
  const barX = async (n: number): Promise<number> =>
    (await page.locator(`[data-bar="${n}"]`).boundingBox())!.x
  const setMeter = async (x: number, beats: string): Promise<void> => {
    await page.mouse.click(x, y, { button: 'right' })
    await choose('Changer la mesure ici…')
    await page.getByLabel('Temps par mesure').fill(beats)
    await button('Valider').click()
  }
  const x3 = await barX(3)
  await setMeter(x3 + 1, '1')
  // Past the 1/4 mark, which is a little wider than its bar.
  await setMeter((await barX(4)) + 8, '4')
  await expect(meters).toHaveText(['4/4', '1/4', '4/4'])
  if (process.env.AIDE_SHOTS)
    await page.screenshot({ path: `${process.env.AIDE_SHOTS}/mesure.png` })

  await page.getByText('1/4', { exact: true }).click({ button: 'right', position: { x: 6, y: 6 } })
  await choose('Supprimer ce changement de mesure')
  await expect(meters).toHaveText(['4/4'])
})

test('« Importer un morceau »: another tempo than the one suggested', async () => {
  test.setTimeout(60_000)
  await button('Fichier').click()
  await choose('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await expect(questions.getByRole('radio', { name: /^120 BPM/ })).toBeChecked()
  await questions.getByRole('radio', { name: '60 BPM' }).check()
  if (process.env.AIDE_SHOTS) await page.screenshot({ path: `${process.env.AIDE_SHOTS}/tempo.png` })
  await button("Générer l'éclairage").click()
  await expect(questions).toBeHidden({ timeout: 30_000 })
  await expect(page.getByRole('banner')).toContainText('60 BPM')
})
