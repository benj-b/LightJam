import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
const errors: string[] = []
let tmpDir: string

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-live-'))
  // Its own settings: the footswitches learned here must not replace the user's.
  app = await electron.launch({ args: [mainEntry, `--user-data-dir=${path.join(tmpDir, 'data')}`] })
  page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('the app may listen to MIDI devices and keep the screen on, without being asked', async () => {
  const awake = await page.evaluate(async () => {
    const lock = await navigator.wakeLock.request('screen')
    const held = !lock.released
    await lock.release()
    return held
  })
  expect(awake).toBe(true)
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
  await page.getByRole('tab', { name: 'Test MIDI' }).click()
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
  await page.getByRole('tab', { name: 'Test MIDI' }).click()
  await expect(page.getByRole('cell', { name: 'Changement de preset 7, canal 1' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a song follows the tempo of the device, from the footswitch to the end', async () => {
  const wavPath = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wavPath, clickTrackWav())
  await app.evaluate(({ dialog }, open) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [open] })) as never
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  }, wavPath)
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: 'Importer un morceau…' }).click()
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()
  await page.getByRole('tab', { name: 'Live' }).click()
  // The import left the tab where it was: on the MIDI test.
  await page.getByRole('tab', { name: 'Concert' }).click()
  const live = page.getByRole('region', { name: 'Morceau en live' })
  await expect(live).toContainText('Prêt')

  // The stand-in device sends its clock for real, a little faster than the song (120).
  await page.evaluate(() => {
    const w = window as unknown as { sendMidi(b: number[], t: number): void; clock: number }
    let t = performance.now()
    w.clock = window.setInterval(() => {
      for (; t < performance.now(); t += 60000 / 126 / 24) w.sendMidi([0xf8], t)
    }, 10)
  })
  await expect(live).toContainText('Suit Quad Cortex MIDI')
  await expect(page.getByLabel('Tempo suivi')).toHaveText('126')

  await page.getByRole('button', { name: 'Apprendre : Départ' }).click()
  const press = (): Promise<void> =>
    page.evaluate(() =>
      (window as unknown as { sendMidi(b: number[], t: number): void }).sendMidi(
        [0xb0, 43, 127],
        performance.now()
      )
    )
  await press()
  await expect(page.getByText('Commande 43, canal 1', { exact: true })).toBeVisible()
  await page.waitForTimeout(300)
  await press()
  await expect(page.getByRole('tab', { name: 'Scène' })).toBeDisabled()
  const beats = (): Promise<number> =>
    page
      .locator('.tb-lcd-position')
      .innerText()
      .then((v) => {
        const [bar, beat] = v.split('.').map(Number)
        return (bar - 1) * 4 + beat - 1
      })
  const [from, t0] = [await beats(), Date.now()]
  await page.waitForTimeout(6000)
  const [to, t1] = [await beats(), Date.now()]
  // 126 BPM, read to the beat.
  expect(Math.abs(to - from - ((t1 - t0) * 126) / 60000)).toBeLessThan(1.6)
  if (process.env.LIVE_SHOT) {
    await page.screenshot({ path: process.env.LIVE_SHOT.replace('.png', '-concert.png') })
  }
  await page.keyboard.press('Escape')
  await expect(live).toContainText('Prêt')
  await page.evaluate(() => clearInterval((window as unknown as { clock: number }).clock))
  await page.getByRole('tab', { name: 'Scène' }).click()
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  expect(errors).toEqual([])
})
