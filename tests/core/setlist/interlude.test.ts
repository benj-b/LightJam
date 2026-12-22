import { describe, expect, it } from 'vitest'
import { interludeLight, type Interlude } from '@core/setlist/interlude'
import { sceneChanges } from '@core/setlist/sceneChange'
import { showProject } from '../../helpers/shows'

const lit: Interlude = { kind: 'tamisee', color: null, darkFrom: null, changed: null, start: null, walks: new Map() }
const at = (i: Interlude | null, now: number): { dark: number; wait: number; idle: number } => ({ ...interludeLight(i, now) })
const near = (n: number): unknown => expect.closeTo(n, 5)

describe('the light between two songs, from the time', () => {
  it('is nothing without an interlude, before it, and once the next song has the stage', () => {
    const none = { dark: 0, wait: 0, idle: 0 }
    expect(at(null, 3)).toEqual(none)
    expect(at(lit, 0)).toEqual(none)
    expect(at({ ...lit, darkFrom: 0, changed: 0.8, start: 4 }, 4.25)).toEqual(none)
    expect(at({ ...lit, kind: 'noir', darkFrom: 0, changed: 0.8, start: 4 }, 9)).toEqual(none)
  })

  it('« noir » goes dark in 0.8 s, stays dark across the change, and lifts with the first beat', () => {
    const i: Interlude = { ...lit, kind: 'noir', darkFrom: 0 }
    expect(at(i, 0.4)).toEqual({ dark: near(0.5), wait: 0, idle: near(0.5) })
    expect(at({ ...i, changed: 0.8 }, 3)).toEqual({ dark: 1, wait: 0, idle: 1 })
    expect(at({ ...i, changed: 0.8, start: 4 }, 4.125).dark).toBeCloseTo(0.5)
  })

  it('a waiting light comes in 0.8 s and holds as long as the next song takes', () => {
    expect(at(lit, 0.4)).toEqual({ dark: 0, wait: near(0.5), idle: near(0.5) })
    expect(at({ ...lit, changed: 0.8 }, 500)).toEqual({ dark: 0, wait: 1, idle: 1 })
    expect(at({ ...lit, changed: 0.8, start: 4 }, 4.125)).toEqual({ dark: 0, wait: near(0.5), idle: near(0.5) })
  })

  it('a change of scene passes through a short black, also when it is long to load', () => {
    const i: Interlude = { ...lit, darkFrom: 0.4 }
    expect(at(i, 0.6).dark).toBeCloseTo(0.5)
    expect(at(i, 7).dark).toBe(1)
    expect(at({ ...i, changed: 7 }, 7).dark).toBe(1)
    expect(at({ ...i, changed: 7 }, 7.2)).toEqual({ dark: near(0.5), wait: 1, idle: 1 })
    expect(at({ ...i, changed: 7 }, 7.4).dark).toBeCloseTo(0)
    // The song starts while the light comes back: it never goes darker.
    expect(at({ ...i, changed: 7, start: 7.2 }, 7.3).dark).toBeLessThan(0.25)
  })
})

describe('whether the scene changes from a song to the next', () => {
  const member = {
    id: 'm1', name: 'Léa', instrument: 'guitare', sings: false, position: { x: 0, y: 0, z: 0 }, rotationY: 0,
    second: null, look: { hair: 'court' }
  }
  const scene = (change: (p: ReturnType<typeof showProject>) => void = () => {}): ReturnType<typeof showProject> => {
    const p = showProject({})
    p.members = [structuredClone(member) as never]
    p.fixtures = [{
      id: 'f1', name: 'PAR 1', typeId: 'par-led', mount: 'sol', position: { x: 1, y: 0, z: 0 }, aim: { pan: 0, tilt: 0 },
      dmx: { universe: 1, address: 1 }
    } as never]
    change(p)
    return p
  }

  it('is not changed by what does not show: song, names, addresses, lighting', () => {
    const other = scene((p) => {
      p.song!.title = 'Autre'
      p.name = 'x'
      p.members[0].name = 'Zoé'
      Object.assign(p.fixtures[0], { name: 'n', dmx: { universe: 2, address: 9 } })
      p.ui.quality = 'basse'
    })
    expect(sceneChanges(scene(), other)).toBe(false)
  })

  it('ignores in which parts a second instrument is played', () => {
    const second = (sections: string[]) => (p: ReturnType<typeof showProject>): void => {
      p.members[0].second = { instrument: 'clavier', side: 'gauche', sections } as never
    }
    expect(sceneChanges(scene(second(['A'])), scene(second(['B', 'C'])))).toBe(false)
    expect(sceneChanges(scene(), scene(second([])))).toBe(true)
  })

  it('sees the stage, the fixtures, the places and the looks', () => {
    const changes: ((p: ReturnType<typeof showProject>) => void)[] = [
      (p) => (p.stage.width += 1),
      (p) => (p.stage.haze = 0.9),
      (p) => (p.stage.crowdEnabled = !p.stage.crowdEnabled),
      (p) => (p.fixtures = []),
      // Built anew by the 3D scene.
      (p) => (p.fixtures[0].id = 'y'),
      (p) => (p.members[0].id = 'z'),
      (p) => (p.fixtures[0].position.x = 2),
      (p) => (p.fixtures[0].aim.tilt = 5),
      (p) => (p.members[0].position.z = 1),
      (p) => (p.members[0].look = { hair: 'long' } as never),
      (p) => (p.members[0].instrument = 'basse')
    ]
    for (const c of changes) expect(sceneChanges(scene(), scene(c)), String(c)).toBe(true)
  })
})
