import { CALM_MOODS } from '../analysis/mood'
import { EFFECTS } from '../effects/registry'
import type { FixtureRole, GenreId, Id, Section, SectionKind, Song } from '../model/types'
import { amp, color, level, per, pick, type ClipSpec, type ColorKey, type KindCell } from './styles'

/**
 * What sets a genre apart, on top of the rules per kind of section (`KIND_RULES`): a few « looks »
 * per role. A look replaces the lanes it names and leaves the others to the usual rules.
 */
type Look = ClipSpec[]
type Looks = Partial<Record<FixtureRole, Look[]>>

const wave = (bars: number, depth: number): ClipSpec => ({
  effectId: 'vague',
  params: (c) => ({ barsPerCycle: per(bars, c.style), depth })
})
/** Slow whatever the genre: its period is not scaled by the genre speed. */
const breath = (bars: number, depth: number): ClipSpec => ({
  effectId: 'respiration',
  params: () => ({ barsPerCycle: bars, depth })
})
const sparkle = (density: number, beatsPerStep: number): ClipSpec => ({
  effectId: 'scintillement',
  params: () => ({ density, beatsPerStep })
})
const evenOdd = (beatsPerStep: number): ClipSpec => ({
  effectId: 'pair-impair',
  params: () => ({ beatsPerStep })
})
const colorSwap = (a: ColorKey, b: ColorKey, beatsPerStep: number): ClipSpec => ({
  effectId: 'alternance-couleurs',
  params: (c) => ({ color: pick(c.palette, a), color2: pick(c.palette, b), beatsPerStep })
})
const colorChase = (beatsPerStep: number): ClipSpec => ({
  effectId: 'chenillard-couleurs',
  params: (c) => ({
    color: pick(c.palette, 'base'),
    color2: pick(c.palette, 'near0'),
    color3: pick(c.palette, 'accent'),
    nombre: '3',
    beatsPerStep
  })
})
const rainbow = (bars: number): ClipSpec => ({
  effectId: 'arc-en-ciel',
  params: () => ({ barsPerCycle: bars, spread: 0.25 })
})
const eight = (bars: number, degrees: number): ClipSpec => ({
  effectId: 'huit',
  params: (c) => ({
    barsPerTurn: per(bars, c.style),
    amplitude: amp(degrees, c.style),
    spread: 0.25
  })
})
const ballyhoo = (bars: number, degrees: number): ClipSpec => ({
  effectId: 'ballyhoo',
  params: (c) => ({ barsPerTurn: per(bars, c.style), amplitude: amp(degrees, c.style) })
})
const fan = (degrees: number): ClipSpec => ({
  effectId: 'eventail',
  params: (c) => ({ amplitude: amp(degrees, c.style) })
})
const tiltWave = (bars: number, degrees: number): ClipSpec => ({
  effectId: 'vague-tilt',
  params: (c) => ({ barsPerSweep: per(bars, c.style), amplitude: amp(degrees, c.style) })
})

/** Two or more looks per role in the loud parts, so that « Variante » has something to change. */
interface Signature {
  /** Verses and bridges; introductions take the movements only. */
  calm: Looks
  /** Choruses after the first one. */
  chorus: Looks
  /** Added to `chorus` in the last one. */
  finale: Looks
  breakdown: Looks
}

const ACOUSTIC: Signature = {
  calm: {
    'contre-jour': [[breath(4, 0.5)]],
    decor: [[breath(4, 0.6)]],
    'mobile-wash': [[eight(4, 20)]],
    'mobile-spot': [[eight(4, 16)]]
  },
  chorus: { decor: [[wave(2, 0.5)], [wave(4, 0.6), color('near0')]] },
  finale: {
    'contre-jour': [[wave(2, 0.4)], [wave(4, 0.5)]],
    'mobile-wash': [[fan(30)], [fan(18)]],
    'mobile-spot': [[fan(24)], [fan(14)]]
  },
  breakdown: {}
}

