import { newId } from '../model/ids'
import { BACK_WASH_AIM } from '../stage/aimMusicians'
import type {
  Fixture,
  FixtureGroup,
  FixtureTypeId,
  Mount,
  PanTilt,
  Stage,
  VenueKind
} from '../model/types'
import { FIXTURE_TYPES } from './library'

export type KitLevel = 'debutant' | 'intermediaire' | 'pro'

type Placement = 'pont-avant' | 'pont-arriere' | 'sol-arriere' | 'nez-de-scene'

/**
 * Convention de visée (aim) : pan = azimut autour de l'axe y, 0 = vers le fond de scène (-z),
 * positif vers +x ; tilt = élévation, 0 = horizontal, -90 = droit vers le bas, +90 = vers le haut.
 * Les appareils fixes utilisent aussi ce couple comme direction de visée.
 */
interface Batch {
  typeId: FixtureTypeId
  count: number
  placement: Placement
  /** Libellé pluriel du groupe. */
  plural: string
  /** Mot d'emplacement du groupe. */
  where: string
  aim: PanTilt
  /** Turned toward the musicians (see `aimMusicians`): `aim` is only a start. */
  follow?: true
}

const PLACEMENTS: Record<Placement, { mount: Mount; y: (s: Stage) => number; z: (s: Stage) => number }> = {
  'pont-avant': { mount: 'pont', y: (s) => s.trussHeight, z: () => 0.5 },
  'pont-arriere': { mount: 'pont', y: (s) => s.trussHeight, z: (s) => -s.depth * 0.6 },
  'sol-arriere': { mount: 'sol', y: () => 0.2, z: (s) => -s.depth + 0.5 },
  'nez-de-scene': { mount: 'sol', y: () => 0.2, z: () => 0.3 }
}

const DEBUTANT: Batch[] = [
  // PAR de face : visent les musiciens, le chant d'abord.
  { typeId: 'par-led', count: 4, placement: 'pont-avant', plural: 'PAR LED', where: 'face', aim: { pan: 0, tilt: -65 }, follow: true },
  // Wash au sol à l'arrière : contre-jour, visent le public et un peu vers le haut.
  { typeId: 'wash-led', count: 2, placement: 'sol-arriere', plural: 'Wash LED', where: 'fond', aim: { pan: 180, tilt: 30 } }
]

const INTERMEDIAIRE: Batch[] = [
  // Lyres wash : visent vers le bas et vers l'avant, sur les musiciens (à revers).
  { typeId: 'lyre-wash', count: 4, placement: 'pont-arriere', plural: 'Lyres wash', where: 'fond', aim: BACK_WASH_AIM },
  // Strobes : droit vers le public pour un effet de flash.
  { typeId: 'strobe', count: 2, placement: 'pont-arriere', plural: 'Strobes', where: 'fond', aim: { pan: 180, tilt: -20 } },
  // Barres LED au sol : éclairent le fond vers le haut.
  { typeId: 'barre-led', count: 4, placement: 'sol-arriere', plural: 'Barres LED', where: 'sol', aim: { pan: 0, tilt: 70 } }
]

const PRO: Batch[] = [
  { typeId: 'lyre-spot', count: 4, placement: 'pont-avant', plural: 'Lyres spot', where: 'face', aim: { pan: 0, tilt: -65 }, follow: true },
  // Lyres beam au sol à l'arrière : faisceaux vers le haut et vers le public.
  { typeId: 'lyre-beam', count: 4, placement: 'sol-arriere', plural: 'Lyres beam', where: 'sol', aim: { pan: 180, tilt: 45 } },
  // Blinders au nez de scène : tournés vers le public (+z), à l'horizontale.
  { typeId: 'blinder', count: 2, placement: 'nez-de-scene', plural: 'Blinders', where: 'nez de scène', aim: { pan: 180, tilt: 5 } }
]

