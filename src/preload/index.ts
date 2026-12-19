import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api: LightJamApi = {
  openShow: () => ipcRenderer.invoke('show:open'),
  openDroppedShow: async (file) => {
    const path = webUtils.getPathForFile(file)
    return path ? ipcRenderer.invoke('show:open-path', path) : null
  },
  saveShow: (bytes, path, defaultName) => ipcRenderer.invoke('show:save', bytes, path, defaultName),
  pickAudio: () => ipcRenderer.invoke('audio:pick'),
  setDirty: (dirty) => ipcRenderer.send('app:set-dirty', dirty),
  onCloseRequested: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on('app:close-requested', listener)
    return () => {
      ipcRenderer.removeListener('app:close-requested', listener)
    }
  },
  confirmClose: () => ipcRenderer.send('app:confirm-close'),
  askSaveChanges: () => ipcRenderer.invoke('app:ask-save-changes')
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
