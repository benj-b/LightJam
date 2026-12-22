import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { strFromU8, unzipSync } from 'fflate'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface SavedClip {
  id: string
  start: number
  length: number
  params: Record<string, unknown>
}
interface SavedProject {
  program: { tracks: { lanes: { clips: SavedClip[] }[] }[] }
}

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** Drops keyboard focus so that the Ctrl shortcuts reach the application, not a field. */
const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

/** Params that have effects to draw with (« zoom » and « colorTemp » have none). */
const DRAWABLE = ['intensity', 'color', 'strobe', 'movement']

/**
 * Unfolds the tracks one by one until a lane with no clip, whose param has effects, shows up
 * (the automatic lighting fills most lanes); returns its `data-lane`, intensity lanes first.
 */
async function emptyLane(): Promise<string> {
  return emptyLaneOf(...DRAWABLE)
}

/** Same as `emptyLane`, restricted to the given params. */
async function emptyLaneOf(...only: string[]): Promise<string> {
  const find = (): Promise<string | null> =>
    page.evaluate((params) => {
      const lanes = [...document.querySelectorAll<HTMLElement>('.tl-lane')].filter(
        (l) => l.querySelector('.tl-clip') === null && params.includes(l.dataset.param ?? '')
      )
      lanes.sort((a, b) => params.indexOf(a.dataset.param!) - params.indexOf(b.dataset.param!))
      return lanes[0]?.dataset.lane ?? null
    }, only)
  const unfold = page.getByRole('button', { name: 'Déplier la piste' })
  for (let i = 0; i < 40; i++) {
    const found = await find()
    if (found) return found
    if ((await unfold.count()) === 0) break
    await unfold.first().click()
  }
  throw new Error('no empty lane to draw on')
}

/** The first lane of `param`, unfolding tracks until one shows up. */
async function laneOf(param: string): Promise<ReturnType<Page['locator']>> {
  const lane = page.locator(`.tl-lane[data-param="${param}"]`).first()
  const unfold = page.getByRole('button', { name: 'Déplier la piste' })
  for (let i = 0; i < 40 && (await lane.count()) === 0 && (await unfold.count()) > 0; i++)
    await unfold.first().click()
  await lane.scrollIntoViewIfNeeded()
  return lane
}

