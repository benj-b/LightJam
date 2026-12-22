import { createEmptyProject } from '@core/model/defaults'
import type { Project } from '@core/model/types'
import { serializeShow } from '@core/project/fileFormat'
import { constantGrid } from '@core/time/beatGrid'

/** A project with a plain song at 120 BPM (or none), as the app would save it. */
export function showProject(song: { title?: string; durationSec?: number } | null): Project {
  const p = createEmptyProject('Test')
  if (!song) return p
  const durationSec = song.durationSec ?? 16
  p.song = {
    kind: 'compo', title: song.title ?? 'T', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec,
    grid: constantGrid(120, durationSec),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: durationSec * 2, free: false }],
    energyPerBeat: [], kicks: [], mode: 'mineur', genre: 'rock', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  return p
}

export function showBytes(song: Parameters<typeof showProject>[0]): Uint8Array {
  return serializeShow(showProject(song), song ? { name: 'a.wav', bytes: new Uint8Array([1, 2, 3]) } : null)
}
