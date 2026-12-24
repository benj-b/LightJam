import { kindName } from '../analysis/sections'
import { SECTION_KINDS } from './sectionKinds'
import type { Id, Section, SectionKind } from './types'

/** True when `name` is an automatic name of `kind`: its label, possibly numbered (« Refrain 2 »). */
export function isAutomaticName(name: string, kind: SectionKind): boolean {
  const label = kindName(kind, 1, 1)
  if (!name.startsWith(label)) return false
  return /^( \d+)?$/.test(name.slice(label.length))
}

/** True for a name LightJam gave, whatever the kind, the right part of a split included. */
function isGivenName(name: string): boolean {
  const whole = name.replace(/( \(suite\))+$/, '')
  return SECTION_KINDS.some((k) => isAutomaticName(whole, k.id))
}

/** Numbers again, in time order, the sections of `kind` for which `counts` is true. */
export function numberKind(
  sections: Section[],
  kind: SectionKind,
  counts: (s: Section) => boolean = (s) => isAutomaticName(s.name, kind)
): void {
  const auto = sections.filter((s) => s.kind === kind && counts(s))
  auto.forEach((s, i) => {
    s.name = kindName(kind, i + 1, auto.length)
  })
}

/**
 * Changes the kind of a section, and its name with it unless the user wrote it: « Couplet 2 »
 * made a chorus becomes « Refrain 3 ». The other automatic names of both kinds are numbered again.
 */
export function changeKind(sections: Section[], id: Id, kind: SectionKind): void {
  const section = sections.find((s) => s.id === id)
  if (!section || section.kind === kind) return
  const old = section.kind
  section.kind = kind
  // Who played the solo, or sang, says nothing of the new part.
  delete section.spot
  delete section.spotColor
  delete section.spotEffect
  if (!isGivenName(section.name)) return
  numberKind(sections, kind, (s) => s === section || isAutomaticName(s.name, kind))
  numberKind(sections, old)
}

/** Every name LightJam gave, made again from the kinds; the names the user wrote stay. */
export function namesFromKinds(sections: Section[]): string[] {
  const out = sections.map((s) => ({ ...s }))
  const given = new Set(out.filter((s) => isGivenName(s.name)))
  for (const k of SECTION_KINDS) numberKind(out, k.id, (s) => given.has(s))
  return out.map((s) => s.name)
}
