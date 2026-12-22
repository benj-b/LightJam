import {
  CLOCK_LOST_MS,
  CLOCKS_PER_BEAT,
  createClockMeter,
  type ClockMeter,
  type ClockReading
} from '@core/midi/clockMeter'
import { systemName } from '../ui/platform'
import { describeMidi, parseMidi, toHex, type MidiMessage } from '@core/midi/messages'

/** Lines kept (the oldest go first). */
export const LOG_LIMIT = 500
/** A tempo is written again once it moved this much, in BPM (more when the clock is uneven). */
const TEMPO_STEP = 0.5
const TEMPO_STEP_NOISE = 6
/** Values of a pedal in motion follow each other faster than this. */
const SWEEP_MS = 300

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
  /** The clock to follow: that of the first device sending one. Null when none ever did. */
  clock(nowMs: number): { device: string; reading: ClockReading } | null
  /** Hears every message, with its time. Returns the unsubscribe function. */
  subscribe(listener: (m: MidiMessage, ms: number) => void): () => void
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
  /** Stops listening to the port; null when not listening. */
  close: (() => void) | null
  meter: ClockMeter
  ticks: number
  lastTickMs: number
  /** Last tempo written; null when the next one is to be written whatever it is. */
  writtenBpm: number | null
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
  let sweep: { line: LogLine; device: Device; first: Control; ms: number; count: number } | null =
    null

  const listeners = new Set<(m: MidiMessage, ms: number) => void>()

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

  /** The signal stopped after a tempo was written: says so, once. */
  const writeCut = (d: Device, nowMs: number): void => {
    if (d.writtenBpm === null || nowMs - d.lastTickMs <= CLOCK_LOST_MS) return
    d.writtenBpm = null
    write(d.lastTickMs, d.name, 'Signal de tempo coupé')
  }

  const onClock = (d: Device, ms: number): void => {
    writeCut(d, ms)
    d.lastTickMs = ms
    d.meter.tick(ms)
    if (++d.ticks % CLOCKS_PER_BEAT !== 0) return
    const { steady, noise } = d.meter.read(ms)
    if (steady === null) return
    const step = Math.max(TEMPO_STEP, TEMPO_STEP_NOISE * noise)
    if (d.writtenBpm !== null && Math.abs(steady - d.writtenBpm) < step) return
    d.writtenBpm = steady
    write(ms, d.name, `Tempo reçu : ${formatDecimal(steady)} BPM`)
  }

  const onControl = (d: Device, m: Control, data: Uint8Array, ms: number): void => {
    // A switch sends 0 and 127: those always get their own line.
    const between = m.value > 0 && m.value < 127
    const s = sweep
    if (
      between &&
      s !== null &&
      s.device === d &&
      ms - s.ms < SWEEP_MS &&
      s.first.controller === m.controller &&
      s.first.channel === m.channel
    ) {
      s.count++
      s.ms = ms
      s.line = {
        ...s.line,
        text: `Commande ${m.controller} : de ${s.first.value} à ${m.value}, canal ${m.channel} (${s.count} valeurs)`,
        hex: toHex(data)
      }
      log = [...log.slice(0, -1), s.line]
      return
    }
    const line = write(ms, d.name, describeMidi(m), toHex(data))
    if (between) sweep = { line, device: d, first: m, ms, count: 1 }
  }

  const onMessage = (d: Device, e: MIDIMessageEvent): void => {
    const m = e.data && parseMidi(e.data)
    if (!m || !e.data) return
    if (m.kind === 'clock') onClock(d, e.timeStamp)
    else if (m.kind === 'control') onControl(d, m, e.data, e.timeStamp)
    else write(e.timeStamp, d.name, describeMidi(m), toHex(e.data))
    listeners.forEach((l) => l(m, e.timeStamp))
  }

  const listen = (d: Device, input: MIDIInput): void => {
    // Not `onmidimessage`: setting it, even to null, opens a closed port again.
    const handler = (e: MIDIMessageEvent): void => onMessage(d, e)
    input.addEventListener('midimessage', handler)
    input.open().catch(() => undefined)
    d.close = () => {
      d.close = null
      input.removeEventListener('midimessage', handler)
      // Leaves the port to the other programs.
      input.close().catch(() => undefined)
    }
  }

  /** Brings the devices in step with those plugged in. `first`: no remark for them. */
  const refresh = (list: MIDIAccess, first: boolean): void => {
    const now = performance.now()
    const seen = new Set<string>()
    list.inputs.forEach((input) => {
      if (input.state === 'disconnected') return
      const [name, maker] = [input.name || 'Appareil sans nom', input.manufacturer || '']
      // Windows gives the same id to another device once the first one is gone.
      const id = `${input.id} ${name} ${maker}`
      seen.add(id)
      let d = devices.get(id)
      if (d?.close && d.input === input) return
      if (!d) {
        const meter = createClockMeter()
        d = {
          id,
          name,
          maker,
          input,
          connected: false,
          close: null,
          meter,
          ticks: 0,
          lastTickMs: 0,
          writtenBpm: null
        }
        devices.set(id, d)
      }
      d.close?.()
      d.input = input
      if (!d.connected && !first) write(now, d.name, 'Appareil branché')
      d.connected = true
      listen(d, input)
    })
    for (const d of devices.values()) {
      if (seen.has(d.id) || !d.connected) continue
      d.connected = false
      d.close?.()
      write(now, d.name, 'Appareil débranché')
    }
  }

  const read = (nowMs: number): DeviceState[] =>
    [...devices.values()].map((d) => {
      writeCut(d, nowMs)
      const { id, name, maker, connected } = d
      return { id, name, maker, connected, clock: d.meter.read(nowMs) }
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
        d.close?.()
        // We stopped listening: this is not a loss of the signal.
        d.writtenBpm = null
      }
    },
    clear() {
      log = []
      sweep = null
      for (const d of devices.values()) {
        d.meter.reset()
        d.ticks = 0
        d.writtenBpm = null
        if (!d.connected) devices.delete(d.id)
      }
    },
    snapshot(nowMs) {
      const list = read(nowMs)
      return { status, devices: list, log }
    },
    clock(nowMs) {
      let found: { device: string; reading: ClockReading } | null = null
      for (const d of devices.values()) {
        const reading = d.meter.read(nowMs)
        if (reading.state === 'absent') continue
        const alive = d.connected && reading.state !== 'coupe'
        if (alive || found === null) found = { device: d.name, reading }
        if (alive) break
      }
      return found
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    report(nowMs) {
      const list = read(nowMs)
      const d = new Date(timeOrigin + nowMs)
      const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
      const head = `Relevé MIDI LightJam, ${day} ${timeOfDay(nowMs).slice(0, 8)}`
      const about = list.map((x) => {
        const link = x.connected ? 'branché' : 'débranché'
        return `- ${x.name}${x.maker ? ` (${x.maker})` : ''} : ${link}\n  Tempo : ${describeClock(x.clock)}`
      })
      const lines = log.map(
        (l) => `${l.clock}  ${l.device}  ${l.text}${l.hex ? `  [${l.hex}]` : ''}`
      )
      return [
        head,
        '',
        ...(status === 'indisponible' ? [`${systemName()} n'a pas donné accès au MIDI`] : []),
        ...(about.length > 0 || status === 'indisponible'
          ? about
          : ['Aucun appareil MIDI détecté']),
        '',
        ...(lines.length > 0 ? lines : ['Aucun message'])
      ].join('\n')
    }
  }
}

/** The clock in one line, for the report. */
function describeClock(c: ClockReading): string {
  if (c.bpm === null || c.min === null || c.max === null || c.jitterMs === null) {
    if (c.state === 'absent') return 'aucun signal reçu'
    return c.bpm === null
      ? 'signal trop court pour mesurer'
      : `${formatDecimal(c.bpm)} BPM, jamais stable, coupures ${c.cuts}`
  }
  const cut = c.state === 'coupe' ? ', signal coupé' : ''
  return `${formatDecimal(c.bpm)} BPM (de ${formatDecimal(c.min)} à ${formatDecimal(c.max)}), irrégularité ${formatDecimal(c.jitterMs)} ms, signaux perdus ${c.lost}, coupures ${c.cuts}${cut}`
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
