import type { Beat, Clip, EffectId, ParamId, ParamValue, RGB } from '../model/types'

export interface EffectCtx {
  /** Beats elapsed since the clip start. */
  t: Beat
  length: Beat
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
function rgb(ctx: EffectCtx, key: string): RGB {
  return ctx.params[key] as RGB
}
function frac(x: number): number {
  return x - Math.floor(x)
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
  // 1 at the clip start, linear decay to 0 within one beat.
  flash: {
    id: 'flash', label: 'Flash', param: 'intensity', rhythmic: true,
    defaults: {},
    // Decays over one beat, or over the clip itself when it is shorter (1 for a zero length).
    evaluate: (c) => {
      const decay = Math.min(c.length, 1)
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
  }
}
