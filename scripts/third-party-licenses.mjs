// Writes the licence notices of the third-party libraries shipped in the app: the runtime
// libraries bundled in the renderer and the main process, with their own dependencies.
// Usage: node scripts/third-party-licenses.mjs <output file>
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'

const ROOTS = [
  // Renderer bundle
  'react',
  'react-dom',
  'three',
  '@react-three/fiber',
  '@react-three/drei',
  'zustand',
  'fflate',
  'fft.js',
  'mediabunny',
  // Main process
  '@electron-toolkit/utils'
]

const root = resolve(import.meta.dirname, '..')
const output = resolve(process.argv[2] ?? join(root, 'out', 'THIRD_PARTY_LICENSES.txt'))

/** Node-style lookup of `name` from the package directory `fromDir`. */
function findPackage(name, fromDir) {
  let dir = fromDir
  for (;;) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

function licenceText(dir) {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f))
  return file ? readFileSync(join(dir, file), 'utf8').trim() : null
}

const seen = new Map()
const queue = ROOTS.map((name) => ({ name, from: root }))
while (queue.length > 0) {
  const { name, from } = queue.shift()
  // Type declarations only (`@types/*`, with their own dependencies): used by the build, never
  // shipped.
  if (name.startsWith('@types/')) continue
  const dir = findPackage(name, from)
  if (!dir) {
    // Optional or platform-specific dependency that is not installed: not shipped either.
    continue
  }
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const key = `${pkg.name}@${pkg.version}`
  if (seen.has(key)) continue
  seen.set(key, { pkg, dir })
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    queue.push({ name: dep, from: dir })
  }
}

const person = (p) => (typeof p === 'string' ? p : p?.name)
const repository = (r) => (typeof r === 'string' ? r : r?.url)

const sections = [...seen.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([key, { pkg, dir }]) => {
    const licence = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'inconnue')
    const lines = [`${key}`, `Licence : ${licence}`]
    const author = person(pkg.author)
    if (author) lines.push(`Auteur : ${author}`)
    const repo = repository(pkg.repository)
    if (repo) lines.push(`Source : ${repo}`)
    lines.push('', licenceText(dir) ?? `(Pas de fichier de licence dans le paquet : licence ${licence}.)`)
    return lines.join('\n')
  })

const header = [
  'LightJam — licences des bibliothèques tierces',
  '',
  "Electron et Chromium : voir LICENSE.electron.txt et LICENSES.chromium.html à côté de l'exécutable.",
  ''
].join('\n')

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, `${header}\n${sections.join(`\n\n${'='.repeat(78)}\n\n`)}\n`)
console.log(`${seen.size} packages -> ${output}`)
