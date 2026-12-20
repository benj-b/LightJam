import type { SectionKind } from './types'

export const SECTION_KINDS: { id: SectionKind; label: string }[] = [
  { id: 'intro', label: 'Intro' },
  { id: 'couplet', label: 'Couplet' },
  { id: 'pre-refrain', label: 'Pré-refrain' },
  { id: 'refrain', label: 'Refrain' },
  { id: 'pont', label: 'Pont' },
  { id: 'breakdown', label: 'Breakdown' },
  { id: 'solo', label: 'Solo' },
  { id: 'silence', label: 'Silence' },
  { id: 'outro', label: 'Outro' },
  { id: 'autre', label: 'Autre' }
]

const KIND_IDS: ReadonlySet<string> = new Set(SECTION_KINDS.map((k) => k.id))

export function isSectionKind(v: unknown): v is SectionKind {
  return typeof v === 'string' && KIND_IDS.has(v)
}

/** Longest prefixes first is not needed: no prefix is the start of another one. */
const PREFIXES: [string, SectionKind][] = [
  ['intro', 'intro'],
  ['couplet', 'couplet'],
  ['pre-refrain', 'pre-refrain'],
  ['prerefrain', 'pre-refrain'],
  ['refrain', 'refrain'],
  ['pont', 'pont'],
  ['breakdown', 'breakdown'],
  ['solo', 'solo'],
  ['silence', 'silence'],
  ['outro', 'outro']
]

/** Section type deduced from the start of its name, ignoring case and accents; `'autre'` otherwise. */
export function kindFromName(name: string): SectionKind {
  const n = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
  for (const [prefix, kind] of PREFIXES) if (n.startsWith(prefix)) return kind
  return 'autre'
}
