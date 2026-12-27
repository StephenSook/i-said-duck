// Fails when something that looks like match data is in the repo, the built site, or any folder it is given.
//   tsx scripts/leak_scan.ts --repo web/dist          the patterns, run by CI
//   tsx scripts/leak_scan.ts --repo --names <file>    also every real name, run on Stephen's Mac before each push
// It prints the place and the rule, never the text it found, so the log cannot leak it either.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { extname, isAbsolute, join, relative, sep } from 'node:path'

export type Fault = { file: string; line: number; rule: string }

const RULES: [string, RegExp][] = [
  ['seven-digit id', /(?<![\w#]|\d\.)\d{7}(?!\w|\.\d)/],
  ['exact time', /\d{4}-\d\d-\d\d[T ]\d\d:\d\d|(?<!\d)\d\d:\d\d:\d\d\.\d{3}|(?<![\w.])1[5-9]\d{11}(?![\w.])/],
  ['raw field name', /\b(series_?id|game_?id|player_?id|team_?id|occurred_?at|correlation_?id|sequence_?number|series_?state|game_?state)\b/i],
  ['answers not marked made up', /["']?madeUp["']?\s*:\s*false\b/],
]
/** Made-up examples need times too. They all use this one invented day. */
const MADE_UP_TIME = /2000-01-01T\d\d:\d\d(:\d\d(\.\d+)?)?Z?/g
const BINARY = new Set(['.png', '.webp', '.jpg', '.ico', '.woff2', '.ttf', '.wasm', '.pdf'])
const PACKED = new Set(['.apk', '.aab', '.ipa', '.zip', '.gz', '.jar', '.parquet', '.duckdb', '.sqlite'])
/** The starter that Gradle publishes, allowed only while it is byte for byte the file on services.gradle.org (9.9.1). */
export const GRADLE = { file: 'apps/android/gradle/wrapper/gradle-wrapper.jar', sha256: '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8' }
export const isGradle = (file: string, bytes: Buffer) => file === GRADLE.file && createHash('sha256').update(bytes).digest('hex') === GRADLE.sha256
/** Package versions, checksums and upload times only. They are written by pnpm and uv, and hold no text of ours. */
const SKIP = new Set(['pnpm-lock.yaml', 'data-build/uv.lock'])
/** The data build has to name the columns it reads. Its code may do that, and nothing else in the repo may. Ids and times fail there too. */
const NAMES_COLUMNS = /^data-build\/.*\.(py|sql)$/

/** Libraries bundled into the site carry their own large numbers. Only the exact numbers in these files are allowed, and only in built .js. */
const LIBRARIES = ['react-dom/cjs/react-dom-client.production.js', 'gsap/gsap-core.js', 'three/build/three.module.min.js', 'three/build/three.core.min.js']
const libraryNumbers = () => new Set(LIBRARIES.map((f) => join('web/node_modules', f)).filter((f) => existsSync(f))
  .flatMap((f) => readFileSync(f, 'utf8').match(/(?<!\d)\d{7}(?!\d)/g) ?? []))

/** Live rooms use rounds that are not public, so their ids may not appear in anything we serve as a file. */
const roomRounds = (): string[] => {
  const { habits, scenes } = JSON.parse(readFileSync('server/rounds/made-up.json', 'utf8')) as { habits: { id: string }[]; scenes: { scene: { id: string } }[] }
  return [...habits.map((h) => h.id), ...scenes.map((s) => s.scene.id)]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const namePattern = (names: string[], flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}])(${names.map(escape).join('|')})(?![\\p{L}\\p{N}])`, flags)

/** A path can hold a name or an id too, so it is scanned as text and printed with those parts hidden. */
export function hide(file: string, names: string[] = []): string {
  const plain = file.replaceAll('\\', '/').replace(/\d{7,}/g, '***')
  return names.length ? plain.replace(namePattern(names, 'giu'), '***') : plain
}

export function scanText(file: string, text: string, names: string[] = [], allowed = new Set<string>()): Fault[] {
  const faults: Fault[] = []
  const rules = [...RULES]
  if (names.length) rules.push(['real name', namePattern(names)])
  // A test may write "madeUp: false" to check that it is refused. A data file may not.
  const data = extname(file) === '.json'
  text.split('\n').forEach((raw, i) => {
    let line = raw.replace(MADE_UP_TIME, '')
    if (allowed.size) line = line.replace(/(?<!\d)\d{7}(?!\d)/g, (n) => (allowed.has(n) ? '' : n))
    for (const [rule, pattern] of rules) {
      if (rule === 'answers not marked made up' && !data) continue
      if (rule === 'raw field name' && NAMES_COLUMNS.test(file)) continue
      if (pattern.test(line)) faults.push({ file, line: i + 1, rule })
    }
  })
  return faults
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* walk(path)
    else yield path
  }
}
const repoFiles = () => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(f))

function main(args: string[]): number {
  const say = (line: string) => console.log(line)
  const at = args.indexOf('--names')
  let names: string[] = []
  if (at >= 0) {
    const [, list] = args.splice(at, 2)
    if (!list || !existsSync(list)) { say('the names file is missing, so this check proves nothing'); return 1 }
    const from = relative(realpathSync('.'), realpathSync(list))
    if (from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from)) {
      say('the names file must stay outside this repo'); return 1
    }
    names = readFileSync(list, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    if (!names.length) { say('the names file is empty, so this check proves nothing'); return 1 }
  }
  if (!args.length) { say('say what to scan: --repo, or a folder'); return 1 }

  const faults: Fault[] = []
  for (const root of args) {
    if (root !== '--repo' && !existsSync(root)) { say(`${root} does not exist, so this check proves nothing`); return 1 }
    let read = 0
    const secret = root === '--repo' ? [] : roomRounds()
    const allowed = root === '--repo' ? new Set<string>() : libraryNumbers()
    for (const file of root === '--repo' ? repoFiles() : walk(root)) {
      const inName = root === '--repo' ? file : relative(root, file)
      faults.push(...scanText(file, inName.replace(/[_/\\]/g, ' '), names).map((f) => ({ ...f, line: 0, rule: `${f.rule} in the file name` })))
      const kind = extname(file).toLowerCase()
      if (PACKED.has(kind) && !isGradle(file, readFileSync(file))) faults.push({ file, line: 0, rule: 'packed file this scan cannot open' })
      if (PACKED.has(kind) || BINARY.has(kind) || SKIP.has(file)) continue
      read++
      const text = readFileSync(file, 'utf8')
      faults.push(...scanText(file, text, names, kind === '.js' ? allowed : undefined))
      if (secret.some((id) => text.includes(id))) faults.push({ file, line: 0, rule: 'a live room round in a public file' })
    }
    if (!read) { say(`no files read in ${root}, so this check proves nothing`); return 1 }
    say(`${root === '--repo' ? 'repo' : root}: ${read} files read${names.length ? `, ${names.length} names checked` : ''}`)
  }
  for (const f of faults) say(`${hide(f.file, names)}:${f.line} ${f.rule}`)
  say(faults.length ? `leak scan: ${faults.length} found` : 'leak scan ok')
  return faults.length ? 1 : 0
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/leak_scan.ts')) process.exitCode = main(process.argv.slice(2))
