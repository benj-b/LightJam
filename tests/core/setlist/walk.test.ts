import { describe, expect, it } from 'vitest'
import type { Member, Project } from '@core/model/types'
import { firstBeat, lastBeat, matchMembers, moves, planWalks, walkAt, type Walk } from '@core/setlist/walk'
import { constantGrid } from '@core/time/beatGrid'
import { showProject } from '../../helpers/shows'

let count = 0
const member = (name: string, over: Partial<Member> = {}): Member =>
  ({
    id: `id${count++}`, name, instrument: 'guitare', sings: false, second: null, rotationY: 0,
    position: { x: 0, y: 0, z: -3 }, look: {}, ...over
  }) as Member
const band = (...members: Member[]): Project => ({ ...showProject({}), members })
const at = (x: number, z = -3): { position: Member['position'] } => ({ position: { x, y: 0, z } })
const moved = (m: Member, over: Partial<Member>): Member => ({ ...m, ...over })
const plan = (a: Project, b: Project, from = 1, until = 10, beat = 1e3): ReturnType<typeof planWalks> =>
  planWalks({ project: a, beat }, b, from, until)
const pose = (w: Walk, now: number): ReturnType<typeof walkAt> => ({ ...walkAt(w, now) })
const only = (p: ReturnType<typeof planWalks>): Walk => {
  expect(p.walks.size).toBe(1)
  return [...p.walks.values()][0]
}

describe('who is who from a song to the next', () => {
  it('by identifier, else by name and instrument, each once', () => {
    const lea = member('Léa')
    const tom = member('Tom', { instrument: 'basse' })
    const twin = member('Léa')
    const next = [moved(lea, { name: 'Léa B.' }), member(' tom ', { instrument: 'basse' }), member('Léa'), member('Léa'), member('Tom')]
    const m = matchMembers([twin, tom, lea], next)
    expect(next.map((n) => m.get(n.id)?.id)).toEqual([lea.id, tom.id, twin.id, undefined, undefined])
  })
})

describe('walking from a place to the next', () => {
  it('nobody walks when nobody moves; a new musician is simply there', () => {
    const lea = member('Léa')
    expect(plan(band(lea), band(lea, member('Tom', at(3))))).toEqual({ walks: new Map(), jumps: false })
  })

  it('leaves the old place when the light is back and arrives turned as set', () => {
    const lea = member('Léa', { ...at(-2), rotationY: 0.2 })
    const w = only(plan(band(lea), band(moved(lea, { ...at(2), rotationY: -0.3 }))))
    expect(pose(w, 0)).toMatchObject({ x: -2, z: -3, yaw: 0.2, moving: 0 })
    expect(pose(w, 1)).toMatchObject({ x: -2, z: -3 })
    // 4 m at 1.3 m/s.
    expect(w.until - w.from).toBeCloseTo(4 / 1.3)
    const middle = pose(w, (w.from + w.until) / 2)
    expect(middle.x).toBeCloseTo(0)
    expect(middle.yaw).toBeCloseTo(Math.PI / 2)
    expect(middle.moving).toBe(1)
    const end = pose(w, w.until)
    expect([end.x, end.z, end.yaw, end.moving, end.leg]).toEqual([
      expect.closeTo(2), expect.closeTo(-3), expect.closeTo(-0.3), 0, expect.closeTo(0)
    ])
  })

  it('never jumps nor turns on the spot between two frames', () => {
    const lea = member('Léa', at(-3))
    const w = only(plan(band(lea), band(moved(lea, { ...at(3, -1), rotationY: 3 }), member('Batt', { instrument: 'batterie', ...at(0, -2.2) }))))
    let before = pose(w, w.from)
    for (let t = w.from; t <= w.until; t += 1 / 60) {
      const p = pose(w, t)
      expect(Math.hypot(p.x - before.x, p.z - before.z)).toBeLessThan(0.06)
      const turn = Math.abs(Math.atan2(Math.sin(p.yaw - before.yaw), Math.cos(p.yaw - before.yaw)))
      expect(turn, `${t}`).toBeLessThan(0.35)
      before = p
    }
  })

  it('goes round the others, the drums widely', () => {
    const lea = member('Léa', at(-3))
    const drums = member('Max', { instrument: 'batterie', ...at(0) })
    const w = only(plan(band(lea, drums), band(moved(lea, at(3)), drums)))
    let nearest = Infinity
    for (let t = w.from; t <= w.until; t += 0.02) {
      const p = pose(w, t)
      nearest = Math.min(nearest, Math.hypot(p.x, p.z + 2.65))
    }
    expect(nearest).toBeGreaterThan(1)
  })

  it('comes to a keyboard by its side, not through it', () => {
    const lea = member('Léa', { ...at(0, -0.8), instrument: 'chant' })
    const w = only(plan(band(lea), band(moved(lea, { ...at(0, -3), instrument: 'clavier' }))))
    for (let t = w.from; t <= w.until; t += 0.02) {
      const p = pose(w, t)
      expect(Math.abs(p.x) < 0.5 && Math.abs(p.z + 2.55) < 0.15, `${p.x} ${p.z}`).toBe(false)
    }
  })

  it('hurries when the time is short, and is already there when it is too short', () => {
    const lea = member('Léa', at(-2))
    const next = band(moved(lea, at(2)))
    const hurried = only(plan(band(lea), next, 1, 3))
    expect(hurried.until).toBeCloseTo(3)
    expect(plan(band(lea), next, 1, 2)).toEqual({ walks: new Map(), jumps: true })
    expect(plan(band(lea), next, 1, 0.5)).toEqual({ walks: new Map(), jumps: true })
  })

  it('leaves from the second instrument played last', () => {
    const tom = member('Tom', { second: { instrument: 'clavier', side: 'gauche', sections: ['S1'] } })
    const back = band(moved(tom, { second: { ...tom.second!, sections: [] } }))
    const p = plan(band(tom), back, 1, 10, 20)
    const w = only(p)
    expect(p.jumps).toBe(false)
    expect(pose(w, 0).x).toBeGreaterThan(0.4)
    expect(pose(w, w.until).x).toBeCloseTo(0)
    // A second guitar goes from its stand to the shoulder: not in the light.
    const g = member('Tom', { second: { instrument: 'basse', side: 'gauche', sections: ['S1'] } })
    expect(plan(band(g), band(moved(g, { second: { ...g.second!, sections: [] } })), 1, 10, 20).jumps).toBe(true)
  })
})

