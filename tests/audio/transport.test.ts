import { describe, expect, it } from 'vitest'
import { createTransport, type FrameScheduler } from '../../src/renderer/src/audio/transport'
import type { ClickSource, Player } from '../../src/renderer/src/audio/player'
import { createProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore } from '../../src/renderer/src/store/uiStore'
import { constantGrid } from '@core/time/beatGrid'
import type { Song } from '@core/model/types'

/** Fake player whose clock is driven by the test. */
function fakePlayer(opts: { failLoad?: boolean } = {}) {
  const calls: string[] = []
  let sec = 0
  let playing = false
  let ended: (() => void) | null = null
  const loads: Uint8Array[] = []
  const sound = { volume: -1, clicks: null as ClickSource | null }
  const player: Player = {
    load: async (bytes) => {
      loads.push(bytes)
      if (opts.failLoad) throw new Error('undecodable')
    },
    play: (from) => { calls.push(`play ${from}`); sec = from; playing = true },
    pause: () => { calls.push('pause'); playing = false },
    currentSec: () => sec,
    onEnded: (cb) => { ended = cb },
    setVolume: (v) => { sound.volume = v },
    setClicks: (c) => { sound.clicks = c }
  }
  return {
    player, calls, loads, sound,
    advance(dt: number) { if (playing) sec += dt },
    end() { playing = false; ended?.() }
  }
}

function fakeFrames() {
  let queue: (() => void)[] = []
  const frames: FrameScheduler = {
    request: (cb) => { queue.push(cb); return queue.length },
    cancel: () => { queue = [] }
  }
  return {
    frames,
    flush() { const q = queue; queue = []; q.forEach((cb) => cb()) },
    pending: () => queue.length
  }
}

