import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { strFromU8, unzipSync } from 'fflate'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface SavedClip {
  id: string
  start: number
  length: number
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

/** The project as saved by Ctrl+S (the stubbed save dialog writes it to `showPath`). */
async function savedProject(showPath: string): Promise<SavedProject> {
  if (fs.existsSync(showPath)) fs.rmSync(showPath)
  await blurFocus()
  await page.keyboard.press('Control+s')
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
  await page.keyboard.press('Control+c')
  const ruler = (await page.locator('[data-ruler]').boundingBox())!
  await page.mouse.click(ruler.x + zoom0 * 16.2, ruler.y + ruler.height / 2)
  await blurFocus()
  await page.keyboard.press('Control+v')
  await expect(clips).toHaveCount(2)

  // 2. Ctrl+D duplicates the pasted clip (now the selection): a third one.
  await page.keyboard.press('Control+d')
  await expect(clips).toHaveCount(3)

  // 3. Each is one undo step: two Ctrl+Z leave the drawn clip alone.
  await page.keyboard.press('Control+z')
  await expect(clips).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(clips).toHaveCount(1)
  await expect(clips.first()).toHaveAttribute('data-clip-id', firstId)

  // 4. With a field of the inspector focused, Ctrl+D acts on the field, not on the clips.
  await page.mouse.click(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2)
  await expect(first).toHaveAttribute('data-selected', 'true')
  const field = inspector().locator('input').first()
  await field.focus()
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+v')
  await expect(clips).toHaveCount(1)
  await blurFocus()

  // 5. « ⅛ temps », then the clip resized to 1/8 beat: length 0.125 in the saved project.
  const eighth = page.locator('.tl-snap-option', { hasText: '⅛ temps' })
  await eighth.click()
  await expect(eighth).toHaveAttribute('data-checked', 'true')
  // Zoom in around the clip start (Ctrl+wheel keeps the beat under the pointer in place).
  await page.mouse.move(firstBox.x + 1, firstBox.y + firstBox.height / 2)
  await page.keyboard.down('Control')
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100)
  await page.keyboard.up('Control')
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
  await expect(inspector().getByRole('slider', { name: /^Mesures par cycle/ })).toBeVisible()
})
