import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { songForm } from '../helpers/synth'
import { wavBytes } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

async function stubOpen(filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, filePath)
}

async function stubSave(filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, filePath)
}

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

const sectionNames = (): Promise<string[]> => page.locator('.tl-section-name').allTextContents()
const tempoLcd = (): ReturnType<Page['getByTitle']> => page.getByTitle('Tempo local')
const stripNumber = (n: string): string => n.replace(/\s*\d+$/, '')

/** Tempo shown in the top bar, as a number. */
async function lcdBpm(): Promise<number> {
  return parseFloat(((await tempoLcd().textContent()) ?? '').replace(/[^\d.]/g, ''))
}

/** Drops keyboard focus so that Ctrl+Z reaches the application, not a text field. */
const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

/** Zooms out until the last section (« Outro ») is on screen; capped. */
async function zoomOutToWholeSong(): Promise<void> {
  for (let i = 0; i < 14; i++) {
    if ((await page.locator('.tl-section-name', { hasText: /^Outro/ }).count()) > 0) return
    await page.getByRole('button', { name: 'Dézoomer' }).click()
  }
  throw new Error('the whole song never fitted on screen')
}

/** Text of the collapsed track blocks whose centre lies in [x0, x1), in left-to-right order. */
async function lightsBetween(x0: number, x1: number): Promise<string> {
  return page.evaluate(
    ([a, b]) =>
      [...document.querySelectorAll('.tl-tracks .tl-block')]
        .map((el) => ({ r: el.getBoundingClientRect(), t: el.textContent ?? '' }))
        .filter((o) => o.r.x + o.r.width / 2 >= a && o.r.x + o.r.width / 2 < b)
        .sort((p, q) => p.r.y - q.r.y || p.r.x - q.r.x)
        .map((o) => o.t)
        .join('|'),
    [x0, x1] as [number, number]
  )
}

/** Puts the playhead in the middle of a section by clicking the ruler above it. */
async function seekIntoSection(section: ReturnType<Page['locator']>): Promise<void> {
  const box = (await section.boundingBox())!
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, ruler.y + ruler.height / 2)
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-e2e1-'))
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

