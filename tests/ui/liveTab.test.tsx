// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LiveTab as Tab } from '../../src/renderer/src/ui/tabs/LiveTab'
import { createLiveRunner } from '../../src/renderer/src/live/liveRunner'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createMidiMonitor, type MidiMonitor } from '../../src/renderer/src/midi/midiMonitor'
import { fakeAccess, fakeInput, type FakeInput } from '../helpers/fakeMidi'

const monitorOf = (...inputs: FakeInput[]): MidiMonitor =>
  createMidiMonitor({
    request: async () => fakeAccess(inputs) as unknown as MIDIAccess,
    timeOrigin: 0
  })

/** The Live tab on its MIDI test. */
function LiveTab({ monitor }: { monitor: MidiMonitor }): React.JSX.Element {
  const [runner] = useState(() =>
    createLiveRunner({
      monitor, project: projectStore, ui: uiStore, now: () => performance.now(),
      frames: { request: () => 0, cancel: () => undefined }
    })
  )
  return <Tab runner={runner} monitor={monitor} />
}

/** Lets the access answer, then the screen refresh. */
const settle = async (): Promise<void> => {
  fireEvent.click(screen.getByRole('tab', { name: 'Test MIDI' }))
  await act(async () => void (await vi.advanceTimersByTimeAsync(250)))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Live tab: MIDI test', () => {
  it('shows the device, its tempo and its messages, newest first', async () => {
    const qc = fakeInput('a', 'Quad Cortex MIDI', 'Neural DSP')
    render(<LiveTab monitor={monitorOf(qc)} />)
    await settle()
    expect(screen.getByText('Quad Cortex MIDI')).toBeTruthy()
    expect(screen.getByText('Aucun tempo reçu')).toBeTruthy()
    const now = performance.now()
    act(() => {
      for (let i = 0; i < 24 * 8; i++) qc.send([0xf8], now - 4000 + (i * 500) / 24)
      qc.send([0xc0, 3], now)
    })
    await settle()
    expect(screen.getByLabelText('Tempo reçu').textContent).toBe('120,0 BPM')
    // Changes all the time: not to be read aloud each time.
    expect(screen.getByLabelText('Tempo reçu').getAttribute('aria-live')).toBe('off')
    const rows = screen.getAllByRole('row').map((r) => r.textContent)
    expect(rows[1]).toContain('Changement de preset 3, canal 1')
    expect(rows[2]).toContain('Tempo reçu : 120,0 BPM')
    await act(async () => void (await vi.advanceTimersByTimeAsync(800)))
    expect(screen.getByText('Signal coupé')).toBeTruthy()
    expect(screen.getByLabelText('Tempo reçu').textContent).toBe('120,0 BPM')
  })

  it('copies the report, says so, and clears', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const qc = fakeInput('a', 'QC')
    render(<LiveTab monitor={monitorOf(qc)} />)
    await settle()
    act(() => qc.send([0xc0, 3], 10))
    await settle()
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copier le relevé' })))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Changement de preset 3'))
    expect(screen.getByRole('status').textContent).toBe('Relevé copié')
    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }))
    await settle()
    expect(screen.queryByText(/Changement de preset 3/)).toBeNull()
    writeText.mockRejectedValueOnce(new Error('no'))
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copier le relevé' })))
    expect(screen.getByRole('status').textContent).toBe('Copie impossible')
  })

  it('says what to do without a device, and without MIDI', async () => {
    render(<LiveTab monitor={monitorOf()} />)
    await settle()
    expect(screen.getByText(/Aucun appareil MIDI détecté.*relance LightJam/)).toBeTruthy()
    cleanup()
    render(<LiveTab monitor={createMidiMonitor({ request: null, timeOrigin: 0 })} />)
    await settle()
    expect(screen.getByRole('alert').textContent).toMatch(/Windows ne donne pas accès au MIDI/)
  })

  it('stops listening when the tab closes', async () => {
    const qc = fakeInput('a', 'QC')
    const view = render(<LiveTab monitor={monitorOf(qc)} />)
    await settle()
    expect(qc.listeners.size).toBe(1)
    view.unmount()
    expect(qc.listeners.size).toBe(0)
  })
})
