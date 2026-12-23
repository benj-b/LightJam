import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openProject, saveProject } from '../../src/renderer/src/ui/fileActions'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import type { Song } from '../../src/renderer/src/core/model/types'
import { createEmptyProject } from '@core/model/defaults'
import { serializeShow } from '@core/project/fileFormat'
import { zipSync, strToU8 } from 'fflate'
import { lookFromId } from '@core/model/memberLook'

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
  it('saves a project without a song; reopening it gives the same rig (final review I2)', async () => {
    const p = createEmptyProject('Ma scène')
    p.members = [{ id: 'm1', name: 'Léa', instrument: 'chant', position: { x: 0, y: 0, z: -1 }, rotationY: 0, sings: false, second: null, look: lookFromId('x') }]
    projectStore.getState().loadFrom(p, null, null)
    projectStore.getState().applyKit('debutant')
    const rig = projectStore.getState().project
    let written: Uint8Array | null = null
    api.saveShow.mockImplementation(async (bytes: Uint8Array) => {
      written = bytes
      return 'C:/shows/scene.show'
    })
    expect(await saveProject()).toBe(true)
    expect(api.saveShow).toHaveBeenCalledWith(expect.any(Uint8Array), null, 'Ma scène')
    expect(projectStore.getState().dirty).toBe(false)
    expect(projectStore.getState().filePath).toBe('C:/shows/scene.show')

    projectStore.getState().loadFrom(createEmptyProject('Autre'), null, null)
    api.openShow.mockResolvedValue({ path: 'C:/shows/scene.show', bytes: written })
    expect(await openProject()).toEqual({ status: 'loaded' })
    const reopened = projectStore.getState().project
    expect(reopened.song).toBeNull()
    expect(reopened.members).toEqual(rig.members)
    expect(reopened.fixtures).toEqual(rig.fixtures)
    expect(reopened.groups).toEqual(rig.groups)
    expect(reopened.stage).toEqual(rig.stage)
  })

  it('reports and returns false when the write fails', async () => {
    projectStore.getState().setSong({ title: 'T' } as unknown as Song, { name: 'a.wav', bytes: new Uint8Array(1) })
    api.saveShow.mockRejectedValue(new Error('EACCES'))
    const report = vi.fn()
    expect(await saveProject(report)).toBe(false)
    expect(report).toHaveBeenCalledWith("Échec de l'enregistrement")
    expect(projectStore.getState().dirty).toBe(true)
  })
})

describe('saveProject: edits during the save (final review I6)', () => {
  it('an edit made between serialising and the end of the write leaves the project dirty', async () => {
    let finish: (path: string) => void = () => {}
    api.saveShow.mockImplementation(() => new Promise<string>((r) => (finish = r)))
    const saving = saveProject()
    projectStore.getState().setStage({ haze: 0.33 })
    finish('C:/shows/a.show')
    expect(await saving).toBe(true)
    expect(projectStore.getState().filePath).toBe('C:/shows/a.show')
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

  // Changed by final review M2: the message says what went wrong.
  it('reports a read failure apart from an invalid file, project untouched', async () => {
    const before = projectStore.getState().project
    api.openShow.mockRejectedValue(new Error('EIO'))
    expect(await openProject()).toEqual({ status: 'error', message: 'Impossible de lire le fichier' })
    api.openShow.mockResolvedValue({ path: 'x.show', bytes: new Uint8Array([1, 2]) })
    expect(await openProject()).toEqual({
      status: 'error',
      message: "Ce fichier est endommagé ou n'est pas un projet LightJam."
    })
    expect(projectStore.getState().project).toBe(before)
  })

  it('shows the real message for a newer file or a missing audio (final review M2)', async () => {
    const future = { ...createEmptyProject('x'), schemaVersion: 5 }
    api.openShow.mockResolvedValue({
      path: 'x.show',
      bytes: zipSync({ 'project.json': strToU8(JSON.stringify(future)) })
    })
    const r1 = await openProject()
    expect(r1.status === 'error' && r1.message).toMatch(/version plus récente.*Mettez l'application à jour/)
    const withSong = createEmptyProject('x')
    withSong.song = { title: 'T' } as unknown as Song
    api.openShow.mockResolvedValue({ path: 'x.show', bytes: serializeShow(withSong, null) })
    const r2 = await openProject()
    expect(r2.status === 'error' && r2.message).toBe('Le fichier audio du projet est introuvable dans le fichier.')
  })
})
