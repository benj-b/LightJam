import type { SectionKind } from '../model/types'
import { SECTION_KINDS } from '../model/sectionKinds'
import {
  QUIET_DB,
  clusterSegments,
  loudLevel,
  novelty,
  pickBoundaries,
  selfSimilarity,
  type Segment
} from './similarity'

/** Bars of context of the self-similarity. */
const CONTEXT_BARS = 2
/**
 * Half-widths (bars) of the novelty kernels: kernels 4 and 8 bars wide, so that short parts
 * (a 4-bar pre-chorus) are caught as well as longer ones.
 */
const NOVELTY_SCALES = [2, 4]
/** A song whose loud level is below this (dB) is silent. */
const SILENT_DB = -80
/** A segment this many dB below the loud level is a black-out (Silence), whatever its length. */
const BLACK_DB = 40
/** A very quiet segment at least this long is a Pont; shorter, a Silence. */
const QUIET_PONT_MIN_BARS = 4
/** An edge segment this many dB below the median bar level is calm (Intro / Outro). */
const CALM_EDGE_DB = 3
/** A segment whose bars are at least this share half-time is a Breakdown. */
const HALF_TIME_SHARE = 0.5
/** A Pré-refrain is at most this long. */
const PRE_REFRAIN_MAX_BARS = 6

export interface SegmentationInput {
  /** One feature row per bar (barFeatureMatrix). */
  features: number[][]
  /** Level of each bar in dB. */
  loudness: number[]
  /** Bars played in half-time. */
  halfTimeBars: boolean[]
}

export interface SectionPart {
  startBar: number
  kind: SectionKind
  name: string
}

interface SegmentInfo extends Segment {
  label: number
  /** Mean level (dB). */
  level: number
  halfShare: number
  kind: SectionKind | null
}

const LABEL = new Map(SECTION_KINDS.map((k) => [k.id, k.label]))

function mean(values: number[]): number {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Name of the `rank`-th (from 1) of `total` sections of a kind: the label, numbered when the kind
 * comes back (« Couplet 2 »).
 */
export function kindName(kind: SectionKind, rank: number, total: number): string {
  const label = LABEL.get(kind)!
  return total > 1 ? `${label} ${rank}` : label
}

/** Names from the kinds: the label, numbered from 1 when the kind comes back (« Couplet 2 »). */
function named(segments: { start: number; kind: SectionKind }[]): SectionPart[] {
  const totals = new Map<SectionKind, number>()
  for (const s of segments) totals.set(s.kind, (totals.get(s.kind) ?? 0) + 1)
  const seen = new Map<SectionKind, number>()
  return segments.map((s) => {
    const k = (seen.get(s.kind) ?? 0) + 1
    seen.set(s.kind, k)
    return { startBar: s.start, kind: s.kind, name: kindName(s.kind, k, totals.get(s.kind)!) }
  })
}

/**
 * Typing of the segments from their role in the form (spec §4.2.5), in this order:
 * - very quiet: a black-out or a short passage is a Silence; a long one a Pont, or the Intro /
 *   Outro on the edges;
 * - half-time (at least half of its bars): Breakdown;
 * - first / last segment, when calm or played only once: Intro / Outro;
 * - the loudest group that comes back at least twice: Refrain;
 * - a short part right before a Refrain: Pré-refrain;
 * - the other groups that come back: Couplet;
 * - what is left (unique and energetic): Pont.
 */
function typeSegments(segs: SegmentInfo[], loudness: number[]): void {
  const loud = loudLevel(loudness)
  const medianBar = median(loudness)
  const last = segs.length - 1
  const occurrences = (label: number): number => segs.filter((s) => s.label === label).length
  const len = (s: SegmentInfo): number => s.end - s.start

  segs.forEach((s, i) => {
    if (s.level >= loud - QUIET_DB) return
    if (s.level < loud - BLACK_DB) s.kind = 'silence'
    else if (i === 0) s.kind = 'intro'
    else if (i === last) s.kind = 'outro'
    else s.kind = len(s) >= QUIET_PONT_MIN_BARS ? 'pont' : 'silence'
  })
  for (const s of segs) if (!s.kind && s.halfShare >= HALF_TIME_SHARE) s.kind = 'breakdown'
  const edge = (s: SegmentInfo): boolean =>
    s.level < medianBar - CALM_EDGE_DB || occurrences(s.label) === 1
  if (segs.length > 1 && !segs[0].kind && edge(segs[0])) segs[0].kind = 'intro'
  if (segs.length > 1 && !segs[last].kind && edge(segs[last])) segs[last].kind = 'outro'

  const repeated = [...new Set(segs.filter((s) => !s.kind).map((s) => s.label))].filter(
    (l) => occurrences(l) >= 2
  )
  const levelOf = (label: number): number =>
    mean(segs.filter((s) => s.label === label).map((s) => s.level))
  const refrain = repeated.sort((a, b) => levelOf(b) - levelOf(a))[0]
  if (refrain !== undefined)
    for (const s of segs) if (!s.kind && s.label === refrain) s.kind = 'refrain'

  segs.forEach((s, i) => {
    if (!s.kind && len(s) <= PRE_REFRAIN_MAX_BARS && segs[i + 1]?.kind === 'refrain')
      s.kind = 'pre-refrain'
  })
  for (const s of segs) if (!s.kind) s.kind = occurrences(s.label) >= 2 ? 'couplet' : 'pont'
}

const NO_STRUCTURE: SectionPart[] = [{ startBar: 0, kind: 'autre', name: 'Autre' }]

/**
 * Splits a song into typed sections from per-bar features: cosine self-similarity with 2 bars of
 * context, novelty at two scales (kernels 4 and 8 bars wide), boundaries at the novelty peaks
 * (and around very quiet passages), grouping of the repeated segments, then typing and naming by
 * role in the form. Always returns at least one section, starting at bar 0. A silent song, or one
 * without any boundary, is a single « Autre » (no form to name: energy-driven programming).
 */
export function segmentSections(input: SegmentationInput): SectionPart[] {
  const { features, loudness, halfTimeBars } = input
  const n = features.length
  if (n === 0 || loudLevel(loudness) < SILENT_DB) return NO_STRUCTURE

  const S = selfSimilarity(features, CONTEXT_BARS)
  const starts = pickBoundaries(
    NOVELTY_SCALES.map((w) => novelty(S, w)),
    loudness
  )
  if (starts.length === 1) return NO_STRUCTURE
  const segments: Segment[] = starts.map((start, i) => ({ start, end: starts[i + 1] ?? n }))
  const labels = clusterSegments(S, segments)
  const segs: SegmentInfo[] = segments.map((s, i) => {
    const bars = Array.from({ length: s.end - s.start }, (_, k) => s.start + k)
    return {
      ...s,
      label: labels[i],
      level: mean(bars.map((b) => loudness[b])),
      halfShare: mean(bars.map((b) => (halfTimeBars[b] ? 1 : 0))),
      kind: null
    }
  })
  typeSegments(segs, loudness)
  return named(segs.map((s) => ({ start: s.start, kind: s.kind ?? 'autre' })))
}
