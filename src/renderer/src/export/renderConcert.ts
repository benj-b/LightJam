import type { Project, Song } from '@core/model/types'
import {
  ARRIVE_SEC,
  CLOSING_SEC,
  DIP_SEC,
  goneBy,
  OPENING_SEC,
  OUT_SEC,
  type Interlude
} from '@core/setlist/interlude'
import { sceneChanges } from '@core/setlist/sceneChange'
import type { SetlistSong } from '@core/setlist/setlist'
import { lastBeat, planEntering, planLeaving, planWalks } from '@core/setlist/walk'
import { beatToSeconds } from '@core/time/beatGrid'
import { publishSong, readSong, SKIP_REASONS, type ReadSong } from '../setlist/readSong'
import { setInterlude } from '../setlist/stageInterlude'
import { projectStore } from '../store/projectStore'
import { setlistStore } from '../store/setlistStore'
import { uiStore } from '../store/uiStore'
import { cameraPresets, type CameraPreset } from '../three/cameraPresets'
import { EXPORT_SAMPLE_RATE, fileRange } from './audioRange'
import { createConcertSound, type ConcertSound } from './concertSound'
import {
  defaultDeps as videoDeps,
  film,
  type FilmOptions,
  type MountedStage,
  type RenderResult,
  type RenderVideoDeps
} from './renderVideo'
import { cameraAt, exportShots, type ExportCamera, type Shot } from './shots'

export interface RenderConcertOptions extends FilmOptions {
  songs: SetlistSong[]
  camera: ExportCamera
  /** The musicians walk on before the first song, and off after the last one. */
  entrance?: boolean
  exit?: boolean
}

export interface RenderConcertDeps extends RenderVideoDeps {
  read(path: string): Promise<ReadSong>
  createSound(): ConcertSound
}

/** `skipped`: the songs passed over, and why. */
export type ConcertResult =
  (Extract<RenderResult, { status: 'done' }> & { skipped: string[] }) | { status: 'cancelled' }

const defaultDeps: RenderConcertDeps = {
  ...videoDeps,
  read: readSong,
  createSound: createConcertSound
}

/** A song ready to be filmed. */
interface Ready {
  index: number
  project: Project & { song: Song }
  frames: number
  shots: Shot[]
  /** Until it is put in the concert. */
  sound: AudioBuffer | null
}

/**
 * Films the songs of a setlist one after the other, with what is between them, into the file
 * `sinkId` (see `film`). Everything follows the time in the video: a song lasts a whole number of
 * frames, and its sound starts with its first one. A song is read and decoded when its turn comes,
 * and takes the place of the open project in the store, which is given back at the end, whatever
 * happens. The sound of the open project is left where it is: nothing plays it meanwhile.
 */
