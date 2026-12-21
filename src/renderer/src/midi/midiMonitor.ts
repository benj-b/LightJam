import {
  CLOCKS_PER_BEAT,
  createClockMeter,
  type ClockMeter,
  type ClockReading
} from '@core/midi/clockMeter'
import { describeMidi, parseMidi, toHex, type MidiMessage } from '@core/midi/messages'

/** Lines kept (the oldest go first). */
export const LOG_LIMIT = 500
/** A tempo is written again once it moved this much and holds, in BPM. */
const TEMPO_STEP = 0.5
const TEMPO_SETTLED = 0.25

export interface LogLine {
  id: number
  /** Time of day, « 21:04:12.345 ». */
  clock: string
  device: string
  text: string
  /** Raw bytes; empty for LightJam's own remarks. */
  hex: string
}

export interface DeviceState {
  id: string
  name: string
  maker: string
  connected: boolean
  /** The port could not be opened: another program holds it. */
  busy: boolean
  clock: ClockReading
}

export interface MidiSnapshot {
  status: 'arret' | 'demande' | 'ecoute' | 'indisponible'
  devices: DeviceState[]
  /** Oldest first; the same array while nothing new was written. */
  log: readonly LogLine[]
}

export interface MidiMonitor {
  start(): Promise<void>
  /** Stops listening; the lines and measures stay. */
  stop(): void
  clear(): void
  /** `nowMs`: the page's clock (`performance.now()`), like the times of the messages. */
  snapshot(nowMs: number): MidiSnapshot
  /** Everything as text, to paste elsewhere. */
  report(nowMs: number): string
}

interface Deps {
  /** Asks for MIDI access; null when the browser has none. */
  request: (() => Promise<MIDIAccess>) | null
  /** Date of the page clock's zero, in milliseconds. */
  timeOrigin: number
}

interface Device {
  id: string
  name: string
  maker: string
  input: MIDIInput
  connected: boolean
  busy: boolean
  meter: ClockMeter
  ticks: number
  /** Tempo one beat ago, and the last one written. */
  previousBpm: number | null
  writtenBpm: number | null
  /** The loss of the signal is already written. */
  lost: boolean
}

type Control = Extract<MidiMessage, { kind: 'control' }>

const pad = (n: number, size = 2): string => String(n).padStart(size, '0')
/** One decimal, French comma. */
export const formatDecimal = (v: number): string => v.toFixed(1).replace('.', ',')

