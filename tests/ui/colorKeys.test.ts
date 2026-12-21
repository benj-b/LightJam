import { describe, expect, it } from 'vitest'
import { clipColorKeys, programColors } from '../../src/renderer/src/ui/colorKeys'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Keyframe, Lane, Project, RGB, Song, Track } from '@core/model/types'

const rgb = (r: number, g: number, b: number): RGB => ({ r, g, b })

function clip(
  id: string,
  effectId: Clip['effectId'],
  start: number,
  params: Clip['params'] = {}
): Clip {
  return { id, effectId, start, length: 4, params }
}

function kf(id: string, beat: number, value: Keyframe['value']): Keyframe {
  return { id, beat, value, curve: 'linear' }
}

function track(id: string, lanes: Lane[]): Track {
  return { id, target: { kind: 'fixture', id: `f-${id}` }, lanes, expanded: false }
}

function song(mainColor: RGB): Song {
  return {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 60,
    grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'metal',
    mainColor,
    mainColorCustom: false,
    programSeed: 7,
    baseBpm: 120
  }
}

function project(tracks: Track[], main: RGB | null): Project {
  const p = createEmptyProject('t')
  p.song = main ? song(main) : null
  p.program = { tracks }
  return p
}

describe('clipColorKeys', () => {
  it('lists the colour settings of a clip, in their order', () => {
    expect(clipColorKeys(clip('a', 'couleur-fixe', 0))).toEqual(['color'])
    expect(clipColorKeys(clip('a', 'fondu-couleur', 0))).toEqual(['from', 'to'])
    expect(clipColorKeys(clip('a', 'chenillard-couleurs', 0))).toEqual([
      'color',
      'color2',
      'color3'
    ])
    expect(clipColorKeys(clip('a', 'niveau', 0))).toEqual([])
  })

  it('leaves out « Troisième couleur » with two colours, like the inspector', () => {
    expect(clipColorKeys(clip('a', 'chenillard-couleurs', 0, { nombre: '2' }))).toEqual([
      'color',
      'color2'
    ])
  })

  it('gives nothing for an unknown effect', () => {
    expect(clipColorKeys(clip('a', 'inconnu' as Clip['effectId'], 0))).toEqual([])
  })
})

describe('programColors', () => {
  it('programColors lists the main colour first, dedups, caps at max', () => {
    const red = rgb(1, 0, 0)
    const green = rgb(0, 1, 0)
    const blue = rgb(0, 0, 1)
    const p = project(
      [
        track('A', [
          // Clips by start (stored out of order), then the lane's colour keyframes.
          {
            param: 'color',
            clips: [
              clip('c2', 'fondu-couleur', 8, { from: rgb(1, 1, 0), to: red }),
              clip('c1', 'couleur-fixe', 0, { color: green })
            ],
            keyframes: [kf('k1', 2, rgb(0, 1, 1))]
          },
          // Not a colour lane: ignored.
          { param: 'intensity', clips: [clip('i1', 'niveau', 0, { level: 0.5 })], keyframes: [] }
        ]),
        track('B', [
          {
            param: 'color',
            // A clip without its colour stored uses the effect default (white).
            clips: [clip('c3', 'couleur-fixe', 0), clip('c4', 'couleur-fixe', 4, { color: green })],
            keyframes: [kf('k2', 0, blue)]
          }
        ])
      ],
      red
    )
    const hex = (cs: RGB[]): string[] =>
      cs.map((c) => [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(','))
    expect(hex(programColors(p))).toEqual([
      '255,0,0', // main colour
      '0,255,0', // c1
      '255,255,0', // c2 from (c2 to = red: already listed)
      '0,255,255', // k1
      '255,255,255', // c3 default (c4 green: already listed)
      '0,0,255' // k2
    ])
    expect(hex(programColors(p, 3))).toEqual(['255,0,0', '0,255,0', '255,255,0'])
  })

  it('has no main colour without a song, and is empty for an empty program', () => {
    expect(programColors(project([], null))).toEqual([])
    const p = project(
      [
        track('A', [
          {
            param: 'color',
            clips: [clip('c', 'couleur-fixe', 0, { color: rgb(0, 0, 1) })],
            keyframes: []
          }
        ])
      ],
      null
    )
    expect(programColors(p)).toEqual([rgb(0, 0, 1)])
  })

  it('caps at 12 by default', () => {
    const clips = Array.from({ length: 20 }, (_, i) =>
      clip(`c${i}`, 'couleur-fixe', i, { color: rgb(i / 20, 0, 0) })
    )
    const p = project([track('A', [{ param: 'color', clips, keyframes: [] }])], null)
    expect(programColors(p)).toHaveLength(12)
  })
})
