import { describe, expect, it } from 'vitest'
import {
  clampToStage,
  dragPlane,
  facingAngle,
  placeOnStage,
  rayPlaneHit,
  rotateBySteps,
  snap5cm,
  wrapAngle
} from '@core/stage/placement'

const stage = { width: 6, depth: 4 }

describe('snap5cm', () => {
  it('arrondit au multiple de 5 cm', () => {
    expect(snap5cm(1.234)).toBeCloseTo(1.25)
    expect(snap5cm(-0.02)).toBeCloseTo(0)
  })
})

describe('placeOnStage', () => {
  it('garde un musicien dans la scène', () => {
    expect(placeOnStage({ kind: 'member' }, { x: 0, y: 0.4, z: -1 }, { x: 5, z: 2 }, stage)).toEqual({ x: 3, y: 0.4, z: 0 })
  })
  it('laisse un projecteur au sol avancer jusqu à 0,5 m', () => {
    const p = placeOnStage({ kind: 'fixture', mount: 'sol' }, { x: 0, y: 0.2, z: -1 }, { x: -9, z: 2 }, stage)
    expect(p).toEqual({ x: -3, y: 0.2, z: 0.5 })
  })
  it.each(['pont', 'perche'] as const)('ne déplace un projecteur suspendu (%s) que en x', (mount) => {
    const p = placeOnStage({ kind: 'fixture', mount }, { x: 0, y: 3.5, z: 0.5 }, { x: 1.23, z: -3 }, stage)
    expect(p.x).toBeCloseTo(1.25)
    expect(p.y).toBe(3.5)
    expect(p.z).toBe(0.5)
  })
})

describe('clampToStage', () => {
  it('avant de scène : 0,5 pour un projecteur, 0 pour un musicien', () => {
    expect(clampToStage('fixture', 0, 9, stage).z).toBe(0.5)
    expect(clampToStage('member', 0, 9, stage).z).toBe(0)
  })
})

describe('dragPlane', () => {
  it('sol : plan horizontal', () => {
    const p = dragPlane({ kind: 'member' }, { x: 1, y: 0.4, z: 2 })
    expect(p.normal).toEqual({ x: 0, y: 1, z: 0 })
    expect(p.point).toEqual({ x: 1, y: 0.4, z: 2 })
  })
  it('suspendu : plan vertical z = at.z', () => {
    const p = dragPlane({ kind: 'fixture', mount: 'pont' }, { x: 1, y: 3, z: 2 })
    expect(p.normal).toEqual({ x: 0, y: 0, z: 1 })
    expect(p.point.z).toBe(2)
  })
})

describe('rayPlaneHit', () => {
  const floor = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } }
  const s = Math.SQRT1_2
  it('touche le sol', () => {
    const h = rayPlaneHit({ x: 0, y: 5, z: 5 }, { x: 0, y: -s, z: -s }, floor)!
    expect(h.x).toBeCloseTo(0)
    expect(h.y).toBeCloseTo(0)
    expect(h.z).toBeCloseTo(0)
  })
  it('null si parallèle', () => {
    expect(rayPlaneHit({ x: 0, y: 5, z: 5 }, { x: 0, y: 0, z: -1 }, floor)).toBeNull()
  })
  it('null si derrière', () => {
    expect(rayPlaneHit({ x: 0, y: 5, z: 5 }, { x: 0, y: 1, z: 0 }, floor)).toBeNull()
  })
  it('null si plus loin que 200 m', () => {
    expect(rayPlaneHit({ x: 0, y: 300, z: 0 }, { x: 0, y: -1, z: 0 }, floor)).toBeNull()
  })
})

describe('facingAngle', () => {
  const o = { x: 0, y: 0, z: 0 }
  it('face au public = 0', () => {
    expect(facingAngle(o, { x: 0, z: 1 }, 15)).toBeCloseTo(0)
  })
  it('vers +x = π/2', () => {
    expect(facingAngle(o, { x: 1, z: 0 }, 15)).toBeCloseTo(Math.PI / 2)
  })
  it('aimante par pas de 15°', () => {
    expect(facingAngle(o, { x: 1, z: 0.05 }, 15)).toBeCloseTo(Math.PI / 2)
  })
  it('libre sans pas', () => {
    expect(facingAngle(o, { x: 1, z: 0.05 }, null)).toBeCloseTo(Math.atan2(1, 0.05))
  })
  it('vers le fond = ±π', () => {
    expect(Math.abs(facingAngle(o, { x: 0, z: -1 }, 15))).toBeCloseTo(Math.PI)
  })
})

describe('rotateBySteps / wrapAngle', () => {
  it('tourne par 15°', () => {
    expect(rotateBySteps(0, 1)).toBeCloseTo(Math.PI / 12)
    expect(rotateBySteps(0.1, -1)).toBeCloseTo(-Math.PI / 12)
  })
  it('reboucle dans [−π, π]', () => {
    expect(rotateBySteps(Math.PI - 0.01, 1)).toBeCloseTo((-11 * Math.PI) / 12)
    expect(Math.abs(wrapAngle(3 * Math.PI))).toBeCloseTo(Math.PI)
  })
})
