import type { Beat, Section, SectionShot, Song, Stage, Vec3 } from '@core/model/types'
import { blendPoses } from '@core/camera/pose'
import { hashSeed, seededUnit } from '@core/anim/dance'
import { sectionEnergyClasses, type EnergyClass } from '@core/autoprog/energy'
import {
  barAt,
  barStartBeat,
  beatToSeconds,
  beatsPerBarAt,
  secondsToBeat
} from '@core/time/beatGrid'
import { cameraPresets, type CameraPreset, type CameraPresetId } from '../three/cameraPresets'

/**
 * Camera of the video: a fixed preset, « Réalisateur » (a shot per section), or « Mes plans »
 * (the user's shots, the director's for the other sections).
 */
export type ExportCamera = CameraPresetId | 'realisateur' | 'plans'

/** The camera moves from `from` to `to` (eased) between `start` and `end`, in song seconds. */
export interface Shot {
  start: number
  end: number
  from: CameraPreset
  to: CameraPreset
  /**
   * Set on the user's shots: they move over the section itself (held in a gap joined to it, and
   * not restarted by the range), turning around the stage.
   */
  move?: TimeRange
}

export interface TimeRange {
  start: number
  end: number
}

/** Positions of the « Réalisateur » shots. */
export type DirectorPose = 'face-large' | 'face-serre' | 'cote' | 'plongee' | 'trois-quarts'
const POSES: DirectorPose[] = ['face-large', 'face-serre', 'cote', 'plongee', 'trois-quarts']

/** Pose weights by section energy: high-energy sections favour the close shots. */
const WEIGHTS: Record<EnergyClass, Record<DirectorPose, number>> = {
  basse: { 'face-large': 1, 'face-serre': 1, cote: 1, plongee: 1, 'trois-quarts': 1 },
  moyenne: { 'face-large': 1, 'face-serre': 1, cote: 1, plongee: 1, 'trois-quarts': 1 },
  haute: { 'face-large': 1, 'face-serre': 3, cote: 1, plongee: 1, 'trois-quarts': 3 }
}

/** Distance of the close face shot, as a share of the wide one. */
const CLOSE = 0.6
/** Longest shot, in bars: a longer section is cut every this many bars. */
const SHOT_BARS = 8
/** A gap between sections shorter than this (bars) joins the shot before it. */
const MIN_GAP_BARS = 2
/** A cut every SHOT_BARS is skipped when less than this (bars) would remain after it. */
const MIN_TAIL_BARS = 1
/** A shot cut shorter than this (seconds) by the range edge joins its neighbour. */
const MIN_EDGE_SHOT = 1

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const addScaled = (a: Vec3, b: Vec3, k: number): Vec3 => ({
  x: a.x + b.x * k,
  y: a.y + b.y * k,
  z: a.z + b.z * k
})

/**
 * The five « Réalisateur » poses, from the presets: face wide, face close (×0.6 distance),
 * side, high angle, and three-quarter (halfway in angle, distance and height between face and
 * side). All aim at the stage.
 */
export function directorPoses(stage: Stage): Record<DirectorPose, CameraPreset> {
  const p = cameraPresets(stage)
  const face = p.face
  const side = p.cote
  const fo = sub(face.position, face.target)
  const so = sub(side.position, side.target)
  const target: Vec3 = {
    x: (face.target.x + side.target.x) / 2,
    y: (face.target.y + side.target.y) / 2,
    z: (face.target.z + side.target.z) / 2
  }
  const angle = (Math.atan2(fo.x, fo.z) + Math.atan2(so.x, so.z)) / 2
  const radius = (Math.hypot(fo.x, fo.z) + Math.hypot(so.x, so.z)) / 2
  return {
    'face-large': face,
    'face-serre': { position: addScaled(face.target, fo, CLOSE), target: face.target },
    cote: side,
    plongee: p.plongee,
    'trois-quarts': {
      position: {
        x: target.x + radius * Math.sin(angle),
        y: target.y + (fo.y + so.y) / 2,
        z: target.z + radius * Math.cos(angle)
      },
      target
    }
  }
}

