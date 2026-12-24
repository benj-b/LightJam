import type { Beat, Clip, EffectId, ParamId, ParamValue, RGB } from '../model/types'

export interface EffectCtx {
  /** Beats elapsed since the clip start. */
  t: Beat
  /** Clip length, in felt beats for a rhythmic effect (like `t`). */
  length: Beat
  /** Clip length in grid beats, whatever the felt tempo. */
  gridLength: Beat
  beatsPerBar: number
  /** Rank of the fixture in the targeted group (0 on a fixture's own track). */
  index: number
  /** Size of the targeted group (1 on a fixture's own track). */
  count: number
  /** Song kicks falling inside the clip, relative to the clip start (filled for `strobe-kicks` only). */
  kicksInClip: Beat[]
  params: Clip['params']
}

export interface EffectDef {
  id: EffectId
  label: string
  param: ParamId
  rhythmic: boolean
  defaults: Clip['params']
  /**
   * Value types: intensity 0..1, color RGB, strobe Hz, movement = pan/tilt OFFSET in degrees
   * (added to the fixture's rest aim by the evaluator).
   */
  evaluate(ctx: EffectCtx): ParamValue
}

const TWO_PI = Math.PI * 2

function num(ctx: EffectCtx, key: string): number {
  return ctx.params[key] as number
}
/** Level kept between the flashes of an effect (0 in clips saved before this setting existed). */
function floor(ctx: EffectCtx, v: number): number {
  const low = typeof ctx.params.fond === 'number' ? ctx.params.fond : 0
  return low + (1 - low) * v
}
function rgb(ctx: EffectCtx, key: string): RGB {
  return ctx.params[key] as RGB
}
function frac(x: number): number {
  return x - Math.floor(x)
}
/** Position of the cycle in beats: `bars` bars. */
function period(c: EffectCtx, key: string): number {
  return num(c, key) * c.beatsPerBar
}
/** Deterministic integer hash of (a, b) mapped to [0, 1). */
function hash01(a: number, b: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function hsv(h: number): RGB {
  const x = frac(h) * 6
  const k = Math.floor(x)
  const f = x - k
  switch (k) {
    case 0: return { r: 1, g: f, b: 0 }
    case 1: return { r: 1 - f, g: 1, b: 0 }
    case 2: return { r: 0, g: 1, b: f }
    case 3: return { r: 0, g: 1 - f, b: 1 }
    case 4: return { r: f, g: 0, b: 1 }
    default: return { r: 1, g: 0, b: 1 - f }
  }
}
/** -1 .. 1 across the group, 0 for a lone fixture. */
function posOf(c: EffectCtx): number {
  return c.count > 1 ? (2 * c.index) / (c.count - 1) - 1 : 0
}

export const EFFECTS: Record<EffectId, EffectDef> = {
  niveau: {
    id: 'niveau', label: 'Niveau', param: 'intensity', rhythmic: false,
    defaults: { level: 1 },
    evaluate: (c) => num(c, 'level')
  },
  montee: {
    id: 'montee', label: 'Montée', param: 'intensity', rhythmic: false,
    defaults: { from: 0, to: 1 },
    evaluate: (c) => {
      const u = c.length > 0 ? Math.min(1, Math.max(0, c.t / c.length)) : 1
      return num(c, 'from') + (num(c, 'to') - num(c, 'from')) * u
    }
  },
  // 1 on each beat, decaying exponentially toward 1 - depth.
  'pulsation-temps': {
    id: 'pulsation-temps', label: 'Pulsation sur les temps', param: 'intensity', rhythmic: true,
    defaults: { depth: 0.7 },
    evaluate: (c) => {
      const depth = num(c, 'depth')
      return 1 - depth + depth * Math.exp(-4 * frac(c.t))
    }
  },
  // 1 at the clip start, linear decay to 0: over one felt beat for a clip of 1 grid beat or
  // more (as before, whatever the felt tempo), else over the clip's own felt length (1 for a
  // zero length).
  flash: {
    id: 'flash', label: 'Flash', param: 'intensity', rhythmic: true,
    defaults: {},
    evaluate: (c) => {
      const decay = c.gridLength >= 1 ? 1 : c.length
      return decay > 0 ? Math.max(0, 1 - c.t / decay) : 1
    }
  },
  chenillard: {
    id: 'chenillard', label: 'Chenillard', param: 'intensity', rhythmic: true,
    defaults: { direction: 'g-d', beatsPerStep: 1 },
    evaluate: (c) => {
      const i = c.params.direction === 'd-g' ? c.count - 1 - c.index : c.index
      const step = Math.floor(c.t / num(c, 'beatsPerStep'))
      return step % c.count === i ? 1 : 0
    }
  },
  'couleur-fixe': {
    id: 'couleur-fixe', label: 'Couleur fixe', param: 'color', rhythmic: false,
    defaults: { color: { r: 1, g: 1, b: 1 } },
    evaluate: (c) => rgb(c, 'color')
  },
  'fondu-couleur': {
    id: 'fondu-couleur', label: 'Fondu de couleur', param: 'color', rhythmic: false,
    defaults: { from: { r: 1, g: 0, b: 0 }, to: { r: 0, g: 0, b: 1 } },
    evaluate: (c) => {
      const u = c.length > 0 ? Math.min(1, Math.max(0, c.t / c.length)) : 1
      const a = rgb(c, 'from')
      const b = rgb(c, 'to')
      return { r: a.r + (b.r - a.r) * u, g: a.g + (b.g - a.g) * u, b: a.b + (b.b - a.b) * u }
    }
  },
  // 15 Hz during 1/8 beat after each kick, otherwise off.
  'strobe-kicks': {
    id: 'strobe-kicks', label: 'Strobe sur les kicks', param: 'strobe', rhythmic: true,
    defaults: {},
    evaluate: (c) => {
      for (const k of c.kicksInClip) {
        const dt = c.t - k
        if (dt >= 0 && dt < 0.125) return 15
      }
      return 0
    }
  },
  'strobe-continu': {
    id: 'strobe-continu', label: 'Strobe continu', param: 'strobe', rhythmic: true,
    defaults: { hz: 10 },
    evaluate: (c) => num(c, 'hz')
  },
  'position-fixe': {
    id: 'position-fixe', label: 'Position fixe', param: 'movement', rhythmic: false,
    defaults: { pan: 0, tilt: 0 },
    evaluate: (c) => ({ pan: num(c, 'pan'), tilt: num(c, 'tilt') })
  },
  // On a musician, wherever they stand: its aim is worked out by the evaluator, which knows the stage.
  viser: {
    id: 'viser', label: 'Spot sur un musicien', param: 'movement', rhythmic: false,
    defaults: { membre: '' },
    evaluate: () => ({ pan: 0, tilt: 0 })
  },
  // Offsets on a circle of radius `amplitude` degrees; each fixture is phase-shifted by spread * index turns.
  cercle: {
    id: 'cercle', label: 'Cercle', param: 'movement', rhythmic: true,
    defaults: { barsPerTurn: 1, amplitude: 30, spread: 0.25 },
    evaluate: (c) => {
      const turns = c.t / (num(c, 'barsPerTurn') * c.beatsPerBar) + num(c, 'spread') * c.index
      const a = num(c, 'amplitude')
      return { pan: a * Math.cos(TWO_PI * turns), tilt: a * Math.sin(TWO_PI * turns) }
    }
  },
  // Pan +/- amplitude by index parity, sign swapping every `bars` bars.
  croises: {
    id: 'croises', label: 'Croisés', param: 'movement', rhythmic: true,
    defaults: { bars: 1, amplitude: 30 },
    evaluate: (c) => {
      const flips = Math.floor(c.t / (num(c, 'bars') * c.beatsPerBar))
      const sign = (c.index + flips) % 2 === 0 ? 1 : -1
      return { pan: sign * num(c, 'amplitude'), tilt: 0 }
    }
  },
  // Sinusoidal pan, one full period every `barsPerSweep` bars.
  balayage: {
    id: 'balayage', label: 'Balayage', param: 'movement', rhythmic: true,
    defaults: { barsPerSweep: 2, amplitude: 30 },
    evaluate: (c) => ({
      pan: num(c, 'amplitude') * Math.sin((TWO_PI * c.t) / (num(c, 'barsPerSweep') * c.beatsPerBar)),
      tilt: 0
    })
  },
  // Special effects: 1 while firing, else 0. « En alternance » on a group: one fixture per felt
  // beat in group order (k mod count === index), for the first half of the beat. The picture
  // (heights, colours, tails) comes from `pyroShotsAt`.
  tir: {
    id: 'tir', label: 'Tir', param: 'tir', rhythmic: true,
    defaults: { hauteur: 3, couleurs: 'morceau', mode: 'ensemble' },
    evaluate: (c) => {
      if (c.params.mode !== 'alternance') return 1
      const k = Math.floor(c.t)
      return k % c.count === c.index && c.t - k < 0.5 ? 1 : 0
    }
  },
  descente: {
    id: 'descente', label: 'Descente', param: 'intensity', rhythmic: false,
    defaults: { from: 1, to: 0 },
    evaluate: (c) => {
      const u = c.length > 0 ? Math.min(1, Math.max(0, c.t / c.length)) : 1
      return num(c, 'from') + (num(c, 'to') - num(c, 'from')) * u
    }
  },
  vague: {
    id: 'vague', label: 'Vague', param: 'intensity', rhythmic: true,
    defaults: { barsPerCycle: 1, depth: 1 },
    evaluate: (c) => {
      const depth = num(c, 'depth')
      const phase = c.t / period(c, 'barsPerCycle') - c.index / Math.max(1, c.count)
      return 1 - depth + depth * (0.5 + 0.5 * Math.cos(TWO_PI * phase))
    }
  },
  scintillement: {
    id: 'scintillement', label: 'Scintillement', param: 'intensity', rhythmic: true,
    defaults: { density: 0.3, beatsPerStep: 0.25, fond: 0 },
    evaluate: (c) => {
      const u = c.t / num(c, 'beatsPerStep')
      const s = Math.floor(u)
      return floor(c, hash01(s, c.index) < num(c, 'density') ? Math.exp(-6 * frac(u)) : 0)
    }
  },
  'pair-impair': {
    id: 'pair-impair', label: 'Pair / impair', param: 'intensity', rhythmic: true,
    defaults: { beatsPerStep: 1, fond: 0 },
    evaluate: (c) => floor(c, (c.index + Math.floor(c.t / num(c, 'beatsPerStep'))) % 2 === 0 ? 1 : 0)
  },
  respiration: {
    id: 'respiration', label: 'Respiration', param: 'intensity', rhythmic: true,
    defaults: { barsPerCycle: 2, depth: 0.8 },
    evaluate: (c) =>
      1 - num(c, 'depth') * (0.5 - 0.5 * Math.cos((TWO_PI * c.t) / period(c, 'barsPerCycle')))
  },
  'arc-en-ciel': {
    id: 'arc-en-ciel', label: 'Arc-en-ciel', param: 'color', rhythmic: true,
    defaults: { barsPerCycle: 4, spread: 0.25 },
    evaluate: (c) => hsv(c.t / period(c, 'barsPerCycle') + num(c, 'spread') * c.index)
  },
  'chenillard-couleurs': {
    id: 'chenillard-couleurs', label: 'Chenillard de couleurs', param: 'color', rhythmic: true,
    defaults: {
      color: { r: 1, g: 0, b: 0 }, color2: { r: 0, g: 0, b: 1 }, color3: { r: 1, g: 1, b: 1 },
      nombre: '3', beatsPerStep: 1
    },
    evaluate: (c) => {
      const colors = c.params.nombre === '2' ? [rgb(c, 'color'), rgb(c, 'color2')] : [rgb(c, 'color'), rgb(c, 'color2'), rgb(c, 'color3')]
      const k = c.index + Math.floor(c.t / num(c, 'beatsPerStep'))
      return colors[((k % colors.length) + colors.length) % colors.length]
    }
  },
  'alternance-couleurs': {
    id: 'alternance-couleurs', label: 'Alternance de deux couleurs', param: 'color', rhythmic: true,
    defaults: { color: { r: 1, g: 0, b: 0 }, color2: { r: 0, g: 0, b: 1 }, beatsPerStep: 1 },
    evaluate: (c) =>
      Math.floor(c.t / num(c, 'beatsPerStep')) % 2 === 0 ? rgb(c, 'color') : rgb(c, 'color2')
  },
  huit: {
    id: 'huit', label: 'Huit', param: 'movement', rhythmic: true,
    defaults: { barsPerTurn: 2, amplitude: 30, spread: 0 },
    evaluate: (c) => {
      const th = TWO_PI * (c.t / period(c, 'barsPerTurn') + num(c, 'spread') * c.index)
      const a = num(c, 'amplitude')
      return { pan: a * Math.sin(th), tilt: (a / 2) * Math.sin(2 * th) }
    }
  },
  ballyhoo: {
    id: 'ballyhoo', label: 'Ballyhoo', param: 'movement', rhythmic: true,
    defaults: { barsPerTurn: 1, amplitude: 45, spread: 0.5 },
    evaluate: (c) => {
      const th = TWO_PI * (c.t / period(c, 'barsPerTurn') + num(c, 'spread') * c.index)
      const a = num(c, 'amplitude')
      return { pan: a * Math.sin(th), tilt: 0.6 * a * Math.sin(2.3 * th + 1.7 * c.index) }
    }
  },
  eventail: {
    id: 'eventail', label: 'Éventail', param: 'movement', rhythmic: false,
    defaults: { amplitude: 30 },
    evaluate: (c) => ({ pan: num(c, 'amplitude') * posOf(c), tilt: 0 })
  },
  'vague-tilt': {
    id: 'vague-tilt', label: 'Vague de tilt', param: 'movement', rhythmic: true,
    defaults: { barsPerSweep: 1, amplitude: 20 },
    evaluate: (c) => ({
      pan: 0,
      tilt: num(c, 'amplitude') * Math.sin(TWO_PI * (c.t / period(c, 'barsPerSweep') - c.index / Math.max(1, c.count)))
    })
  }
}
