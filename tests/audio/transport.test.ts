import { describe, expect, it } from 'vitest'
import { createTransport, type FrameScheduler } from '../../src/renderer/src/audio/transport'
import type { Player } from '../../src/renderer/src/audio/player'
import { createProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore } from '../../src/renderer/src/store/uiStore'
import { constantGrid } from '@core/time/beatGrid'
import type { Song } from '@core/model/types'

/** Fake player whose clock is driven by the test. */
function fakePlayer() {
  const calls: string[] = []
  let sec = 0
  let playing = false
  let ended: (() => void) | null = null
  const loads: Uint8Array[] = []
  const player: Player = {
    load: async (bytes) => { loads.push(bytes) },
    play: (from) => { calls.push(`play ${from}`); sec = from; playing = true },
    pause: () => { calls.push('pause'); playing = false },
    currentSec: () => sec,
    onEnded: (cb) => { ended = cb }
  }
  return {
    player, calls, loads,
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

async function setup() {
  const project = createProjectStore()
  const ui = createUiStore()
  const p = fakePlayer()
  const f = fakeFrames()
  const transport = createTransport(p.player, project, ui, f.frames)
  project.getState().setSong(song, { name: 'a.wav', bytes: new Uint8Array([1, 2, 3]) })
  await Promise.resolve()
  await Promise.resolve()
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
})
