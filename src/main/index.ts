import {
  app,
  BrowserWindow,
  ClipboardItem,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  powerSaveBlocker,
  screen,
  shell
} from 'electron'
import { access, open, readFile, rename, unlink, writeFile } from 'fs/promises'
import { uptime } from 'os'
import { basename, extname, join } from 'path'
import { createPathGuard } from './pathGuard'
import { createRecentFiles, showInArgs } from './recentFiles'
import { createExportSink } from './exportSink'
import { createExportActivity } from './exportActivity'
import { createTimelineClipboard } from './timelineClipboard'
import { macMenu, type EditCommand, type EditTargets } from './macMenu'
import { createShareGuard, packSetlist, unpackSetlist } from './setlistFiles'
import { createWorkingCopies } from './workingCopies'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

/** Kept in step with AUDIO_EXTENSIONS of the renderer (audio/decode.ts). */
const AUDIO_EXTENSIONS = ['wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'webm']

const knownPaths = createPathGuard()
/** Apart from the .show files: a setlist is never written over one of them. */
const setlistPaths = createPathGuard()
const shares = createShareGuard()
const recents = createRecentFiles(join(app.getPath('userData'), 'recents.json'))
/** The .show file the system asked LightJam to open (double-click), until the page takes it. */
let toOpen = showInArgs(process.argv.slice(1), process.cwd())
/** Video files being exported: the renderer only holds their ids. */
const exportSink = createExportSink({ open, unlink, rename, access })
/** The renderer's « export running » flag: keeps the computer awake, and closing asks first. */
const exportActivity = createExportActivity(powerSaveBlocker)
const timelineClipboard = createTimelineClipboard(clipboard, ClipboardItem)
const copies = createWorkingCopies({
  dir: join(app.getPath('userData'), 'copies'),
  pid: process.pid,
  isRunning: (pid) => {
    try {
      return process.kill(pid, 0)
    } catch (err) {
      // It runs, but belongs to someone else.
      return (err as NodeJS.ErrnoException).code === 'EPERM'
    }
  },
  startedAt: Date.now() - uptime() * 1000,
  now: Date.now
})
/** Where the songs still missing from the open setlist were expected. */
const missingSongs = new Map<string, string>()
let dirty = false
let closeConfirmed = false

/** How long the renderer has to acknowledge a close request before main asks by itself. */
const CLOSE_ACK_TIMEOUT_MS = 2000
let closeAckTimer: ReturnType<typeof setTimeout> | null = null

/** The window that sent an IPC message: parent of the dialogs it opens (they are modal). */
function senderWindow(e: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(e.sender)
}

function showOpenDialog(
  win: BrowserWindow | null,
  options: Electron.OpenDialogOptions
): Promise<Electron.OpenDialogReturnValue> {
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
}

/**
 * The renderer did not answer the close request (crashed or hung): ask natively, without a
 * save option since the project lives in the renderer.
 */
async function askCloseWithoutRenderer(win: BrowserWindow): Promise<void> {
  const kept = await copies.kept()
  if (win.isDestroyed()) return
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Enregistrer les modifications ?',
    message: 'LightJam ne répond pas : les modifications ne peuvent pas être enregistrées.',
    detail: kept
      ? 'Une copie de ton travail a été gardée : LightJam te la proposera au prochain démarrage.'
      : 'Quitter maintenant fait perdre les modifications non enregistrées.',
    buttons: ['Quitter sans enregistrer', 'Annuler'],
    defaultId: 1,
    cancelId: 1
  })
  if (response === 0 && !win.isDestroyed()) {
    closeConfirmed = true
    win.close()
  }
}

/** « Un export vidéo est en cours. Fermer quand même ? »: true for « Fermer ». */
async function askCloseDuringExport(win: BrowserWindow): Promise<boolean> {
  if (win.isDestroyed()) return false
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Export vidéo en cours',
    message: 'Un export vidéo est en cours. Fermer quand même ?',
    detail: "La vidéo en cours d'export ne sera pas enregistrée.",
    buttons: ['Fermer', "Continuer l'export"],
    defaultId: 1,
    cancelId: 1
  })
  return response === 0
}

/** The Édition menu of the Mac: `undo:`, `copy:`… are the names macOS gives these commands. */
const editTargets: EditTargets = {
  page: (command) => {
    const page = BrowserWindow.getFocusedWindow()?.webContents
    if (!page?.isFocused()) return false
    page.send('app:edit', command)
    return true
  },
  system: (command) => Menu.sendActionToFirstResponder(`${command}:`)
}