describe('the place a song starts from', () => {
  it('is that of its first instant, which its grid may count as a later beat', () => {
    const tom = member('Tom', { second: { instrument: 'basse', side: 'gauche', sections: ['S2'] } })
    const next = band(tom)
    // One second before the sound: 0 s is beat 2, where the second part has already begun.
    next.song!.grid = constantGrid(120, 16, -1)
    next.song!.sections = [
      { ...next.song!.sections[0], end: 1 }, { ...next.song!.sections[0], id: 'S2', start: 1 }
    ]
    expect(firstBeat(next.song!)).toBeCloseTo(2)
    const alone = band(moved(tom, { second: null }))
    expect(plan(alone, next).jumps).toBe(true)
  })
})

describe('the way around', () => {
  it('passes behind a player who is right in the middle, both ways', () => {
    const guitar = member('Gus', at(0))
    for (const x of [-3, 3]) {
      const lea = member('Léa', at(x))
      const w = only(plan(band(lea, guitar), band(moved(lea, at(-x)), guitar)))
      expect(pose(w, (w.from + w.until) / 2).z).toBeLessThan(-3.4)
    }
  })

  it('stays on the stage when the instrument is at its edge', () => {
    for (const instrument of ['clavier', 'batterie'] as const) {
      const lea = member('Léa', at(4.8, -0.5))
      const next = band(moved(lea, { ...at(4.5), instrument }))
      next.stage = { ...next.stage, width: 10 }
      const w = only(plan({ ...band(lea), stage: next.stage }, next))
      for (const p of w.path) expect(Math.abs(p.x)).toBeLessThanOrEqual(5)
      expect(w.path.length).toBeGreaterThan(2)
    }
  })
})

describe('what the list says of the moves', () => {
  const next = (sec: number, kind: 'noir' | 'tamisee' = 'tamisee'): ReturnType<typeof moves> => {
    const lea = member('Léa', at(-2))
    const tom = member('Tom', at(3))
    return moves(band(lea, tom), band(moved(lea, at(2)), tom), { kind, sec })
  }
  it('who moves, and whether they can be seen walking', () => {
    expect(next(6)).toEqual({ names: ['Léa'], seen: true })
    expect(next(1.5)).toEqual({ names: ['Léa'], seen: false })
    expect(next(6, 'noir')).toEqual({ names: ['Léa'], seen: false })
  })
})

describe('the last beat of a song', () => {
  it('still belongs to its last part', () => {
    const song = showProject({ durationSec: 16 }).song!
    expect(lastBeat(song)).toBeCloseTo(32, 2)
    expect(lastBeat(song)).toBeLessThan(32)
    song.sections[0].end = 20
    expect(lastBeat(song)).toBeCloseTo(20, 2)
    song.sections = []
    expect(lastBeat(song)).toBeCloseTo(32, 2)
  })
})
