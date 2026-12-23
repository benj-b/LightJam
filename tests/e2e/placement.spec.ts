import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import path from 'path'
import { drawn, launchApp } from './helpers'

let app: ElectronApplication
let page: Page

type Kind = 'member' | 'fixture'
interface Point {
  x: number
  y: number
}
interface StageHook {
  ids(kind: Kind): string[]
  screenPosition(kind: Kind, id: string): Point | null
  handlePosition(memberId: string): Point | null
}

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })

/** Value of a number field of the inspector (« 1,5 » → 1.5). */
async function field(label: string): Promise<number> {
  const text = await inspector().getByLabel(label, { exact: true }).inputValue()
  return parseFloat(text.replace(',', '.'))
}
const X = (): Promise<number> => field('Côté x (m)')
const Y = (): Promise<number> => field('Hauteur y (m)')
const Z = (): Promise<number> => field('Profondeur z (m)')
const ORIENTATION = (): Promise<number> => field('Orientation (°)')

/** Client position of the knob of a member's ring handle, or null when it is not shown. */
async function knobAt(memberId: string): Promise<Point | null> {
  await drawn(page)
  return page.evaluate(
    (i) =>
      (window as unknown as { __lightjamStage?: StageHook }).__lightjamStage?.handlePosition(i) ??
      null,
    memberId
  )
}

const cameraButton = (name: string): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name, exact: true })

async function ids(kind: Kind): Promise<string[]> {
  return page.evaluate(
    (k) => (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.ids(k),
    kind
  )
}

/** Client position of an item, checked to be on the bare 3D canvas (no panel over it). */
async function onScreen(kind: Kind, id: string): Promise<Point> {
  let p: Point | null = null
  await expect
    .poll(async () => {
      await drawn(page)
      p = await page.evaluate(
        ([k, i]) =>
          (window as unknown as { __lightjamStage?: StageHook }).__lightjamStage?.screenPosition(
            k,
            i
          ) ?? null,
        [kind, id] as [Kind, string]
      )
      return p
    })
    .not.toBeNull()
  const at = p as unknown as Point
  expect(await whatIsAt(at), `${kind} ${id} at (${at.x}, ${at.y})`).toBe('CANVAS')
  return at
}

/** « CANVAS » when the point is on the 3D view itself, else what covers it. */
function whatIsAt(at: Point): Promise<string> {
  return page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    return el?.tagName === 'CANVAS' ? 'CANVAS' : `${el?.tagName}.${el?.className}`
  }, at)
}

/** Press at `from`, move by (dx, dy) in small steps, optionally press Escape, release. */
async function drag(from: Point, dx: number, dy: number, escape = false): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const steps = 8
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps)
  }
  if (escape) await page.keyboard.press('Escape')
  await page.mouse.up()
}

const clickAt = (p: Point): Promise<void> => page.mouse.click(p.x, p.y)

/** Drops keyboard focus so that Ctrl+Z reaches the application, not a field. */
const blurFocus = (): Promise<void> =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  app = await launchApp()
  page = await app.firstWindow()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})

test.afterAll(async () => {
  await app?.close()
})

