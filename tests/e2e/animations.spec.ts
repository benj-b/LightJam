import { test, expect, _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clickTrackWav } from './helpers'

let app: ElectronApplication
let page: Page
let tmpDir: string

interface Point {
  x: number
  y: number
}
interface StageHook {
  ids(kind: 'member' | 'fixture'): string[]
  screenPosition(kind: 'member' | 'fixture', id: string): Point | null
  memberAnimatedPosition(memberId: string): Point | null
  secondInstrumentPosition(memberId: string): Point | null
}
type HookPoint = 'base' | 'animated' | 'keyboard'

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })
const library = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Bibliothèque' })
const plays = (): ReturnType<Page['getByRole']> =>
  inspector().getByRole('combobox', { name: 'Joue', exact: true })
const sections = (): ReturnType<Page['locator']> => page.locator('.scene-drawer .tl-section')
const transport = (): ReturnType<Page['locator']> => page.locator('.tb-transport')

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** Client px of a member's base position, animated body or second instrument (null if none). */
function hookPoint(what: HookPoint, id: string): Promise<Point | null> {
  return page.evaluate(
    ([w, i]) => {
      const h = (window as unknown as { __lightjamStage?: StageHook }).__lightjamStage
      if (!h) return null
      if (w === 'base') return h.screenPosition('member', i)
      if (w === 'animated') return h.memberAnimatedPosition(i)
      return h.secondInstrumentPosition(i)
    },
    [what, id] as [HookPoint, string]
  )
}

async function point(what: HookPoint, id: string): Promise<Point> {
  await expect.poll(() => hookPoint(what, id)).not.toBeNull()
  return (await hookPoint(what, id))!
}

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Metres between the member's base point and its keyboard top (left side: 0.9 m to the side,
 * 0.2 m forward, about level). Their projected distance gives the scale of the view at the
 * member, to turn client px into approximate metres.
 */
const SPAN_M = 0.92
/** Approximate metres between two client points near the member. */
const metres = (a: Point, b: Point, spanPx: number): number => (dist(a, b) / spanPx) * SPAN_M

/** « CANVAS » when the point is on the 3D view itself, else what covers it. */
function whatIsAt(at: Point): Promise<string> {
  return page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    return el?.tagName === 'CANVAS' ? 'CANVAS' : `${el?.tagName}.${el?.className}`
  }, at)
}

const ruler = async (): Promise<{ x: number; y: number; width: number; height: number }> =>
  (await page.locator('.scene-drawer [data-ruler]').boundingBox())!

/**
 * Middle of the part of a section shown in the timeline (a section may run past its right
 * edge): `x` for the ruler, `y` for the section itself. Clicks go through `page.mouse` so that
 * no « scroll into view » shifts the timeline.
 */
async function visibleMiddle(section: ReturnType<Page['locator']>): Promise<Point> {
  const box = (await section.boundingBox())!
  const r = await ruler()
  const left = Math.max(box.x, r.x)
  const right = Math.min(box.x + box.width, r.x + r.width)
  expect(right - left).toBeGreaterThan(40)
  return { x: (left + right) / 2, y: box.y + box.height / 2 }
}

/** Selects a section by pressing its visible part. */
async function selectSection(section: ReturnType<Page['locator']>): Promise<void> {
  const at = await visibleMiddle(section)
  await page.mouse.click(at.x, at.y)
}

/** Puts the playhead in the middle of a section's visible part by clicking the ruler above it. */
async function seekIntoSection(section: ReturnType<Page['locator']>): Promise<void> {
  const { x } = await visibleMiddle(section)
  const r = await ruler()
  await page.mouse.click(x, r.y + r.height / 2)
}

/** Drops keyboard focus so that Ctrl+Z reaches the application, not a field. */
const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

const drawerButton = (): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name: /(Masquer|Afficher) la timeline/ })

async function showTimeline(open: boolean): Promise<void> {
  const label = (await drawerButton().textContent()) ?? ''
  if (label.includes('Masquer') !== open) await drawerButton().click()
}

let memberId = ''

// The drag test goes on from the project built by the first test.
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-animations-'))
  app = await electron.launch({ args: [mainEntry] })
  page = await app.firstWindow()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})

