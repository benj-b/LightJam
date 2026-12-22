import type { Fixture } from '../model/types'

export interface RigDiff {
  kind: 'manquant' | 'en-plus' | 'type' | 'dmx'
  /** Name of the fixture. */
  name: string
}

const nameKey = (f: Fixture): string => f.name.trim().toLowerCase()

/**
 * What a rig changes from the reference one: fixtures missing or added, of another type, or at
 * another DMX address. They are matched by id (songs made from the same stage), then by name.
 * Where they stand is not compared.
 */
export function compareRigs(
  reference: readonly Fixture[],
  fixtures: readonly Fixture[]
): RigDiff[] {
  const left = new Set(fixtures)
  const match = new Map<Fixture, Fixture>()
  for (const same of [
    (a: Fixture, b: Fixture) => a.id === b.id,
    (a: Fixture, b: Fixture) => nameKey(a) === nameKey(b)
  ]) {
    for (const ref of reference) {
      if (match.has(ref)) continue
      const found = [...left].find((f) => same(ref, f))
      if (!found) continue
      match.set(ref, found)
      left.delete(found)
    }
  }
  const diffs: RigDiff[] = []
  for (const ref of reference) {
    const f = match.get(ref)
    if (!f) diffs.push({ kind: 'manquant', name: ref.name })
    else if (f.typeId !== ref.typeId) diffs.push({ kind: 'type', name: ref.name })
    else if (
      f.dmx.universe !== ref.dmx.universe ||
      f.dmx.address !== ref.dmx.address ||
      f.dmx.modeId !== ref.dmx.modeId
    )
      diffs.push({ kind: 'dmx', name: ref.name })
  }
  for (const f of left) diffs.push({ kind: 'en-plus', name: f.name })
  return diffs
}

/** « 2 projecteurs manquants, 1 d'un autre type »; empty without a difference. */
export function rigSummary(diffs: readonly RigDiff[]): string {
  const count = (kind: RigDiff['kind']): number => diffs.filter((d) => d.kind === kind).length
  const missing = count('manquant')
  const parts = [
    { n: missing, text: missing > 1 ? 'manquants' : 'manquant' },
    { n: count('en-plus'), text: 'en plus' },
    { n: count('type'), text: "d'un autre type" },
    { n: count('dmx'), text: 'à une autre adresse DMX' }
  ].filter((p) => p.n > 0)
  return parts
    .map(({ n, text }, i) =>
      i === 0 ? `${n} projecteur${n > 1 ? 's' : ''} ${text}` : `${n} ${text}`
    )
    .join(', ')
}
