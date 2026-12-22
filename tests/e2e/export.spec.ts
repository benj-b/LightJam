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

  // The computer is kept awake during the export, and only then.
  await app.evaluate(({ powerSaveBlocker }) => {
    const g = globalThis as unknown as { __blocker: string[] }
    g.__blocker = []
    const start = powerSaveBlocker.start.bind(powerSaveBlocker)
    const stop = powerSaveBlocker.stop.bind(powerSaveBlocker)
    powerSaveBlocker.start = ((type: Parameters<typeof start>[0]) => {
      g.__blocker.push(`start ${type}`)
      return start(type)
    }) as typeof powerSaveBlocker.start
    powerSaveBlocker.stop = ((id: number) => {
      g.__blocker.push('stop')
      stop(id)
    }) as typeof powerSaveBlocker.stop
  })
  const blocker = (): Promise<string[]> =>
    app.evaluate(() => (globalThis as unknown as { __blocker: string[] }).__blocker)

  const out = path.join(tmpDir, 'boucle.mp4')
  await stubSave(out)
  await panel().getByRole('button', { name: 'Exporter la vidéo…' }).click()
  await expect(panel().getByText('Vidéo enregistrée : boucle.mp4')).toBeVisible({
    timeout: 150_000
  })
  await expect.poll(blocker).toEqual(['start prevent-app-suspension', 'stop'])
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

test('« Mes plans »: a part framed with the mouse shows at once, and comes back with an undo', async () => {
  const shoot = async (name: string): Promise<void> => {
    if (process.env.PLANS_SHOT) await page.screenshot({ path: process.env.PLANS_SHOT.replace('.png', `-${name}.png`) })
  }
  await tab('Rendu').click()
  await panel().getByLabel('Caméra').selectOption('plans')
  const parts = panel().getByRole('list', { name: 'Plans par partie' }).getByRole('button')
  await parts.first().click()
  const layer = page.getByLabel(/^Cadrage de .*, début$/)
  await expect(layer).toBeVisible()
  const canvas = page.locator('.render-frame canvas')
  /** The image drawn, as 64×36 grey levels. */
  const image = (): Promise<number[]> =>
    canvas.evaluate((c) => {
      const small = new OffscreenCanvas(64, 36)
      const ctx = small.getContext('2d')!
      ctx.drawImage(c as HTMLCanvasElement, 0, 0, 64, 36)
      const { data } = ctx.getImageData(0, 0, 64, 36)
      return Array.from({ length: 64 * 36 }, (_, k) => (data[k * 4] + data[k * 4 + 1] + data[k * 4 + 2]) / 3)
    })
  const gap = (a: number[], b: number[]): number => a.reduce((sum, v, k) => sum + Math.abs(v - b[k]), 0) / a.length
  /** Waits until two readings in a row are the same. */
  const still = async (): Promise<number[]> => {
    let last: number[] = []
    await expect(async () => {
      const now = await image()
      const same = last.length > 0 && gap(now, last) < 0.01
      last = now
      expect(same).toBe(true)
    }).toPass({ timeout: 10_000 })
    return last
  }
  const auto = await still()
  await shoot('auto')
  const box = (await layer.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 10, { steps: 6 })
  await page.mouse.up()
  await expect(parts.first()).toContainText('Mon plan, fixe')
  const own = gap(await still(), auto)
  expect(own).toBeGreaterThan(2)
  await page.mouse.wheel(0, -300)
  await panel().getByRole('button', { name: 'Cadrer la fin' }).click()
  await expect(page.getByLabel(/^Cadrage de .*, fin$/)).toBeVisible()
  await page.mouse.move(x, y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(x - 80, y, { steps: 6 })
  await page.mouse.up({ button: 'right' })
  await expect(parts.first()).toContainText('Mon plan, début → fin')
  await still()
  await shoot('fin')
  // The drag, the wheel, the end: three undo steps.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
  await expect(parts.first()).toContainText('Auto')
  await parts.first().click()
  // The moving lights and the crowd may differ by a hair; the framing is the first one again.
  await expect.poll(async () => gap(await image(), auto)).toBeLessThan(own / 10)
  await panel().getByLabel('Caméra').selectOption('face')
  await page.locator('.tb-play').waitFor()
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

test('closing the window during an export asks first; « Fermer » stops it, then the usual question', async () => {
  test.setTimeout(120_000)
  // Each question is answered by its first button: « Fermer » (export), « Enregistrer » (dirty).
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as {
      __closeDialogs: string[][]
      __answers: Record<string, number>
    }
    g.__closeDialogs = []
    g.__answers = { Fermer: 1, Enregistrer: 2 } // « Continuer l'export », « Annuler »
    dialog.showMessageBox = (async (_win: unknown, options: Electron.MessageBoxOptions) => {
      const buttons = options.buttons ?? []
      g.__closeDialogs.push([options.message, ...buttons])
      return { response: g.__answers[buttons[0]] ?? 0, checkboxChecked: false }
    }) as never
  })
  const answer = (answers: Record<string, number>): Promise<void> =>
    app.evaluate((_e, a) => {
      ;(globalThis as unknown as { __answers: Record<string, number> }).__answers = a
    }, answers)
  const dialogs = (): Promise<string[][]> =>
    app.evaluate(() => (globalThis as unknown as { __closeDialogs: string[][] }).__closeDialogs)
  const closeWindow = (): Promise<void> =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
  const exportQuestion = [
    'Un export vidéo est en cours. Fermer quand même ?',
    'Fermer',
    "Continuer l'export"
  ]
  const dirtyQuestion = [
    'Enregistrer les modifications ?',
    'Enregistrer',
    'Ne pas enregistrer',
    'Annuler'
  ]

  const out = path.join(tmpDir, 'fermeture.mp4')
  await stubSave(out)
  await panel().getByRole('button', { name: 'Exporter la vidéo…' }).click()
  await expect(panel().getByText(/^Image \d+ \/ \d+ — /)).toBeVisible({ timeout: 60_000 })
  expect(fs.existsSync(`${out}.partial`)).toBe(true)

  // « Continuer l'export »: the window and the export stay.
  await closeWindow()
  await expect.poll(dialogs).toEqual([exportQuestion])
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  await expect(panel().getByRole('button', { name: 'Annuler' })).toBeVisible()
  expect(fs.existsSync(`${out}.partial`)).toBe(true)

  // « Fermer »: the export stops and its file goes, then the usual question of a dirty project;
  // « Annuler » there keeps the window.
  await answer({ Fermer: 0, Enregistrer: 2 })
  await closeWindow()
  await expect.poll(dialogs).toEqual([exportQuestion, exportQuestion, dirtyQuestion])
  await expect(panel().getByText('Export annulé')).toBeVisible({ timeout: 30_000 })
  await expect(tab('Scène')).toBeEnabled()
  expect(fs.existsSync(`${out}.partial`)).toBe(false)
  expect(fs.existsSync(out)).toBe(false)

  // No export anymore: only the usual question. « Ne pas enregistrer » closes the window (were
  // the export question asked, « Continuer l'export » would keep it open).
  await answer({ Fermer: 1, Enregistrer: 1 })
  const closed = app.waitForEvent('close')
  await closeWindow()
  await closed
  expect(fs.existsSync(`${out}.partial`)).toBe(false)
  expect(fs.existsSync(out)).toBe(false)
})
