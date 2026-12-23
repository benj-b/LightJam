import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '@core/model/types'
import { createEmptyProject } from '@core/model/defaults'
import { parseShow } from '@core/project/fileFormat'
import { createProjectStore, type ProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'
import {
  bindWorkingCopy,
  COPY_AFTER_MS,
  COPY_EVERY_MS
} from '../../src/renderer/src/store/workingCopy'

let project: ProjectStore
let ui: UiStore
const api = { keepCopy: vi.fn(), dropCopy: vi.fn() }
let off: () => void

const wav = new Uint8Array([1, 2, 3])
const haze = (v: number): void => project.getState().setStage({ haze: v })
const wait = (ms = COPY_AFTER_MS): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const lastCopy = (): Parameters<LightJamApi['keepCopy']>[0] => api.keepCopy.mock.lastCall![0]

beforeEach(() => {
  vi.useFakeTimers()
  api.keepCopy.mockReset().mockResolvedValue(undefined)
  api.dropCopy.mockReset()
  project = createProjectStore(createEmptyProject('Ma scène'))
  ui = createUiStore()
  off = bindWorkingCopy(project, ui, api)
})
afterEach(() => {
  off()
  vi.useRealTimers()
})

describe('bindWorkingCopy', () => {
  it('copies the work a moment after the last edit, once', async () => {
    await wait(60_000)
    expect(api.keepCopy).not.toHaveBeenCalled()
    haze(0.1)
    await wait(COPY_AFTER_MS - 100)
    haze(0.2)
    await wait(COPY_AFTER_MS - 100)
    expect(api.keepCopy).not.toHaveBeenCalled()
    await wait(100)
    await wait(60_000)
    expect(api.keepCopy).toHaveBeenCalledTimes(1)
    expect(lastCopy()).toMatchObject({ sound: null, name: 'Ma scène', path: null })
    expect(parseShow(lastCopy().show).project.stage.haze).toBe(0.2)
  })

  it('does not wait for ever while the edits keep coming', async () => {
    for (let t = 0; t < COPY_EVERY_MS; t += 1000) {
      haze(t / 100_000)
      await wait(1000)
    }
    expect(api.keepCopy).toHaveBeenCalledTimes(1)
  })

  it('sends the sound once, apart from the project', async () => {
    project.getState().setSong({ title: 'Hysteria', sections: [] } as unknown as Song, {
      name: 'a.wav',
      bytes: wav
    })
    await wait()
    expect(lastCopy()).toMatchObject({ sound: wav, name: 'Hysteria' })
    haze(0.3)
    await wait()
    expect(lastCopy().sound).toBe('same')
  })

  it('drops the copy once saved, then starts again in full', async () => {
    project.getState().setSong({ title: 'T' } as unknown as Song, { name: 'a.wav', bytes: wav })
    await wait()
    project.getState().markSaved('C:/a.show')
    expect(api.dropCopy).toHaveBeenCalledTimes(1)
    haze(0.4)
    await wait()
    expect(lastCopy()).toMatchObject({ sound: wav, path: 'C:/a.show' })
  })

  it('saved while a copy is being written: the sound goes again with the next one', async () => {
    let written = (): void => {}
    api.keepCopy.mockImplementationOnce(() => new Promise<void>((done) => (written = done)))
    project.getState().setSong({ title: 'T' } as unknown as Song, { name: 'a.wav', bytes: wav })
    await wait()
    project.getState().markSaved('C:/a.show')
    written()
    haze(0.4)
    await wait()
    expect(lastCopy().sound).toBe(wav)
  })

  it('an edit made while a copy is being written gets its own', async () => {
    let written = (): void => {}
    api.keepCopy.mockImplementationOnce(() => new Promise<void>((done) => (written = done)))
    haze(0.1)
    await wait()
    haze(0.2)
    await wait()
    expect(api.keepCopy).toHaveBeenCalledTimes(1)
    written()
    await wait(COPY_EVERY_MS)
    expect(api.keepCopy).toHaveBeenCalledTimes(2)
    expect(parseShow(lastCopy().show).project.stage.haze).toBe(0.2)
  })

  it('a copy that fails is tried again, in full, at the next edit', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    api.keepCopy.mockRejectedValueOnce(new Error('ENOSPC'))
    project.getState().setSong({ title: 'T' } as unknown as Song, { name: 'a.wav', bytes: wav })
    await wait()
    haze(0.1)
    await wait()
    expect(lastCopy().sound).toBe(wav)
    said.mockRestore()
  })

  it('the songs of a setlist are not the work: neither copied, nor a reason to drop it', async () => {
    haze(0.1)
    await wait()
    ui.getState().setSetlist(true)
    const mine = project.getState().project
    project.setState({ project: createEmptyProject('Autre morceau'), dirty: false })
    await wait(60_000)
    project.setState({ project: mine, dirty: true })
    ui.getState().setSetlist(false)
    await wait(60_000)
    expect(api.keepCopy).toHaveBeenCalledTimes(1)
    expect(api.dropCopy).not.toHaveBeenCalled()
  })

  it('an edit still waiting when the setlist starts is copied after it', async () => {
    haze(0.1)
    ui.getState().setSetlist(true)
    await wait(60_000)
    expect(api.keepCopy).not.toHaveBeenCalled()
    ui.getState().setSetlist(false)
    await wait()
    expect(api.keepCopy).toHaveBeenCalledTimes(1)
  })
})
