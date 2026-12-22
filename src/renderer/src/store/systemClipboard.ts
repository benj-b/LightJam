import { clipboardText, parseClipboard } from '@core/project/timelineClipboard'
import type { UiStore } from './uiStore'

type Api = Pick<LightJamApi, 'writeTimelineClipboard' | 'readTimelineClipboard'>

/** The read in progress, if any. */
let reading: Promise<void> | null = null

/**
 * Runs `paste` once the clipboard is up to date: at once, or after the read started when the
 * window got the focus (Ctrl+V right after switching windows).
 */
export function whenClipboardReady(paste: () => void): void {
  if (reading) void reading.then(paste)
  else paste()
}

/**
 * Shares the timeline clipboard with the other LightJam windows: each copy made here goes to
 * the system clipboard, read back when this window opens and each time it gets the focus.
 * Something else copied meanwhile, or a failure, leaves what was copied here. Returns the
 * unbind function.
 */
export function bindSystemClipboard(ui: UiStore, api: Api, win: Window): () => void {
  /** The text last read from the system clipboard or written to it: reading it again changes nothing. */
  let shared: string | null = null
  /** True while a copy made elsewhere enters the store: it is not written back. */
  let receiving = false
  /** Copies made here, to tell whether one happened during a read. */
  let copies = 0
  let writing: Promise<void> = Promise.resolve()
  let closed = false

  const receive = async (): Promise<void> => {
    await writing
    const before = copies
    const text = await api.readTimelineClipboard()
    if (text === null || text === shared || copies !== before || closed) return
    const clipboard = parseClipboard(text)
    if (!clipboard) return
    shared = text
    receiving = true
    ui.getState().setTimelineClipboard(clipboard)
    receiving = false
  }
  const read = (): void => {
    const run: Promise<void> = receive()
      .catch(() => {})
      .then(() => {
        if (reading === run) reading = null
      })
    reading = run
  }

  const off = ui.subscribe((s, prev) => {
    if (receiving || s.timelineClipboard === prev.timelineClipboard || !s.timelineClipboard) return
    copies++
    const text = clipboardText(s.timelineClipboard)
    // Only once written: after a failure, the older text there stays known, and ignored.
    writing = api.writeTimelineClipboard(text).then(
      () => void (shared = text),
      () => {}
    )
  })
  win.addEventListener('focus', read)
  read()
  return () => {
    closed = true
    off()
    win.removeEventListener('focus', read)
  }
}
