import type { Clipboard, ClipboardItem } from 'electron'

/** LightJam's own format: other programs do not see it, and other copies are never read. */
const MIME = 'web application/x.lightjam-timeline'
/** Far more than a whole song. */
export const MAX_BYTES = 16 * 1024 * 1024

interface TimelineClipboard {
  write(text: unknown): Promise<void>
  /** The text last copied by a LightJam window; null when something else was copied since. */
  read(): Promise<string | null>
}

/** What the timeline copies, in the system clipboard: shared by all the LightJam windows. */
export function createTimelineClipboard(
  clipboard: Pick<Clipboard, 'has' | 'read' | 'write'>,
  Item: typeof ClipboardItem
): TimelineClipboard {
  return {
    async write(text) {
      if (typeof text !== 'string' || text.length === 0 || text.length > MAX_BYTES) return
      await clipboard.write([new Item({ [MIME]: new Blob([text]) })])
    },
    async read() {
      if (!(await clipboard.has(MIME))) return null
      const item = (await clipboard.read()).find((i) => i.types.includes(MIME))
      const data = await item?.getType(MIME)
      return data instanceof Blob && data.size <= MAX_BYTES ? data.text() : null
    }
  }
}
