import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

const mac = process.platform === 'darwin'
let app: ElectronApplication
let page: Page
let tmpDir: string

test.beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-systeme-'))
  app = await launchApp()
  page = await app.firstWindow()
})

test.afterAll(async () => {
  // The last test quits the app itself.
  await app?.close().catch(() => {})
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

test('the shortcuts are written and work as on this system, and the show is drawn', async () => {
  const shot = (name: string): Promise<Buffer> =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  await page.getByRole('button', { name: 'Fichier' }).click()
  const item = page.getByRole('menuitem', { name: 'Enregistrer sous…' })
  await expect(item.locator('kbd')).toHaveText(mac ? '⇧⌘S' : 'Ctrl+Maj+S')
  await shot('menu')
  await page.keyboard.press('Escape')

  const wav = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wav, clickTrackWav(8))
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, wav)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…' }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 60_000 })

  // Copy and paste from a text field to another.
  await questions.getByLabel('Titre').fill('Été')
  await questions.getByLabel('Titre').press('ControlOrMeta+a')
  await questions.getByLabel('Titre').press('ControlOrMeta+c')
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('')
  await questions.getByLabel('Titre').press('ControlOrMeta+v')
  await expect(questions.getByLabel('Titre')).toHaveValue('Été')

  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 60_000 })
  await expect(kit).toBeHidden()
  await page.getByRole('tab', { name: 'Programmation' }).click()
  await shot('programmation')
  await page.getByRole('tab', { name: 'Rendu' }).click()
  await page.waitForTimeout(3000)
  await shot('rendu')
})

test('the Édition menu acts on the show', async () => {
  const redo = page.getByRole('button', { name: 'Rétablir' })
  const choose = (label: string, command: string): Promise<void> =>
    app.evaluate(
      ({ BrowserWindow, Menu }, c) => {
        const edit = Menu.getApplicationMenu()?.items.find((m) => m.label === 'Édition')
        // Only a Mac has the menu; elsewhere, what it sends.
        if (edit) {
          const item = edit.submenu!.items.find((i) => i.label === c.label)!
          // What Electron gives for the mouse.
          item.click({ triggeredByAccelerator: false }, BrowserWindow.getAllWindows()[0])
        }
        else BrowserWindow.getAllWindows()[0].webContents.send('app:edit', c.command)
      },
      { label, command }
    )
  await expect(redo).toBeDisabled()
  await choose('Annuler', 'undo')
  await expect(redo).toBeEnabled()
  await choose('Rétablir', 'redo')
  await expect(redo).toBeDisabled()
})

test('quitting asks to save first; « Annuler » keeps the app, closing the window ends it', async () => {
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { __answer: number; __asked: number }
    g.__answer = 2 // « Annuler »
    g.__asked = 0
    dialog.showMessageBox = (async () => {
      g.__asked++
      return { response: g.__answer, checkboxChecked: false }
    }) as never
  })
  // As ⌘Q does.
  await app.evaluate(({ app }) => app.quit())
  const asked = (): Promise<number> =>
    app.evaluate(() => (globalThis as unknown as { __asked: number }).__asked)
  await expect.poll(asked).toBe(1)
  await page.waitForTimeout(500)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)

  await app.evaluate(() => {
    ;(globalThis as unknown as { __answer: number }).__answer = 1 // « Ne pas enregistrer »
  })
  const exited = new Promise((done) => app.process().once('exit', done))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await exited
})
