import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { clickTrackWav, launchApp } from './helpers'

let app: ElectronApplication
let page: Page
let dir: string

const tab = (name: string): Locator =>
  page.getByRole('tablist', { name: 'Espaces de travail' }).getByRole('tab', { name })
const button = (name: string): Locator =>
  page.getByRole('tabpanel', { name: 'Setlist' }).getByRole('button', { name, exact: true })
const rows = (): Locator => page.getByRole('list', { name: 'Morceaux de la setlist' }).getByRole('listitem')

async function answerOpen(...files: string[]): Promise<void> {
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as never
  }, files)
}
async function answerSave(filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
  }, filePath)
}
async function fileMenu(item: string): Promise<void> {
  await page.getByRole('button', { name: 'Fichier' }).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
/** Mean level of the picture of the stage, 0..255. */
async function brightness(): Promise<number> {
  const png = await page.locator('.setlist-stage canvas').screenshot()
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const c = new OffscreenCanvas(64, 64)
    const g = c.getContext('2d')!
    // Below the camera buttons, which are drawn over the picture.
    g.drawImage(image, 0, image.height * 0.15, image.width, image.height * 0.85, 0, 0, 64, 64)
    const d = g.getImageData(0, 0, 64, 64).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]
    return sum / (64 * 64 * 3)
  }, png.toString('base64'))
}
async function shot(name: string): Promise<void> {
  const base = process.env.SETLIST_SHOT
  if (base) await page.screenshot({ path: `${base}-${name}.png` })
}

/** Imports the short song as `title` and saves it as `<title>.show`. */
async function makeSong(title: string): Promise<void> {
  await answerOpen(path.join(dir, 'clics.wav'))
  await fileMenu(title === 'Alpha' ? 'Importer un morceau…' : 'Nouveau morceau avec la même scène…')
  const questions = page.getByRole('dialog', { name: 'Le morceau', exact: true })
  await expect(questions).toBeVisible({ timeout: 30_000 })
  await questions.getByLabel('Compo').check()
  await questions.getByLabel('Titre').fill(title)
  await questions.getByRole('button', { name: "Générer l'éclairage" }).click()
  const kit = page.getByRole('dialog', { name: "Kit d'éclairage" })
  if (title === 'Alpha') await kit.getByRole('button', { name: 'Utiliser ce kit' }).click()
  await expect(questions).toBeHidden()
  await expect(tab('Rendu')).toBeEnabled()
  await answerSave(path.join(dir, 'concert', `${title}.show`))
  await fileMenu('Enregistrer sous…')
  await expect(page.locator('.tb-file')).toHaveText(`${title}.show`)
}

