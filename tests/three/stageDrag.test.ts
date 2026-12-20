import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@core/model/types'
import { facingAngle, placeOnStage, rotateBySteps, type DragPlane } from '@core/stage/placement'
import {
  createDragController,
  type DragDeps,
  type DragPreview,
  type DragTarget,
  isRotationKnob,
  rotationKnobName
} from '../../src/renderer/src/three/stageDrag'

const STAGE = { width: 10, depth: 6 }

const member = (start: Vec3 = { x: 0, y: 0, z: -2 }, startRotation = 0): DragTarget => ({
  kind: 'member',
  id: 'M1',
  item: { kind: 'member' },
  start,
  startRotation
})

const hungFixture = (start: Vec3 = { x: 1, y: 6, z: -3 }): DragTarget => ({
  kind: 'fixture',
  id: 'F1',
  item: { kind: 'fixture', mount: 'pont' },
  start,
  startRotation: 0
})

const floorFixture = (start: Vec3 = { x: 0, y: 0, z: 0 }): DragTarget => ({
  kind: 'fixture',
  id: 'F2',
  item: { kind: 'fixture', mount: 'sol' },
  start,
  startRotation: 0
})

/**
 * Fake deps, with a simple perspective: one pixel covers less ground on planes nearer the
 * camera. On a horizontal plane at height h (camera 4 m high), x = px / 100 · (4 − h) / 4 and
 * z = py / 100 · (4 − h) / 4 (1 px = 1 cm on the floor). On a vertical plane z = c (camera at
 * z = 10), x = px / 100 · (10 − c) / 13 (1 px = 1 cm at z = −3); the pointer's y only changes
 * the hit's height.
 */
interface Fake {
  deps: DragDeps
  log: string[]
  selects: [DragTarget, boolean, 'click' | 'drag'][]
  previews: (DragPreview | null)[]
  commits: [DragTarget, Vec3, number][]
  locks: boolean[]
  state: { hitNull: boolean }
}

function fake(): Fake {
  const log: string[] = []
  const selects: [DragTarget, boolean, 'click' | 'drag'][] = []
  const previews: (DragPreview | null)[] = []
  const commits: [DragTarget, Vec3, number][] = []
  const locks: boolean[] = []
  const state = { hitNull: false }
  const deps: DragDeps = {
    hit(cx: number, cy: number, plane: DragPlane): Vec3 | null {
      if (state.hitNull) return null
      if (plane.normal.y === 1) {
        const k = (4 - plane.point.y) / 4
        return { x: (cx / 100) * k, y: plane.point.y, z: (cy / 100) * k }
      }
      const k = (10 - plane.point.z) / 13
      return { x: (cx / 100) * k, y: -cy / 100, z: plane.point.z }
    },
    stage: () => STAGE,
    select(target, additive, how) {
      log.push(`select:${how}`)
      selects.push([target, additive, how])
    },
    preview(p) {
      log.push(p ? 'preview' : 'preview:null')
      previews.push(p)
    },
    commit(target, position, rotationY) {
      log.push('commit')
      commits.push([target, position, rotationY])
    },
    lockCamera(locked) {
      log.push(`lock:${locked}`)
      locks.push(locked)
    }
  }
  return { deps, log, selects, previews, commits, locks, state }
}

/** Where the controller should put `t` after the pointer moved by (dx, dy) px on the floor. */
const placed = (t: DragTarget, dx: number, dy: number): Vec3 =>
  placeOnStage(t.item, t.start, { x: t.start.x + dx / 100, z: t.start.z + dy / 100 }, STAGE)

