export interface FakeInput {
  id: string
  name: string
  manufacturer: string
  state: 'connected' | 'disconnected'
  onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null
  open(): Promise<unknown>
  close(): Promise<unknown>
  /** A message arriving from the device. */
  send(bytes: number[], timeStamp: number): void
}

export function fakeInput(id: string, name: string, manufacturer = ''): FakeInput {
  const input: FakeInput = {
    id,
    name,
    manufacturer,
    state: 'connected',
    onmidimessage: null,
    open: async () => input,
    close: async () => input,
    send: (bytes, timeStamp) => input.onmidimessage?.({ data: Uint8Array.from(bytes), timeStamp })
  }
  return input
}

/** A MIDIAccess whose devices come and go (Chromium only lists the connected ones). */
export function fakeAccess(list: FakeInput[]): {
  inputs: Map<string, FakeInput>
  onstatechange: (() => void) | null
  plug(input: FakeInput): void
  unplug(id: string): void
} {
  const access = {
    inputs: new Map(list.map((i) => [i.id, i])),
    onstatechange: null as (() => void) | null,
    plug(input: FakeInput) {
      access.inputs.set(input.id, input)
      access.onstatechange?.()
    },
    unplug(id: string) {
      const input = access.inputs.get(id)
      if (input) input.state = 'disconnected'
      access.inputs.delete(id)
      access.onstatechange?.()
    }
  }
  return access
}