/** The project as saved by Ctrl+S (the stubbed save dialog writes it to `showPath`). */
async function savedProject(showPath: string): Promise<SavedProject> {
  if (fs.existsSync(showPath)) fs.rmSync(showPath)
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(() => fs.existsSync(showPath), { timeout: 30_000 }).toBe(true)
  // The file may still be written: wait for a complete zip.
  let files: ReturnType<typeof unzipSync> | null = null
  await expect
    .poll(() => {
      try {
        files = unzipSync(new Uint8Array(fs.readFileSync(showPath)))
        return true
      } catch {
        return false
      }
    })
    .toBe(true)
  return JSON.parse(strFromU8(files!['project.json'])) as SavedProject
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-edition-'))
  app = await launchApp()
  page = await app.firstWindow()
  await app.evaluate(({ dialog, ipcMain }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
    // The computer's clipboard is left alone, and out of this test.
    for (const name of ['clipboard:read', 'clipboard:write']) {
      ipcMain.removeHandler(name)
      ipcMain.handle(name, () => null)
    }
  })
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('timeline editing: copy, paste, duplicate, undo, shortcuts in a field, ⅛-beat clips', async () => {
  test.setTimeout(120_000)
  const wavPath = path.join(tmpDir, 'click.wav')
  const showPath = path.join(tmpDir, 'edition.show')
  fs.writeFileSync(wavPath, clickTrackWav())
  await app.evaluate(
    ({ dialog }, [open, save]) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: save })) as never
    },
    [wavPath, showPath] as [string, string]
  )

  // The click song, with the suggested kit.
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  // A clip drawn on an empty lane of the Studio timeline (double-click, then an effect).
  await page.getByRole('tab', { name: 'Studio' }).click()
  await expect(page.locator('.tl-track').first()).toBeVisible({ timeout: 30_000 })
  const laneId = await emptyLane()
  const lane = page.locator(`.tl-lane[data-lane="${laneId}"]`)
  const clips = lane.locator('.tl-clip')
  const zoom0 = 24
  await lane.scrollIntoViewIfNeeded()
  const laneBox = (await lane.boundingBox())!
  await lane.dblclick({ position: { x: zoom0 * 2.1, y: laneBox.height / 2 } })
  // An effect with a setting, so that the inspector shows a field for step 4.
  const withSetting = ['Niveau', 'Couleur fixe', 'Strobe continu', 'Position fixe']
  const items = page.getByRole('menu').getByRole('menuitem')
  await expect(items.first()).toBeVisible()
  const names = await items.allTextContents()
  const effect = withSetting.find((n) => names.includes(n)) ?? names[0]
  await page.getByRole('menuitem', { name: effect, exact: true }).click()
  await expect(clips).toHaveCount(1)

  // 1. Select it, Ctrl+C, move the playhead, Ctrl+V: a second clip on the same lane.
  const first = clips.first()
  const firstId = (await first.getAttribute('data-clip-id'))!
  const firstBox = (await first.boundingBox())!
  await page.mouse.click(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2)
  await expect(first).toHaveAttribute('data-selected', 'true')
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+c')
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click(ruler.x + zoom0 * 16.2, ruler.y + ruler.height / 2)
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+v')
  await expect(clips).toHaveCount(2)

  // 2. Ctrl+D duplicates the pasted clip (now the selection): a third one.
  await page.keyboard.press('ControlOrMeta+d')
  await expect(clips).toHaveCount(3)

  // 3. Each is one undo step: two Ctrl+Z leave the drawn clip alone.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(clips).toHaveCount(2)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(clips).toHaveCount(1)
  await expect(clips.first()).toHaveAttribute('data-clip-id', firstId)

  // 4. With a field of the inspector focused, Ctrl+D acts on the field, not on the clips.
  await page.mouse.click(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2)
  await expect(first).toHaveAttribute('data-selected', 'true')
  const field = inspector().locator('input').first()
  await field.focus()
  await page.keyboard.press('ControlOrMeta+d')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(clips).toHaveCount(1)
  await blurFocus()

  // 5. « ⅛ temps », then the clip resized to 1/8 beat: length 0.125 in the saved project.
  const eighth = page.locator('.tl-snap-option', { hasText: '⅛ temps' })
  await eighth.click()
  await expect(eighth).toHaveAttribute('data-checked', 'true')
  // Zoom in around the clip start (Ctrl+wheel keeps the beat under the pointer in place).
  await page.mouse.move(firstBox.x + 1, firstBox.y + firstBox.height / 2)
  await page.keyboard.down('ControlOrMeta')
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100)
  await page.keyboard.up('ControlOrMeta')
  await expect
    .poll(async () => (await first.boundingBox())!.width, { timeout: 10_000 })
    .toBeGreaterThan(300)
  const box = (await first.boundingBox())!
  const length = 4 // a one-bar clip in 4/4
  const zoom = box.width / length
  const handle = (await first.locator('[data-handle="end"]').boundingBox())!
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }
  const dx = box.x + zoom * 0.125 - (box.x + box.width)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx / 2, from.y, { steps: 5 })
  await page.mouse.move(from.x + dx, from.y, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await first.boundingBox())!.width).toBeLessThan(zoom * 0.2)

  const saved = await savedProject(showPath)
  const all = saved.program.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips))
  expect(all.find((c) => c.id === firstId)).toMatchObject({ length: 0.125 })
})

test('new effects: « Vague » is in the library and dropped on an intensity lane', async () => {
  test.setTimeout(60_000)
  // Continues on the project of the previous test (Studio tab, tracks unfolded).
  await page.getByRole('tab', { name: 'Effets' }).click()
  const vague = page.locator('.pn-effect[data-param="intensity"]', { hasText: /^Vague$/ })
  await expect(vague).toBeVisible()
  const laneId = await emptyLaneOf('intensity')
  const lane = page.locator(`.tl-lane[data-lane="${laneId}"]`)
  await lane.scrollIntoViewIfNeeded()
  const before = await lane.locator('.tl-clip').count()
  await vague.dragTo(lane, { targetPosition: { x: 60, y: 10 } })
  await expect(lane.locator('.tl-clip')).toHaveCount(before + 1)
  await lane.locator('.tl-clip').first().click()
  await expect(inspector().getByText('Mesures par cycle', { exact: true })).toBeVisible()
})

