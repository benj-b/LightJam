import { test, expect, _electron as electron } from '@playwright/test'
import fs from 'fs'
import path from 'path'

const exe = path.join(__dirname, '../../dist/win-unpacked/lightjam.exe')

test('packaged app starts on the Scène tab', async () => {
  test.skip(!fs.existsSync(exe), 'run "npm run build:win" first')
  const app = await electron.launch({ executablePath: exe })
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  } finally {
    await app.close()
  }
})
