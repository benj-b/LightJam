import { contextBridge, ipcRenderer, webUtils } from 'electron'

const api: LightJamApi = {
  openShow: () => ipcRenderer.invoke('show:open'),
  openDroppedShow: async (file) => {
    const path = webUtils.getPathForFile(file)
    return path ? ipcRenderer.invoke('show:open-path', path) : null
  },
  recentShows: () => ipcRenderer.invoke('show:recent'),
  openRecentShow: (path) => ipcRenderer.invoke('show:open-recent', path),
  takeAskedShow: () => ipcRenderer.invoke('show:take-asked'),
  onShowAsked: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on('show:asked', listener)
    return () => {
      ipcRenderer.removeListener('show:asked', listener)
    }
  },
  saveShow: (bytes, path, defaultName) => ipcRenderer.invoke('show:save', bytes, path, defaultName),
  pickAudio: () => ipcRenderer.invoke('audio:pick'),
  setDirty: (dirty) => ipcRenderer.send('app:set-dirty', dirty),
  setExporting: (exporting) => ipcRenderer.send('app:set-exporting', exporting),
  onAbortExport: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on('app:abort-export', listener)
    return () => {
      ipcRenderer.removeListener('app:abort-export', listener)
    }
  },
  onEdit: (cb) => {
    ipcRenderer.on('app:edit', (_e, command) => {
      if (!cb(command)) ipcRenderer.send('app:edit-text', command)
    })
  },
  onCloseRequested: (cb) => {
    const listener = (): void => {
      // Tells main the renderer handles the close: otherwise main asks by itself.
      ipcRenderer.send('app:close-ack')
      cb()
    }
    ipcRenderer.on('app:close-requested', listener)
    return () => {
      ipcRenderer.removeListener('app:close-requested', listener)
    }
  },
  confirmClose: () => ipcRenderer.send('app:confirm-close'),
  keepCopy: (copy) => ipcRenderer.invoke('copy:keep', copy),
  dropCopy: () => ipcRenderer.send('copy:drop'),
  findCopy: () => ipcRenderer.invoke('copy:find'),
  takeCopy: (id) => ipcRenderer.invoke('copy:take', id),
  forgetCopy: (id) => ipcRenderer.invoke('copy:forget', id),
  askSaveChanges: (what) => ipcRenderer.invoke('app:ask-save-changes', what),
  pickShows: (multiple) => ipcRenderer.invoke('setlist:pick-shows', multiple),
  readSetlistShow: (path) => ipcRenderer.invoke('setlist:read-show', path),
  openSetlist: () => ipcRenderer.invoke('setlist:open'),
  saveSetlist: (text, path) => ipcRenderer.invoke('setlist:save', text, path),
  exportChooseFile: (defaultName) => ipcRenderer.invoke('export:choose-file', defaultName),
  exportWrite: (id, position, bytes) => ipcRenderer.invoke('export:write', id, position, bytes),
  exportClose: (id) => ipcRenderer.invoke('export:close', id),
  exportAbort: (id) => ipcRenderer.invoke('export:abort', id),
  exportReveal: (id) => ipcRenderer.invoke('export:reveal', id),
  writeTimelineClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  readTimelineClipboard: () => ipcRenderer.invoke('clipboard:read')
}

// Only the application API is exposed (context isolation is on, the preload is sandboxed).
contextBridge.exposeInMainWorld('api', api)
