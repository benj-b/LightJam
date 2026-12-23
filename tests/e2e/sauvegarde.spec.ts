import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import { once } from 'events'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav, launchApp } from './helpers'

let dir: string
let data: string
let app: ElectronApplication
let main: ReturnType<ElectronApplication['process']>

test.beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-sauvegarde-'))
  data = path.join(dir, 'data')
})
test.afterEach(async () => {
  if (main.exitCode === null && main.signalCode === null) {
    const gone = once(main, 'exit')
    void app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    await gone
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

const start = async (): Promise<Page> => {
  app = await launchApp([`--user-data-dir=${data}`])
  main = app.process()
  return app.firstWindow()
}
/** The folders holding a finished copy. */
const copies = (): string[] => {
  const root = path.join(data, 'copies')
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'copie.json')))
}

/** A song with its lights, never saved, once its copy is written. */
async function unsavedSong(page: Page): Promise<void> {
  const wav = path.join(dir, 'click.wav')
  fs.writeFileSync(wav, clickTrackWav())
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, wav)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…' }).click()
  await page.getByRole('button', { name: "Générer l'éclairage" }).click({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Utiliser ce kit' }).click({ timeout: 60_000 })
  await expect.poll(copies, { timeout: 15_000 }).toHaveLength(1)
}

test('LightJam dies with unsaved work: it is offered at the next start, until it is saved', async () => {
  test.setTimeout(120_000)
  let page = await start()
  await unsavedSong(page)
  const died = app.waitForEvent('close')
  await app.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {})
  await died

  page = await start()
  const asking = (): Locator => page.getByRole('dialog', { name: 'Reprendre ton travail ?' })
  const question = asking()
  await expect(question).toContainText('« click »')
  if (process.env.LIGHTJAM_SHOT) await page.screenshot({ path: process.env.LIGHTJAM_SHOT })
  await question.getByRole('button', { name: 'Reprendre' }).click()
  await expect(page).toHaveTitle('LightJam — Sans titre •')
  await page.getByRole('tab', { name: 'Programmation' }).click()
  await expect(page.locator('.tl-block').first()).toBeVisible()
  // Its sound came back with it.
  await page.keyboard.press('Space')
  await expect(page.locator('.tl-position')).not.toContainText('0:00.0')
  await page.keyboard.press('Space')

  const show = path.join(dir, 'click.show')
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, show)
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page).toHaveTitle('LightJam — click.show')
  await expect.poll(copies).toHaveLength(0)
  await app.close()

  page = await start()
  await expect(page.getByRole('tab', { name: 'Scène' })).toBeVisible()
  await expect(asking()).toHaveCount(0)
})

test('the page crashes: the work is offered once it is back', async () => {
  test.setTimeout(90_000)
  await unsavedSong(await start())
  await app.evaluate(({ BrowserWindow, dialog }) => {
    const g = globalThis as unknown as { __said: string[]; __back: boolean }
    g.__said = []
    dialog.showMessageBox = (async (_win: unknown, o: Electron.MessageBoxOptions) => {
      g.__said.push(o.detail!)
      return { response: 0, checkboxChecked: false }
    }) as never
    const page = BrowserWindow.getAllWindows()[0].webContents
    page.once('did-finish-load', () => (g.__back = true))
    page.forcefullyCrashRenderer()
  })
  // A crashed page never answers: only asked once it is back.
  const back = (): Promise<boolean> =>
    app.evaluate(() => (globalThis as unknown as { __back?: boolean }).__back === true)
  await expect.poll(back, { timeout: 15_000 }).toBe(true)
  const asked = (): Promise<string | null> =>
    app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
          "document.querySelector('.resume-work')?.textContent ?? null"
        )
      )
      .catch(() => null)
  await expect.poll(asked, { timeout: 20_000 }).toContain('Reprendre ton travail ?')
  const said = await app.evaluate(() => (globalThis as unknown as { __said: string[] }).__said)
  expect(said).toHaveLength(1)
  expect(said[0]).toContain('Une copie de ton travail a été gardée')
})

test('« Ne pas enregistrer » gives the work up: nothing is offered', async () => {
  test.setTimeout(90_000)
  await unsavedSong(await start())
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow, dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
    BrowserWindow.getAllWindows()[0].close()
  })
  await closed
  expect(copies()).toHaveLength(0)
})
