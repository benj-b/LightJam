import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises'
import { join } from 'path'

/** A copy left behind: what the user is told before taking it back. */
export interface FoundCopy {
  id: string
  name: string
  /** Milliseconds since 1970. */
  savedAt: number
}

export interface TakenCopy {
  /** A .show file whose audio is empty: the sound comes apart. */
  show: Uint8Array
  sound: Uint8Array | null
  /** The file the project came from; null when it had none, or when it has changed since. */
  path: string | null
}

export interface CopyToKeep {
  show: Uint8Array
  /** The song audio, or 'same' as in the previous copy: it is far bigger than the rest. */
  sound: Uint8Array | 'same' | null
  name: string
  path: string | null
}

/** Written last, in one go: a copy is the one its card tells, whatever was being written. */
interface Card {
  pid: number
  name: string
  path: string | null
  savedAt: number
  show: string
  sound: string | null
}

export interface WorkingCopies {
  keep(copy: CopyToKeep): Promise<void>
  /** The work is saved, or given up on purpose: its copy goes. */
  drop(): Promise<void>
  /** True when the work of this window has a copy. */
  kept(): Promise<boolean>
  /** The latest copy nobody is working on any more. */
  find(): Promise<FoundCopy | null>
  /** Gives a found copy, which becomes the one of this window; null when it is gone. */
  take(id: string): Promise<TakenCopy | null>
  forget(id: string): Promise<void>
  /** Resolves once everything asked so far is done. */
  idle(): Promise<void>
}

interface Options {
  dir: string
  pid: number
  /** True when a process of that number runs now. */
  isRunning(pid: number): boolean
  /** When the computer started, in milliseconds since 1970. */
  startedAt: number
  now(): number
}

const CARD = 'copie.json'
const ID = /^[\w-]+$/
/** `<time>-<pid>`, as `keep` names its folder. */
const FOLDER = /^\d+-(\d+)$/

function readCard(text: string): Card | null {
  try {
    const c = JSON.parse(text) as Card
    const fine =
      Number.isInteger(c.pid) &&
      typeof c.name === 'string' &&
      Number.isFinite(c.savedAt) &&
      (c.path === null || typeof c.path === 'string') &&
      ID.test(c.show) &&
      (c.sound === null || ID.test(c.sound))
    return fine ? c : null
  } catch {
    return null
  }
}

/**
 * Copies of the work not saved yet, one folder per window under `dir`. Several LightJam may run
 * at once: a copy is left alone as long as the one that wrote it still runs.
 */
export function createWorkingCopies(o: Options): WorkingCopies {
  let own: string | null = null
  let last: Promise<unknown> = Promise.resolve()

  /** One at a time, in the order asked: a drop never overtakes the copy it is about. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = last.then(work, work)
    last = run.catch(() => {})
    return run
  }

  const folder = (id: string): string => join(o.dir, id)
  const cardOf = (id: string): Promise<Card | null> =>
    readFile(join(folder(id), CARD), 'utf8').then(readCard, () => null)
  const remove = (id: string): Promise<void> => rm(folder(id), { recursive: true, force: true })

  /** A number in use may be another program's, given again since the computer restarted. */
  const inUse = (id: string, card: Card): boolean =>
    id !== own && card.pid !== o.pid && card.savedAt >= o.startedAt && o.isRunning(card.pid)

  async function writeCard(id: string, card: Card): Promise<void> {
    const target = join(folder(id), CARD)
    await writeFile(`${target}.new`, JSON.stringify(card))
    await rename(`${target}.new`, target)
  }

  async function unchangedSince(path: string, savedAt: number): Promise<boolean> {
    return stat(path).then(
      (s) => s.isFile() && s.mtimeMs <= savedAt,
      () => false
    )
  }

  return {
    keep: ({ show, sound, name, path }) =>
      inTurn(async () => {
        const savedAt = o.now()
        const id = own ?? `${savedAt}-${o.pid}`
        const before = own ? await cardOf(own) : null
        if (sound === 'same' && !before) throw new Error('Copie sans son')
        await mkdir(folder(id), { recursive: true })
        own = id
        const card: Card = {
          pid: o.pid,
          name,
          path,
          savedAt,
          show: `projet-${savedAt}`,
          sound: sound === 'same' ? before!.sound : sound && `son-${savedAt}`
        }
        await writeFile(join(folder(id), card.show), show)
        if (sound && sound !== 'same') await writeFile(join(folder(id), card.sound!), sound)
        await writeCard(id, card)
        const useful = new Set([CARD, card.show, card.sound])
        for (const f of await readdir(folder(id))) {
          if (!useful.has(f)) await rm(join(folder(id), f), { force: true })
        }
      }),

    drop: () =>
      inTurn(async () => {
        if (own) await remove(own)
        own = null
      }),

    kept: () => inTurn(async () => own !== null && (await cardOf(own)) !== null),

    find: () =>
      inTurn(async () => {
        const ids = await readdir(o.dir).catch(() => [])
        let found: FoundCopy | null = null
        for (const id of ids) {
          const card = await cardOf(id)
          if (!card) {
            // Stopped while writing its very first copy: nothing to give back.
            const pid = Number(FOLDER.exec(id)?.[1] ?? o.pid)
            if (pid !== o.pid && !o.isRunning(pid)) await remove(id)
            continue
          }
          if (inUse(id, card)) continue
          if (!found || card.savedAt > found.savedAt) {
            found = { id, name: card.name, savedAt: card.savedAt }
          }
        }
        return found
      }),

    take: (id) =>
      inTurn(async () => {
        const card = ID.test(id) ? await cardOf(id) : null
        if (!card || inUse(id, card)) return null
        const show = new Uint8Array(await readFile(join(folder(id), card.show)))
        const sound = card.sound
          ? new Uint8Array(await readFile(join(folder(id), card.sound)))
          : null
        const path = card.path && (await unchangedSince(card.path, card.savedAt)) ? card.path : null
        await writeCard(id, { ...card, pid: o.pid })
        own = id
        return { show, sound, path }
      }),

    forget: (id) =>
      inTurn(async () => {
        if (!ID.test(id)) return
        const card = await cardOf(id)
        if (card && inUse(id, card)) return
        await remove(id)
        if (own === id) own = null
      }),

    idle: () => inTurn(async () => {})
  }
}
