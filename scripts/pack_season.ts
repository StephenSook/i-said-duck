import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { checkedClips, clipStem, type ClipIndex } from '../web/src/source/clips.ts'
import { brokenFiles } from '../web/src/source/fields.ts'
import { limit, names } from '../web/src/source/read.ts'
import { ExampleError } from '../web/src/source/examples.ts'
import { seasonOf, type Season } from '../web/src/source/season.ts'
import { practiceBalance } from './practice_balance.ts'

export class Refusal extends Error {}

export function insideRepo(folder: string) {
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
function why(input: Record<string, unknown>) {
  const broken = brokenFiles(input).map(key => names[key] + '.json')
  if (broken.length) return 'Wrong shape: ' + broken.join(', ') + '. See docs/DATA-SOURCE.md.'
  const flag = (key: string) => (input[key] as { madeUp?: boolean }).madeUp
  const mixed = Object.entries(names).filter(([key]) => key !== 'scenes' && flag(key) !== flag('world')).map(([, name]) => name + '.json')
  return mixed.length ? 'madeUp is not the same as in world.json: ' + mixed.join(', ') + '.' : 'Each file has the right shape, but they do not agree with each other.'
}

// Each field has one colon outside a string. JSON.parse silently drops earlier copies of a key.
const fieldsIn = (json: string) => json.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length - 1

function checkBalance({ total, counts }: ReturnType<typeof practiceBalance>, dry: boolean) {
  const labels = { 'clear-with-ability': 'clearing', 'go-around': 'going around', ignore: 'ignoring' }
  const lines: string[] = []
  const faults: string[] = []
  for (const { how, misses, wins } of counts) {
    const plan = 'Always ' + labels[how]
    const scored = wins + misses
    if (dry) lines.push(scored === total ? `${plan} misses ${misses} of ${total} rounds.`
      : `${plan} misses ${misses} of ${scored} scored rounds. Could not score ${total - scored}.`)
    if (wins * 3 > total * 2) faults.push(`${plan} wins ${wins} of ${total} rounds.`)
    else if (misses * 3 < total) faults.push(`${plan} could only be scored in ${scored} of ${total} rounds. Check the paths and timing.`)
  }
  if (total < 3) lines.push('Warning: Fewer than 3 solo rounds. Too few to check the mix.')
  else if (faults.length) throw new Refusal([...lines, faults.join(' ')].join('\n'))
  return lines
}

export function indexClips(file: unknown, { data, clipIndex }: Season): ClipIndex {
  try {
    const clips = checkedClips(file, data, clipIndex)
    return JSON.parse(JSON.stringify(clips, (key, value) => key === 'players' && Array.isArray(value) ? undefined : value))
  } catch {
    throw new Refusal('Check the agents, positions and rounds in season/clips.json against this season.')
  }
}

export function checkedSeason(from: string, version: string, dry = false) {
  if (!/^[\w-]{1,64}$/.test(version)) throw new Refusal('Use a valid version folder for world.json.')
  // These begin an address of the server that is not a season.
  if (/^(judge$|room-|saved-)/.test(version)) throw new Refusal('Use another name for the version folder. The site uses this one itself.')
  const files = new Map<string, Buffer>()
  const input: Record<string, unknown> = {}
  for (const [key, stem] of Object.entries({ ...names, clips: clipStem })) {
    const name = stem + '.json'
    const path = join(from, name)
    let bytes
    try {
      const info = lstatSync(path, { throwIfNoEntry: false })
      if (!info && key === 'clips') continue
      if (!info?.isFile()) throw Error()
      if (info.size > limit) throw new Refusal(name + ' is too large. The site reads at most ' + limit + ' bytes.')
      bytes = readFileSync(path)
    } catch (error) {
      if (error instanceof Refusal) throw error
      throw new Refusal('Cannot read ' + name + '.')
    }
    if (bytes.length > limit) throw new Refusal(name + ' is too large.')
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      input[key] = JSON.parse(text)
    } catch { throw new Refusal(name + ' is not JSON.') }
    if (fieldsIn(text) !== fieldsIn(JSON.stringify(input[key]))) throw new Refusal(name + ' has a repeated field.')
    files.set(name, bytes)
  }
  try {
    const { clips, ...required } = input
    const season = seasonOf(required, true)
    const { data, tests, examples, clipIndex } = season
    if (clips !== undefined) {
      const index = indexClips(clips, season)
      if (!clipIndex) {
        const bytes = Buffer.from(JSON.stringify({ ...input.season as object, clipIndex: index }) + '\n')
        if (bytes.length > limit) throw new Refusal('The clip index makes season/habits.json too large.')
        files.set(names.season + '.json', bytes)
      }
    } else if (clipIndex) throw new Refusal('The round list needs season/clips.json.')
    // Only here, not on the page: a visitor's clock can be a day behind, and that must not close the season for them.
    const today = new Date().toLocaleDateString('sv')
    if (!data.madeUp && Object.values(tests ?? {}).some(row => typeof row === 'object' && String((row as { to?: string }).to) > today))
      throw new Refusal('A test result has a date after today.')
    // With no public pairs, the page offers the bundled sample. It is not part of the upload.
    const balance = practiceBalance(data.permissions?.roundPairs === false ? [] : examples)
    return { files, madeUp: data.madeUp, lines: checkBalance(balance, dry) }
  } catch (error) { throw error instanceof Refusal ? error : new Refusal(error instanceof ExampleError ? error.message : why(input)) }
}

function pack() {
  const { values: { from, to } } = parseArgs({
    options: { from: { type: 'string' }, to: { type: 'string' } },
  })
  if (!from || !to) throw new Refusal('Use --from FOLDER and --to FOLDER to pack the season files.')

  const version = basename(resolve(to))
  const { files, madeUp, lines } = checkedSeason(from, version)

  const parent = realpathSync(dirname(resolve(to)))
  if (!madeUp && insideRepo(parent)) {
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
  for (const line of lines) console.log(line)
  console.log('Packed ' + files.size + ' files.')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { pack() } catch (error) {
    console.error(error instanceof Refusal ? error.message : 'Cannot pack world.json and the other season files.')
    process.exitCode = 1
  }
}
