import { test, expect } from '@playwright/test'
import fs from 'fs'
import path from 'path'
import { launchApp } from './helpers'

const exe = process.env.LIGHTJAM_APP ?? path.join(__dirname, '../../dist/win-unpacked/lightjam.exe')
const resources = process.platform === 'darwin' ? '../Resources' : 'resources'

test('the package carries the third-party licence notices', () => {
  const notices = path.join(path.dirname(exe), resources, 'THIRD_PARTY_LICENSES.txt')
  test.skip(!fs.existsSync(exe), 'run "npm run build:win" first')
  const text = fs.readFileSync(notices, 'utf8')
  for (const lib of ['react@', 'three@', '@react-three/fiber@', 'zustand@', 'fflate@', 'fft.js@']) {
    expect(text).toContain(lib)
  }
})

test('the Windows uninstaller knows every file of the app', () => {
  test.skip(process.platform !== 'win32' || !fs.existsSync(exe), 'Windows package only')
  const script = fs.readFileSync(path.join(__dirname, '../../build/installer.nsh'), 'utf8')
  // An installed app may stand among files of the user: the package as built is the reference.
  const unpacked = path.join(__dirname, '../../dist/win-unpacked')
  test.skip(!fs.existsSync(unpacked), 'run "npm run build:win" first')
  const unknown = fs
    .readdirSync(unpacked, { withFileTypes: true })
    .filter((f) => f.name !== 'lightjam.exe')
    .filter(
      (f) => !script.includes(`${f.isDirectory() ? 'RMDir /r' : 'Delete'} "$INSTDIR\\${f.name}"`)
    )
  expect(unknown.map((f) => f.name)).toEqual([])
})

test('packaged app starts on the Scène tab', async () => {
  test.skip(!fs.existsSync(exe), 'run "npm run build:win" first')
  const app = await launchApp([], exe)
  try {
    const page = await app.firstWindow()
    if (process.env.LIGHTJAM_NO_3D) {
      // The app starts and its page runs, up to the 3D this computer does not have.
      await expect(page.getByRole('alert')).toContainText("n'arrive pas à afficher la 3D")
      expect(await page.evaluate(() => typeof window.api.openShow)).toBe('function')
      return
    }
    await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  } finally {
    await app.close()
  }
})