const SIGNATURES: Record<GenreId, Signature> = {
  metal: {
    calm: { 'mobile-wash': [[fan(15)]], 'mobile-spot': [[fan(20)]], 'mobile-beam': [[fan(25)]] },
    chorus: {
      'contre-jour': [[evenOdd(1)], [evenOdd(2), color('peak')]],
      'mobile-beam': [[ballyhoo(2, 37)], [ballyhoo(4, 37)]]
    },
    finale: {
      decor: [
        [evenOdd(1), color('base')],
        [evenOdd(1), color('peak')]
      ],
      'mobile-spot': [[ballyhoo(2, 30)], [ballyhoo(4, 34)]]
    },
    breakdown: {
      'contre-jour': [[colorSwap('base', 'peak', 1)], [colorSwap('base', 'peak', 2)]],
      decor: [
        [evenOdd(1), color('peak')],
        [evenOdd(1), color('base')]
      ]
    }
  },
  rock: {
    calm: {
      'contre-jour': [[wave(8, 0.6)]],
      decor: [[wave(8, 0.7)]],
      'mobile-spot': [[fan(20)]],
      'mobile-beam': [[fan(25)]]
    },
    chorus: {
      'contre-jour': [[wave(2, 0.7)], [wave(4, 0.8)]],
      'mobile-beam': [[ballyhoo(4, 35)], [ballyhoo(8, 37)]]
    },
    finale: {
      decor: [
        [wave(2, 0.8), color('base')],
        [wave(4, 0.8), color('near0')]
      ],
      'mobile-spot': [[ballyhoo(4, 28)], [ballyhoo(8, 32)]]
    },
    breakdown: {
      'contre-jour': [[evenOdd(1)], [evenOdd(2), color('peak')]],
      decor: [
        [evenOdd(1), color('peak')],
        [evenOdd(1), color('base')]
      ]
    }
  },
  pop: {
    calm: {
      'contre-jour': [[wave(4, 0.6)]],
      decor: [[wave(4, 0.7)]],
      'mobile-wash': [[eight(4, 18)]],
      'mobile-spot': [[eight(4, 15)]]
    },
    chorus: {
      decor: [
        [level(1), colorChase(2)],
        [level(1), colorChase(1)]
      ],
      'mobile-wash': [[tiltWave(2, 20)], [tiltWave(1, 16)]]
    },
    finale: {
      'contre-jour': [[colorChase(2)], [colorChase(4)]],
      'mobile-spot': [[tiltWave(2, 18)], [tiltWave(1, 14)]],
      'mobile-beam': [[tiltWave(1, 22)], [tiltWave(2, 26)]]
    },
    breakdown: {
      'contre-jour': [[colorSwap('base', 'accent', 2)], [colorSwap('base', 'accent', 1)]]
    }
  },
  electro: {
    calm: {
      'contre-jour': [[breath(2, 0.6)]],
      decor: [[breath(2, 0.7)]],
      'mobile-wash': [[tiltWave(4, 12)]],
      'mobile-spot': [[tiltWave(4, 10)]],
      'mobile-beam': [[tiltWave(4, 15)]]
    },
    chorus: {
      decor: [
        [level(1), colorChase(1)],
        [level(1), colorChase(2)]
      ],
      'mobile-beam': [[ballyhoo(4, 40)], [ballyhoo(2, 32)]]
    },
    finale: {
      'contre-jour': [[colorChase(1)], [colorChase(2)]],
      'mobile-spot': [[ballyhoo(4, 32)], [ballyhoo(8, 38)]]
    },
    breakdown: {
      'contre-jour': [[evenOdd(1)], [evenOdd(2), color('peak')]],
      decor: [
        [sparkle(0.5, 0.5), color('peak')],
        [sparkle(0.7, 0.5), color('base')]
      ]
    }
  },
  hiphop: {
    calm: {
      'contre-jour': [[breath(2, 0.6)]],
      decor: [[breath(2, 0.7)]],
      'mobile-wash': [[eight(8, 18)]],
      'mobile-spot': [[eight(8, 15)]]
    },
    chorus: {
      'contre-jour': [[colorSwap('base', 'accent', 2)], [colorSwap('base', 'accent', 4)]],
      decor: [[wave(1, 0.8)], [wave(2, 0.8), color('near0')]]
    },
    finale: { 'mobile-wash': [[colorSwap('base', 'near0', 4)], [colorSwap('base', 'near0', 2)]] },
    breakdown: {
      decor: [
        [evenOdd(1), color('peak')],
        [evenOdd(2), color('base')]
      ]
    }
  },
  jazz: ACOUSTIC,
  folk: ACOUSTIC,
  autre: {
    calm: {
      'contre-jour': [[wave(4, 0.6)]],
      decor: [[wave(4, 0.7)]],
      'mobile-spot': [[fan(18)]],
      'mobile-beam': [[fan(22)]]
    },
    chorus: {
      decor: [[wave(1, 0.8)], [wave(2, 0.8), color('near0')]],
      'mobile-wash': [[eight(2, 28)], [eight(4, 32)]]
    },
    finale: {
      'contre-jour': [[wave(1, 0.6)], [wave(2, 0.7)]],
      'mobile-spot': [[eight(2, 24)], [eight(4, 28)]],
      'mobile-beam': [[eight(2, 30)], [eight(4, 34)]]
    },
    breakdown: {}
  }
}

