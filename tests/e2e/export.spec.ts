import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** The « Enregistrer » dialog of the export answers `filePath`. */
async function stubSave(filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, filePath)
}

const tab = (name: string): Locator =>
  page.getByRole('tablist', { name: 'Espaces de travail' }).getByRole('tab', { name })
const panel = (): Locator => page.getByRole('complementary', { name: 'Réglages de la vidéo' })

/** What the export must give back: the playhead (top bar readout), the play state, the quality. */
async function editorState(): Promise<{ position: string; play: string; quality: string }> {
  return {
    position: (await page.getByTitle('Position (mesure.temps)', { exact: true }).textContent())!,
    play: (await page.locator('.tb-play').getAttribute('aria-label'))!,
    quality: await page.getByLabel('Qualité').inputValue()
  }
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-export-'))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })

  // The click song (120 BPM, 4/4: a bar lasts 2 s), with the suggested kit.
  const wavPath = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wavPath, clickTrackWav())
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, wavPath)
  await expect(tab('Rendu')).toBeDisabled()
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
  await expect(tab('Rendu')).toBeEnabled()
})

test.afterAll(async () => {
  try {
    // The last test closes the window (and so the app) itself.
    await app?.close().catch(() => {})
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('exports a 2 s loop at 720p30 as an MP4 with its sound', async () => {
  test.setTimeout(180_000)
  // A one-bar loop (2 s): Shift+drag on the ruler from bar 2 to bar 3.
  await tab('Scène').click()
  const bar2 = (await page.locator('.tl-ruler-bar[data-bar="2"]').boundingBox())!
  const bar3 = (await page.locator('.tl-ruler-bar[data-bar="3"]').boundingBox())!
  const y = bar2.y + bar2.height / 2
  await page.keyboard.down('Shift')
  await page.mouse.move(bar2.x + 1, y)
  await page.mouse.down()
  await page.mouse.move((bar2.x + bar3.x) / 2, y, { steps: 4 })
  await page.mouse.move(bar3.x + 1, y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(page.getByTitle('Boucle sur la section en cours')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  // The playhead away from the loop (bar 6), and a quality other than the export's « haute ».
  const bar6 = (await page.locator('.tl-ruler-bar[data-bar="6"]').boundingBox())!
  await page.mouse.click(bar6.x + 1, y)
  await page.getByLabel('Qualité').selectOption('basse')
  const timeBefore = await page.locator('.tl-position').textContent()
  const before = await editorState()
  expect(before).toEqual({ position: '6.1', play: 'Lecture', quality: 'basse' })

  await tab('Rendu').click()
  await panel().getByLabel('Résolution').selectOption('720')
  await panel().getByLabel('Images par seconde').selectOption('30')
  await panel().getByLabel('Caméra').selectOption('face')
  await panel().getByLabel('Durée').selectOption('loop')
  await expect(panel().getByText('Vidéo de 0:02, 1280×720, 30 images/s')).toBeVisible()

  const out = path.join(tmpDir, 'boucle.mp4')
  await stubSave(out)
  await panel().getByRole('button', { name: 'Exporter la vidéo…' }).click()
  await expect(panel().getByText('Vidéo enregistrée : boucle.mp4')).toBeVisible({
    timeout: 150_000
  })
  await expect(panel().getByRole('button', { name: 'Afficher dans le dossier' })).toBeVisible()
  await expect(tab('Scène')).toBeEnabled()
  // The editor is as before: playhead, playback stopped, quality.
  expect(await editorState()).toEqual(before)
  await tab('Scène').click()
  await expect(page.locator('.tl-position')).toHaveText(timeBefore!)

  expect(fs.existsSync(`${out}.partial`)).toBe(false)
  const bytes = fs.readFileSync(out)
  expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp')
  const input = new Input({ source: new BufferSource(new Uint8Array(bytes)), formats: ALL_FORMATS })
  const video = await input.getPrimaryVideoTrack()
  expect(video).not.toBeNull()
  expect(await video!.getDisplayWidth()).toBe(1280)
  expect(await video!.getDisplayHeight()).toBe(720)
  const audio = await input.getPrimaryAudioTrack()
  expect(audio).not.toBeNull()
  const duration = await input.computeDuration()
  expect(Math.abs(duration - 2)).toBeLessThanOrEqual(1 / 30 + 1e-6)
})

test('« Annuler » stops an export of the whole song and leaves no file', async () => {
  test.setTimeout(120_000)
  await tab('Rendu').click()
  await panel().getByLabel('Durée').selectOption('song')
  await panel().getByLabel('Résolution').selectOption('720')

  const before = await editorState()
  expect(before.play).toBe('Lecture')

  const out = path.join(tmpDir, 'morceau.mp4')
  await stubSave(out)
  await panel().getByRole('button', { name: 'Exporter la vidéo…' }).click()
  await expect(panel().getByText(/^Image \d+ \/ \d+ — /)).toBeVisible({ timeout: 60_000 })
  // Everything else is blocked during the export.
  await expect(tab('Scène')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Fichier' })).toBeDisabled()
  await panel().getByRole('button', { name: 'Annuler' }).click()
  await expect(panel().getByText('Export annulé')).toBeVisible({ timeout: 30_000 })

  expect(fs.existsSync(out)).toBe(false)
  expect(fs.existsSync(`${out}.partial`)).toBe(false)
  await expect(tab('Scène')).toBeEnabled()
  expect(await editorState()).toEqual(before)
})

test('closing the window during an export asks first, then leaves no file', async () => {
  test.setTimeout(120_000)
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { __closeDialogs: string[][]; __closeAnswer: number }
    g.__closeDialogs = []
    g.__closeAnswer = 2 // « Annuler »
    dialog.showMessageBox = (async (_win: unknown, options: Electron.MessageBoxOptions) => {
      g.__closeDialogs.push(options.buttons ?? [])
      return { response: g.__closeAnswer, checkboxChecked: false }
    }) as never
  })
  const dialogs = (): Promise<number> =>
    app.evaluate(
      () => (globalThis as unknown as { __closeDialogs: string[][] }).__closeDialogs.length
    )

  const out = path.join(tmpDir, 'fermeture.mp4')
  await stubSave(out)
  await panel().getByRole('button', { name: 'Exporter la vidéo…' }).click()
  await expect(panel().getByText(/^Image \d+ \/ \d+ — /)).toBeVisible({ timeout: 60_000 })
  expect(fs.existsSync(`${out}.partial`)).toBe(true)

  // The project has unsaved changes: closing asks. « Annuler » keeps the window and the export.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await expect.poll(dialogs).toBe(1)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  await expect(panel().getByRole('button', { name: 'Annuler' })).toBeVisible()

  // « Ne pas enregistrer »: the window closes and main deletes the unfinished file.
  await app.evaluate(() => {
    ;(globalThis as unknown as { __closeAnswer: number }).__closeAnswer = 1
  })
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await closed
  expect(fs.existsSync(`${out}.partial`)).toBe(false)
  expect(fs.existsSync(out)).toBe(false)
})
