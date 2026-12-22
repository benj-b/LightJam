import { afterEach, describe, expect, it } from 'vitest'
import type { Project } from '@core/model/types'
import { showProject } from '../helpers/shows'
import { setInterlude } from '../../src/renderer/src/setlist/stageInterlude'
import { createStageShots, stageShots } from '../../src/renderer/src/three/pyro/stageShots'

/** Confettis fired at each beat given (they fall for several seconds). */
function show(title: string, ...beats: number[]): Project {
  const p = showProject({ title })
  p.fixtures = [{
    id: 'F', typeId: 'confettis', name: 'F', role: 'pyro', position: { x: 0, y: 0.2, z: 0 }, aim: { pan: 0, tilt: 90 },
    mount: 'sol', dmx: { universe: 1, address: 1, modeId: '1ch' }
  } as never]
  p.program.tracks = [{
    id: 'T', target: { kind: 'fixture', id: 'F' }, expanded: true,
    lanes: [{ param: 'tir', clips: beats.map((start, i) => ({ id: `c${i}`, effectId: 'tir', start, length: 1, params: {} })), keyframes: [] }]
  } as never]
  return p
}
const a = show('A', 30)
const b = show('B', 0)
let now = 0
const put = (over: object): void =>
  setInterlude({ kind: 'tamisee', color: null, darkFrom: null, changed: null, start: null, walks: new Map(), left: { project: a, beat: 31.9 }, ...over } as never, () => now)
const seen = (project: Project, beat: number): [number, number] => {
  const s = stageShots(project, beat, 'F', createStageShots())
  return [s.old, s.shots.length - s.old]
}
afterEach(() => setInterlude(null))

describe('the special effects on stage', () => {
  it('are those of the song, outside a setlist', () => {
    expect(seen(a, 31)).toEqual([0, 1])
    expect(seen(a, 29)).toEqual([0, 0])
  })

  it('of the song that ends finish their course in the light, also on the next song', () => {
    now = 0.5
    put({})
    expect(seen(a, 31.9)).toEqual([1, 0])
    now = 2
    put({ changed: 0.8 })
    // The next song's own wait for it to start.
    expect(seen(b, 0)).toEqual([1, 0])
    now = 4
    put({ changed: 0.8, start: 3.9 })
    expect(seen(b, 0.2)).toEqual([1, 1])
    now = 60
    expect(seen(b, 0.2)).toEqual([0, 1])
  })

  it('go with the scene that a black took away', () => {
    now = 2
    put({ changed: 0.8, left: null })
    expect(seen(b, 0)).toEqual([0, 0])
  })
})