const song: Song = {
  kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
  durationSec: 30, grid: constantGrid(120, 30), // 0.5 s per beat
  sections: [{ id: 'A', name: 'A', start: 0, end: 60, free: false }],
  energyPerBeat: [], kicks: [], mode: 'majeur'
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

async function setup(opts: { failLoad?: boolean } = {}) {
  const project = createProjectStore()
  const ui = createUiStore()
  const p = fakePlayer(opts)
  const f = fakeFrames()
  const transport = createTransport(p.player, project, ui, f.frames)
  project.getState().setSong(song, { name: 'a.wav', bytes: new Uint8Array([1, 2, 3]) })
  expect(ui.getState().audioStatus).toBe('loading')
  await flush()
  return { project, ui, p, f, transport }
}

describe('transport', () => {
  it('loads the audio when the store audio changes', async () => {
    const { p, project } = await setup()
    expect(p.loads).toHaveLength(1)
    const next = { name: 'b.wav', bytes: new Uint8Array([9]) }
    project.getState().setSong(song, next)
    expect(p.loads).toHaveLength(2)
    expect(p.loads[1]).toBe(next.bytes)
  })

  it('plays from the playhead and advances it each frame', async () => {
    const { ui, p, f, transport } = await setup()
    ui.getState().setPlayhead(4)
    transport.toggle()
    expect(p.calls).toEqual(['play 2'])
    expect(ui.getState().playing).toBe(true)
    p.advance(0.75)
    f.flush()
    expect(ui.getState().playheadBeat).toBeCloseTo(5.5)
    transport.toggle()
    expect(ui.getState().playing).toBe(false)
    expect(p.calls).toEqual(['play 2', 'pause'])
    expect(f.pending()).toBe(0)
  })

  it('jumps back to the loop start when reaching the loop end', async () => {
    const { ui, p, f, transport } = await setup()
    ui.getState().setLoop({ start: 2, end: 6 })
    ui.getState().setPlayhead(5)
    transport.play()
    p.advance(0.4) // beat 5.8
    f.flush()
    expect(ui.getState().playheadBeat).toBeCloseTo(5.8)
    p.advance(0.2) // beat 6.2 -> loop
    f.flush()
    expect(ui.getState().playheadBeat).toBe(2)
    expect(p.calls).toEqual(['play 2.5', 'play 1'])
  })

  it('seeks while playing by restarting the source', async () => {
    const { ui, p, transport } = await setup()
    transport.play()
    transport.seek(10)
    expect(ui.getState().playheadBeat).toBe(10)
    expect(p.calls).toEqual(['play 0', 'play 5'])
  })

  it('stops when the audio ends', async () => {
    const { ui, p, f, transport } = await setup()
    transport.play()
    p.end()
    expect(ui.getState().playing).toBe(false)
    expect(f.pending()).toBe(0)
  })

  it('does not play without loaded audio', () => {
    const project = createProjectStore()
    const ui = createUiStore()
    const p = fakePlayer()
    const transport = createTransport(p.player, project, ui, fakeFrames().frames)
    transport.toggle()
    expect(ui.getState().playing).toBe(false)
    expect(p.calls).toEqual([])
  })

  it('publishes a decode failure and refuses to play', async () => {
    const { ui, p, transport } = await setup({ failLoad: true })
    expect(ui.getState().audioStatus).toBe('error')
    transport.toggle()
    expect(ui.getState().playing).toBe(false)
    expect(p.calls).toEqual([])
  })

  it('goes from loading to ready, and back to none without audio', async () => {
    const { ui, project } = await setup()
    expect(ui.getState().audioStatus).toBe('ready')
    project.getState().setSong(null, null)
    expect(ui.getState().audioStatus).toBe('none')
  })

  it('a new song stops playback and resets the playhead and the loop', async () => {
    const { ui, p, f, project, transport } = await setup()
    ui.getState().setLoop({ start: 4, end: 8 })
    ui.getState().setPlayhead(6)
    transport.play()
    p.advance(0.2)
    f.flush()
    project.getState().setSong(song, { name: 'b.wav', bytes: new Uint8Array([7]) })
    expect(ui.getState().playing).toBe(false)
    expect(ui.getState().playheadBeat).toBe(0)
    expect(ui.getState().loop).toBeNull()
    expect(p.calls[p.calls.length - 1]).toBe('pause')
    expect(f.pending()).toBe(0)
  })

  it('a loop reaching the song end wraps instead of stopping', async () => {
    const { ui, p, f, transport } = await setup()
    ui.getState().setLoop({ start: 56, end: 64 }) // the song ends at beat 60
    ui.getState().setPlayhead(58)
    transport.play()
    p.advance(0.5)
    f.flush()
    p.end()
    expect(ui.getState().playing).toBe(true)
    expect(ui.getState().playheadBeat).toBe(56)
    expect(p.calls).toEqual(['play 29', 'play 28'])
    expect(f.pending()).toBe(1)
  })

  it('frames do not overwrite the playhead during a scrub; the release seeks', async () => {
    const { ui, p, f, transport } = await setup()
    transport.play()
    transport.beginScrub()
    ui.getState().setPlayhead(20)
    p.advance(1)
    f.flush()
    expect(ui.getState().playheadBeat).toBe(20)
    transport.endScrub(24)
    expect(ui.getState().playheadBeat).toBe(24)
    expect(p.calls).toEqual(['play 0', 'play 12'])
    f.flush()
    expect(ui.getState().playheadBeat).toBe(24)
  })

  it('volume and metronome follow the interface; no metronome in the setlist', async () => {
    const { ui, p, transport } = await setup()
    expect(p.sound).toEqual({ volume: 1, clicks: null })
    ui.getState().setVolume(0.4)
    ui.getState().setMetronome(true)
    expect(p.sound.volume).toBe(0.4)
    expect(p.sound.clicks!(0, 1.1).map((c) => c.sec)).toEqual([0, 0.5, 1])
    ui.getState().setSetlist(true)
    expect(p.sound.clicks).toBeNull()
    ui.getState().setSetlist(false)
    expect(p.sound.clicks).not.toBeNull()
    transport.dispose()
    ui.getState().setMetronome(false)
    expect(p.sound.clicks).not.toBeNull()
  })

  it('metronome: restarted when the beats move', async () => {
    const { ui, p, project } = await setup()
    ui.getState().setMetronome(true)
    const before = p.sound.clicks
    project.getState().updateSong({ grid: constantGrid(60, 30) })
    expect(p.sound.clicks).not.toBe(before)
    expect(p.sound.clicks!(0, 1.1).map((c) => c.sec)).toEqual([0, 1])
  })
})