test('slider layout: the « Profondeur » label sits above its range input', async () => {
  // Continues on the same project; the drop selects the new clip.
  const lane = await laneOf('intensity')
  const pulsation = page.locator('.pn-effect[data-param="intensity"]', {
    hasText: /^Pulsation sur les temps$/
  })
  await pulsation.dragTo(lane, { targetPosition: { x: 40, y: 10 } })
  await expect(inspector().getByText('Effet : Pulsation sur les temps')).toBeVisible()
  const label = inspector().getByText('Profondeur', { exact: true })
  await expect(label).toBeVisible()
  const labelBox = (await label.boundingBox())!
  const rangeBox = (await inspector()
    .getByRole('slider', { name: /^Profondeur/ })
    .boundingBox())!
  expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(rangeBox.y)
  await page.keyboard.press('ControlOrMeta+z')
})

test('colour copy: « Copier la couleur » then « Coller la couleur » is one undo step', async () => {
  test.setTimeout(60_000)
  const lane = await laneOf('color')
  const couleurFixe = page.locator('.pn-effect[data-param="color"]', { hasText: /^Couleur fixe$/ })
  const selectedId = async (): Promise<string> =>
    (await page.locator('.tl-clip[data-selected="true"]').getAttribute('data-clip-id'))!
  // Room for two clips side by side.
  const dezoom = page.getByRole('button', { name: 'Dézoomer' })
  await couleurFixe.dragTo(lane, { targetPosition: { x: 20, y: 10 } })
  const aId = await selectedId()
  const a = page.locator(`.tl-clip[data-clip-id="${aId}"]`)
  for (let i = 0; i < 12 && (await a.boundingBox())!.width > 150; i++) await dezoom.click()
  const laneBox = (await lane.boundingBox())!
  const aBox = (await a.boundingBox())!
  await couleurFixe.dragTo(lane, {
    targetPosition: { x: aBox.x + aBox.width - laneBox.x + 40, y: 10 }
  })
  const bId = await selectedId()
  expect(bId).not.toBe(aId)
  const b = page.locator(`.tl-clip[data-clip-id="${bId}"]`)

  // A gets a colour of the song from the « Couleurs du morceau » row (B stays white).
  await a.click()
  const swatches = inspector()
    .getByRole('group', { name: 'Couleurs du morceau' })
    .getByRole('button')
  await expect(swatches.first()).toBeVisible()
  const labels = await swatches.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  const picked = labels.find((l) => l !== '#ffffff')!
  await inspector().getByRole('button', { name: picked, exact: true }).click()
  await expect(inspector().locator('input[type="color"][data-param="color"]')).toHaveValue(picked)

  // Copy from A, paste on B.
  await a.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Copier la couleur', exact: true }).click()
  await b.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Coller la couleur', exact: true }).click()

  const showPath = path.join(tmpDir, 'edition.show')
  const colourOf = (p: SavedProject, id: string): unknown =>
    p.program.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips)).find((c) => c.id === id)
      ?.params.color
  const saved = await savedProject(showPath)
  expect(colourOf(saved, bId)).toEqual(colourOf(saved, aId))
  expect(colourOf(saved, bId)).not.toEqual({ r: 1, g: 1, b: 1 })

  // One Ctrl+Z restores B's white.
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+z')
  await b.click()
  await expect(inspector().locator('input[type="color"][data-param="color"]')).toHaveValue(
    '#ffffff'
  )
  const undone = await savedProject(showPath)
  expect(colourOf(undone, bId)).toEqual({ r: 1, g: 1, b: 1 })
  expect(colourOf(undone, aId)).toEqual(colourOf(saved, aId))
})

test('file name: window title and top bar', async () => {
  const electronTitle = (): Promise<string> =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())
  // Saved by the previous tests as edition.show.
  await expect.poll(() => page.title()).toContain('edition.show')
  await expect(page.locator('.tb-file')).toHaveAttribute('title', path.join(tmpDir, 'edition.show'))

  // « Nouveau » (the unsaved-changes question is answered « Ne pas enregistrer »).
  await fileMenu('Nouveau')
  await expect.poll(() => page.title()).toBe('LightJam — Sans titre')
  await expect.poll(electronTitle).toBe('LightJam — Sans titre')
  await expect(page.locator('.tb-file')).toHaveText('Sans titre')

  // An edit marks it.
  const quality = page.getByLabel('Qualité')
  const current = await quality.inputValue()
  await quality.selectOption(current === 'basse' ? 'haute' : 'basse')
  await expect.poll(() => page.title()).toContain('•')
  expect(await page.title()).toContain('Sans titre')
  await expect.poll(electronTitle).toBe('LightJam — Sans titre •')
  await expect(page.locator('.tb-file')).toHaveText('Sans titre •')
})