describe('createDragController', () => {
  it('press + release within 3 px is a click: select once, no commit, camera locked then unlocked', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    expect(c.phase).toBe('pressed')
    c.move(202, 302)
    expect(c.phase).toBe('pressed')
    c.release()
    expect(f.selects).toEqual([[t, false, 'click']])
    expect(f.commits).toHaveLength(0)
    expect(f.previews).toHaveLength(0)
    expect(f.locks).toEqual([true, false])
    expect(c.phase).toBe('idle')
    expect(c.consumeJustDragged()).toBe(false)
  })

  it('Maj+click selects additively', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, true)
    c.release()
    expect(f.selects).toEqual([[t, true, 'click']])
  })

  it('moving 5 px starts a drag: select once, live preview, commit once on release', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    c.move(205, 300)
    expect(c.phase).toBe('dragging')
    expect(f.selects).toEqual([[t, false, 'drag']])
    expect(f.previews.at(-1)).toEqual({
      kind: 'member',
      id: 'M1',
      position: placed(t, 5, 0),
      rotationY: 0
    })
    c.move(300, 350)
    c.move(300, 350)
    expect(f.selects).toHaveLength(1)
    expect(f.previews.at(-1)?.position).toEqual(placed(t, 100, 50))
    expect(f.commits).toHaveLength(0)

    f.log.length = 0
    c.release()
    expect(f.commits).toEqual([[t, placed(t, 100, 50), 0]])
    expect(f.commits[0][1]).toEqual({ x: 1, y: 0, z: -1.5 })
    expect(f.log).toEqual(['commit', 'preview:null', 'lock:false'])
    expect(f.locks).toEqual([true, false])
    expect(c.phase).toBe('idle')
    expect(c.consumeJustDragged()).toBe(true)
    expect(c.consumeJustDragged()).toBe(false)
  })

  it('dragging back to the start position writes nothing', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.move(260, 300)
    c.move(200, 300)
    c.release()
    expect(f.commits).toHaveLength(0)
    expect(f.previews.at(-1)).toBeNull()
    expect(f.locks.at(-1)).toBe(false)
    expect(c.consumeJustDragged()).toBe(true)
  })

  it('cancel (Escape) during a drag writes nothing and puts things back', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.move(300, 300)
    c.cancel()
    expect(f.commits).toHaveLength(0)
    expect(f.previews.at(-1)).toBeNull()
    expect(f.locks).toEqual([true, false])
    expect(c.phase).toBe('idle')
    // Moves and releases after the cancel are ignored.
    c.move(400, 300)
    c.release()
    expect(f.commits).toHaveLength(0)
    expect(f.locks).toEqual([true, false])
  })

  it('cancel before the threshold neither selects nor writes', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.cancel()
    expect(f.selects).toHaveLength(0)
    expect(f.locks).toEqual([true, false])
    expect(c.phase).toBe('idle')
  })

  it('a null hit mid-drag keeps the last valid position, and the commit uses it', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    c.move(300, 300)
    expect(f.previews.at(-1)?.position).toEqual(placed(t, 100, 0))
    f.state.hitNull = true
    c.move(400, 300)
    expect(f.previews.at(-1)?.position).toEqual(placed(t, 100, 0))
    c.release()
    expect(f.commits).toEqual([[t, placed(t, 100, 0), 0]])
  })

  it('a null hit at press anchors the drag on the first valid hit (no jump)', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    f.state.hitNull = true
    c.press(t, 200, 300, false)
    c.move(300, 300)
    f.state.hitNull = false
    c.move(350, 300)
    expect(f.previews.at(-1)?.position).toEqual(t.start)
    c.move(450, 300)
    expect(f.previews.at(-1)?.position).toEqual(placed(t, 100, 0))
  })

  it('member: the wheel turns by 15° per notch while dragging (wheel up = +1 step)', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    c.wheel(-100) // pressed, not dragging: ignored
    c.move(300, 300)
    c.wheel(-100)
    c.wheel(-100)
    c.wheel(0)
    expect(f.previews.at(-1)?.rotationY).toBeCloseTo(rotateBySteps(0, 2), 12)
    c.release()
    expect(f.commits).toHaveLength(1)
    expect(f.commits[0][2]).toBeCloseTo(rotateBySteps(0, 2), 12)
  })

  it('member: small wheel deltas accumulate, one 15° step per 100 px', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.move(300, 300)
    c.wheel(-25)
    c.wheel(-25)
    c.wheel(-25)
    expect(f.previews.at(-1)?.rotationY).toBe(0)
    c.wheel(-25)
    expect(f.previews.at(-1)?.rotationY).toBeCloseTo(rotateBySteps(0, 1), 12)
    c.wheel(-100)
    c.wheel(-100)
    expect(f.previews.at(-1)?.rotationY).toBeCloseTo(rotateBySteps(0, 3), 12)
  })

  it('member: in line mode (deltaMode 1) each line is one step; the accumulator resets per gesture', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.move(300, 300)
    c.wheel(-3, 1)
    expect(f.previews.at(-1)?.rotationY).toBeCloseTo(rotateBySteps(0, 3), 12)
    c.wheel(-60) // leftover not carried to the next gesture
    c.cancel()
    c.press(member(), 200, 300, false)
    c.move(300, 300)
    c.wheel(-60)
    expect(f.previews.at(-1)?.rotationY).toBe(0)
  })

  it('member: wheel down turns the other way; up then down on the spot writes nothing', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member({ x: 0, y: 0, z: -2 }, 0.1)
    c.press(t, 200, 300, false)
    c.move(260, 300)
    c.wheel(100)
    expect(f.previews.at(-1)?.rotationY).toBeCloseTo(rotateBySteps(0.1, -1), 12)
    c.wheel(-100)
    expect(f.previews.at(-1)?.rotationY).toBe(0.1)
    c.move(200, 300)
    c.release()
    expect(f.commits).toHaveLength(0)
  })

  it('member: turning without moving commits the new rotation at the start position', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    c.move(260, 300)
    c.move(200, 300)
    c.wheel(-100)
    c.release()
    expect(f.commits).toHaveLength(1)
    expect(f.commits[0][1]).toEqual(t.start)
    expect(f.commits[0][2]).toBeCloseTo(rotateBySteps(0, 1), 12)
  })

  it('fixture: the wheel changes nothing', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = floorFixture()
    c.press(t, 200, 300, false)
    c.move(300, 300)
    const before = f.previews.length
    c.wheel(-100)
    expect(f.previews).toHaveLength(before)
    expect(f.previews.at(-1)?.rotationY).toBe(0)
    c.release()
    expect(f.commits).toEqual([[t, placed(t, 100, 0), 0]])
  })

  it('hung fixture: moves along its bar in x only; y and z never change', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = hungFixture()
    c.press(t, 200, 300, false)
    c.move(200, 420)
    expect(c.phase).toBe('dragging')
    expect(f.previews.at(-1)?.position).toEqual(t.start)
    c.move(300, 250)
    expect(f.previews.at(-1)?.position).toEqual({ x: 2, y: 6, z: -3 })
    c.release()
    expect(f.commits).toEqual([[t, { x: 2, y: 6, z: -3 }, 0]])
  })

  it('floor item grabbed above its feet: moves with the grabbed point, at its own height', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    // Grabbed at the chest, 2 m up: on that plane 100 px = 0.5 m (on the floor it would be 1 m).
    c.press(t, 200, 300, false, { x: 0.1, y: 2, z: -2.05 })
    c.move(300, 300)
    expect(f.previews.at(-1)?.position).toEqual({ x: 0.5, y: 0, z: -2 })
    c.move(300, 400)
    c.release()
    expect(f.commits).toEqual([[t, { x: 0.5, y: 0, z: -1.5 }, 0]])
  })

  it('hung fixture grabbed off its bar line: moves with the grabbed point; y and z unchanged', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = hungFixture()
    // Grab point 2.6 m in front of the bar: on that vertical plane 100 px = 0.8 m.
    c.press(t, 200, 300, false, { x: 1.05, y: 5.9, z: -0.4 })
    c.move(300, 250)
    c.release()
    expect(f.commits).toEqual([[t, { x: 1.8, y: 6, z: -3 }, 0]])
  })

  it('floor items are clamped to the stage', () => {
    const f = fake()
    const c = createDragController(f.deps)
    const t = member()
    c.press(t, 200, 300, false)
    c.move(5000, 9000)
    expect(f.previews.at(-1)?.position).toEqual({ x: 5, y: 0, z: 0 })
  })

  describe('ring handle (pressRotate)', () => {
    // Member at (0, 0, −2): on the floor plane, the pointer (300, −200) is 3 m to its +x side.
    it('turns the member to face the pointer, by 15° steps, once past the threshold', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member()
      c.pressRotate(t, 0, 0)
      expect(f.locks).toEqual([true])
      c.move(300, -200)
      expect(c.phase).toBe('dragging')
      expect(f.previews.at(-1)?.position).toEqual(t.start)
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(Math.PI / 2, 12)
      // atan2(3, 0.5) ≈ 80.5° → snapped to 75°.
      c.move(300, -150)
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo((75 * Math.PI) / 180, 12)
      // The knob never selects: the member already is the selection.
      expect(f.selects).toHaveLength(0)
    })

    it('a click on the knob (move under 4 px) changes nothing', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member({ x: 0, y: 0, z: -2 }, 0.65)
      c.pressRotate(t, 0, 0)
      c.move(2, 0)
      expect(c.phase).toBe('pressed')
      expect(f.previews.filter((p) => p !== null)).toHaveLength(0)
      c.release()
      expect(f.commits).toHaveLength(0)
      expect(f.selects).toHaveLength(0)
      expect(f.locks).toEqual([true, false])
      expect(c.consumeJustDragged()).toBe(false)
    })

    it('a knob gesture ending on the start angle (75° typed as deg·π/180, 1 ulp off) commits nothing', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const start = (75 * Math.PI) / 180
      const t = member({ x: 0, y: 0, z: -2 }, start)
      c.pressRotate(t, 0, 0)
      c.move(300, -150) // snaps to 75° = 5·15π/180
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(start, 12)
      c.release()
      expect(f.commits).toHaveLength(0)
    })

    it('Maj gives the unsnapped angle', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member()
      c.pressRotate(t, 0, 0)
      c.move(300, -150, true)
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(
        facingAngle(t.start, { x: 3, z: -1.5 }, null),
        12
      )
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(Math.atan2(3, 0.5), 12)
    })

    it('release commits the start position and the new rotation, once', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member()
      c.pressRotate(t, 0, 0)
      c.move(300, -200)
      f.log.length = 0
      c.release()
      expect(f.commits).toHaveLength(1)
      expect(f.commits[0][0]).toBe(t)
      expect(f.commits[0][1]).toEqual(t.start)
      expect(f.commits[0][2]).toBeCloseTo(Math.PI / 2, 12)
      expect(f.log).toEqual(['commit', 'preview:null', 'lock:false'])
      expect(c.phase).toBe('idle')
      expect(c.consumeJustDragged()).toBe(true)
      c.release()
      expect(f.commits).toHaveLength(1)
    })

    it('release without a change writes nothing', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member({ x: 0, y: 0, z: -2 }, Math.PI / 2)
      c.pressRotate(t, 0, 0)
      c.release()
      expect(f.commits).toHaveLength(0)
      c.pressRotate(t, 0, 0)
      c.move(300, -200)
      c.release()
      expect(f.commits).toHaveLength(0)
      expect(f.locks).toEqual([true, false, true, false])
    })

    it('cancel (Escape) writes nothing and puts the rotation back', () => {
      const f = fake()
      const c = createDragController(f.deps)
      c.pressRotate(member(), 0, 0)
      c.move(300, -200)
      c.cancel()
      expect(f.commits).toHaveLength(0)
      expect(f.previews.at(-1)).toBeNull()
      expect(f.locks).toEqual([true, false])
      expect(c.phase).toBe('idle')
      c.move(-300, -200)
      c.release()
      expect(f.commits).toHaveLength(0)
    })

    it('a null hit keeps the last angle; the wheel is ignored', () => {
      const f = fake()
      const c = createDragController(f.deps)
      const t = member()
      c.pressRotate(t, 0, 0)
      c.move(300, -200)
      f.state.hitNull = true
      c.move(-300, -200)
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(Math.PI / 2, 12)
      f.state.hitNull = false
      c.wheel(-100)
      expect(f.previews.at(-1)?.rotationY).toBeCloseTo(Math.PI / 2, 12)
      c.release()
      expect(f.commits[0][2]).toBeCloseTo(Math.PI / 2, 12)
    })

    it('uses the floor plane at the member height', () => {
      const f = fake()
      const planes: DragPlane[] = []
      const hit = f.deps.hit
      f.deps.hit = (cx, cy, plane) => {
        planes.push(plane)
        return hit(cx, cy, plane)
      }
      const c = createDragController(f.deps)
      c.pressRotate(member({ x: 1, y: 0.4, z: -2 }), 0, 0)
      c.move(300, -200)
      expect(planes.at(-1)).toEqual({
        point: { x: 1, y: 0.4, z: -2 },
        normal: { x: 0, y: 1, z: 0 }
      })
    })

    it('is ignored while another gesture is in progress', () => {
      const f = fake()
      const c = createDragController(f.deps)
      c.press(member(), 200, 300, false)
      c.pressRotate(member(), 0, 0)
      expect(c.phase).toBe('pressed')
      expect(f.locks).toEqual([true])
    })
  })

  it('isRotationKnob: true for a knob, false for members and fixtures', () => {
    expect(isRotationKnob(rotationKnobName('M1'))).toBe(true)
    expect(isRotationKnob('member:M1')).toBe(false)
    expect(isRotationKnob('fixture:F1')).toBe(false)
    expect(isRotationKnob('')).toBe(false)
  })

  it('a second press while one is in progress is ignored', () => {
    const f = fake()
    const c = createDragController(f.deps)
    c.press(member(), 200, 300, false)
    c.press(hungFixture(), 0, 0, false)
    expect(f.locks).toEqual([true])
    c.release()
    expect(f.selects.map((s) => s[0].id)).toEqual(['M1'])
  })
})
