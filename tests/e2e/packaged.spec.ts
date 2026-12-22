import { test, expect, _electron as electron } from '@playwright/test'
import fs from 'fs'
import path from 'path'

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

test('packaged app starts on the Scène tab', async () => {
  test.skip(!fs.existsSync(exe), 'run "npm run build:win" first')
  const app = await electron.launch({ executablePath: exe })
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