/** Pose of shot `index` (never `previous`), drawn from the section's energy weights. */
function pickPose(seed: number, energy: EnergyClass, previous: DirectorPose | null): DirectorPose {
  const candidates = POSES.filter((p) => p !== previous)
  const weights = WEIGHTS[energy]
  const total = candidates.reduce((s, p) => s + weights[p], 0)
  let r = seededUnit(seed, 0) * total
  for (const p of candidates) {
    r -= weights[p]
    if (r < 0) return p
  }
  return candidates[candidates.length - 1]
}

/** End of a slow move from `from`: a dolly of 10–20 % toward the target, or 1–2 m sideways. */
function moveEnd(from: CameraPreset, seed: number): CameraPreset {
  const amount = seededUnit(seed, 2)
  const toTarget = sub(from.target, from.position)
  if (seededUnit(seed, 1) < 0.5) {
    return { position: addScaled(from.position, toTarget, 0.1 + 0.1 * amount), target: from.target }
  }
  // Horizontal, perpendicular to the view (along x for a camera looking straight down).
  const h = Math.hypot(toTarget.x, toTarget.z)
  const side: Vec3 =
    h > 1e-6 ? { x: -toTarget.z / h, y: 0, z: toTarget.x / h } : { x: 1, y: 0, z: 0 }
  const sign = seededUnit(seed, 3) < 0.5 ? -1 : 1
  return { position: addScaled(from.position, side, sign * (1 + amount)), target: from.target }
}

interface Piece {
  /** Start beat (the first piece starts at -Infinity: it covers the range start). */
  start: Beat
  energy: EnergyClass
  /** The section it is in; null in a gap. */
  section: Section | null
}

/**
 * The song cut into shots, in beats: one per section, the gaps between sections joined to the
 * shot before them (or made shots of their own when long), every piece longer than 8 bars cut
 * every 8 bars. Without sections, the song is cut every 8 bars.
 */
function songPieces(song: Song, endBeat: Beat): Piece[] {
  const grid = song.grid
  const classes = sectionEnergyClasses(song)
  const bars = (a: Beat, b: Beat): number => (b - a) / beatsPerBarAt(grid, a)

  // Segments covering the song: sections, and the gaps worth a shot of their own.
  const segments: { start: Beat; end: Beat; energy: EnergyClass; section: Section | null }[] = []
  let cursor: Beat | null = null
  const pushGap = (end: Beat): void => {
    const from = cursor ?? Math.min(0, end)
    if (!(end > from)) return
    if (segments.length > 0 && bars(from, end) < MIN_GAP_BARS) {
      segments[segments.length - 1].end = end
      return
    }
    segments.push({ start: from, end, energy: 'moyenne', section: null })
  }
  for (const s of [...song.sections].sort((a, b) => a.start - b.start)) {
    const start = Math.max(s.start, cursor ?? s.start)
    if (!(s.end > start)) continue
    pushGap(start)
    segments.push({ start, end: s.end, energy: classes[s.id] ?? 'moyenne', section: s })
    cursor = s.end
  }
  pushGap(Math.max(endBeat, cursor ?? 0))
  // A short lead-in before the first section joins it.
  if (
    segments.length > 1 &&
    !segments[0].section &&
    bars(segments[0].start, segments[0].end) < MIN_GAP_BARS
  ) {
    const lead = segments.shift()!
    segments[0].start = lead.start
  }

  const pieces: Piece[] = []
  for (const seg of segments) {
    pieces.push({ start: seg.start, energy: seg.energy, section: seg.section })
    const { bar, beatInBar } = barAt(grid, seg.start)
    for (let k = 1; ; k++) {
      const cut = barStartBeat(grid, bar + SHOT_BARS * k) + beatInBar
      if (bars(cut, seg.end) < MIN_TAIL_BARS) break
      pieces.push({ start: cut, energy: seg.energy, section: seg.section })
    }
  }
  if (pieces.length > 0) pieces[0].start = -Infinity
  return pieces
}

/**
 * « Réalisateur » shots over `range` (seconds): a shot per section (cut every 8 bars), its pose
 * drawn from the song's seed and the shot's index in the song (never the pose of the shot
 * before), moving slowly by a dolly or sideways. The shots are those of the whole song clipped
 * to the range, so a loop shows what the whole song shows; a shot left shorter than 1 s at an
 * edge of the range joins its neighbour. Shots tile the range with no gap.
 *
 * With `own`, the sections the user framed show that shot instead, whole; the poses of the
 * others do not change.
 */
