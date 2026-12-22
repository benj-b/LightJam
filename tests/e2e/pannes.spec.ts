import { test, expect } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

test('the sound device fails while a song plays: it goes on by itself', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-pannes-'))
  const app = await launchApp()
  try {
    const page = await app.firstWindow()
    const wav = path.join(dir, 'click.wav')
    fs.writeFileSync(wav, clickTrackWav())
    await app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
    }, wav)
    await page.getByRole('button', { name: 'Fichier' }).click()
    await page.getByRole('menuitem', { name: 'Importer un morceau…' }).click()
    await page.getByRole('button', { name: "Générer l'éclairage" }).click({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 60_000 })
    await page.getByRole('tab', { name: 'Programmation' }).click()
    const seconds = async (): Promise<number> => {
      const [, min, sec] = /(\d+):([\d.]+)/.exec(
        (await page.locator('.tl-position').textContent())!
      )!
      return Number(min) * 60 + Number(sec)
    }
    await page.keyboard.press('Space')
    await expect.poll(seconds).toBeGreaterThan(1)
    // The sound of the app lives in a process of its own: ending it is what a lost device does.
    const ended = await app.evaluate(({ app }) => {
      const sound = app.getAppMetrics().filter((p) => p.serviceName?.includes('AudioService'))
      for (const p of sound) process.kill(p.pid)
      return sound.length
    })
    test.skip(ended === 0, 'no sound process on this computer')
    const at = await seconds()
    await expect.poll(seconds, { timeout: 10_000 }).toBeGreaterThan(at + 1)
    expect(await seconds()).toBeLessThan(at + 10)
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('the page crashes: the app says so and starts it again', async () => {
  const app = await launchApp()
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('tab', { name: 'Scène' })).toBeVisible()
    await app.evaluate(({ BrowserWindow, dialog }) => {
      const g = globalThis as unknown as { __said: Electron.MessageBoxOptions[] }
      g.__said = []
      dialog.showMessageBox = (async (_win: unknown, options: Electron.MessageBoxOptions) => {
        g.__said.push(options)
        return { response: 0, checkboxChecked: false }
      }) as never
      const page = BrowserWindow.getAllWindows()[0].webContents
      page.once(
        'did-finish-load',
        () => ((globalThis as unknown as { __back: boolean }).__back = true)
      )
      page.forcefullyCrashRenderer()
    })
    const back = (): Promise<boolean> =>
      app.evaluate(() => (globalThis as unknown as { __back?: boolean }).__back === true)
    await expect.poll(back, { timeout: 15_000 }).toBe(true)
    const started = (): Promise<boolean> =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
          "!!document.querySelector('[role=tab]')"
        )
      )
    await expect.poll(started).toBe(true)
    const said = await app.evaluate(
      () => (globalThis as unknown as { __said: Electron.MessageBoxOptions[] }).__said
    )
    expect(said).toHaveLength(1)
    expect(said[0]).toMatchObject({
      message: "LightJam s'est arrêté d'un coup.",
      buttons: ['Relancer', 'Quitter']
    })
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
  }
})

test('no 3D on this computer: the app says it, instead of an unexpected error', async () => {
  const app = await launchApp([
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--disable-3d-apis'
  ])
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('alert')).toContainText("n'arrive pas à afficher la 3D")
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
  }
})
