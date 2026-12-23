import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { launchApp } from './helpers'

let dir: string
let app: ElectronApplication
let page: Page

test.beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-recents-'))
})
test.afterEach(async () => {
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
  await app.close()
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

const start = async (...args: string[]): Promise<void> => {
  app = await launchApp([`--user-data-dir=${path.join(dir, 'data')}`, ...args])
  page = await app.firstWindow()
  await expect(page.getByRole('tab', { name: 'Scène' })).toBeVisible()
}
const openMenu = (): Promise<void> => page.getByRole('button', { name: 'Fichier' }).click()
const recents = (): Locator =>
  page.getByRole('group', { name: 'Fichiers récents' }).getByRole('menuitem')

async function saveAs(name: string): Promise<string> {
  const file = path.join(dir, name)
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, file)
  await page.keyboard.press('ControlOrMeta+Shift+s')
  await expect(page).toHaveTitle(`LightJam — ${name}`)
  return file
}

test('the last files are in the menu, after a new start too', async () => {
  await start()
  await openMenu()
  await expect(page.getByRole('menuitem', { name: 'Ouvrir…' })).toBeVisible()
  await expect(recents()).toHaveCount(0)
  await page.keyboard.press('Escape')
  await saveAs('un.show')
  const two = await saveAs('deux.show')
  await openMenu()
  // Not the one that is open.
  await expect(recents()).toHaveText([/^un\.show/])
  await page.keyboard.press('Escape')
  await app.close()

  await start()
  await openMenu()
  await expect(recents()).toHaveText([/^deux\.show/, /^un\.show/])
  if (process.env.LIGHTJAM_SHOT) await page.screenshot({ path: process.env.LIGHTJAM_SHOT })
  await recents().last().click()
  await expect(page).toHaveTitle('LightJam — un.show')

  fs.rmSync(two)
  await openMenu()
  await recents().click()
  await expect(page.getByText('« deux.show » est introuvable')).toBeVisible()
  await expect(page).toHaveTitle('LightJam — un.show')
  await openMenu()
  await expect(page.getByRole('menuitem', { name: 'Ouvrir…' })).toBeVisible()
  await expect(recents()).toHaveCount(0)
})

test('double-click on a .show file: at the start, and while LightJam runs (Mac)', async () => {
  await start()
  const one = await saveAs('un morceau.show')
  const two = await saveAs('deux.show')
  await app.close()

  await start(one)
  await expect(page).toHaveTitle('LightJam — un morceau.show')
  // Saving goes back to the file, without a question.
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page).toHaveTitle('LightJam — un morceau.show')

  await app.evaluate(({ app }, p) => {
    app.emit('open-file', { preventDefault: () => {} }, p)
  }, two)
  await expect(page).toHaveTitle('LightJam — deux.show')
})
