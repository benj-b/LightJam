/**
 * Local calibration of the structure detection against ear-annotated reference songs.
 *
 * Reads the folder given by LIGHTJAM_REFS (default `.superpowers/morceaux-test`): a
 * `reference.json` mapping each audio file name (WAV) to its annotated parts,
 * `[["m:ss", kind, note?], …]`, an entry of kind `fin` marking the end of the music. Keys starting
 * with `_` are comments. The folder holds no versioned data: this tool knows nothing about it.
 *
 * Run with `npm run calibrate`; it is not part of `npm test`.
 */
import { test } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join, resolve } from 'path'
import { decodeWav } from '@core/analysis/wav'
import { analyzeSong, type AnalysisResult } from '@core/analysis/analyzeSong'
import { isSectionKind } from '@core/model/sectionKinds'
import { barAt, barStartBeat, beatToSeconds, secondsToBeat } from '@core/time/beatGrid'

const REFS = resolve(process.env.LIGHTJAM_REFS ?? '.superpowers/morceaux-test')
/** A boundary is found within max(1 bar, 2 s). */
const TOLERANCE_SEC = 2
const END_KIND = 'fin'

type Entry = [string, string, string?]

interface RefBoundary {
  sec: number
  kind: string
}

function seconds(mmss: string): number {
  const [m, s] = mmss.split(':').map(Number)
  return m * 60 + s
}

function mmss(sec: number): string {
  const s = Math.max(0, sec)
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function loadReferences(): [string, Entry[]][] {
  const file = join(REFS, 'reference.json')
  if (!existsSync(file)) {
    throw new Error(
      `Aucune référence trouvée : ${file} est absent. Indiquez le dossier des morceaux de référence avec la variable LIGHTJAM_REFS.`
    )
  }
  const json = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  const songs = Object.entries(json).filter(
    (e): e is [string, Entry[]] => !e[0].startsWith('_') && Array.isArray(e[1])
  )
  const present = songs.filter(([name]) => existsSync(join(REFS, name)))
  if (present.length === 0) {
    throw new Error(`Aucun fichier audio de reference.json n’est présent dans ${REFS}.`)
  }
  for (const [name] of songs)
    if (!present.some(([n]) => n === name)) console.log(`(absent : ${name})`)
  return present
}

/** Bar length (s) of the grid at `sec`. */
function barSecAt(r: AnalysisResult, sec: number): number {
  const g = r.grid
  const last = g.beatTimes.length - 1
  const beat = Math.min(last, Math.max(0, Math.floor(secondsToBeat(g, sec))))
  const bar = barAt(g, beat).bar
  const a = Math.min(last, barStartBeat(g, bar))
  const b = Math.min(last, barStartBeat(g, bar + 1))
  return b > a ? beatToSeconds(g, b) - beatToSeconds(g, a) : TOLERANCE_SEC
}

function evaluate(name: string, entries: Entry[]): void {
  const audio = decodeWav(new Uint8Array(readFileSync(join(REFS, name))))
  const t0 = performance.now()
  const r = analyzeSong(audio)
  const elapsed = (performance.now() - t0) / 1000

  const end = entries.find((e) => e[1] === END_KIND)
  const endSec = end ? seconds(end[0]) : r.durationSec
  const refs: RefBoundary[] = entries
    .filter((e) => e[1] !== END_KIND)
    .map((e) => ({ sec: seconds(e[0]), kind: e[1] }))
    .filter((b) => b.sec > 0)
  const detected = r.sections.map((s) => ({
    sec: beatToSeconds(r.grid, s.start),
    name: s.name,
    kind: s.kind
  }))
  const tol = (sec: number): number => Math.max(TOLERANCE_SEC, barSecAt(r, sec))
  const interior = detected.slice(1).filter((d) => d.sec < endSec - tol(endSec))

  let found = 0
  let typed = 0
  let typable = 0
  const lines: string[] = []
  for (const ref of refs) {
    const near = interior
      .filter((d) => Math.abs(d.sec - ref.sec) <= tol(ref.sec))
      .sort((a, b) => Math.abs(a.sec - ref.sec) - Math.abs(b.sec - ref.sec))[0]
    if (near) found++
    const scorable = isSectionKind(ref.kind)
    if (near && scorable) {
      typable++
      if (near.kind === ref.kind) typed++
    }
    lines.push(
      `    ${mmss(ref.sec).padStart(5)} ${ref.kind.padEnd(12)} → ${
        near
          ? `${mmss(near.sec)} ${near.name}${scorable && near.kind !== ref.kind ? '  (type ≠)' : ''}`
          : 'manquée'
      }`
    )
  }
  const falses = interior.filter(
    (d) => !refs.some((ref) => Math.abs(d.sec - ref.sec) <= tol(ref.sec))
  )

  const out = [
    `\n== ${name}`,
    `  durée ${mmss(r.durationSec)}, ${r.bpm.toFixed(1)} BPM, ${r.tempoMarkers.length} marqueur(s) de tempo, analyse ${elapsed.toFixed(2)} s (${((elapsed * 360) / r.durationSec).toFixed(2)} s pour 6 min)`,
    `  coupures retrouvées : ${found} / ${refs.length}`,
    `  fausses coupures : ${falses.length}${falses.length ? ` (${falses.map((d) => mmss(d.sec)).join(', ')})` : ''}`,
    `  types corrects sur les coupures retrouvées : ${typed} / ${typable}`,
    '  référence → détection :',
    ...lines,
    '  sections détectées :',
    ...detected.map((d) => `    ${mmss(d.sec).padStart(5)} ${d.name} [${d.kind}]`)
  ]
  console.log(out.join('\n'))
}

test('calibration de la structure', () => {
  for (const [name, entries] of loadReferences()) evaluate(name, entries)
})
