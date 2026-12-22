import { describe, expect, it, vi } from 'vitest'
import { createMidiMonitor, LOG_LIMIT, type MidiMonitor } from '../../src/renderer/src/midi/midiMonitor'
import { fakeAccess, fakeInput, type FakeInput } from '../helpers/fakeMidi'

/** Time origin: 2026-12-21 21:00:00 local time. */
const ORIGIN = new Date(2026, 11, 21, 21, 0, 0).getTime()

async function started(...inputs: FakeInput[]): Promise<{
  monitor: MidiMonitor
  access: ReturnType<typeof fakeAccess>
  request: ReturnType<typeof vi.fn>
}> {
  const access = fakeAccess(inputs)
  const request = vi.fn(async () => access as unknown as MIDIAccess)
  const monitor = createMidiMonitor({ request, timeOrigin: ORIGIN })
  await monitor.start()
  return { monitor, access, request }
}
const texts = (m: MidiMonitor, now = 0): string[] => m.snapshot(now).log.map((l) => l.text)
function clock(input: FakeInput, bpm: number, beats: number, from = 0): number {
  const step = 60000 / bpm / 24
  for (let i = 0; i < beats * 24; i++) input.send([0xf8], from + i * step)
  return from + beats * 24 * step
}

describe('MIDI monitor', () => {
  it('listens to every input and lists messages in order, without system exclusive access', async () => {
    const qc = fakeInput('a', 'Quad Cortex MIDI', 'Neural DSP')
    const { monitor, request } = await started(qc)
    expect(request).toHaveBeenCalledTimes(1)
    qc.send([0xc0, 3], 1000)
    qc.send([0xb0, 43, 127], 2500.4)
    const s = monitor.snapshot(3000)
    expect(s.status).toBe('ecoute')
    expect(s.devices).toMatchObject([
      { name: 'Quad Cortex MIDI', maker: 'Neural DSP', connected: true }
    ])
    expect(s.log.map((l) => [l.clock, l.device, l.text, l.hex])).toEqual([
      ['21:00:01.000', 'Quad Cortex MIDI', 'Changement de preset 3, canal 1', 'C0 03'],
      ['21:00:02.500', 'Quad Cortex MIDI', 'Commande 43 = 127, canal 1', 'B0 2B 7F']
    ])
  })

  it('a swept pedal takes one line; a switch keeps each press', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    for (const [i, v] of [127, 0, 127, 0].entries()) qc.send([0xb0, 43, v], i)
    for (let v = 0; v <= 127; v++) qc.send([0xb0, 7, v], 10 + v)
    qc.send([0xb0, 8, 5], 200)
    qc.send([0xb1, 8, 6], 201)
    expect(texts(monitor)).toEqual([
      'Commande 43 = 127, canal 1',
      'Commande 43 = 0, canal 1',
      'Commande 43 = 127, canal 1',
      'Commande 43 = 0, canal 1',
      'Commande 7 = 0, canal 1',
      'Commande 7 : de 1 à 126, canal 1 (126 valeurs)',
      'Commande 7 = 127, canal 1',
      'Commande 8 = 5, canal 1',
      'Commande 8 = 6, canal 2'
    ])
  })

  it('presses far apart on one controller stay apart, whatever their values', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    for (const [t, v] of [[1000, 1], [15000, 2], [60000, 2]]) qc.send([0xb0, 43, v], t)
    expect(monitor.snapshot(0).log.map((l) => `${l.clock} ${l.text}`)).toEqual([
      '21:00:01.000 Commande 43 = 1, canal 1',
      '21:00:15.000 Commande 43 = 2, canal 1',
      '21:01:00.000 Commande 43 = 2, canal 1'
    ])
  })

  it('writes a line for each settled tempo, not for each clock message', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    let t = clock(qc, 120, 16)
    t = clock(qc, 123, 16, t)
    expect(texts(monitor)).toEqual(['Tempo reçu : 120,0 BPM', 'Tempo reçu : 123,0 BPM'])
    expect(monitor.snapshot(t).devices[0].clock).toMatchObject({ state: 'ok' })
    // Lost, then back: both are written, once.
    monitor.snapshot(t + 1000)
    monitor.snapshot(t + 1100)
    clock(qc, 123, 8, t + 4000)
    expect(texts(monitor).slice(2)).toEqual(['Signal de tempo coupé', 'Tempo reçu : 123,0 BPM'])
  })

  it('uneven timing does not flood the list', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    const step = 60000 / 120 / 24
    for (let i = 0; i < 24 * 240; i++) {
      qc.send([0xf8], i * step + 7 * ((Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * 2 - 1))
    }
    expect(texts(monitor).length).toBeLessThanOrEqual(2)
  })

  it('never mixes the clocks of two devices', async () => {
    const [a, b] = [fakeInput('a', 'QC'), fakeInput('b', 'Clavier')]
    const { monitor } = await started(a, b)
    clock(a, 120, 8)
    clock(b, 90, 8)
    const [ra, rb] = monitor.snapshot(4000).devices
    expect(ra.clock.bpm).toBeCloseTo(120, 3)
    expect(rb.clock.bpm).toBeCloseTo(90, 3)
  })

  it('follows a device unplugged and plugged back, listening once', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor, access } = await started(qc)
    access.unplug('a')
    expect(monitor.snapshot(0).devices[0].connected).toBe(false)
    const again = fakeInput('a', 'QC')
    access.plug(again)
    access.plug(fakeInput('b', 'Clavier'))
    expect(monitor.snapshot(0).devices.map((d) => [d.name, d.connected])).toEqual([
      ['QC', true],
      ['Clavier', true]
    ])
    again.send([0xc0, 1], 5)
    expect(texts(monitor)).toEqual([
      'Appareil débranché',
      'Appareil branché',
      'Appareil branché',
      'Changement de preset 1, canal 1'
    ])
  })

  it('stop and start: one listener, the list is kept', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    qc.send([0xc0, 1], 5)
    monitor.stop()
    qc.send([0xc0, 2], 6)
    await monitor.start()
    qc.send([0xc0, 3], 7)
    expect(texts(monitor)).toEqual([
      'Changement de preset 1, canal 1',
      'Changement de preset 3, canal 1'
    ])
  })

  it('coming back after a pause does not pass for a lost signal', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    const t = clock(qc, 120, 8)
    monitor.stop()
    await monitor.start()
    monitor.snapshot(t + 5000)
    clock(qc, 120, 8, t + 5000)
    expect(texts(monitor)).toEqual(['Tempo reçu : 120,0 BPM', 'Tempo reçu : 120,0 BPM'])
  })

  it('stopped while access is being asked: listens to nothing; two starts ask once each, listen once', async () => {
    const qc = fakeInput('a', 'QC')
    const access = fakeAccess([qc])
    const monitor = createMidiMonitor({
      request: async () => access as unknown as MIDIAccess,
      timeOrigin: ORIGIN
    })
    const first = monitor.start()
    expect(monitor.snapshot(0).status).toBe('demande')
    monitor.stop()
    await first
    qc.send([0xc0, 1], 5)
    expect(texts(monitor)).toEqual([])
    const second = monitor.start()
    monitor.stop()
    await Promise.all([second, monitor.start()])
    qc.send([0xc0, 1], 5)
    expect(texts(monitor)).toHaveLength(1)
  })

  it('a cut is written even when nobody looks, at the time of the last signal', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    const t = clock(qc, 120, 8)
    clock(qc, 120, 8, t + 550)
    expect(monitor.snapshot(t + 4600).log.map((l) => `${l.clock} ${l.text}`)[1]).toBe(
      '21:00:03.979 Signal de tempo coupé'
    )
    expect(texts(monitor)).toHaveLength(3)
  })

  it('another device that got the number of the first one is not mixed with it', async () => {
    const keys = fakeInput('input-0', 'Clavier')
    const inputs = [keys]
    const monitor = createMidiMonitor({
      request: async () => fakeAccess(inputs) as unknown as MIDIAccess,
      timeOrigin: ORIGIN
    })
    await monitor.start()
    clock(keys, 90, 8)
    monitor.stop()
    inputs[0] = fakeInput('input-0', 'QC')
    await monitor.start()
    clock(inputs[0], 120, 8, 9000)
    expect(
      monitor.snapshot(13000).devices.map((d) => [d.name, d.connected, Math.round(d.clock.min!)])
    ).toEqual([
      ['Clavier', false, 90],
      ['QC', true, 120]
    ])
  })

  it('each visit closes its ports for good', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    for (let i = 0; i < 3; i++) {
      monitor.stop()
      expect([qc.opened, qc.listeners.size]).toEqual([false, 0])
      await monitor.start()
      expect([qc.opened, qc.listeners.size]).toEqual([true, 1])
    }
  })

  it('says when MIDI is missing or refused, on screen and in the report', async () => {
    const refused = (): Promise<MIDIAccess> => Promise.reject(new Error('no'))
    for (const request of [null, refused]) {
      const m = createMidiMonitor({ request, timeOrigin: ORIGIN })
      await m.start()
      expect(m.snapshot(0).status).toBe('indisponible')
      expect(m.report(0)).toMatch(/^(Windows|macOS) n'a pas donné accès au MIDI$/m)
    }
  })

  it('keeps the last lines only, and the same list object while nothing new comes', async () => {
    const qc = fakeInput('a', 'QC')
    const { monitor } = await started(qc)
    for (let i = 0; i < LOG_LIMIT + 20; i++) qc.send([0xc0, i % 128], i)
    const { log } = monitor.snapshot(0)
    expect(log).toHaveLength(LOG_LIMIT)
    expect(log[0].text).toBe('Changement de preset 20, canal 1')
    expect(new Set(log.map((l) => l.id)).size).toBe(LOG_LIMIT)
    expect(monitor.snapshot(10).log).toBe(log)
  })

  it('clear forgets the lines and the tempo; the report says it all in text', async () => {
    const qc = fakeInput('a', 'QC', 'Neural DSP')
    const { monitor } = await started(qc)
    const t = clock(qc, 120, 8)
    qc.send([0xc0, 3], t)
    const report = monitor.report(t)
    expect(report).toContain('Relevé MIDI LightJam, 21/12/2026 21:00:04')
    expect(report).toContain('QC (Neural DSP) : branché')
    expect(report).toMatch(/120,0 BPM \(de 120,0 à 120,0\), irrégularité 0,0 ms, signaux perdus 0, coupures 0/)
    expect(report).toContain('21:00:04.000  QC  Changement de preset 3, canal 1  [C0 03]')
    monitor.clear()
    expect(monitor.snapshot(t)).toMatchObject({ log: [], devices: [{ clock: { state: 'absent' } }] })
    expect((await started()).monitor.report(0)).toContain('Aucun appareil MIDI détecté')
  })
})