test.beforeAll(async () => {
  const mainEntry = path.join(__dirname, '../../out/main/index.js')
  if (!fs.existsSync(mainEntry)) throw new Error(`Missing ${mainEntry}: run "npm run build" first`)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightjam-setlist-'))
  fs.mkdirSync(path.join(dir, 'concert'))
  // 4 bars at 120 BPM: 8 s.
  fs.writeFileSync(path.join(dir, 'clics.wav'), clickTrackWav(4))
  app = await launchApp()
  page = await app.firstWindow()
  // « Ne pas enregistrer » to every question.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
  })
})
test.afterAll(async () => {
  await app?.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('two songs follow each other, and the open project comes back unsaved as it was', async () => {
  test.setTimeout(120_000)
  await makeSong('Alpha')
  await makeSong('Beta')
  const shows = ['Alpha', 'Beta'].map((n) => path.join(dir, 'concert', `${n}.show`))
  const before = shows.map((p) => fs.readFileSync(p))
  // An edit of the open project, not saved.
  await page.getByLabel('Qualité').selectOption('basse')
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')

  await tab('Setlist').click()
  await answerOpen(...shows)
  await button('Ajouter des morceaux…').click()
  await expect(rows()).toHaveCount(2)
  await expect(rows().first()).toContainText('0:08')
  await expect(page.getByText(/par rapport au premier morceau/)).toHaveCount(0)
  const gap = rows().first().getByLabel('Durée (secondes)')
  await gap.fill('2')
  await gap.press('Enter')
  await shot('liste')

  await page.locator('.setlist-stage').hover()
  await button('Lancer').click()
  await expect(page.getByRole('heading', { name: 'Alpha' })).toBeVisible()
  await expect(button('Pause')).toBeEnabled({ timeout: 10_000 })
  await expect(tab('Scène')).toBeDisabled()
  await expect.poll(brightness).toBeGreaterThan(4)
  await shot('joue')
  // The end of Alpha: dark, then Beta by itself.
  await expect(page.getByRole('heading', { name: 'Beta' })).toBeVisible({ timeout: 15_000 })
  const dark = Date.now()
  await expect.poll(brightness).toBeLessThan(0.5)
  await shot('noir')
  await expect(button('Pause')).toBeEnabled({ timeout: 10_000 })
  expect(Date.now() - dark).toBeGreaterThan(1500)
  expect(Date.now() - dark).toBeLessThan(4000)
  // The end of the last one gives everything back.
  await expect(button('Lancer')).toBeVisible({ timeout: 20_000 })
  await expect(tab('Scène')).toBeEnabled()
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')
  await expect(page.getByLabel('Qualité')).toHaveValue('basse')
  await expect.poll(brightness).toBeGreaterThan(4)
  // The songs' files were only read.
  shows.forEach((p, i) => expect(fs.readFileSync(p).equals(before[i])).toBe(true))
})

test('the setlist is found again when its folder moves; a missing song is said, and located', async () => {
  const file = path.join(dir, 'concert', 'Concert.setlist')
  await answerSave(file)
  await button('Enregistrer').click()
  await expect(page.getByText('Concert.setlist', { exact: true })).toBeVisible()
  const moved = path.join(dir, 'ailleurs')
  fs.renameSync(path.join(dir, 'concert'), moved)
  fs.renameSync(path.join(moved, 'Beta.show'), path.join(dir, 'Beta bis.show'))

  await answerOpen(path.join(moved, 'Concert.setlist'))
  await button('Ouvrir…').click()
  await expect(rows().first()).toContainText('0:08')
  await expect(rows().nth(1)).toContainText('Fichier introuvable')
  await expect(rows().first().getByLabel('Durée (secondes)')).toHaveValue('2')
  await shot('introuvable')
  await answerOpen(path.join(dir, 'Beta bis.show'))
  await button('Retrouver…').click()
  await expect(rows().nth(1)).toContainText('0:08')

  // Dragging a line with the mouse changes the order.
  await rows().nth(1).locator('.setlist-title').dragTo(rows().first().locator('.setlist-title'))
  await expect(rows().first()).toContainText('Beta')
})

/** A copy of a song with a band standing at `x` (guitar, voice, drums, keyboard). */
function withBand(from: string, to: string, title: string, x: number[], color: object): void {
  const files = unzipSync(fs.readFileSync(from))
  const project = JSON.parse(strFromU8(files['project.json']))
  const look = {
    body: 'homme', hair: 'court', hairColor: 'brun', beard: 'aucune', skin: 2, top: '#8a2b2b', bottom: '#22262e',
    guitar: { shape: 'strat', finish: 'sunburst' }, bass: { shape: 'precision', finish: 'noir' }
  }
  project.members = ['guitare', 'chant', 'batterie', 'clavier'].map((instrument, i) => ({
    id: `m${i}`, name: ['Léa', 'Tom', 'Max', 'Zoé'][i], instrument, sings: false, second: null, look,
    position: { x: x[i], y: 0, z: i === 2 ? -4.5 : i === 3 ? -3.5 : -1.5 }, rotationY: 0
  }))
  project.ui.quality = 'haute'
  Object.assign(project.song, { title, mainColor: color })
  fs.writeFileSync(to, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(project)) }, { level: 0 }))
}

test('lit transitions: the stage stays lit, the musicians walk, the open project is untouched', async () => {
  test.setTimeout(120_000)
  const source = path.join(dir, 'ailleurs', 'Alpha.show')
  const shows = [
    ['Un', [-3, 0, 0, 3], { r: 1, g: 0.2, b: 0.1 }],
    ['Deux', [3, -2, 0, -3.5], { r: 0.1, g: 0.3, b: 1 }],
    ['Trois', [3, -2, 0, -3.5], { r: 0.8, g: 0.1, b: 1 }],
    ['Quatre', [-3, 0, 0, 3], { r: 0.1, g: 1, b: 0.4 }]
  ].map(([title, x, color]) => {
    const file = path.join(dir, `${title}.show`)
    withBand(source, file, title as string, x as number[], color as object)
    return file
  })
  await page.getByLabel('Qualité').selectOption('haute')
  await button('Nouvelle').click()
  await answerOpen(...shows)
  await button('Ajouter des morceaux…').click()
  await expect(rows()).toHaveCount(4)
  await expect(rows().last()).toContainText('0:08')
  for (const [i, kind] of ['tamisee', 'couleur', 'public'].entries()) {
    await rows().nth(i).getByRole('combobox').selectOption(kind)
    await rows().nth(i).getByLabel('Durée (secondes)').fill('6')
    await rows().nth(i).getByLabel('Durée (secondes)').press('Enter')
  }
  await expect(rows().first()).toContainText('Changent de place : Léa, Tom, Zoé')
  await expect(rows().nth(1)).not.toContainText('de place')
  await shot('transitions')
  await button('Lancer').click()
  // They walk on from the sides first.
  await expect(button('Pause')).toBeDisabled()
  await page.waitForTimeout(2000)
  await shot('entree')
  for (const [i, kind] of ['tamisee', 'couleur', 'public'].entries()) {
    await expect(button('Pause')).toBeEnabled({ timeout: 15_000 })
    await page.waitForTimeout(500)
    await button('Morceau suivant').click()
    await page.waitForTimeout(2300)
    await shot(`${kind}-1`)
    expect(await brightness(), kind).toBeGreaterThan(3)
    await page.waitForTimeout(700)
    await shot(`${kind}-2`)
    await expect(page.getByRole('heading', { name: ['Deux', 'Trois', 'Quatre'][i] })).toBeVisible()
  }
  await button('Arrêter').click()
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')
})