/** Reads a .show file the user chose: saving goes back to it, and the File menu remembers it. */
async function readShow(path: string): Promise<{ path: string; bytes: Uint8Array }> {
  const bytes = new Uint8Array(await readFile(path))
  knownPaths.allow(path)
  shares.grant(path)
  await recents.add(path)
  return { path, bytes }
}

function registerIpc(): void {
  // The page had no use for a command of the menu: it is for the text field.
  ipcMain.on('app:edit-text', (_e, command: unknown) => {
    const known: unknown[] = ['undo', 'redo', 'copy', 'paste'] satisfies EditCommand[]
    if (process.platform === 'darwin' && known.includes(command))
      editTargets.system(command as EditCommand)
  })
  ipcMain.on('app:set-dirty', (_e, value: boolean) => {
    dirty = value
  })
  ipcMain.on('app:set-exporting', (_e, value: unknown) => exportActivity.setExporting(value))
  ipcMain.on('app:close-ack', () => {
    if (closeAckTimer) clearTimeout(closeAckTimer)
    closeAckTimer = null
  })
  ipcMain.on('app:confirm-close', (e) => {
    closeConfirmed = true
    // Saved, or « Ne pas enregistrer ».
    void copies.drop()
    senderWindow(e)?.close()
  })
  ipcMain.handle('app:ask-save-changes', async (e, what: unknown) => {
    const win = senderWindow(e)
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      title: 'Enregistrer les modifications ?',
      message:
        what === 'setlist'
          ? 'Enregistrer les modifications de la setlist ?'
          : 'Enregistrer les modifications ?',
      buttons: ['Enregistrer', 'Ne pas enregistrer', 'Annuler'],
      defaultId: 0,
      cancelId: 2
    }
    const { response } = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options)
    return (['enregistrer', 'ignorer', 'annuler'] as const)[response]
  })
  ipcMain.handle('show:open', async (e) => {
    const r = await showOpenDialog(senderWindow(e), {
      filters: [{ name: 'Projet LightJam', extensions: ['show'] }],
      properties: ['openFile']
    })
    if (r.canceled || r.filePaths.length === 0) return null
    return readShow(r.filePaths[0])
  })
  // A .show file dropped on the window: only .show paths, which become saveable like opened ones.
  ipcMain.handle('show:open-path', async (_e, path: unknown) => {
    if (typeof path !== 'string' || extname(path).toLowerCase() !== '.show') return null
    return readShow(path)
  })
  ipcMain.handle('show:recent', () => recents.list())
  ipcMain.handle('show:open-recent', async (_e, path: unknown) => {
    // Only what the menu shows: the page cannot name any file it likes.
    const known = (await recents.list()).find((p) => p === path)
    if (!known) return null
    try {
      return await readShow(known)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
      await recents.remove(known)
      return 'introuvable'
    }
  })
  ipcMain.handle('show:take-asked', async () => {
    const path = toOpen
    toOpen = null
    return path ? readShow(path) : null
  })
  ipcMain.handle(
    'show:save',
    async (e, bytes: Uint8Array, path: string | null, defaultName?: string) => {
      let target = knownPaths.isAllowed(path) ? path : null
      if (!target) {
        const win = senderWindow(e)
        const options: Electron.SaveDialogOptions = {
          defaultPath: `${defaultName || 'Sans titre'}.show`,
          filters: [{ name: 'Projet LightJam', extensions: ['show'] }]
        }
        const r = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options)
        if (r.canceled || !r.filePath) return null
        target = r.filePath
        knownPaths.allow(target)
      }
      await writeFile(target, bytes)
      await recents.add(target)
      return target
    }
  )
  ipcMain.handle('audio:pick', async (e) => {
    const r = await showOpenDialog(senderWindow(e), {
      filters: [{ name: 'Fichiers audio', extensions: AUDIO_EXTENSIONS }],
      properties: ['openFile']
    })
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    // Base name only: the .show zip entry must never contain a directory part.
    return { name: basename(path), bytes: new Uint8Array(await readFile(path)) }
  })
  registerExportIpc()
  registerSetlistIpc()
  registerCopyIpc()
}

