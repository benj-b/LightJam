import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrack } from '../helpers/synth'
import { launchApp, wavBytes } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

const BLANK_BEFORE = 3
const MUSIC = 32
const BLANK_AFTER = 6

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-blancs-'))
  app = await launchApp()
  page = await app.firstWindow()
  const { samples, sampleRate } = clickTrack({ bpm: 120, bars: MUSIC / 2, sampleRate: 22050 })
  const whole = new Float32Array((BLANK_BEFORE + MUSIC + BLANK_AFTER) * sampleRate)
  whole.set(samples.subarray(0, MUSIC * sampleRate), BLANK_BEFORE * sampleRate)
  const wav = path.join(tmpDir, 'blancs.wav')
  fs.writeFileSync(wav, wavBytes(whole, sampleRate))
  await app.evaluate(
    ({ dialog }, [open, save]) => {
      dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: save })) as never
    },
    [wav, path.join(tmpDir, 'blancs.show')]
  )
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('the blanks of a song are cut at import, and stay cut in its file', async () => {
  test.setTimeout(90_000)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…', exact: true }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  const start = questions.getByRole('slider', { name: 'Début du morceau' })
  const end = questions.getByRole('slider', { name: 'Fin du morceau' })
  await expect(start).toHaveAttribute('aria-valuetext', '0:02,8')

  // Listened to, up to its end.
  await questions.getByRole('button', { name: 'Écouter la fin' }).click()
  await expect(questions.getByRole('button', { name: 'Arrêter' })).toBeVisible()
  await expect(questions.getByRole('button', { name: 'Écouter la fin' })).toBeVisible({
    timeout: 15_000
  })

  // The end is dragged to the middle of the file, then set to the tenth of a second.
  const wave = (await questions.locator('.trim-wave').boundingBox())!
  const handle = (await end.boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, wave.y + wave.height / 2)
  await page.mouse.down()
  await page.mouse.move(wave.x + wave.width / 2, wave.y + wave.height / 2, { steps: 5 })
  await page.mouse.up()
  const dragged = Number(await end.getAttribute('aria-valuenow'))
  expect(Math.abs(dragged - 20.5)).toBeLessThan(0.3)
  await questions.getByRole('button', { name: 'Fin : plus tard' }).click()
  const kept = {
    start: Number(await start.getAttribute('aria-valuenow')),
    end: Number(await end.getAttribute('aria-valuenow'))
  }
  expect(kept.end).toBeCloseTo(dragged + 0.1, 5)

  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 30_000 })

  // The lights are those of the shortened song: its first click is a beat near its start.
  await page.keyboard.press('ControlOrMeta+s')
  const file = path.join(tmpDir, 'blancs.show')
  // The title names the file once it is written.
  await expect(page).toHaveTitle('LightJam — blancs.show')
  const project = JSON.parse(
    strFromU8(unzipSync(new Uint8Array(fs.readFileSync(file)))['project.json'])
  )
  expect(project.audioTrim.start).toBeCloseTo(kept.start, 5)
  expect(project.audioTrim.end).toBeCloseTo(kept.end, 5)
  expect(project.song.durationSec).toBeCloseTo(kept.end - kept.start, 1)
  const firstClick = BLANK_BEFORE - kept.start
  const nearest = Math.min(
    ...project.song.grid.beatTimes.map((t: number) => Math.abs(t - firstClick))
  )
  expect(nearest).toBeLessThan(0.06)

  // Opened again, it plays to its new end and stops there.
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
  }, file)
  // From an empty project, or « Lecture » would still play the song that is about to be replaced.
  const play = page.locator('.tb-play')
  await page.keyboard.press('ControlOrMeta+n')
  await expect(play).toBeDisabled()
  await page.keyboard.press('ControlOrMeta+o')
  await expect(play).toBeEnabled({ timeout: 15_000 })
  await play.click()
  await expect(play).toHaveAttribute('aria-label', /pause/i)
  await expect(play).toHaveAttribute('aria-label', /lecture/i, {
    timeout: (kept.end - kept.start + 6) * 1000
  })
})