test('the whole concert becomes one video, and the open project comes back', async () => {
  test.setTimeout(120_000)
  // Two songs of 8 s, 4 s apart, on the stage left by the test before.
  await rows().nth(3).getByRole('button', { name: 'Retirer Quatre' }).click()
  await rows().nth(2).getByRole('button', { name: 'Retirer Trois' }).click()
  await rows().first().getByLabel('Durée (secondes)').fill('4')
  await rows().first().getByLabel('Durée (secondes)').press('Enter')
  // With the band walking on and off: 6.2 and 6 s more.
  const total = page.locator('.setlist-total')
  await expect(total).toContainText('0:32')
  for (const box of ['Les musiciens entrent en scène au début', 'Les musiciens sortent de scène à la fin'])
    await page.getByLabel(box).uncheck()
  await expect(total).toContainText('0:20')
  const video = path.join(dir, 'Concert.mp4')
  await answerSave(video)
  await button('Exporter le concert…').click()
  await page.getByLabel('Résolution').selectOption('720')
  await expect(page.getByText('Vidéo de 0:21, 1280×720, 30 images/s')).toBeVisible()
  await shot('export')
  await button('Exporter la vidéo…').click()
  await expect(page.getByText(/^Image \d+/)).toBeVisible({ timeout: 20_000 })
  await expect(tab('Scène')).toBeDisabled()
  await shot('export-en-cours')
  await expect(page.getByText('Vidéo enregistrée : Concert.mp4')).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('.tb-file')).toHaveText('Beta.show •')
  await button('Retour').click()
  await expect(button('Lancer')).toBeEnabled()

  const input = new Input({ source: new BufferSource(fs.readFileSync(video)), formats: ALL_FORMATS })
  const picture = (await input.getPrimaryVideoTrack())!
  const sound = (await input.getPrimaryAudioTrack())!
  expect(await picture.computeDuration()).toBeCloseTo(20.8, 1)
  expect((await picture.computePacketStats()).packetCount).toBe(625)
  // The encoder of a Mac ends the sound with a few empty packets more.
  const soundLength = await sound.computeDuration()
  expect(soundLength).toBeGreaterThan(20.75)
  expect(soundLength).toBeLessThan(20.9)
  if (process.env.SETLIST_SHOT) fs.copyFileSync(video, `${process.env.SETLIST_SHOT}-concert.mp4`)

  // The loudest sample of each tenth of a second.
  const { peaks, clicks } = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const samples = (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.buffer)).getChannelData(0)
    const loudest = (from: number, to: number): number =>
      samples.subarray(from, to).reduce((m, s) => Math.max(m, Math.abs(s)), 0)
    // Where the click of each beat of the first song starts, in seconds from the beat.
    const clicks = Array.from({ length: 14 }, (_, i) => {
      const beat = (i + 1) * 24000
      const loud = loudest(beat - 4800, beat + 4800) / 4
      const at = samples.subarray(beat - 4800, beat + 4800).findIndex((s) => Math.abs(s) > loud)
      return (at - 4800) / 48000
    })
    return {
      peaks: Array.from({ length: 208 }, (_, i) => loudest(i * 4800, (i + 1) * 4800)),
      clicks
    }
  }, fs.readFileSync(video).toString('base64'))
  // The sound is in time with the picture, whatever the encoder puts before it.
  for (const gap of clicks) expect(Math.abs(gap), `clics : ${clicks.join(' ')}`).toBeLessThan(0.01)
  // Silence between the songs; the second one has the same sound as the first, 12 s later.
  for (let i = 82; i < 119; i++) expect(peaks[i], `${i / 10} s`).toBeLessThan(0.01)
  expect(Math.max(...peaks.slice(0, 80))).toBeGreaterThan(0.2)
  for (let i = 1; i < 78; i++) expect(peaks[120 + i], `${i / 10} s`).toBeCloseTo(peaks[i], 1)
})
