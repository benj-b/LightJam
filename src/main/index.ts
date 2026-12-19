import { app, shell, BrowserWindow, dialog, ipcMain } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { basename, extname, join } from 'path'
import { createPathGuard } from './pathGuard'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

const knownPaths = createPathGuard()
let dirty = false
let closeConfirmed = false

function registerIpc(): void {
  ipcMain.on('app:set-dirty', (_e, value: boolean) => {
    dirty = value
  })
  ipcMain.on('app:confirm-close', (e) => {
    closeConfirmed = true
    BrowserWindow.fromWebContents(e.sender)?.close()
  })
  ipcMain.handle('app:ask-save-changes', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      title: 'Enregistrer les modifications ?',
      message: 'Enregistrer les modifications ?',
      buttons: ['Enregistrer', 'Ne pas enregistrer', 'Annuler'],
      defaultId: 0,
      cancelId: 2
    }
    const { response } = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options)
    return (['enregistrer', 'ignorer', 'annuler'] as const)[response]
  })
  ipcMain.handle('show:open', async () => {
    const r = await dialog.showOpenDialog({
      filters: [{ name: 'Projet LightJam', extensions: ['show'] }],
      properties: ['openFile']
    })
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    knownPaths.allow(path)
    return { path, bytes: new Uint8Array(await readFile(path)) }
  })
  // A .show file dropped on the window: only .show paths, which become saveable like opened ones.
  ipcMain.handle('show:open-path', async (_e, path: unknown) => {
    if (typeof path !== 'string' || extname(path).toLowerCase() !== '.show') return null
    const bytes = new Uint8Array(await readFile(path))
    knownPaths.allow(path)
    return { path, bytes }
  })
  ipcMain.handle(
    'show:save',
    async (_e, bytes: Uint8Array, path: string | null, defaultName?: string) => {
      let target = knownPaths.isAllowed(path) ? path : null
      if (!target) {
        const r = await dialog.showSaveDialog({
          defaultPath: `${defaultName || 'Sans titre'}.show`,
          filters: [{ name: 'Projet LightJam', extensions: ['show'] }]
        })
        if (r.canceled || !r.filePath) return null
        target = r.filePath
        knownPaths.allow(target)
      }
      await writeFile(target, bytes)
      return target
    }
  )
  ipcMain.handle('audio:pick', async () => {
    const r = await dialog.showOpenDialog({
      filters: [{ name: 'Audio WAV', extensions: ['wav'] }],
      properties: ['openFile']
    })
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    // Base name only: the .show zip entry must never contain a directory part.
    return { name: basename(path), bytes: new Uint8Array(await readFile(path)) }
  })
}

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    title: 'LightJam',
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('close', (e) => {
    if (dirty && !closeConfirmed) {
      e.preventDefault()
      mainWindow.webContents.send('app:close-requested')
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.lightjam.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpc()
  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
