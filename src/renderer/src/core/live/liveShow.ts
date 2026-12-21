import type { Beat, Section, Song } from '../model/types'
import { bpmAt, feltRatioAt, secondsToBeat } from '../time/beatGrid'

/** A received tempo this far from the planned one (as a share of it) is not the song's. */
const TOLERANCE = 0.2
/** A free section waits this far before its end, on its own last image. */
const HOLD: Beat = 1e-3
/**
 * Two presses closer than this are one: a bounce must neither leave a free section just entered
 * nor restart a part.
 */
const BOUNCE_MS = 1000
/** The tempo kept when none is usable is that of the last beats, this many at most. */
const KEPT_BEATS = 16
/** The planned tempo is read again at least this often, in beats. */
const STEP: Beat = 1

/** `pret`: before the start. `attend`: at the end of a free section, until the next press. */
export type LivePhase = 'pret' | 'joue' | 'attend' | 'fini'

/**
 * Where the tempo in use comes from. `recu`: received. `ignore`: one is received but it is not
 * the song's. `garde`: none now, the last good one goes on. `timeline`: none since the start.
 */
export type TempoSource = 'recu' | 'ignore' | 'garde' | 'timeline'

export interface LiveState {
  phase: LivePhase
  beat: Beat
  /** Index in `sections`; -1 outside all of them. */
  section: number
  /** Section a realignment goes to now; null without any. */
  target: number | null
  /** Tempo in use, and the one planned here, in beats of the timeline. */
  bpm: number
  planned: number
  source: TempoSource
}

export interface LiveShow {
  /** The song's sections, in order. */
  sections: readonly Section[]
  /** Starts the song, or leaves a free section. Nothing in the middle of the others. */
  start(ms: number): void
  /** Goes to the nearest section start, or leaves a free section. */
  realign(ms: number): void
  /** Back to the beginning, waiting for the start. */
  stop(): void
  /** Moves on to time `ms`, at the received tempo (null: none that holds). */
  advance(ms: number, received: number | null): void
  state(): LiveState
}

/**
 * The received tempo as the song's: itself, its half or its double, whichever is near the
 * planned one; null when none is.
 */
export function matchTempo(received: number, planned: number): number | null {
  for (const factor of [1, 0.5, 2]) {
    const bpm = received * factor
    if (Math.abs(bpm / planned - 1) <= TOLERANCE) return bpm
  }
  return null
}

/** Moves through a song with the time, at a tempo received from outside. */
export function createLiveShow(song: Song): LiveShow {
  const { grid } = song
  const sections = [...song.sections].sort((a, b) => a.start - b.start)
  // The band starts the song, not the silence before it.
  const opening = sections.find((s) => s.kind !== 'silence') ?? sections[0]
  const startBeat = opening?.start ?? 0
  const endBeat = sections[sections.length - 1]?.end ?? secondsToBeat(grid, song.durationSec)

  let phase: LivePhase = 'pret'
  let beat = startBeat
  let lastMs = 0
  let pressMs = 0
  /** Tempo in use over the planned one: how much faster the band plays. */
  let ratio = 1
  /** That of the last beats played at a received tempo, one value per beat. */
  const recent: number[] = []
  let sinceSample = 0
  let heard = false
  let source: TempoSource = 'timeline'

  /** Tempo of the grid itself: a half-time feel does not change the beats counted. */
  const plannedAt = (b: Beat): number => bpmAt(grid, b) / feltRatioAt(grid, b)
  const sectionAt = (b: Beat): number => {
    let found = -1
    sections.forEach((s, i) => {
      if (s.start <= b && b < s.end) found = i
    })
    // The last beat of the song still belongs to its last section.
    return found === -1 && sections.length > 0 && b >= endBeat ? sections.length - 1 : found
  }
  const target = (): number | null => {
    if (sections.length === 0) return null
    const i = sectionAt(beat)
    if (i !== -1 && sections[i].free && i + 1 < sections.length) return i + 1
    let best = 0
    sections.forEach((s, k) => {
      if (Math.abs(s.start - beat) < Math.abs(sections[best].start - beat)) best = k
    })
    return best
  }
  const goTo = (b: Beat, ms: number): void => {
    beat = b
    phase = 'joue'
    lastMs = ms
    pressMs = ms
  }
  const inFree = (): boolean => {
    const i = sectionAt(beat)
    return i !== -1 && sections[i].free && i + 1 < sections.length
  }
  /** Next section, from a free one. */
  const leaveFree = (ms: number): void => {
    if (ms - pressMs >= BOUNCE_MS) goTo(sections[sectionAt(beat) + 1].start, ms)
  }

  /** The usual ratio: a tempo only passed through, or one odd beat, does not count. */
  const usual = (): number => {
    const sorted = [...recent].sort((a, b) => a - b)
    const cut = Math.floor(sorted.length / 4)
    const middle = sorted.slice(cut, sorted.length - cut)
    return middle.reduce((sum, r) => sum + r, 0) / middle.length
  }

  const tempo = (received: number | null): number => {
    const planned = plannedAt(beat)
    const matched = received === null ? null : matchTempo(received, planned)
    if (matched !== null) {
      ratio = matched / planned
      heard = true
      source = 'recu'
      return matched
    }
    source = received !== null ? 'ignore' : heard ? 'garde' : 'timeline'
    if (recent.length > 0) ratio = usual()
    return planned * ratio
  }

  /** Remembers the tempo just followed during `ms`. */
  const remember = (ms: number): void => {
    if (source !== 'recu') return
    const beatMs = 60000 / plannedAt(beat)
    sinceSample = Math.min(sinceSample + ms, beatMs * KEPT_BEATS)
    if (recent.length === 0) recent.push(ratio)
    for (; sinceSample >= beatMs; sinceSample -= beatMs) {
      recent.push(ratio)
      if (recent.length > KEPT_BEATS) recent.shift()
    }
  }

  return {
    sections,
    start(ms) {
      if (phase === 'pret' || phase === 'fini') {
        goTo(startBeat, ms)
      } else if (inFree()) leaveFree(ms)
    },
    realign(ms) {
      if (phase === 'pret' || phase === 'fini') return
      if (inFree()) leaveFree(ms)
      else if (ms - pressMs >= BOUNCE_MS) {
        const i = target()
        if (i !== null) goTo(sections[i].start, ms)
      }
    },
    stop() {
      phase = 'pret'
      beat = startBeat
    },
    advance(ms, received) {
      let left = ms - lastMs
      // A MIDI message may be a little older than the last frame.
      if (phase === 'joue' && left < 0) return
      lastMs = ms
      if (phase !== 'joue') {
        tempo(received)
        remember(Math.max(0, left))
        return
      }
      do {
        const rate = tempo(received) / 60000
        const i = sectionAt(beat)
        const free = inFree()
        const end = free ? sections[i].end - HOLD : endBeat
        const next = Math.min(beat + Math.min(left * rate, STEP), end)
        const spent = (next - beat) / rate
        left -= spent
        remember(spent)
        beat = Math.max(beat, next)
        if (beat >= end) {
          phase = free ? 'attend' : 'fini'
          return
        }
      } while (left > 1e-9)
    },
    state() {
      const planned = plannedAt(beat)
      return {
        phase,
        beat,
        section: sectionAt(beat),
        target: target(),
        bpm: planned * ratio,
        planned,
        source
      }
    }
  }
}
