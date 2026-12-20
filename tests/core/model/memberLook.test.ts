import { describe, expect, it } from 'vitest'
import { hashString, mulberry32 } from '@core/anim/dance'
import {
  BEARDS, BOTTOM_COLORS, FINISH_COLORS, FINISHES, HAIR_COLORS, SKIN_COLORS, TOP_COLORS, hasBass, hasGuitar, leadGuitarist,
  leadSinger, lookFromId, memberInstruments, randomLook, sanitizeLook
} from '@core/model/memberLook'
import type { Instrument, Member } from '@core/model/types'

function m(id: string, instrument: Instrument, extra: Partial<Member> = {}): Member {
  return { id, name: id, instrument, position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false, second: null, look: lookFromId(id), ...extra }
}

describe('palettes', () => {
  it('have the fixed sizes and today\'s first colours', () => {
    expect(TOP_COLORS).toHaveLength(8)
    expect(BOTTOM_COLORS).toHaveLength(6)
    expect(TOP_COLORS.slice(0, 6)).toEqual(['#2b2f3a', '#3a2328', '#1f3340', '#33302a', '#2a3a2c', '#402c3c'])
    expect(BOTTOM_COLORS[0]).toBe('#1b1e26')
    expect(SKIN_COLORS[3]).toBe('#b48b73')
    expect(Object.keys(HAIR_COLORS)).toHaveLength(6)
    expect(Object.keys(FINISH_COLORS)).toHaveLength(6)
  })
})

describe('lookFromId', () => {
  it('is deterministic and keeps today\'s clothes', () => {
    expect(lookFromId('m1')).toEqual(lookFromId('m1'))
    expect(lookFromId('m1').top).toBe(TOP_COLORS[hashString('m1') % 6])
    expect(lookFromId('m1').bottom).toBe('#1b1e26')
  })
})

describe('randomLook', () => {
  it('only returns allowed ids and palette colours', () => {
    const rng = mulberry32(5)
    for (let i = 0; i < 50; i++) {
      const l = randomLook(rng, null)
      expect(sanitizeLook(l, 'x')).toEqual(l)
    }
  })
  it('favours explorer / sg and black for metal', () => {
    const rng = mulberry32(42)
    let shapes = 0
    let black = 0
    for (let i = 0; i < 400; i++) {
      const l = randomLook(rng, 'metal')
      if (l.guitar.shape === 'explorer' || l.guitar.shape === 'sg') shapes++
      if (l.guitar.finish === 'noir') black++
    }
    expect(shapes).toBeGreaterThanOrEqual(200)
    expect(black).toBeGreaterThanOrEqual(200)
  })
  it('without a genre every guitar shape and finish appears', () => {
    const rng = mulberry32(7)
    const shapes = new Set<string>()
    const finishes = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const l = randomLook(rng, null)
      shapes.add(l.guitar.shape)
      finishes.add(l.guitar.finish)
    }
    expect(shapes.size).toBe(4)
    expect(finishes.size).toBe(FINISHES.length)
  })
})

describe('randomLook: beards', () => {
  it('a femme never gets a beard, men still get every beard value', () => {
    const rng = mulberry32(11)
    const menBeards = new Set<string>()
    let femmes = 0
    for (let i = 0; i < 400; i++) {
      const l = randomLook(rng, null)
      if (l.body === 'femme') {
        femmes++
        expect(l.beard).toBe('aucune')
      } else menBeards.add(l.beard)
    }
    expect(femmes).toBeGreaterThan(0)
    expect(menBeards.size).toBe(BEARDS.length)
  })
})

describe('sanitizeLook', () => {
  it('replaces invalid fields by the id look and keeps valid ones', () => {
    const l = sanitizeLook({ hair: 'bouclé', skin: 9, beard: 'longue', guitar: { shape: 'sg', finish: 'x' } }, 'm1')
    const d = lookFromId('m1')
    expect(l.hair).toBe(d.hair)
    expect(l.skin).toBe(d.skin)
    expect(l.beard).toBe('longue')
    expect(l.guitar).toEqual({ shape: 'sg', finish: d.guitar.finish })
    expect(sanitizeLook(null, 'm1')).toEqual(d)
  })
})

describe('instruments and leads', () => {
  it('lists main then second', () => {
    expect(memberInstruments({ instrument: 'guitare', second: { instrument: 'clavier', side: 'gauche' } })).toEqual(['guitare', 'clavier'])
    const a = m('a', 'basse', { second: { instrument: 'guitare', side: 'droite' } })
    expect(hasGuitar(a)).toBe(true)
    expect(hasBass(a)).toBe(true)
    expect(hasGuitar(m('b', 'chant'))).toBe(false)
  })
  it('leadSinger prefers chant, falls back to sings', () => {
    const k = m('k', 'clavier', { sings: true })
    const c = m('c', 'chant')
    expect(leadSinger([k, c])).toBe(c)
    expect(leadSinger([m('x', 'basse'), k])).toBe(k)
    expect(leadSinger([m('x', 'basse')])).toBeUndefined()
  })
  it('leadGuitarist prefers guitare, falls back to a second guitare', () => {
    const b = m('b', 'basse', { second: { instrument: 'guitare', side: 'gauche' } })
    const g = m('g', 'guitare')
    expect(leadGuitarist([b, g])).toBe(g)
    expect(leadGuitarist([m('x', 'chant'), b])).toBe(b)
    expect(leadGuitarist([m('x', 'chant')])).toBeUndefined()
  })
})