/** Copies of the unsaved work: only main knows where they are. */
function registerCopyIpc(): void {
  ipcMain.handle('copy:keep', (_e, copy: Parameters<LightJamApi['keepCopy']>[0]) => {
    const { show, sound, name, path } = copy
    const isSound = sound === null || sound === 'same' || sound instanceof Uint8Array
    if (!(show instanceof Uint8Array) || !isSound) throw new Error('Copie invalide')
    return copies.keep({
      show,
      sound,
      name: String(name),
      path: knownPaths.isAllowed(path) ? path : null
    })
  })
  ipcMain.on('copy:drop', () => void copies.drop())
  ipcMain.handle('copy:find', () => copies.find())
  ipcMain.handle('copy:take', async (_e, id: unknown) => {
    const copy = await copies.take(String(id))
    if (copy?.path) {
      knownPaths.allow(copy.path)
      shares.grant(copy.path)
    }
    return copy
  })
  ipcMain.handle('copy:forget', (_e, id: unknown) => copies.forget(String(id)))
}

const SHOW_FILTER = { name: 'Projet LightJam', extensions: ['show'] }
const SETLIST_FILTER = { name: 'Setlist LightJam', extensions: ['setlist'] }

/** Setlists: the songs they name are only read, and only .show files. */
function registerSetlistIpc(): void {
  ipcMain.handle('setlist:pick-shows', async (e, multiple: unknown) => {
    const r = await showOpenDialog(senderWindow(e), {
      filters: [SHOW_FILTER],
      properties: multiple === true ? ['openFile', 'multiSelections'] : ['openFile']
    })
    if (r.canceled) return []
    r.filePaths.forEach(shares.grant)
    return r.filePaths
  })
  ipcMain.handle('setlist:read-show', async (_e, path: unknown) => {
    if (typeof path !== 'string' || extname(path).toLowerCase() !== '.show' || !shares.allows(path))
      return { status: 'absent' }
    try {
      return { status: 'ok', bytes: new Uint8Array(await readFile(path)) }
    } catch (err) {
      const { code } = err as NodeJS.ErrnoException
      if (code === 'ENOENT' || code === 'ENOTDIR') return { status: 'absent' }
      throw err
    }
  })
  ipcMain.handle('setlist:open', async (e) => {
    const r = await showOpenDialog(senderWindow(e), {
      filters: [SETLIST_FILTER],
      properties: ['openFile']
    })
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    shares.grant(path)
    const exists = (p: string): Promise<boolean> =>
      access(p).then(
        () => true,
        () => false
      )
    const text = await unpackSetlist(await readFile(path, 'utf8'), path, shares, exists, missingSongs)
    setlistPaths.allow(path)
    return { path, text }
  })
  ipcMain.handle('setlist:save', async (e, text: unknown, path: unknown) => {
    if (typeof text !== 'string') throw new Error('Setlist invalide')
    let target = typeof path === 'string' && setlistPaths.isAllowed(path) ? path : null
    if (!target) {
      const win = senderWindow(e)
      const options: Electron.SaveDialogOptions = {
        defaultPath: 'Concert.setlist',
        filters: [SETLIST_FILTER]
      }
      const r = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (r.canceled || !r.filePath) return null
      target = r.filePath
      setlistPaths.allow(target)
      shares.grant(target)
    }
    await writeFile(target, packSetlist(text, target, missingSongs), 'utf8')
    return target
  })
}

/** The page crashed and the window is empty: start it again, or leave. */
async function askRestart(
  win: BrowserWindow,
  { reason, exitCode }: Electron.RenderProcessGoneDetails
): Promise<void> {
  // Nothing is left to save here.
  dirty = false
  const work = (await copies.kept())
    ? 'Une copie de ton travail a été gardée : tu pourras la reprendre après avoir relancé.'
    : "Ce qui n'était pas enregistré est perdu."
  if (win.isDestroyed()) return
  const { response } = await dialog.showMessageBox(win, {
    type: 'error',
    title: 'LightJam',
    message: "LightJam s'est arrêté d'un coup.",
    detail: `${work} Si ça se reproduit, note ce que tu faisais et ce code : ${reason} ${exitCode}.`,
    buttons: ['Relancer', 'Quitter'],
    defaultId: 0,
    cancelId: 0
  })
  if (win.isDestroyed()) return
  if (response === 0) win.webContents.reload()
  else win.close()
}

/** A file name without the characters Windows refuses (control characters included). */
function safeFileName(name: unknown): string {
  const kept = [...(typeof name === 'string' ? name : '')]
    .filter((ch) => ch >= ' ' && !'<>:"/\\|?*'.includes(ch))
    .join('')
    .trim()
  return kept || 'Sans titre'
}

