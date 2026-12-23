import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { EFFECTS } from '@core/effects/registry'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { CROWD_MODES } from '@core/anim/crowdScenes'
import { SECTION_KINDS } from '@core/model/sectionKinds'
import { HELP } from '../../../src/renderer/src/ui/help/content'
import { helpParts, helpTexts, searchHelp } from '../../../src/renderer/src/ui/help/helpText'
import { TAB_LABELS } from '../../../src/renderer/src/ui/tabs/tabLabels'

const topics = HELP.flatMap((s) => s.topics)
const parts = topics.flatMap((t) => helpTexts(t).flatMap(helpParts))
const quoted = new Set(parts.filter((p) => p.kind === 'ui').map((p) => p.text))

/** Every text written in the code of the app, the help itself excluded. */
function appTexts(): Set<string> {
  const root = path.resolve(__dirname, '../../../src/renderer/src')
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (f) => /\.tsx?$/.test(f) && !/^ui[\\/]help[\\/]/.test(f)
  )
  const texts = new Set<string>()
  for (const f of files) {
    const code = readFileSync(path.join(root, f), 'utf8')
    const file = ts.createSourceFile(f, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteralLike(node)) texts.add(node.text)
      else if (ts.isJsxText(node))
        texts.add(
          node.text
            .replace(/&apos;/g, "'")
            .replace(/\s+/g, ' ')
            .trim()
        )
      ts.forEachChild(node, visit)
    }
    visit(file)
  }
  return texts
}

describe('help content', () => {
  it('every button, tab or field it quotes is written like that in the app', () => {
    const texts = appTexts()
    expect(quoted.size).toBeGreaterThan(100)
    expect([...quoted].filter((q) => !texts.has(q))).toEqual([])
  })

  it('has unique topics, whose links lead somewhere', () => {
    const ids = topics.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(topics.flatMap((t) => t.see ?? []).filter((id) => !ids.includes(id))).toEqual([])
    expect(topics.filter((t) => t.see?.includes(t.id))).toEqual([])
    expect(topics.filter((t) => helpTexts(t).length === 0)).toEqual([])
  })

  it('speaks of every tab, effect, light, kind of part and crowd', () => {
    const labels = [
      ...Object.values(TAB_LABELS),
      ...Object.values(EFFECTS).map((e) => e.label),
      ...Object.values(FIXTURE_TYPES).map((f) => f.label),
      ...SECTION_KINDS.map((k) => k.label),
      ...CROWD_MODES.map((m) => m.label)
    ]
    expect(labels.filter((l) => !quoted.has(l))).toEqual([])
  })

  it('leaves no mark in what is shown, and writes straight apostrophes', () => {
    expect(parts.filter((p) => /\*\*|\[\[|\]\]|’/.test(p.text))).toEqual([])
    expect(topics.filter((t) => /\*\*|\[\[|’/.test(t.title))).toEqual([])
  })
})

describe('help search', () => {
  const first = (q: string): string | undefined => searchHelp(HELP, q)[0]?.id
  const top = (q: string): string[] =>
    searchHelp(HELP, q)
      .slice(0, 3)
      .map((t) => t.id)

  it('answers questions asked with the words of the band', () => {
    expect(top('comment je fais si je veux contrôler une seule light ?')).toContain(
      'programmer-seul'
    )
    expect(top("Est ce qu'on peut faire un rendu d'une setlist entière ?")).toContain(
      'exporter-concert'
    )
    expect(top('changer la lyre du silence')).toContain('silence')
    expect(first('confettis')).toBe('pyro')
    expect(first('corriger bpm')).toBe('corriger-tempo')
    expect(top('la 3d est lente')).toContain('pb-lent')
  })

  it('ignores accents and capitals, and gives nothing for nothing', () => {
    expect(searchHelp(HELP, 'EVENTAIL').map((t) => t.id)).toEqual(['liste-effets'])
    expect(searchHelp(HELP, '  ')).toEqual([])
    expect(searchHelp(HELP, 'zzzz')).toEqual([])
  })
})
