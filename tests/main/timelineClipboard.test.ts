import { describe, expect, it, vi } from 'vitest'
import { createTimelineClipboard, MAX_BYTES } from '../../src/main/timelineClipboard'

const MIME = 'web application/x.lightjam-timeline'

/** A fake system clipboard holding one item. */
function fake(initial: Record<string, Blob> = {}) {
  class Item {
    constructor(readonly data: Record<string, Blob>) {}
    get types(): string[] {
      return Object.keys(this.data)
    }
    getType = async (type: string): Promise<Blob> => this.data[type]
  }
  let items = [new Item(initial)]
  return {
    Item,
    has: vi.fn(async (type: string) => items.some((i) => i.types.includes(type))),
    read: vi.fn(async () => items),
    write: vi.fn(async (next: Item[]) => void (items = next))
  }
}
const make = (f: ReturnType<typeof fake>) => createTimelineClipboard(f as never, f.Item as never)

describe('timeline clipboard of the main process', () => {
  it('gives back what was written, in the LightJam format only', async () => {
    const f = fake()
    const c = make(f)
    await c.write('{"é":1}')
    expect((await f.read())[0].types).toEqual([MIME])
    expect(await c.read()).toBe('{"é":1}')
  })

  it('something else copied: null, and it is not even read', async () => {
    const f = fake({ 'text/plain': new Blob(['mot de passe']) })
    expect(await make(f).read()).toBeNull()
    expect(f.read).not.toHaveBeenCalled()
  })

  it.each([undefined, null, 3, '', {}, 'x'.repeat(MAX_BYTES + 1)])('refuses to write what is not a reasonable text', async (text) => {
    const f = fake()
    await make(f).write(text)
    expect(f.write).not.toHaveBeenCalled()
  })

  it('does not read a huge one', async () => {
    const f = fake({ [MIME]: new Blob(['x'.repeat(MAX_BYTES + 1)]) })
    expect(await make(f).read()).toBeNull()
  })
})