export async function renderConcert(
  opts: RenderConcertOptions,
  deps: RenderConcertDeps = defaultDeps
): Promise<ConcertResult> {
  const { songs, fps, signal } = opts
  deps.pause()
  const { project: open } = projectStore.getState()
  const { playheadBeat } = uiStore.getState()
  const skipped: string[] = []
  const sound = deps.createSound()
  const audioFrame = (frame: number): number => Math.round((frame / fps) * EXPORT_SAMPLE_RATE)
  const framesOf = (sec: number): number => Math.max(1, Math.round(sec * fps))
  const breakAfter = (index: number): number => framesOf(songs[index].transition.sec)
  /** The last frame is all black: some players keep it on screen. */
  const lastFrames = framesOf(OUT_SEC) + 1
  const closing = opts.exit ? framesOf(CLOSING_SEC) : 0
  const opening = opts.entrance ? framesOf(OPENING_SEC - OUT_SEC) : 0

  let pose: CameraPreset
  /** Frames in all: those planned, and what the list says of the songs still to come. */
  let known = 0

  /**
   * Frames from the end of song `index` (with this many musicians) to the end of the video, from
   * what was read of the list.
   */
  const estimate = (index: number, projectMembers: number): number => {
    const { infos } = setlistStore.getState()
    let sum = 0
    let before = index
    let last = projectMembers
    for (let i = index + 1; i < songs.length; i++) {
      const info = infos[songs[i].id]
      if (info?.status !== 'ok') continue
      sum += breakAfter(before) + framesOf(info.durationSec)
      before = i
      last = info.members.length
    }
    return sum + lastFrames + (last > 0 ? closing : 0)
  }

  /** The first song from `index` that can be played. */
  const nextReady = async (index: number): Promise<Ready | null> => {
    for (let i = index; i < songs.length && !signal.aborted; i++) {
      const song = songs[i]
      const unreadable = { status: 'illisible', message: 'Impossible de lire le fichier.' } as const
      const file = await deps.read(song.path).catch(() => unreadable)
      publishSong(setlistStore, song, file)
      if (file.status !== 'ok') {
        skipped.push(`${song.title} : ${SKIP_REASONS[file.status]}`)
        continue
      }
      const { project, audio } = file
      const frames = framesOf(project.song.durationSec)
      try {
        const end = frames / fps
        const decoded = await deps.loadAudio(audio.bytes, ...fileRange(audio.trim, 0, end))
        const shots = exportShots(opts.camera, project.song, project.stage, { start: 0, end })
        return { index: i, project, frames, shots, sound: decoded }
      } catch {
        skipped.push(`${song.title} : ${SKIP_REASONS.muet}`)
      }
    }
    return null
  }

  /** The sound of a song, starting with the frame `at`. */
  const put = (song: Ready, at: number): void => {
    if (song.sound) sound.put(audioFrame(at), song.sound)
    song.sound = null
    sound.extend(audioFrame(at + song.frames))
  }

  const wide = opts.camera === 'realisateur' || opts.camera === 'plans'

  async function* frames(stage: MountedStage, first: Ready): AsyncGenerator<void> {
    let song: Ready | null = first
    /** Frame about to be drawn. */
    let now = 0
    if (opening > 0 && first.project.members.length > 0) {
      // The empty stage comes out of the dark, and they walk on.
      const clock = (): number => OUT_SEC + now / fps
      const start = clock() + opening / fps
      const { walks } = planEntering(first.project, OUT_SEC, start - ARRIVE_SEC)
      const base: Interlude = {
        kind: 'tamisee',
        color: first.project.song.mainColor,
        darkFrom: OUT_SEC - DIP_SEC,
        changed: OUT_SEC,
        start: null,
        walks,
        left: null
      }
      setInterlude(base, clock)
      if (wide) pose = cameraPresets(first.project.stage).face
      for (let i = 0; i < opening; i++) {
        stage.api.renderAt(0, now / fps)
        now++
        yield
      }
      setInterlude({ ...base, start }, clock)
    }
    while (song) {
      const { project, shots } = song
      for (let i = 0; i < song.frames; i++) {
        pose = cameraAt(shots, i / fps)
        stage.api.renderAt(i / fps, now / fps)
        now++
        yield
      }
      const next = await nextReady(song.index + 1)
      if (signal.aborted) return
      const off = !next && closing > 0 && project.members.length > 0
      const count = next ? breakAfter(song.index) : lastFrames + (off ? closing : 0)
      const zero = now
      const end = zero + count + (next?.frames ?? 0)
      known = end + (next ? estimate(next.index, next.project.members.length) : 0)
      sound.extend(audioFrame(zero + count))
      if (next) {
        put(next, zero + count)
      }

      // Between the two: the same steps as in the app (setlistRunner), at set times.
      const { kind, leave } = next
        ? songs[song.index].transition
        : { kind: off ? ('tamisee' as const) : ('noir' as const), leave: undefined }
      const noir = kind === 'noir'
      /** When the musicians are all off the stage; null when they stay. */
      const gone = off ? closing / fps : leave && !noir ? goneBy(count / fps) : null
      const change = Math.max(OUT_SEC, gone ?? 0)
      const beat = lastBeat(project.song)
      const held = Math.max(0, beatToSeconds(project.song.grid, beat))
      const arrive = count / fps - ARRIVE_SEC
      const plan = (from: number): ReturnType<typeof planWalks> =>
        gone === null
          ? planWalks({ project, beat }, next!.project, from, arrive)
          : planEntering(next!.project, from, arrive)
      const shows = next !== null && (sceneChanges(project, next.project) || plan(change).jumps)
      let interlude: Interlude = {
        kind,
        color: next?.project.song.mainColor ?? null,
        darkFrom: noir ? 0 : off ? gone : shows ? change - DIP_SEC : null,
        changed: null,
        start: null,
        walks: gone === null ? new Map() : planLeaving({ project, beat }, ARRIVE_SEC, gone),
        left: { project, beat }
      }
      const show = (patch: Partial<Interlude>): void => {
        interlude = { ...interlude, ...patch }
        setInterlude(interlude, () => (now - zero) / fps)
      }
      show({})
      if (wide && !noir) pose = cameraPresets(project.stage).face
      for (let i = 0; i < count; i++) {
        if (next && interlude.changed === null && i / fps >= change) {
          projectStore.setState({ project: next.project })
          await stage.api.settled(next.project)
          show({
            changed: i / fps,
            left: interlude.darkFrom === null ? interlude.left : null,
            walks: noir ? new Map() : plan(i / fps).walks
          })
          pose = wide && !noir ? cameraPresets(next.project.stage).face : cameraAt(next.shots, 0)
        }
        stage.api.renderAt(interlude.changed === null ? held : 0, now / fps)
        now++
        yield
      }
      show({ start: count / fps })
      song = next
    }
  }

  try {
    let drawing: AsyncGenerator<void> | null = null
    let first: Ready | null = null
    const result = await film(opts, deps, async () => {
      first = await nextReady(0)
      if (!first) {
        if (!signal.aborted) throw new Error('Aucun morceau de la setlist ne peut être lu')
        return { audio: null, camera: () => pose, total: () => 0, draw: () => false }
      }
      const { members } = first.project
      const start = members.length > 0 ? opening : 0
      known = start + first.frames + estimate(first.index, members.length)
      sound.extend(audioFrame(start))
      put(first, start)
      setInterlude(null)
      projectStore.setState({ project: first.project })
      pose = cameraAt(first.shots, 0)
      return {
        audio: sound,
        camera: () => pose,
        total: () => known,
        draw: async (stage) => {
          drawing ??= frames(stage, first!)
          return !(await drawing.next()).done
        }
      }
    })
    return result.status === 'done' ? { ...result, skipped } : result
  } finally {
    setInterlude(null)
    projectStore.setState({ project: open })
    uiStore.getState().setPlayhead(playheadBeat)
  }
}