export function directorShots(song: Song, stage: Stage, range: TimeRange, own = false): Shot[] {
  if (!(range.end > range.start)) return []
  const grid = song.grid
  const endBeat = secondsToBeat(grid, Math.max(song.durationSec, range.end))
  const pieces = songPieces(song, endBeat)
  const poses = directorPoses(stage)

  const shots: Shot[] = []
  let previous: DirectorPose | null = null
  for (let i = 0; i < pieces.length; i++) {
    const seed = hashSeed(song.programSeed, i)
    const pose = pickPose(seed, pieces[i].energy, previous)
    previous = pose
    const section = own && pieces[i].section?.shot ? pieces[i].section : null
    // The user's shot covers all the pieces of its section.
    if (section && pieces[i - 1]?.section === section) continue
    let next = i + 1
    while (section && pieces[next]?.section === section) next++
    const start = i === 0 ? -Infinity : beatToSeconds(grid, pieces[i].start)
    const end = next < pieces.length ? beatToSeconds(grid, pieces[next].start) : Infinity
    if (end <= range.start || start >= range.end) continue
    const span = { start: Math.max(start, range.start), end: Math.min(end, range.end) }
    if (section?.shot) shots.push({ ...span, ...userShot(song, section, section.shot) })
    else shots.push({ ...span, from: poses[pose], to: moveEnd(poses[pose], seed) })
  }

  // No flash shot at the range edges, unless it is all of a part the user framed.
  const flash = ({ start, end, move }: Shot): boolean =>
    end - start < MIN_EDGE_SHOT && !(move && start <= move.start && end >= move.end)
  if (shots.length > 1 && flash(shots[0])) {
    shots.shift()
    shots[0].start = range.start
  }
  const last = shots.length - 1
  if (last > 0 && flash(shots[last])) {
    shots.pop()
    shots[last - 1].end = range.end
  }
  return shots
}

/** The user's shot of a section, moving from its first beat to its last (or the song's end). */
function userShot(
  song: Song,
  section: Section,
  { from, to }: SectionShot
): Omit<Shot, 'start' | 'end'> {
  // The first beat may be before the audio, the last one after it.
  const start = Math.max(0, beatToSeconds(song.grid, section.start))
  const end = Math.min(beatToSeconds(song.grid, section.end), song.durationSec)
  return { from, to: to ?? from, move: { start, end } }
}

/** One static shot of a preset over the range. */
export function fixedShot(stage: Stage, preset: CameraPresetId, range: TimeRange): Shot[] {
  const p = cameraPresets(stage)[preset]
  return [{ start: range.start, end: range.end, from: p, to: p }]
}

/** Shots of the export camera over the range. */
export function exportShots(
  camera: ExportCamera,
  song: Song,
  stage: Stage,
  range: TimeRange
): Shot[] {
  return camera === 'realisateur' || camera === 'plans'
    ? directorShots(song, stage, range, camera === 'plans')
    : fixedShot(stage, camera, range)
}

const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k
})

/**
 * Camera at song time `t`: in the shot containing `t`, eased (smoothstep) from `from` at its
 * start to `to` at its end. Before the first shot it holds `from`, after the last `to`.
 */
export function cameraAt(shots: Shot[], t: number): CameraPreset {
  if (shots.length === 0) throw new Error('Aucun plan')
  let lo = 0
  let hi = shots.length - 1
  // Last shot starting at or before t.
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (shots[mid].start <= t) lo = mid
    else hi = mid - 1
  }
  const s = shots[lo]
  const { start, end } = s.move ?? s
  const span = end - start
  const u = span > 0 ? Math.min(1, Math.max(0, (t - start) / span)) : 1
  if (u <= 0 || s.from === s.to) return s.from
  if (u >= 1) return s.to
  const k = u * u * (3 - 2 * u)
  if (s.move) return blendPoses(s.from, s.to, k)
  return {
    position: lerp(s.from.position, s.to.position, k),
    target: lerp(s.from.target, s.to.target, k)
  }
}