test.afterAll(async () => {
  try {
    await app?.close()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('« Joue » per section: the guitarist moves to the keyboard in that section only', async () => {
  test.setTimeout(120_000)
  const wavPath = path.join(tmpDir, 'click.wav')
  fs.writeFileSync(wavPath, clickTrackWav())
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')

  // 1. The click song.
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, wavPath)
  await fileMenu('Importer un morceau…')
  const questions = page.getByRole('dialog', { name: 'Le morceau' })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill('Clics')
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  await expect(kit).toBeVisible({ timeout: 30_000 })
  await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(kit).toBeHidden()
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')

  // 2. A guitarist with a keyboard on the left.
  await page
    .getByRole('toolbar', { name: 'Outils' })
    .getByRole('button', { name: 'Groupe' })
    .click()
  await library().getByLabel('Nom du membre').fill('Gui')
  await library().getByRole('combobox', { name: 'Instrument', exact: true }).selectOption('guitare')
  await library().getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click()
  await inspector()
    .getByRole('combobox', { name: 'Second instrument', exact: true })
    .selectOption('clavier')
  await expect(inspector().getByRole('combobox', { name: 'Côté', exact: true })).toHaveValue(
    'gauche'
  )
  memberId = (
    await page.evaluate(() =>
      (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.ids('member')
    )
  )[0]

  // 3. Second section: « Joue » Clavier.
  // The click song is one section: cut it in two, at 40 % of the visible timeline.
  await showTimeline(true)
  await expect(sections()).toHaveCount(1, { timeout: 30_000 })
  const r = await ruler()
  const whole = (await sections().first().boundingBox())!
  await page.mouse.click(r.x + r.width * 0.4, whole.y + whole.height / 2, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Couper ici' }).click()
  await expect(sections()).toHaveCount(2)
  const second = sections().nth(1)
  await selectSection(second)
  await expect(plays()).toHaveValue('guitare')
  await expect(plays().locator('option')).toHaveText(['Guitare', 'Clavier'])
  await plays().selectOption('clavier')
  await expect(plays()).toHaveValue('clavier')

  // 4. Playhead inside that section (past its first beat): the body stands at the keyboard.
  const base = await point('base', memberId)
  const keyboard = await point('keyboard', memberId)
  const span = dist(base, keyboard)
  expect(span).toBeGreaterThan(20)
  await seekIntoSection(second)
  await expect
    .poll(async () => metres(await point('animated', memberId), keyboard, span))
    .toBeLessThan(0.4)

  // 5. Back into the first section: the body is back around its base position (a guitarist who
  // does not sing moves up to 0.25 m from it in medium and high sections), away from the keyboard.
  await seekIntoSection(sections().nth(0))
  await expect
    .poll(async () => metres(await point('animated', memberId), base, span))
    .toBeLessThan(0.3)
  expect(metres(await point('animated', memberId), keyboard, span)).toBeGreaterThan(0.6)

  // 6. Ctrl+Z gives « Guitare » back.
  await blurFocus()
  await page.keyboard.press('Control+z')
  await expect(plays()).toHaveValue('guitare')
})

test('dragging a member while the song plays moves its base position by the drag only', async () => {
  test.setTimeout(60_000)
  // The guitarist plays the keyboard in the second section: its body is away from its base.
  const second = sections().nth(1)
  await showTimeline(true)
  await selectSection(second)
  await plays().selectOption('clavier')
  await expect(plays()).toHaveValue('clavier')
  await seekIntoSection(second)
  await blurFocus()
  await showTimeline(false)
  const base0 = await point('base', memberId)
  const keyboard = await point('keyboard', memberId)
  const span = dist(base0, keyboard)

  await transport().getByRole('button', { name: 'Lecture' }).click()
  await expect(transport().getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect
    .poll(async () => metres(await point('animated', memberId), keyboard, span))
    .toBeLessThan(0.4)
  const grab = await point('animated', memberId)
  expect(await whatIsAt(grab), `body at (${grab.x}, ${grab.y})`).toBe('CANVAS')

  const dx = 80
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(grab.x + (dx * i) / 8, grab.y)
  await page.mouse.up()
  await transport().getByRole('button', { name: 'Pause' }).click()
  await expect(transport().getByRole('button', { name: 'Lecture' })).toBeVisible()

  // The stored base (selection ring, handle) moved by about the drag, without the body offset.
  await expect.poll(async () => (await point('base', memberId)).x).not.toBe(base0.x)
  const base1 = await point('base', memberId)
  // With the body offset (~0.9 m toward the keyboard) added, it would be ~1 span further.
  expect(Math.abs(base1.x - base0.x - dx)).toBeLessThan(0.25 * span)
  expect(Math.abs(base1.y - base0.y)).toBeLessThan(0.25 * span)
})
