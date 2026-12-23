import type { Project, Song } from '@core/model/types'
import { ARRIVE_SEC, DIP_SEC, OUT_SEC, type Interlude } from '@core/setlist/interlude'
import { sceneChanges } from '@core/setlist/sceneChange'
import type { SetlistSong } from '@core/setlist/setlist'
import { lastBeat, planWalks } from '@core/setlist/walk'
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

  let pose: CameraPreset
  /** Frames in all: those planned, and what the list says of the songs still to come. */
  let known = 0

  /** Frames from the end of song `index` to the end of the video, from what was read of the list. */
  const estimate = (index: number): number => {
    const { infos } = setlistStore.getState()
    let sum = 0
    let before = index
    for (let i = index + 1; i < songs.length; i++) {
      const info = infos[songs[i].id]
      if (info?.status !== 'ok') continue
      sum += breakAfter(before) + framesOf(info.durationSec)
      before = i
    }
    return sum + lastFrames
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
      const count = next ? breakAfter(song.index) : lastFrames
      const zero = now
      const end = zero + count + (next?.frames ?? 0)
      known = end + (next ? estimate(next.index) : 0)
      sound.extend(audioFrame(zero + count))
      if (next) {
        put(next, zero + count)
      }

      // Between the two: the same steps as in the app (setlistRunner), at set times.
      const { kind } = next ? songs[song.index].transition : { kind: 'noir' as const }
      const noir = kind === 'noir'
      const beat = lastBeat(project.song)
      const held = Math.max(0, beatToSeconds(project.song.grid, beat))
      const arrive = count / fps - ARRIVE_SEC
      const plan = (from: number): ReturnType<typeof planWalks> =>
        planWalks({ project, beat }, next!.project, from, arrive)
      const shows = next !== null && (sceneChanges(project, next.project) || plan(OUT_SEC).jumps)
      let interlude: Interlude = {
        kind,
        color: next?.project.song.mainColor ?? null,
        darkFrom: noir ? 0 : shows ? OUT_SEC - DIP_SEC : null,
        changed: null,
        start: null,
        walks: new Map(),
        left: { project, beat }
      }
      const show = (patch: Partial<Interlude>): void => {
        interlude = { ...interlude, ...patch }
        setInterlude(interlude, () => (now - zero) / fps)
      }
      show({})
      if (wide && !noir) pose = cameraPresets(project.stage).face
      for (let i = 0; i < count; i++) {
        if (next && interlude.changed === null && i / fps >= OUT_SEC) {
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
      known = first.frames + estimate(first.index)
      put(first, 0)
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
