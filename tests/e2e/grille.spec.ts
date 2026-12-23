import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { tapBpm } from '../../src/renderer/src/core/time/tapTempo'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-grille-'))
  app = await launchApp()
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

test('tempo tapped while the song plays, then the grid shifted beside the timeline', async () => {
  test.setTimeout(90_000)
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
  await page.getByRole('tab', { name: 'Programmation' }).click()

  // Tapped with the mouse then the keyboard, about every 600 ms: on a busy computer, the taps
  // land when they can, so the tempo is compared with the moments the page got them.
  await page.locator('.tl').getByRole('button', { name: '120 BPM' }).click()
  const tempo = page.getByRole('dialog', { name: 'Corriger le tempo' })
  await tempo.getByRole('button', { name: 'Écouter' }).click()
  await expect(tempo.getByRole('button', { name: 'Pause' })).toBeVisible()
  const tap = tempo.getByRole('button', { name: 'Taper le tempo' })
  await tap.hover()
  await tap.evaluate((el) => {
    const at: number[] = []
    ;(window as unknown as { tapsAt: number[] }).tapsAt = at
    for (const type of ['pointerdown', 'keydown'])
      el.addEventListener(type, (e) => at.push(e.timeStamp))
  })
  const start = Date.now()
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(Math.max(0, start + i * 600 - Date.now()))
    if (i < 3) {
      await page.mouse.down()
      await page.mouse.up()
    } else await page.keyboard.press('Space')
  }
  await expect(tempo.getByRole('status')).toContainText('6 temps')
  const at = await page.evaluate(() => (window as unknown as { tapsAt: number[] }).tapsAt)
  expect(at).toHaveLength(6)
  await expect(tempo.getByLabel('Tempo (BPM)')).toHaveValue(String(Math.round(tapBpm(at)!)))
  await expect(tempo.getByRole('button', { name: 'Pause' })).toBeVisible()
  await tempo.getByRole('button', { name: 'Pause' }).click()

  await tempo.getByRole('button', { name: 'Décaler la grille…' }).click()
  const panel = page.getByRole('dialog', { name: 'Décaler la grille' })
  await expect(tempo).toBeHidden()
  const wave = page.locator('.tl-waveform, .tl-wave').first()
  const before = await wave.innerHTML()
  await panel.getByRole('button', { name: '½ temps plus tard' }).click()
  await expect.poll(() => wave.innerHTML()).not.toBe(before)
  // The rest stays in reach: Espace plays and Ctrl+Z takes the shift back.
  await page.keyboard.press('Space')
  await expect(page.locator('.tl-play')).toHaveAccessibleName('Pause')
  await page.keyboard.press('Space')
  await page.keyboard.press('Control+z')
  await expect.poll(() => wave.innerHTML()).toBe(before)
  await panel.getByRole('button', { name: 'Fermer' }).click()
  await expect(panel).toBeHidden()
})