/** Listens to every MIDI input and keeps what it receives, for the test screen. */
export function createMidiMonitor({ request, timeOrigin }: Deps): MidiMonitor {
  let status: MidiSnapshot['status'] = 'arret'
  let access: MIDIAccess | null = null
  /** Increased by each start and stop: an answer for an older one is dropped. */
  let session = 0
  const devices = new Map<string, Device>()
  let log: LogLine[] = []
  let nextId = 1
  /** Last line when it is a pedal between its two ends: the next value replaces it. */
  let sweep: { line: LogLine; device: string; message: Control; count: number } | null = null

  const timeOfDay = (ms: number): string => {
    // Whole milliseconds: 2500.4 is 2.500.
    const d = new Date(Math.floor(timeOrigin + ms))
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  }

  const write = (ms: number, device: string, text: string, hex = ''): LogLine => {
    const line = { id: nextId++, clock: timeOfDay(ms), device, text, hex }
    log = [...log.slice(-(LOG_LIMIT - 1)), line]
    sweep = null
    return line
  }

  const onClock = (d: Device, ms: number): void => {
    d.meter.tick(ms)
    if (++d.ticks % CLOCKS_PER_BEAT !== 0) return
    const { state, bpm } = d.meter.read(ms)
    if (state !== 'ok' || bpm === null) {
      d.previousBpm = null
      return
    }
    const settled = d.previousBpm !== null && Math.abs(bpm - d.previousBpm) < TEMPO_SETTLED
    d.previousBpm = bpm
    if (!settled || (d.writtenBpm !== null && Math.abs(bpm - d.writtenBpm) < TEMPO_STEP)) return
    d.writtenBpm = bpm
    d.lost = false
    write(ms, d.name, `Tempo reçu : ${formatDecimal(bpm)} BPM`)
  }

  const onControl = (d: Device, m: Control, data: Uint8Array, ms: number): void => {
    // A switch sends 0 and 127: those always get their own line.
    const between = m.value > 0 && m.value < 127
    const s = sweep
    if (
      between &&
      s !== null &&
      s.device === d.id &&
      s.message.controller === m.controller &&
      s.message.channel === m.channel
    ) {
      s.count++
      s.line = {
        ...s.line,
        clock: timeOfDay(ms),
        text: `${describeMidi(m)} (${s.count} valeurs de suite)`,
        hex: toHex(data)
      }
      log = [...log.slice(0, -1), s.line]
      return
    }
    const line = write(ms, d.name, describeMidi(m), toHex(data))
    if (between) sweep = { line, device: d.id, message: m, count: 1 }
  }

  const onMessage = (d: Device, e: MIDIMessageEvent): void => {
    const m = e.data && parseMidi(e.data)
    if (!m || !e.data) return
    if (m.kind === 'clock') onClock(d, e.timeStamp)
    else if (m.kind === 'control') onControl(d, m, e.data, e.timeStamp)
    else write(e.timeStamp, d.name, describeMidi(m), toHex(e.data))
  }

  const listen = (d: Device): void => {
    d.input.onmidimessage = (e) => onMessage(d, e)
    d.busy = false
    const { input } = d
    input.open().catch(() => {
      if (d.input === input && d.connected) d.busy = true
    })
  }

  /** Brings the devices in step with those plugged in. `first`: no remark for them. */
  const refresh = (list: MIDIAccess, first: boolean): void => {
    const now = performance.now()
    const seen = new Set<string>()
    list.inputs.forEach((input) => {
      if (input.state === 'disconnected') return
      seen.add(input.id)
      const known = devices.get(input.id)
      if (known?.connected && known.input === input && !first) return
      const d: Device = known ?? {
        id: input.id,
        name: input.name || 'Appareil sans nom',
        maker: input.manufacturer || '',
        input,
        connected: false,
        busy: false,
        meter: createClockMeter(),
        ticks: 0,
        previousBpm: null,
        writtenBpm: null,
        lost: false
      }
      if (d.input !== input) d.input.onmidimessage = null
      const back = !d.connected
      d.input = input
      d.connected = true
      devices.set(d.id, d)
      if (back && !first) write(now, d.name, 'Appareil branché')
      listen(d)
    })
    for (const d of devices.values()) {
      if (seen.has(d.id) || !d.connected) continue
      d.connected = false
      d.busy = false
      d.input.onmidimessage = null
      write(now, d.name, 'Appareil débranché')
    }
  }

  const read = (nowMs: number): DeviceState[] =>
    [...devices.values()].map((d) => {
      const clock = d.meter.read(nowMs)
      if (clock.state === 'coupe' && !d.lost && d.writtenBpm !== null) {
        d.lost = true
        // The next tempo is written again, even unchanged.
        d.writtenBpm = null
        d.previousBpm = null
        write(nowMs, d.name, 'Signal de tempo coupé')
      }
      const { id, name, maker, connected, busy } = d
      return { id, name, maker, connected, busy, clock }
    })

  return {
    async start() {
      const mine = ++session
      if (!request) {
        status = 'indisponible'
        return
      }
      status = 'demande'
      let granted: MIDIAccess
      try {
        granted = await request()
      } catch {
        if (mine === session) status = 'indisponible'
        return
      }
      if (mine !== session) return
      status = 'ecoute'
      access = granted
      granted.onstatechange = () => refresh(granted, false)
      refresh(granted, true)
    },
    stop() {
      session++
      status = 'arret'
      if (access) access.onstatechange = null
      access = null
      for (const d of devices.values()) {
        d.input.onmidimessage = null
        // We stopped listening: this is not a loss of the signal.
        d.lost = true
        d.previousBpm = d.writtenBpm = null
        // Leaves the port to the other programs.
        d.input.close().catch(() => undefined)
      }
    },
    clear() {
      log = []
      sweep = null
      for (const d of devices.values()) {
        d.meter.reset()
        d.ticks = 0
        d.previousBpm = d.writtenBpm = null
        d.lost = false
        if (!d.connected) devices.delete(d.id)
      }
    },
    snapshot(nowMs) {
      const list = read(nowMs)
      return { status, devices: list, log }
    },
    report(nowMs) {
      const list = read(nowMs)
      const d = new Date(timeOrigin + nowMs)
      const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
      const head = `Relevé MIDI LightJam, ${day} ${timeOfDay(nowMs).slice(0, 8)}`
      const about = list.map((x) => {
        const link = x.busy ? 'pris par un autre logiciel' : x.connected ? 'branché' : 'débranché'
        return `- ${x.name}${x.maker ? ` (${x.maker})` : ''} : ${link}\n  Tempo : ${describeClock(x.clock)}`
      })
      const lines = log.map(
        (l) => `${l.clock}  ${l.device}  ${l.text}${l.hex ? `  [${l.hex}]` : ''}`
      )
      return [
        head,
        '',
        ...(about.length > 0 ? about : ['Aucun appareil MIDI']),
        '',
        ...(lines.length > 0 ? lines : ['Aucun message'])
      ].join('\n')
    }
  }
}

/** The clock in one line, for the report. */
function describeClock(c: ClockReading): string {
  if (c.bpm === null || c.min === null || c.max === null || c.jitterMs === null) {
    return c.state === 'absent' ? 'aucun signal reçu' : 'signal trop court pour mesurer'
  }
  const cut = c.state === 'coupe' ? ', signal coupé' : ''
  return `${formatDecimal(c.bpm)} BPM (de ${formatDecimal(c.min)} à ${formatDecimal(c.max)}), irrégularité ${formatDecimal(c.jitterMs)} ms, signaux manquants ${c.holes}${cut}`
}

let instance: MidiMonitor | null = null

/** The app's monitor: it outlives the tab, so its lines are still there when coming back. */
export function getMidiMonitor(): MidiMonitor {
  instance ??= createMidiMonitor({
    request:
      typeof navigator.requestMIDIAccess === 'function'
        ? () => navigator.requestMIDIAccess({ sysex: false })
        : null,
    timeOrigin: performance.timeOrigin
  })
  return instance
}
