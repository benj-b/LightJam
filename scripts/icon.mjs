// Draws the PNG icons from build/icon.svg, with the Chromium of Electron. electron-builder makes
// the .ico and the .icns from them. Usage: npm run icon
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'fs'

const svg = readFileSync('build/icon.svg', 'utf8')
/** `size` of the picture; `margin` around the drawing: macOS wants one, Windows does not. */
const FILES = [
  { path: 'build/icon.png', size: 1024, margin: 0 },
  { path: 'build/icon-mac.png', size: 1024, margin: 100 },
  { path: 'resources/icon.png', size: 512, margin: 0 }
]

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,<meta charset=utf-8>')
  for (const { path, size, margin } of FILES) {
    const png = await win.webContents.executeJavaScript(`new Promise((done, fail) => {
      const image = new Image()
      image.onerror = () => fail(new Error('icon.svg'))
      image.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = ${size}
        canvas.getContext('2d').drawImage(image, ${margin}, ${margin}, ${size - 2 * margin}, ${size - 2 * margin})
        done(canvas.toDataURL('image/png').split(',')[1])
      }
      image.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'
    })`)
    writeFileSync(path, Buffer.from(png, 'base64'))
  }
  app.quit()
})
