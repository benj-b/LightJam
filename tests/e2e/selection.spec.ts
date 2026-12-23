import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { drawn, launchApp } from './helpers'

let app: ElectronApplication
let page: Page

interface Point {
  x: number
  y: number
}
interface StageHook {
  ids(kind: 'fixture'): string[]
  screenPosition(kind: 'fixture', id: string): Point | null
}

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })
const x = async (): Promise<number> =>
  parseFloat(
    (await inspector().getByLabel('Côté x (m)', { exact: true }).inputValue()).replace(',', '.')
  )
const fixtureIds = (): Promise<string[]> =>
  page.evaluate(() =>
    (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.ids('fixture')
  )
const at = async (id: string): Promise<Point> => {
  await drawn(page)
  const p = await page.evaluate(
    (i) =>
      (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.screenPosition(
        'fixture',
        i
      ),
    id
  )
  expect(p).not.toBeNull()
  return p!
}
const click = async (id: string, shift = false): Promise<void> => {
  const p = await at(id)
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.click(p.x, p.y)
  if (shift) await page.keyboard.up('Shift')
}

test.beforeAll(async () => {
  app = await launchApp()
  page = await app.firstWindow()
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})

test.afterAll(async () => {
  await app?.close()
})

test('several lights: moved together in the 3D, set, duplicated and deleted at once', async () => {
  await page
    .getByRole('toolbar', { name: 'Outils' })
    .getByRole('button', { name: 'Appareils' })
    .click()
  const library = page.getByRole('region', { name: 'Bibliothèque' })
  await library.getByRole('button', { name: 'Installer ce kit' }).first().click()
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click()
  await page.waitForFunction(
    () =>
      ((window as unknown as { __lightjamStage?: StageHook }).__lightjamStage?.ids('fixture')
        .length ?? 0) > 2
  )
  await page.waitForTimeout(800)
  const all = await fixtureIds()
  // Two lights that nothing covers on screen.
  const free: string[] = []
  for (const id of all) {
    const p = await at(id)
    const bare = await page.evaluate(
      (q) => document.elementFromPoint(q.x, q.y)?.tagName === 'CANVAS',
      p
    )
    if (!bare) continue
    await page.mouse.click(p.x, p.y)
    const alone = await inspector()
      .getByRole('heading', { name: 'Appareil', exact: true })
      .isVisible()
    if (alone) free.push(id)
    if (free.length === 2) break
  }
  expect(free).toHaveLength(2)
  const [a, b] = free
  await click(a)
  const xa = await x()
  await click(b)
  const xb = await x()

  await click(a, true)
  await expect(inspector().getByRole('heading', { name: '2 appareils' })).toBeVisible()
  const from = await at(a)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (i * (xa < 0 ? 60 : -60)) / 6, from.y)
  await page.mouse.up()
  await expect(inspector().getByRole('heading', { name: '2 appareils' })).toBeVisible()

  // An angle for both, then the copies.
  const tilt = inspector().getByLabel('Inclinaison (°)', { exact: true })
  await tilt.fill('-50')
  await tilt.press('Enter')
  await inspector().getByRole('button', { name: 'Dupliquer les 2 appareils' }).click()
  await expect.poll(async () => (await fixtureIds()).length).toBe(all.length + 2)
  await expect(tilt).toHaveValue('-50')
  await inspector().getByRole('button', { name: 'Supprimer les 2 appareils' }).click()
  await expect.poll(fixtureIds).toEqual(all)

  await click(a)
  const moved = (await x()) - xa
  expect(Math.abs(moved)).toBeGreaterThan(0.2)
  await click(b)
  expect((await x()) - xb).toBeCloseTo(moved, 2)
  await expect(tilt).toHaveValue('-50')

  // Deletion, copies, angle, move: one step each.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z')
  expect(await x()).toBeCloseTo(xb, 2)
  await expect(tilt).not.toHaveValue('-50')
  await click(a)
  expect(await x()).toBeCloseTo(xa, 2)
})

test('a light duplicated across the stage', async () => {
  const before = await fixtureIds()
  const side = inspector().getByLabel('Côté x (m)', { exact: true })
  const pan = inspector().getByLabel('Rotation (°)', { exact: true })
  // Somewhere its pair is not.
  await side.fill('-2.35')
  await side.press('Enter')
  await pan.fill('30')
  await pan.press('Enter')
  const mirror = inspector().getByRole('button', { name: 'Dupliquer en miroir' })
  await mirror.click()
  await expect.poll(async () => (await fixtureIds()).length).toBe(before.length + 1)
  await expect.poll(x).toBeCloseTo(2.35, 2)
  await expect(pan).toHaveValue('-30')
  // Its pair is there now.
  await expect(mirror).toBeDisabled()
  if (process.env.LIGHTJAM_SHOT) await page.screenshot({ path: process.env.LIGHTJAM_SHOT })
})
