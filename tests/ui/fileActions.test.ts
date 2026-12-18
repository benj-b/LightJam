import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openProject, saveProject } from '../../src/renderer/src/ui/fileActions'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import type { Song } from '../../src/renderer/src/core/model/types'

const api = {
  openShow: vi.fn(),
  saveShow: vi.fn(),
  askSaveChanges: vi.fn()
}

beforeEach(() => {
  vi.stubGlobal('window', { api })
  Object.values(api).forEach((f) => f.mockReset())
  projectStore.getState().loadFrom(projectStore.getState().project, null, null)
})
afterEach(() => vi.unstubAllGlobals())

describe('saveProject', () => {
  it('reports and returns false when the write fails', async () => {
    projectStore.getState().setSong({ title: 'T' } as unknown as Song, { name: 'a.wav', bytes: new Uint8Array(1) })
    api.saveShow.mockRejectedValue(new Error('EACCES'))
    const report = vi.fn()
    expect(await saveProject(report)).toBe(false)
    expect(report).toHaveBeenCalledWith("Échec de l'enregistrement")
    expect(projectStore.getState().dirty).toBe(true)
  })
})

describe('openProject', () => {
  it('leaves the state untouched when the unsaved prompt is cancelled', async () => {
    projectStore.getState().setStage({ width: 7 })
    const before = projectStore.getState().project
    api.askSaveChanges.mockResolvedValue('annuler')
    expect(await openProject()).toEqual({ status: 'cancelled' })
    expect(api.openShow).not.toHaveBeenCalled()
    expect(projectStore.getState().project).toBe(before)
  })

  it('is cancelled when the open dialog is cancelled', async () => {
    const before = projectStore.getState().project
    api.openShow.mockResolvedValue(null)
    expect(await openProject()).toEqual({ status: 'cancelled' })
    expect(projectStore.getState().project).toBe(before)
  })

  it('reports an error for a read failure or invalid file, project untouched', async () => {
    const before = projectStore.getState().project
    api.openShow.mockRejectedValue(new Error('EIO'))
    expect(await openProject()).toEqual({ status: 'error', message: 'Fichier .show invalide' })
    api.openShow.mockResolvedValue({ path: 'x.show', bytes: new Uint8Array([1, 2]) })
    expect((await openProject()).status).toBe('error')
    expect(projectStore.getState().project).toBe(before)
  })
})
