import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import path from 'path'
import { launchApp } from './helpers'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  app = await launchApp()
  page = await app.firstWindow()
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
})

test.afterAll(async () => {
  // The last test closes the window (and so the app) itself.
  await app?.close().catch(() => {})
})

test('window: no menu that reloads, sized for the layout, sandboxed preload', async () => {
  const setup = await app.evaluate(({ BrowserWindow, Menu, screen }) => {
    const win = BrowserWindow.getAllWindows()[0]
    return {
      menu: Menu.getApplicationMenu()?.items.map((m) => m.label) ?? null,
      size: win.getSize(),
      min: win.getMinimumSize(),
      work: screen.getPrimaryDisplay().workAreaSize
    }
  })
  // Only a Mac needs a menu bar.
  if (process.platform === 'darwin') expect(setup.menu).toEqual(['LightJam', 'Édition', 'Fenêtre'])
  else expect(setup.menu).toBeNull()
  expect(setup.min).toEqual([Math.min(1280, setup.work.width), Math.min(720, setup.work.height)])
  expect(setup.size[0]).toBeLessThanOrEqual(Math.max(1366, setup.min[0]))
  expect(setup.size[0]).toBeGreaterThanOrEqual(setup.min[0])
  // Only the application API is exposed to the page.
  expect(await page.evaluate(() => typeof (window as unknown as { electron?: unknown }).electron)).toBe(
    'undefined'
  )
  expect(await page.evaluate(() => typeof window.api.openShow)).toBe('function')
})

test('closing a dirty project: the renderer asks, and main does not ask again', async () => {
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { __closeDialogs: string[][] }
    g.__closeDialogs = []
    dialog.showMessageBox = (async (_win: unknown, options: Electron.MessageBoxOptions) => {
      g.__closeDialogs.push(options.buttons ?? [])
      return { response: 2, checkboxChecked: false } // « Annuler »
    }) as never
  })
  await page.getByLabel('Qualité').selectOption('basse')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  const dialogs = (): Promise<string[][]> =>
    app.evaluate(() => (globalThis as unknown as { __closeDialogs: string[][] }).__closeDialogs)
  await expect.poll(dialogs).toEqual([['Enregistrer', 'Ne pas enregistrer', 'Annuler']])
  // Past the acknowledgement delay: no fallback dialog, the window is still open.
  await page.waitForTimeout(3000)
  expect(await dialogs()).toHaveLength(1)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

test('closing a dirty project when the renderer does not answer: main asks by itself', async () => {
  // A renderer that never receives the request, like a crashed or hung page.
  await app.evaluate(({ BrowserWindow, dialog }) => {
    const g = globalThis as unknown as { __closeDialogs: string[][]; __closeAnswer: number }
    g.__closeDialogs = []
    g.__closeAnswer = 1
    dialog.showMessageBox = (async (_win: unknown, options: Electron.MessageBoxOptions) => {
      g.__closeDialogs.push(options.buttons ?? [])
      return { response: g.__closeAnswer, checkboxChecked: false }
    }) as never
    const wc = BrowserWindow.getAllWindows()[0].webContents
    const send = wc.send.bind(wc)
    wc.send = (channel: string, ...args: unknown[]) => {
      if (channel !== 'app:close-requested') send(channel, ...args)
    }
  })
  // Make the project dirty (the quality is saved with the project).
  await page.getByLabel('Qualité').selectOption('haute')

  const closeWindow = (): Promise<void> =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
  const dialogs = (): Promise<string[][]> =>
    app.evaluate(() => (globalThis as unknown as { __closeDialogs: string[][] }).__closeDialogs)

  // « Annuler »: the window stays open.
  await closeWindow()
  await expect.poll(dialogs, { timeout: 10_000 }).toEqual([['Quitter sans enregistrer', 'Annuler']])
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)

  // « Quitter sans enregistrer »: the window closes.
  await app.evaluate(() => {
    ;(globalThis as unknown as { __closeAnswer: number }).__closeAnswer = 0
  })
  const closed = page.waitForEvent('close')
  await closeWindow()
  await closed
})