test('drag members and fixtures in the Scène 3D view', async () => {
  // New project, Scène tab: one member and the beginner kit, from the library.
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  const tools = page.getByRole('toolbar', { name: 'Outils' })
  const library = page.getByRole('region', { name: 'Bibliothèque' })
  await tools.getByRole('button', { name: 'Groupe' }).click()
  await library.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await tools.getByRole('button', { name: 'Appareils' }).click()
  await library.getByRole('button', { name: 'Installer ce kit' }).first().click()
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click()
  // The timeline drawer would cover the front of the stage.
  const hideTimeline = page.getByRole('button', { name: /Masquer la timeline/ })
  if (await hideTimeline.isVisible()) await hideTimeline.click()
  await expect(cameraButton('Face')).toHaveAttribute('aria-pressed', 'true')

  const [memberId] = await ids('member')
  const fixtureIds = await ids('fixture')
  expect(memberId).toBeTruthy()
  expect(fixtureIds.length).toBeGreaterThan(0)

  // 1. Drag the member 80 px to the right: X changes, it stays selected, the camera stays put.
  await clickAt(await onScreen('member', memberId))
  await expect(inspector().getByText('Membre du groupe')).toBeVisible()
  const memberX0 = await X()
  await drag(await onScreen('member', memberId), 80, 0)
  await expect.poll(X).not.toBe(memberX0)
  expect(await X()).toBeGreaterThan(memberX0)
  await expect(inspector().getByText('Membre du groupe')).toBeVisible()
  await expect(cameraButton('Face')).toHaveAttribute('aria-pressed', 'true')

  // 2. One Ctrl+Z puts it back exactly.
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(X).toBe(memberX0)

  // 3. A hung fixture (front truss of the kit) moves along its bar: X changes, Y and Z do not.
  const hungId = fixtureIds[0]
  await clickAt(await onScreen('fixture', hungId))
  await expect(inspector().getByLabel('Accroche')).toHaveValue('pont')
  const [fx0, fy0, fz0] = [await X(), await Y(), await Z()]
  await drag(await onScreen('fixture', hungId), 80, 0)
  await expect.poll(X).not.toBe(fx0)
  expect(await X()).toBeGreaterThan(fx0)
  expect(await Y()).toBe(fy0)
  expect(await Z()).toBe(fz0)
  await expect(inspector().getByLabel('Accroche')).toHaveValue('pont')

  // 4. Escape during a drag: nothing is written.
  await clickAt(await onScreen('member', memberId))
  await expect(inspector().getByText('Membre du groupe')).toBeVisible()
  const memberX1 = await X()
  await drag(await onScreen('member', memberId), 80, 0, true)
  await page.waitForTimeout(200)
  expect(await X()).toBe(memberX1)
  await expect(cameraButton('Face')).toHaveAttribute('aria-pressed', 'true')

  // 5. The ring handle: only for a member selected alone; dragging its knob a quarter turn to
  // the right (seen from the audience) turns the member by 15° steps, in place; one Ctrl+Z.
  await clickAt(await onScreen('fixture', hungId))
  await expect(inspector().getByLabel('Accroche')).toHaveValue('pont')
  await page.waitForTimeout(200)
  expect(await knobAt(memberId)).toBeNull()
  await clickAt(await onScreen('member', memberId))
  await expect(inspector().getByText('Membre du groupe')).toBeVisible()
  await expect.poll(() => knobAt(memberId)).not.toBeNull()
  const knob = (await knobAt(memberId))!
  expect(await whatIsAt(knob), `knob at (${knob.x}, ${knob.y})`).toBe('CANVAS')
  const [mx0, mz0, turn0] = [await X(), await Z(), await ORIENTATION()]
  // The knob is in front of the member (facing the audience): 150 px right and 15 px up
  // brings the pointer roughly level with the member, to the right seen from the audience
  // (+x, positive angle).
  await drag(knob, 150, -15)
  await expect.poll(ORIENTATION).not.toBe(turn0)
  const turn1 = await ORIENTATION()
  expect(turn1 % 15).toBe(0)
  // About a quarter turn (90° in the default 1366×768 window).
  expect(turn1 - turn0).toBeGreaterThanOrEqual(45)
  expect(turn1 - turn0).toBeLessThanOrEqual(135)
  expect(await X()).toBe(mx0)
  expect(await Z()).toBe(mz0)
  await expect(inspector().getByText('Membre du groupe')).toBeVisible()
  await expect(cameraButton('Face')).toHaveAttribute('aria-pressed', 'true')
  // The handle follows the new orientation: the knob moved to the right.
  await expect.poll(async () => (await knobAt(memberId))!.x).toBeGreaterThan(knob.x + 10)
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(ORIENTATION).toBe(turn0)

  // 5a. A plain click on the knob changes nothing (no rotation, no undo entry).
  const knobClick = (await knobAt(memberId))!
  await clickAt(knobClick)
  await page.waitForTimeout(200)
  expect(await ORIENTATION()).toBe(turn0)
  // 5a'. A Z typed without Enter is kept when the member is dragged right away.
  const zField = inspector().getByLabel('Profondeur z (m)', { exact: true })
  const typedZ = mz0 + 0.5
  await zField.fill(String(typedZ).replace('.', ','))
  await drag(await onScreen('member', memberId), 40, 0)
  await expect.poll(async () => (await X()) !== mx0).toBe(true)
  expect(await Z()).toBe(typedZ)
  // Two entries: the typed Z, then the drag. Undo both.
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(X).toBe(mx0)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(Z).toBe(mz0)

  // 5b. A drummer: the knob sits beyond the kit and is drawn on top; it wins over the figure,
  // so dragging it turns the drummer in place.
  await inspector()
    .getByRole('combobox', { name: 'Instrument', exact: true })
    .selectOption('batterie')
  await expect(inspector().getByRole('combobox', { name: 'Instrument', exact: true })).toHaveValue(
    'batterie'
  )
  await expect.poll(async () => (await knobAt(memberId))?.y ?? 0).toBeGreaterThan(knob.y + 5)
  const drumKnob = (await knobAt(memberId))!
  expect(await whatIsAt(drumKnob), `knob at (${drumKnob.x}, ${drumKnob.y})`).toBe('CANVAS')
  await drag(drumKnob, 150, -15)
  await expect.poll(ORIENTATION).not.toBe(turn0)
  const drumTurn = await ORIENTATION()
  expect(drumTurn % 15).toBe(0)
  expect(drumTurn).toBeGreaterThan(turn0)
  expect(await X()).toBe(mx0)
  expect(await Z()).toBe(mz0)
  await blurFocus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(ORIENTATION).toBe(turn0)
  await expect(inspector().getByRole('combobox', { name: 'Instrument', exact: true })).toHaveValue(
    'batterie'
  )

  // 6. The camera still orbits when dragging in empty space.
  const canvas = (await page.locator('.scene-stage canvas').boundingBox())!
  const empty = { x: canvas.x + canvas.width * 0.3, y: canvas.y + canvas.height * 0.55 }
  expect(await whatIsAt(empty)).toBe('CANVAS')
  await drag(empty, 120, 0)
  await expect(cameraButton('Libre')).toHaveAttribute('aria-pressed', 'true')
})