// Special effects at the stage edge, shooting straight up (aim unused: they have no beam).
const UP: PanTilt = { pan: 0, tilt: 90 }
const ETINCELLES: Batch = { typeId: 'etincelles', count: 2, placement: 'nez-de-scene', plural: 'Étincelles froides', where: 'nez de scène', aim: UP }
const PYRO_PRO: Batch[] = [
  ETINCELLES,
  { typeId: 'co2', count: 2, placement: 'nez-de-scene', plural: 'CO₂', where: 'nez de scène', aim: UP },
  // Alone on its row's centre.
  { typeId: 'confettis', count: 1, placement: 'nez-de-scene', plural: 'Canon à confettis', where: 'centre', aim: UP },
  { typeId: 'flammes', count: 2, placement: 'nez-de-scene', plural: 'Flammes', where: 'nez de scène', aim: UP }
]

/** Special effects come last, so that the other fixtures keep their DMX addresses. */
const BATCHES: Record<KitLevel, Batch[]> = {
  debutant: DEBUTANT,
  intermediaire: [...DEBUTANT, ...INTERMEDIAIRE, ETINCELLES],
  pro: [...DEBUTANT, ...INTERMEDIAIRE, ...PRO, ...PYRO_PRO]
}

/** Batches of a kit on this stage: no flames in a club. */
function kitBatches(level: KitLevel, stage: Stage): Batch[] {
  const batches = BATCHES[level]
  return stage.venue === 'club' ? batches.filter((b) => b.typeId !== 'flammes') : batches
}

/** Répartit n positions à intervalles égaux sur 80 % de la largeur, centrées. */
function spreadX(n: number, width: number): number[] {
  if (n === 1) return [0]
  const span = width * 0.8
  return Array.from({ length: n }, (_, i) => -span / 2 + (i * span) / (n - 1))
}

/**
 * x of every fixture, per batch. Batches sharing a placement are interleaved on one row
 * (instead of each spreading over the same x values, which stacked fixtures): the slots
 * of the whole row are handed out in the order of each fixture's own spread, ties going
 * outwards-first by batch order so that the row stays symmetric.
 */
function batchXs(batches: Batch[], width: number): number[][] {
  const xs = batches.map(() => [] as number[])
  const placements = new Set(batches.map((b) => b.placement))
  for (const placement of placements) {
    const row: { batch: number; i: number; ideal: number }[] = []
    batches.forEach((b, batch) => {
      if (b.placement !== placement) return
      spreadX(b.count, width).forEach((ideal, i) => row.push({ batch, i, ideal }))
    })
    row.sort((a, b) => {
      if (Math.abs(a.ideal - b.ideal) > 1e-9) return a.ideal - b.ideal
      return a.ideal > 0 ? b.batch - a.batch : a.batch - b.batch
    })
    const slots = spreadX(row.length, width)
    row.forEach((r, slot) => {
      xs[r.batch][r.i] = slots[slot]
    })
  }
  return xs
}

export function buildKit(level: KitLevel, stage: Stage): { fixtures: Fixture[]; groups: FixtureGroup[] } {
  const fixtures: Fixture[] = []
  const groups: FixtureGroup[] = []
  let address = 1
  const batches = kitBatches(level, stage)
  const xs = batchXs(batches, stage.width)

  batches.forEach((batch, b) => {
    const type = FIXTURE_TYPES[batch.typeId]
    const place = PLACEMENTS[batch.placement]
    const dmxMode = type.dmxModes[0]
    const ids: string[] = []
    xs[b].forEach((x, i) => {
      const id = newId()
      ids.push(id)
      fixtures.push({
        id,
        typeId: type.id,
        name: `${type.label} ${batch.where} ${i + 1}`,
        role: type.defaultRole,
        position: { x, y: place.y(stage), z: place.z(stage) },
        aim: { ...batch.aim },
        ...(batch.follow ? { follow: true as const } : {}),
        mount: place.mount,
        dmx: { universe: 1, address, modeId: dmxMode.id }
      })
      address += dmxMode.channels.length
    })
    groups.push({ id: newId(), name: `${batch.plural} ${batch.where} (×${batch.count})`, fixtureIds: ids })
  })

  return { fixtures, groups }
}

export function suggestKitLevel(venue: VenueKind): KitLevel {
  return venue === 'club' ? 'debutant' : venue === 'salle' ? 'intermediaire' : 'pro'
}
