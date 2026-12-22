// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clipboardText, type TimelineClipboard } from '@core/project/timelineClipboard'
import { bindSystemClipboard, whenClipboardReady } from '../../src/renderer/src/store/systemClipboard'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'

const board = (id: string): TimelineClipboard => ({
  projectId: 'p',
  tracks: [{ id: 't', target: { kind: 'group', id: 'g' }, name: 'G', role: null, typeId: null }],
  clips: [{ trackId: 't', param: 'intensity', clip: { id, effectId: 'niveau', start: 0, length: 1, params: { level: 1 } } }],
  keyframes: []
})
const idOf = (ui: UiStore): string | undefined => ui.getState().timelineClipboard?.clips[0].clip.id
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
const focus = (): void => void window.dispatchEvent(new Event('focus'))

/** One system clipboard shared by the windows of a test. */
function system(text: string | null = null) {
  const s = {
    text,
    writeTimelineClipboard: vi.fn(async (t: string) => void (s.text = t)),
    readTimelineClipboard: vi.fn(async () => s.text)
  }
  return s
}
const unbinds: (() => void)[] = []
function open(s: ReturnType<typeof system>): UiStore {
  const ui = createUiStore()
  unbinds.push(bindSystemClipboard(ui, s, window))
  return ui
}
afterEach(() => unbinds.splice(0).forEach((f) => f()))

describe('clipboard shared between LightJam windows', () => {
  it('a new window has what was copied before it opened', async () => {
    const ui = open(system(clipboardText(board('avant'))))
    await flush()
    expect(idOf(ui)).toBe('avant')
  })

  it('two windows copying in turn: the latest copy wins in both', async () => {
    const s = system()
    const a = open(s)
    const b = open(s)
    await flush()
    a.getState().setTimelineClipboard(board('de A'))
    await flush()
    focus()
    await flush()
    expect(idOf(b)).toBe('de A')
    b.getState().setTimelineClipboard(board('de B'))
    await flush()
    focus()
    await flush()
    expect([idOf(a), idOf(b)]).toEqual(['de B', 'de B'])
    // What a window read is not written back.
    expect(s.writeTimelineClipboard).toHaveBeenCalledTimes(2)
  })

  it.each([null, 'bonjour', '{"format":"lightjam-timeline","version":99}'])('something else copied since (%j): the copied blocks stay', async (text) => {
    const s = system()
    const ui = open(s)
    ui.getState().setTimelineClipboard(board('x'))
    await flush()
    s.text = text
    focus()
    await flush()
    expect(idOf(ui)).toBe('x')
  })

  it('a system clipboard that fails changes nothing', async () => {
    const s = system()
    s.writeTimelineClipboard.mockRejectedValue(new Error('pris'))
    s.readTimelineClipboard.mockRejectedValue(new Error('pris'))
    const ui = open(s)
    ui.getState().setTimelineClipboard(board('x'))
    focus()
    await flush()
    expect(idOf(ui)).toBe('x')
    const run = vi.fn()
    whenClipboardReady(run)
    expect(run).toHaveBeenCalledOnce()
  })

  it('a failed write does not bring the older copy back', async () => {
    const s = system()
    const a = open(s)
    const b = open(s)
    await flush()
    a.getState().setTimelineClipboard(board('ancien'))
    await flush()
    focus()
    await flush()
    s.writeTimelineClipboard.mockRejectedValueOnce(new Error('pris'))
    b.getState().setTimelineClipboard(board('neuf'))
    await flush()
    focus()
    await flush()
    expect(idOf(b)).toBe('neuf')
  })

  it('a window closed during a read takes nothing in', async () => {
    const s = system(clipboardText(board('x')))
    const ui = createUiStore()
    bindSystemClipboard(ui, s, window)()
    await flush()
    expect(idOf(ui)).toBeUndefined()
  })

  it('a paste right after the window switch waits for the other window\'s copy', async () => {
    const s = system()
    const ui = open(s)
    ui.getState().setTimelineClipboard(board('vieux'))
    await flush()
    s.text = clipboardText(board('neuf'))
    focus()
    const pasted: (string | undefined)[] = []
    whenClipboardReady(() => pasted.push(idOf(ui)))
    expect(pasted).toEqual([])
    await flush()
    expect(pasted).toEqual(['neuf'])
    whenClipboardReady(() => pasted.push(idOf(ui)))
    expect(pasted).toHaveLength(2)
  })

  it('a copy made while the system clipboard is being read is kept', async () => {
    const s = system(clipboardText(board('vieux')))
    const ui = open(s)
    ui.getState().setTimelineClipboard(board('neuf'))
    await flush()
    expect(idOf(ui)).toBe('neuf')
    focus()
    await flush()
    expect(idOf(ui)).toBe('neuf')
  })
})
