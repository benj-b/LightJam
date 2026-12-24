import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface Heard {
  /** Clock of the sound device when the song started, and where it started from. */
  song: { at: number; from: number }[]
  ticks: { at: number; hz: number }[]
}
const heard = (): Promise<Heard> =>
  page.evaluate(() => (window as unknown as { heard: Heard }).heard)

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-metronome-'))
  app = await launchApp([`--user-data-dir=${path.join(tmpDir, 'data')}`])
  page = await app.firstWindow()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
  // Notes what is handed to the sound device, and when it is to be heard.
  await page.evaluate(() => {
    const log: Heard = { song: [], ticks: [] }
    ;(window as unknown as { heard: Heard }).heard = log
    const playSong = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when = 0, from = 0) {
      log.song.push({ at: this.context.currentTime, from })
      playSong.call(this, when, from)
    }
    const tick = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when = 0) {
      log.ticks.push({ at: when, hz: this.frequency.value })
      tick.call(this, when)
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

test('metronome on the beats of the song, and volume', async () => {
  test.setTimeout(60_000)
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

  await page.getByRole('tab', { name: 'Studio' }).click()
  const metronome = page.getByRole('button', { name: 'Métronome', exact: true })
  await metronome.click()
  await expect(metronome).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.tl-play').click()
  await expect.poll(async () => (await heard()).ticks.length).toBeGreaterThan(5)
  await page.locator('.tl-play').click()
  const { song, ticks } = await heard()
  expect(song).toHaveLength(1)
  // The song beats every half second: so do the ticks, on it to a few hundredths.
  ticks.forEach((t) => {
    const at = t.at - song[0].at + song[0].from
    expect(Math.abs(at - Math.round(at * 2) / 2)).toBeLessThan(0.04)
  })
  const strong = Math.max(...ticks.map((t) => t.hz))
  const bars = ticks.flatMap((t, i) => (t.hz === strong ? [i] : []))
  expect(bars[1] - bars[0]).toBe(4)

  // Paused: nothing more. Off: the song alone.
  await page.waitForTimeout(500)
  expect((await heard()).ticks).toHaveLength(ticks.length)
  await metronome.click()
  await page.locator('.tl-play').click()
  await page.waitForTimeout(500)
  await page.locator('.tl-play').click()
  expect((await heard()).song).toHaveLength(2)
  expect((await heard()).ticks).toHaveLength(ticks.length)

  const volume = page.getByRole('slider', { name: 'Volume' })
  await expect(volume).toHaveValue('100')
  const b = (await volume.boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await expect(volume).toHaveValue(/^(4|5)\d$/)
  // The slider gives the keyboard back: Espace plays.
  await page.keyboard.press('Space')
  await expect(page.locator('.tl-play')).toHaveAccessibleName('Pause')
  await page.keyboard.press('Space')
  const half = await volume.inputValue()
  await page.getByRole('button', { name: 'Couper le son' }).click()
  await expect(volume).toHaveValue('0')
  await page.getByRole('button', { name: 'Remettre le son' }).click()
  await expect(volume).toHaveValue(half)
  // Nothing in the bar is pushed out, down to the narrowest screens.
  for (const width of [1280, 1147, 1024]) {
    await app.evaluate(({ BrowserWindow }, w) => {
      const [win] = BrowserWindow.getAllWindows()
      win.setMinimumSize(800, 600)
      win.setContentSize(w, 660)
    }, width)
    // A window cannot be wider than the screen of some test computers.
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(width)
    const bar = page.locator('.tb')
    await expect.poll(() => bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await expect(bar.getByRole('button', { name: 'Aide' })).toBeInViewport({ ratio: 1 })
  }
})