/** Video export: main chooses and owns the file; the renderer writes through its id. */
function registerExportIpc(): void {
  ipcMain.handle('export:choose-file', async (e, defaultName: unknown) => {
    const win = senderWindow(e)
    const options: Electron.SaveDialogOptions = {
      defaultPath: `${safeFileName(defaultName)}.mp4`,
      filters: [{ name: 'Vidéo MP4', extensions: ['mp4'] }]
    }
    const r = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (r.canceled || !r.filePath) return null
    // Rejects with a French message holding no path (the renderer never sees one).
    const id = await exportSink.open(r.filePath)
    return { id, fileName: basename(r.filePath) }
  })
  // The sink validates the id, the position and the bytes, and rejects anything else.
  ipcMain.handle('export:write', (_e, id: unknown, position: unknown, bytes: unknown) =>
    exportSink.write(id, position, bytes)
  )
  ipcMain.handle('clipboard:write', (_e, text: unknown) => timelineClipboard.write(text))
  ipcMain.handle('clipboard:read', () => timelineClipboard.read())
  // Resolves the base name actually used (another one when the target stayed locked).
  ipcMain.handle('export:close', (_e, id: unknown) => exportSink.close(id))
  ipcMain.handle('export:abort', (_e, id: unknown) => exportSink.abort(id))
  ipcMain.handle('export:reveal', (_e, id: unknown) => {
    exportSink.reveal(id, (path) => shell.showItemInFolder(path))
  })
}

function createWindow(): void {
  // 1366×768 at most, and never larger than the work area (nor its minimum size).
  const work = screen.getPrimaryDisplay().workAreaSize
  const mainWindow = new BrowserWindow({
    title: 'LightJam',
    width: Math.min(1366, work.width),
    height: Math.min(768, work.height),
    minWidth: Math.min(1280, work.width),
    minHeight: Math.min(720, work.height),
    show: false,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })

  // During an export main asks first, whatever the project's state; « Fermer » stops the export
  // and deletes its file, then the close goes on as below.
  // While the project is dirty the renderer asks (and may save); if it does not acknowledge
  // the request in time (render crash, hung page), main asks by itself.
  mainWindow.on('close', (e) => {
    const intercepted = exportActivity.interceptClose({
      ask: () => askCloseDuringExport(mainWindow),
      stop: async () => {
        if (!mainWindow.isDestroyed()) mainWindow.webContents.send('app:abort-export')
        await exportSink.abortAll()
      },
      closeAgain: () => {
        if (!mainWindow.isDestroyed()) mainWindow.close()
      }
    })
    if (intercepted) {
      e.preventDefault()
      return
    }
    if (!dirty || closeConfirmed) return
    e.preventDefault()
    if (closeAckTimer) return
    mainWindow.webContents.send('app:close-requested')
    closeAckTimer = setTimeout(() => {
      closeAckTimer = null
      void askCloseWithoutRenderer(mainWindow)
    }, CLOSE_ACK_TIMEOUT_MS)
  })

  // An export still running when the window goes away leaves no file behind.
  mainWindow.on('closed', () => {
    exportActivity.windowGone()
    void exportSink.abortAll()
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    exportActivity.windowGone()
    void exportSink.abortAll()
    if (details.reason !== 'clean-exit') void askRestart(mainWindow, details)
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // No other windows, and no external URLs opened from the page.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Double-click on a .show file on a Mac: at the start, or while LightJam runs (one for all files).
app.on('open-file', (e, path) => {
  e.preventDefault()
  toOpen = path
  BrowserWindow.getAllWindows()[0]?.webContents.send('show:asked')
})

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

  // No application menu: its Reload / Force Reload would lose unsaved work. DevTools stay
  // available in development through the F12 shortcut of `optimizer.watchWindowShortcuts`.
  // A Mac needs one, for the shortcuts of text fields and ⌘Q.
  Menu.setApplicationMenu(
    process.platform === 'darwin' ? Menu.buildFromTemplate(macMenu('LightJam', editTargets)) : null
  )
  registerIpc()
  createWindow()
})

// On a Mac too: the project lives in the window, nothing is left once it is closed.
app.on('window-all-closed', () => {
  // Quits once the partial export files and the copy of the work (if any) are deleted.
  void Promise.allSettled([exportSink.abortAll(), copies.idle()]).then(() => app.quit())
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
