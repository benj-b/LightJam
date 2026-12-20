import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

const trackHeaders = (): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name: /^(Replier|Déplier) la piste$/ })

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

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-e2e-'))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  // A dirty prompt must never block the run: answer "Ne pas enregistrer" and record the call.
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { __unsavedPrompts: number }
    g.__unsavedPrompts = 0
    dialog.showMessageBox = (async () => {
      g.__unsavedPrompts++
      return { response: 1, checkboxChecked: false }
    }) as never
  })
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('import, generate, save, new, reopen', async () => {
  const wavPath = path.join(tmpDir, 'click.wav')
  const showPath = path.join(tmpDir, 'test.show')
  fs.writeFileSync(wavPath, clickTrackWav())

  // 1. launch
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')

  // 2. import
  await stubOpen(wavPath)
  await fileMenu('Importer un morceau…')

  // 3. questions
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Test')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()

  // 4. kit
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  // 5. programming tab
  await page.getByRole('tab', { name: 'Programmation' }).click()
  await expect(page.getByRole('tab', { name: 'Programmation' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect.poll(() => trackHeaders().count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(3)
  await expect(page.getByTitle('Tempo local')).toHaveText('120 BPM')
  const trackCount = await trackHeaders().count()

  // 6. save as
  await stubSave(showPath)
  await fileMenu('Enregistrer sous…')
  await expect.poll(() => fs.existsSync(showPath)).toBe(true)

  // 7. new, then reopen
  await fileMenu('Nouveau')
  await expect(trackHeaders()).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  await stubOpen(showPath)
  await fileMenu('Ouvrir…')
  await expect(trackHeaders()).toHaveCount(trackCount, { timeout: 30_000 })
  await expect(page.getByRole('tab', { name: 'Programmation' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect(page.getByTitle('Tempo local')).toHaveText('120 BPM')
  const prompts = await app.evaluate(
    () => (globalThis as unknown as { __unsavedPrompts: number }).__unsavedPrompts
  )
  expect(prompts).toBe(0)
})

/** ~8 s of 120 BPM clicks encoded as WebM/Opus by the renderer itself (real-time recording). */
async function recordOpusClicks(): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const ctx = new AudioContext()
    const dest = ctx.createMediaStreamDestination()
    const recorder = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
    recorder.start()
    const t0 = ctx.currentTime + 0.1
    for (let beat = 0; beat < 16; beat++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = beat % 4 === 0 ? 1500 : 1000
      gain.gain.setValueAtTime(0.9, t0 + beat * 0.5)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + beat * 0.5 + 0.06)
      osc.connect(gain).connect(dest)
      osc.start(t0 + beat * 0.5)
      osc.stop(t0 + beat * 0.5 + 0.08)
    }
    await new Promise((r) => setTimeout(r, 8300))
    recorder.stop()
    await stopped
    await ctx.close()
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  })
  return Buffer.from(base64, 'base64')
}

test('imports a non-WAV file (Opus in WebM): questions appear and playback is available', async () => {
  test.setTimeout(90_000)
  await fileMenu('Nouveau')
  const opusPath = path.join(tmpDir, 'clicks.webm')
  fs.writeFileSync(opusPath, await recordOpusClicks())

  await stubOpen(opusPath)
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Opus')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()

  await page.getByRole('tab', { name: 'Programmation' }).click()
  await expect(page.getByRole('group', { name: 'Transport' }).getByRole('button', { name: 'Lecture' })).toBeEnabled({ timeout: 30_000 })
  await expect(page.locator('[data-wave-error]')).toHaveCount(0)
})