/** Calm moods: the light breathes and sparkles, whatever the genre. */
const CALM_VERSE: Looks = { 'contre-jour': [[breath(4, 0.6)]], decor: [[sparkle(0.2, 1)]] }
const CALM_CHORUS: Looks = {
  'contre-jour': [[breath(2, 0.5)], [breath(4, 0.6)]],
  decor: [[sparkle(0.35, 0.5)], [sparkle(0.35, 1), color('near0')]]
}

/** Place of a chorus in the song; an only chorus counts as a « suivant ». */
export type ChorusRank = 'premier' | 'suivant' | 'dernier'

export function chorusRank(sections: readonly Section[]): Map<Id, ChorusRank> {
  const choruses = sections.filter((s) => s.kind === 'refrain')
  const last = choruses.length - 1
  return new Map(
    choruses.map((s, i) => [
      s.id,
      last === 0 ? 'suivant' : i === 0 ? 'premier' : i === last ? 'dernier' : 'suivant'
    ])
  )
}

const paramOf = (spec: ClipSpec): string => EFFECTS[spec.effectId].param
const movements = (looks: Look[]): Look[] =>
  looks.map((l) => l.filter((s) => paramOf(s) === 'movement')).filter((l) => l.length > 0)

function looksFor(
  song: Song,
  role: FixtureRole,
  kind: SectionKind,
  rank: ChorusRank | undefined
): Look[] {
  const own = SIGNATURES[song.genre]
  const calm = CALM_MOODS.has(song.mood)
  switch (kind) {
    case 'intro':
      return movements(own.calm[role] ?? [])
    case 'couplet':
    case 'pont':
      return (calm ? CALM_VERSE[role] : undefined) ?? own.calm[role] ?? []
    case 'refrain': {
      if (rank === undefined || rank === 'premier') return []
      const last = rank === 'dernier'
      if (calm) return CALM_CHORUS[role] ?? (last ? movements(own.calm[role] ?? []) : [])
      if (last && role === 'decor' && hasRainbow(song))
        return [
          [level(1), rainbow(4)],
          [level(1), rainbow(2)]
        ]
      return own.chorus[role] ?? (last ? own.finale[role] : undefined) ?? []
    }
    case 'breakdown':
      return own.breakdown[role] ?? []
    default:
      return []
  }
}

/** Every colour at once: a joyful pop or electro song whose colour was not chosen by hand. */
function hasRainbow(song: Song): boolean {
  return (
    song.mood === 'joyeux' &&
    !song.mainColorCustom &&
    (song.genre === 'pop' || song.genre === 'electro')
  )
}

/** Usual motifs kept beside the looks: two in the calm parts, one in the loud ones. */
const KEPT = { calm: 2, loud: 1 }

/**
 * The usual treatment of a role with the signature of the song: its looks join the motifs drawn
 * per phrase. In a chorus or a breakdown the first phrase takes one of them (`lead`), when there
 * is more than one: « Variante » must have something to change.
 */
export function signedCell(
  cell: KindCell,
  song: Song,
  role: FixtureRole,
  kind: SectionKind,
  rank: ChorusRank | undefined
): KindCell {
  const looks = looksFor(song, role, kind, rank)
  if (looks.length === 0) return cell
  const loud = kind === 'refrain' || kind === 'breakdown'
  // A lane named by a look is drawn per phrase: its whole-section clip goes into the other motifs.
  const named = new Set(looks.flatMap((l) => l.map(paramOf)))
  const moved = cell.section.filter((s) => named.has(paramOf(s)))
  const complete = (motif: Look, rest: ClipSpec[]): Look => {
    const has = new Set(motif.map(paramOf))
    return [...motif, ...rest.filter((s) => !has.has(paramOf(s)))]
  }
  const usual = (cell.motifs.length > 0 ? cell.motifs : [[]]).map((m) => complete(m, moved))
  return {
    section: cell.section.filter((s) => !named.has(paramOf(s))),
    motifs: [
      ...looks.map((l, i) => complete(l, usual[i % usual.length])),
      ...usual.slice(0, loud ? KEPT.loud : KEPT.calm)
    ],
    lead: loud && looks.length > 1 ? looks.length : undefined
  }
}
