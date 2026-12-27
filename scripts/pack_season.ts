import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { brokenFiles } from '../web/src/source/fields.ts'
import { limit, names, readSeason } from '../web/src/source/read.ts'

class Refusal extends Error {}

function insideRepo(folder: string) {
  const repo = statSync(new URL('../', import.meta.url))
  for (;;) {
    const info = statSync(folder)
    if (info.dev === repo.dev && info.ino === repo.ino) return true
    const parent = dirname(folder)
    if (parent === folder) return false
    folder = parent
  }
}

/** The reader only says no. This finds the file to look at. */
function why(files: Map<string, Uint8Array>) {
  const input: Record<string, unknown> = {}
  for (const [key, name] of Object.entries(names)) {
    const bytes = files.get(name + '.json')
    if (!bytes) return 'Cannot read ' + name + '.json.'
    if (bytes.byteLength > limit) return name + '.json is too large. The site reads at most ' + limit + ' bytes.'
    try { input[key] = JSON.parse(new TextDecoder().decode(bytes)) } catch { return name + '.json is not JSON.' }
  }
  const broken = brokenFiles(input).map(key => names[key] + '.json')
  if (broken.length) return 'Wrong shape: ' + broken.join(', ') + '. See docs/DATA-SOURCE.md.'
  const flag = (key: string) => (input[key] as { madeUp?: boolean }).madeUp
  const mixed = Object.entries(names).filter(([key]) => key !== 'scenes' && flag(key) !== flag('world')).map(([, name]) => name + '.json')
  return mixed.length ? 'madeUp is not the same as in world.json: ' + mixed.join(', ') + '.' : 'Each file has the right shape, but they do not agree with each other.'
}

async function pack() {
  const { values: { from, to } } = parseArgs({
    options: { from: { type: 'string' }, to: { type: 'string' } },
  })
  if (!from || !to) throw new Refusal('Use --from FOLDER and --to FOLDER to pack the season files.')

  const version = basename(resolve(to))
  const origin = 'https://season.invalid'
  const base = '/solo/' + encodeURIComponent(version) + '/'
  const files = new Map<string, Uint8Array>()
  const originDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'location')
  const originalFetch = globalThis.fetch
  // The CLI gives the browser reader local bytes through its usual fetch interface.
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin } })
  globalThis.fetch = async input => {
    const name = new URL(String(input)).pathname.slice(base.length)
    try {
      const bytes = readFileSync(join(from, name))
      files.set(name, bytes)
      return new Response(new Uint8Array(bytes), {
        headers: { 'Content-Type': 'application/json', 'X-Season-Version': version },
      })
    } catch {
      throw new Refusal('Cannot read ' + name + '.')
    }
  }

  let season
  try {
    season = await readSeason(base, new AbortController())
  } catch (error) {
    if (error instanceof Refusal) throw error
    if (!files.size) throw new Refusal('Use a valid version folder for world.json.')
    throw new Refusal(why(files))
  } finally {
    globalThis.fetch = originalFetch
    if (originDescriptor) Object.defineProperty(globalThis, 'location', originDescriptor)
    else Reflect.deleteProperty(globalThis, 'location')
  }

  const parent = realpathSync(dirname(resolve(to)))
  if (!season.content.madeUp && insideRepo(parent)) {
    throw new Refusal('world.json must say madeUp is true to pack inside this repo.')
  }
  const output = join(parent, version)
  const outputExists = () => existsSync(output) || readdirSync(parent).includes(version)
  if (outputExists()) throw new Refusal('Choose a new folder for world.json.')

  const staging = mkdtempSync(join(parent, '.pack-season-'))
  try {
    mkdirSync(join(staging, 'season'))
    for (const [name, bytes] of files) writeFileSync(join(staging, name), bytes)
    if (outputExists()) throw new Refusal('Choose a new folder for world.json.')
    renameSync(staging, output)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
  console.log('Packed ' + files.size + ' files.')
}

try {
  await pack()
} catch (error) {
  console.error(error instanceof Refusal ? error.message : 'Cannot pack world.json and the other season files.')
  process.exitCode = 1
}
