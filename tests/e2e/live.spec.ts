import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import path from 'path'

let app: ElectronApplication
let page: Page
const errors: string[] = []

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
})

test.afterAll(async () => {
  await app?.close()
})

test('the app may listen to MIDI devices, without being asked', async () => {
  const state = await page.evaluate(async () => {
    const access = await navigator.requestMIDIAccess({ sysex: false })
    return { sysex: access.sysexEnabled, inputs: typeof access.inputs.size }
  })
  expect(state).toEqual({ sysex: false, inputs: 'number' })
})

test('MIDI test: a device sends its tempo, a preset and a switch; the report is copied', async () => {
  // A stand-in device, plugged before the tab opens.
  await page.evaluate(() => {
    const listeners = new Set<(e: unknown) => void>()
    const input = {
      id: 'qc',
      name: 'Quad Cortex MIDI',
      manufacturer: 'Neural DSP',
      state: 'connected',
      addEventListener: (_type: string, l: (e: unknown) => void) => void listeners.add(l),
      removeEventListener: (_type: string, l: (e: unknown) => void) => void listeners.delete(l),
      open: async () => input,
      close: async () => input
    }
    const access = { inputs: new Map([['qc', input]]), onstatechange: null }
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
    // Kept in the page: the test must not replace what the user has copied.
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (text: string) => Object.assign(window, { copied: text })
    })
    Object.assign(window, {
      sendMidi: (bytes: number[], timeStamp: number) =>
        listeners.forEach((l) => l({ data: Uint8Array.from(bytes), timeStamp }))
    })
  })
  await page.getByRole('tab', { name: 'Live' }).click()
  await expect(page.getByText('Quad Cortex MIDI', { exact: true })).toBeVisible()
  await expect(page.getByText('Aucun tempo reçu')).toBeVisible()

  await page.evaluate(() => {
    const send = (window as unknown as { sendMidi(b: number[], t: number): void }).sendMidi
    const start = performance.now() - 8000
    for (let i = 0; i < 24 * 16; i++) send([0xf8], start + (i * 60000) / 123 / 24)
    send([0xc0, 7], performance.now())
    send([0xb0, 43, 127], performance.now())
  })
  await expect(page.getByLabel('Tempo reçu')).toHaveText('123,0 BPM')
  await expect(page.getByRole('cell', { name: 'Changement de preset 7, canal 1' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Commande 43 = 127, canal 1' })).toBeVisible()
  await expect(page.getByText('Signal coupé')).toBeVisible()
  if (process.env.LIVE_SHOT) await page.screenshot({ path: process.env.LIVE_SHOT })

  await page.getByRole('button', { name: 'Copier le relevé' }).click()
  await expect(page.getByText('Relevé copié')).toBeVisible()
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied).toContain('Quad Cortex MIDI (Neural DSP) : branché')
  expect(copied).toContain('Changement de preset 7, canal 1  [C0 07]')

  // The list is still there after a visit to another tab.
  await page.getByRole('tab', { name: 'Scène' }).click()
  await page.getByRole('tab', { name: 'Live' }).click()
  await expect(page.getByRole('cell', { name: 'Changement de preset 7, canal 1' })).toBeVisible()
  expect(errors).toEqual([])
})
