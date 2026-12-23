import type { HelpSection, HelpTopic } from './content'

/** A piece of a help text: plain, quoting the app (`ui`), or a key (`key`). */
export interface HelpPart {
  kind: 'text' | 'ui' | 'key'
  text: string
}

const MARKS = /\*\*(.+?)\*\*|\[\[(.+?)\]\]/g

export function helpParts(source: string): HelpPart[] {
  const parts: HelpPart[] = []
  const text = (from: number, to?: number): void => {
    const plain = source.slice(from, to)
    if (plain) parts.push({ kind: 'text', text: plain })
  }
  let at = 0
  for (const m of source.matchAll(MARKS)) {
    text(at, m.index)
    parts.push(m[1] ? { kind: 'ui', text: m[1] } : { kind: 'key', text: m[2] })
    at = m.index + m[0].length
  }
  text(at)
  return parts
}

/** Every text of a topic, title excluded. */
export function helpTexts(t: HelpTopic): string[] {
  return [...(t.intro ? [t.intro] : []), ...(t.steps ?? []), ...(t.points ?? [])]
}

/** Without capitals, accents nor marks: « Éventail » is found with « event ». */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/₂/g, '2')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]|\*\*|\[\[|\]\]/g, '')
}

/** Words that say nothing of what is looked for. */
const EMPTY = new Set(
  'a ai au aux avec ce comment dans de des du en est et faire fais fait faut il je la le les ma mes mon on ou par peut peux pour puis que quel quelle qui quoi sa ses si son sur un une veux'.split(
    ' '
  )
)

/**
 * The topics about `query`, best first; those with less than half of the words found elsewhere are
 * left out. A word counts more in the title than in the words of the topic, and more there than in
 * its text.
 */
export function searchHelp(sections: HelpSection[], query: string): HelpTopic[] {
  const all = plain(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w !== '')
  const useful = all.filter((w) => w.length > 1 && !EMPTY.has(w))
  const words = useful.length > 0 ? useful : all
  if (words.length === 0) return []
  // « lumières » finds « lumière », « seule » finds « seul ».
  const stems = words.map((w) => (w.length > 4 ? w.replace(/(es|[esx])$/, '') : w))
  const has = (text: string, stem: string): boolean =>
    text.split(/[^a-z0-9]+/).some((w) => w.startsWith(stem))

  const hits = sections
    .flatMap((s) => s.topics)
    .map((topic) => {
      const title = plain(topic.title)
      const other = plain(topic.words ?? '')
      const body = plain(helpTexts(topic).join(' '))
      const points = stems.map((w) =>
        has(title, w) ? 6 : has(other, w) ? 4 : has(body, w) ? 1 : 0
      )
      return {
        topic,
        found: points.filter((p) => p > 0).length,
        score: points.reduce<number>((a, b) => a + b, 0)
      }
    })
  const most = Math.max(...hits.map((h) => h.found))
  if (most === 0) return []
  return hits
    .filter((h) => h.found * 2 >= most)
    .sort((a, b) => b.score - a.score)
    .map((h) => h.topic)
}
