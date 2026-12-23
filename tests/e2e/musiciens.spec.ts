import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { drawn, launchApp } from './helpers'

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
  secondInstrumentPosition(memberId: string): Point | null
  micPosition(memberId: string): Point | null
}
type HookPoint = 'secondInstrumentPosition' | 'micPosition'

const inspector = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Inspecteur' })
const library = (): ReturnType<Page['getByRole']> =>
  page.getByRole('region', { name: 'Bibliothèque' })

async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

async function memberIds(): Promise<string[]> {
  return page.evaluate(() =>
    (window as unknown as { __lightjamStage: StageHook }).__lightjamStage.ids('member')
  )
}

function whatIsAt(at: Point): Promise<string> {
  return page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    return el?.tagName === 'CANVAS' ? 'CANVAS' : `${el?.tagName}.${el?.className}`
  }, at)
}

/** Client position of a member, its second instrument or its mic, checked to be on the canvas. */
async function onScreen(what: 'member' | HookPoint, id: string): Promise<Point> {
  let p: Point | null = null
  await expect
    .poll(async () => {
      await drawn(page)
      p = await page.evaluate(
        ([w, i]) => {
          const h = (window as unknown as { __lightjamStage?: StageHook }).__lightjamStage
          if (!h) return null
          return w === 'member' ? h.screenPosition('member', i) : h[w as HookPoint](i)
        },
        [what, id] as [string, string]
      )
      return p
    })
    .not.toBeNull()
  const at = p as unknown as Point
  expect(await whatIsAt(at), `${what} ${id} at (${at.x}, ${at.y})`).toBe('CANVAS')
  return at
}

async function drag(from: Point, dx: number): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + (dx * i) / 8, from.y)
  await page.mouse.up()
}

const nameField = (): ReturnType<Page['getByLabel']> =>
  inspector().getByLabel('Nom', { exact: true })
const xField = async (): Promise<number> =>
  parseFloat(
    (await inspector().getByLabel('Côté x (m)', { exact: true }).inputValue()).replace(',', '.')
  )

async function addMember(name: string, instrument: string): Promise<void> {
  await page
    .getByRole('toolbar', { name: 'Outils' })
    .getByRole('button', { name: 'Groupe' })
    .click()
  await library().getByLabel('Nom du membre').fill(name)
  await library()
    .getByRole('combobox', { name: 'Instrument', exact: true })
    .selectOption(instrument)
  await library().getByRole('button', { name: 'Ajouter', exact: true }).click()
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click()
}

async function expectLook(): Promise<void> {
  const i = inspector()
  await expect(i.getByLabel('Chante aussi')).toBeChecked()
  await expect(i.getByRole('combobox', { name: 'Second instrument', exact: true })).toHaveValue(
    'clavier'
  )
  await expect(i.getByRole('combobox', { name: 'Côté', exact: true })).toHaveValue('gauche')
  await expect(i.getByRole('combobox', { name: 'Cheveux', exact: true })).toHaveValue('long')
  await expect(i.getByRole('combobox', { name: 'Barbe', exact: true })).toHaveValue('courte')
  await expect(
    i.getByRole('group', { name: 'Haut' }).getByRole('button', { name: 'Couleur 7' })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    i.getByRole('group', { name: 'Guitare' }).getByRole('combobox', { name: 'Modèle', exact: true })
  ).toHaveValue('explorer')
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-musiciens-'))
  app = await launchApp()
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

test('look, « chante aussi » and second instrument: edit, save, reopen, pick in the 3D view', async () => {
  const showPath = path.join(tmpDir, 'musiciens.show')
  await expect(page.getByRole('tab', { name: 'Scène' })).toHaveAttribute('aria-selected', 'true')
  const hideTimeline = page.getByRole('button', { name: /Masquer la timeline/ })
  if (await hideTimeline.isVisible()) await hideTimeline.click()

  // 1. A guitarist, set up from the inspector.
  await addMember('Gui', 'guitare')
  const i = inspector()
  await expect(nameField()).toHaveValue('Gui')
  await i.getByLabel('Chante aussi').check()
  await i.getByRole('combobox', { name: 'Second instrument', exact: true }).selectOption('clavier')
  await i.getByRole('combobox', { name: 'Cheveux', exact: true }).selectOption('long')
  await i.getByRole('combobox', { name: 'Barbe', exact: true }).selectOption('courte')
  await i.getByRole('group', { name: 'Haut' }).getByRole('button', { name: 'Couleur 7' }).click()
  await i
    .getByRole('group', { name: 'Guitare' })
    .getByRole('combobox', { name: 'Modèle', exact: true })
    .selectOption('explorer')
  await expectLook()

  // 2. Save, new project, reopen: every value is back.
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, showPath)
  await fileMenu('Enregistrer sous…')
  await expect.poll(() => fs.existsSync(showPath)).toBe(true)
  await fileMenu('Nouveau')
  await expect.poll(memberIds).toEqual([])
  await fileMenu('Ouvrir…')
  await expect.poll(async () => (await memberIds()).length).toBe(1)
  const [guiId] = await memberIds()
  const click = async (p: Point): Promise<void> => page.mouse.click(p.x, p.y)
  await click(await onScreen('member', guiId))
  await expect(nameField()).toHaveValue('Gui')
  await expectLook()

  // 3. A second member is selected on adding; pressing Gui's parts selects Gui.
  await addMember('Bob', 'basse')
  await expect(nameField()).toHaveValue('Bob')
  const bobId = (await memberIds()).find((m) => m !== guiId)!
  await click(await onScreen('secondInstrumentPosition', guiId))
  await expect(nameField()).toHaveValue('Gui')
  await click(await onScreen('member', bobId))
  await expect(nameField()).toHaveValue('Bob')
  await click(await onScreen('micPosition', guiId))
  await expect(nameField()).toHaveValue('Gui')

  // 4. Dragging the second instrument (Scène tab) moves its member, who stays selected.
  await click(await onScreen('member', bobId))
  await expect(nameField()).toHaveValue('Bob')
  const x0 = await (async () => {
    await click(await onScreen('member', guiId))
    return xField()
  })()
  await click(await onScreen('member', bobId))
  await drag(await onScreen('secondInstrumentPosition', guiId), 60)
  await expect(nameField()).toHaveValue('Gui')
  await expect.poll(xField).not.toBe(x0)
})