test('step 1 flow: typed sections, felt tempo, undo, save/reopen, timeline edits', async () => {
  test.setTimeout(240_000)
  const audio = songForm(
    [
      { kind: 'intro', bars: 4, texture: 'quiet' },
      { kind: 'couplet', bars: 8, texture: 'a' },
      { kind: 'pre-refrain', bars: 4, texture: 'b' },
      { kind: 'refrain', bars: 8, texture: 'c' },
      { kind: 'couplet', bars: 8, texture: 'a' },
      { kind: 'pre-refrain', bars: 4, texture: 'b' },
      { kind: 'refrain', bars: 8, texture: 'c' },
      { kind: 'silence', bars: 2, texture: 'silence' },
      { kind: 'breakdown', bars: 8, texture: 'd', halfTime: true },
      { kind: 'refrain', bars: 8, texture: 'c' },
      { kind: 'outro', bars: 4, texture: 'quiet' }
    ],
    120
  )
  const wavPath = path.join(tmpDir, 'form.wav')
  const showPath = path.join(tmpDir, 'form.show')
  fs.writeFileSync(wavPath, wavBytes(audio.samples, audio.sampleRate))

  // 1. import and questions
  await stubOpen(wavPath)
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Forme')
  await questions.getByLabel('Genre').selectOption({ label: 'Métal / Metalcore' })
  await questions.getByLabel('Couleur principale').fill('#7a2cff')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 60_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  // 2. typed sections
  await page.getByRole('tab', { name: 'Programmation' }).click()
  await zoomOutToWholeSong()
  await expect.poll(() => sectionNames().then((n) => n.length), { timeout: 30_000 }).toBeGreaterThanOrEqual(4)
  const names = await sectionNames()
  expect(names.some((n) => n.startsWith('Couplet'))).toBe(true)
  expect(names.some((n) => n.startsWith('Refrain'))).toBe(true)
  expect(new Set(names.map((n) => n.replace(/\s*\d+$/, ''))).size).toBeGreaterThanOrEqual(3)
  await expect.poll(lcdBpm).toBeGreaterThan(0)

  // 3. felt tempo on a refrain
  // The inspector lives in the Studio tab; the timeline is the same one.
  await page.getByRole('tab', { name: 'Studio' }).click()
  const refrain = page.locator('.tl-section', { hasText: /^Refrain/ }).first()
  await refrain.click()
  await expect(page.getByText('Tempo', { exact: true })).toBeVisible()
  await expect(page.getByText('ressenti')).toHaveCount(0)
  const bpmField = page.getByLabel('Tempo (BPM)')
  expect(Number(await bpmField.inputValue())).toBeGreaterThanOrEqual(119)
  expect(Number(await bpmField.inputValue())).toBeLessThanOrEqual(121)
  await bpmField.fill('60')
  await bpmField.press('Enter')
  await expect(page.getByText('ressenti')).toBeVisible({ timeout: 30_000 })
  await seekIntoSection(refrain)
  await expect.poll(lcdBpm).toBe(60)

  // 4. undo
  await blurFocus()
  await page.keyboard.press('Control+z')
  await expect(page.getByText('ressenti')).toHaveCount(0)
  await expect.poll(lcdBpm).toBeGreaterThanOrEqual(119)
  await expect.poll(lcdBpm).toBeLessThanOrEqual(121)

  // 5. save as, new, reopen: genre, colour and kinds are kept
  const namesBefore = await sectionNames()
  await stubSave(showPath)
  await fileMenu('Enregistrer sous…')
  await expect.poll(() => fs.existsSync(showPath)).toBe(true)
  await fileMenu('Nouveau')
  await expect(page.locator('.tl-section')).toHaveCount(0)
  await stubOpen(showPath)
  await fileMenu('Ouvrir…')
  await expect.poll(() => sectionNames().then((n) => n.length), { timeout: 30_000 }).toBe(namesBefore.length)
  expect(await sectionNames()).toEqual(namesBefore)
  await page.getByRole('tab', { name: 'Studio' }).click()
  const genre = page.getByLabel('Genre')
  const colour = page.getByLabel('Couleur principale')
  await expect(genre).toHaveValue('metal')
  await expect(colour).toHaveValue('#7a2cff')
  await expect(page.locator('.pn-form').getByText('personnalisée')).toBeVisible()

  // 6. resize the timeline; double-click a tempo marker then delete it
  await page.getByRole('tab', { name: 'Programmation' }).click()
  const handle = page.getByRole('separator', { name: 'Redimensionner la timeline' })
  const before = (await page.locator('.prog-timeline').boundingBox())!.height
  await handle.focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect
    .poll(async () => (await page.locator('.prog-timeline').boundingBox())!.height)
    .toBeGreaterThan(before)

  await page.getByRole('tab', { name: 'Studio' }).click()
  await page.locator('.tl-section', { hasText: /^Refrain/ }).first().click()
  const field = page.getByLabel('Tempo (BPM)')
  await field.fill('60')
  await field.press('Enter')
  await expect(page.getByText('ressenti')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Programmation' }).click()
  const refrainBox = (await page.locator('.tl-section', { hasText: /^Refrain/ }).first().boundingBox())!
  // The felt marker created at the start of the refrain (the song may carry other x0,5 markers).
  const feltAtRefrain = async (): Promise<ReturnType<Page['locator']> | null> => {
    const markers = page.locator('.tl-tempo-marker', { hasText: '×0,5' })
    for (let k = 0; k < (await markers.count()); k++) {
      const box = (await markers.nth(k).boundingBox())!
      if (Math.abs(box.x - refrainBox.x) < 8) return markers.nth(k)
    }
    return null
  }
  const marker = (await feltAtRefrain())!
  expect(marker).not.toBeNull()
  await expect(marker).toHaveAttribute('title', /Glisser pour déplacer/)
  await marker.dblclick()
  const markerDialog = page.getByRole('dialog', { name: 'Marqueur de tempo' })
  await expect(markerDialog).toBeVisible()
  await markerDialog.getByRole('button', { name: 'Annuler' }).click()
  await expect(markerDialog).toBeHidden()
  const markerCount = await page.locator('.tl-tempo-marker').count()
  await marker.click()
  await page.keyboard.press('Delete')
  await expect(page.locator('.tl-tempo-marker')).toHaveCount(markerCount - 1, { timeout: 30_000 })
  expect(await feltAtRefrain()).toBeNull()

  // 7. + Section: a Breakdown of 8 bars placed on Refrain 2 replaces exactly that section, its lights
  //    change, and one Ctrl+Z restores everything
  const namesBeforeAdd = await sectionNames()
  const target = page.locator('.tl-section', { hasText: /^Refrain 2$/ })
  const tb = (await target.boundingBox())!
  const targetIndex = namesBeforeAdd.indexOf('Refrain 2')
  expect(targetIndex).toBeGreaterThan(0)
  const lightsBefore = await lightsBetween(tb.x, tb.x + tb.width)
  expect(lightsBefore).not.toBe('')
  await page.getByRole('button', { name: '+ Section' }).click()
  const dlg = page.getByRole('dialog', { name: 'Nouvelle section' })
  await expect(dlg).toBeVisible()
  await dlg.getByLabel('Type de partie').selectOption({ label: 'Breakdown' })
  await dlg.getByLabel('Longueur (mesures)').fill('8')
  await dlg.getByRole('button', { name: 'Placer' }).click()
  const lb = (await page.locator('.tl-sections').boundingBox())!
  // Refrain 2 is 8 bars long: the pointer on its first bar puts the ghost exactly on it.
  const px = tb.x + tb.width / 16
  const py = lb.y + lb.height / 2
  await page.mouse.move(px - 5, py)
  await page.mouse.move(px, py)
  await page.mouse.click(px, py)
  const expectedKinds = namesBeforeAdd.map(stripNumber)
  expectedKinds[targetIndex] = 'Breakdown'
  await expect
    .poll(async () => (await sectionNames()).map(stripNumber), { timeout: 30_000 })
    .toEqual(expectedKinds)
  const after = await sectionNames()
  expect(after.filter((n) => stripNumber(n) !== 'Breakdown')).toEqual(
    namesBeforeAdd.filter((_, k) => k !== targetIndex).filter((n) => stripNumber(n) !== 'Breakdown')
  )
  await expect.poll(() => lightsBetween(tb.x, tb.x + tb.width)).not.toBe(lightsBefore)
  expect(await lightsBetween(tb.x, tb.x + tb.width)).not.toBe('')
  await blurFocus()
  await page.keyboard.press('Control+z')
  await expect.poll(sectionNames, { timeout: 30_000 }).toEqual(namesBeforeAdd)
  await expect.poll(() => lightsBetween(tb.x, tb.x + tb.width)).toBe(lightsBefore)
})
