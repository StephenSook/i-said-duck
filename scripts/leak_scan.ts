// Fails when something that looks like match data is in the repo, the built site, or any folder it is given.
//   tsx scripts/leak_scan.ts --repo web/dist          the patterns, run by CI
//   tsx scripts/leak_scan.ts --repo --names <file>    also every real name, run on Stephen's Mac before each push
// It prints the place and the rule, never the text it found, so the log cannot leak it either.
// .apk, .aab, .ipa and .zip files are opened in memory, and every member is scanned.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'

export type Fault = { file: string; line: number; rule: string }

/** Private key blocks, and keys with a fixed start: AWS, Google, GitHub and the "sk-" kind. */
const SECRET_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?<![A-Za-z0-9])(AKIA[0-9A-Z]{16}|AIza[\w-]{35}|gh[pousr]_[A-Za-z0-9]{36}|sk-(proj-|ant-)?[\w-]{32,})(?![A-Za-z0-9])/

const RULES: [string, RegExp][] = [
  ['secret key', SECRET_KEY],
  ['seven-digit id', /(?<![\w#]|\d\.)\d{7}(?!\w|\.\d)/],
  ['exact time', /\d{4}-\d\d-\d\d[T ]\d\d:\d\d|(?<!\d)\d\d:\d\d:\d\d\.\d{3}|(?<![\w.])1[5-9]\d{11}(?![\w.])/],
  ['raw field name', /\b(series_?id|game_?id|player_?id|team_?id|occurred_?at|correlation_?id|sequence_?number|series_?state|game_?state)\b/i],
  // A saved reply that opened a room or a session. Code names these fields too, but never with a whole key beside them.
  ['room or session key', /\b(coachToken|screenCode|visitorToken|deleteKey|seatCodes)\\?["']?\s*:\s*\[?\s*\\?["'`][\w-]{22}\\?["'`]/],
  ['answers not marked made up', /["']?madeUp["']?\s*:\s*false\b/],
]
/** Made-up examples need times too. They all use this one invented day. */
const MADE_UP_TIME = /2000-01-01T\d\d:\d\d(:\d\d(\.\d+)?)?Z?/g
const BINARY = new Set(['.png', '.webp', '.jpg', '.ico', '.woff2', '.ttf', '.wasm', '.pdf'])
const PACKED = new Set(['.apk', '.aab', '.ipa', '.zip', '.gz', '.jar', '.parquet', '.duckdb', '.sqlite'])
/** The packed kinds that are zip files. These are opened. */
const ZIPS = new Set(['.apk', '.aab', '.ipa', '.zip'])
const MEMBER_LIMIT = 200 * 1024 * 1024
/** Compiled code of others holds these: the most threads a pool may have, and two compiler builds. Only these, and only in program files. */
const PROGRAMS = new Set(['.dex', '.so'])
const PROGRAM_NUMBERS = new Set([2_097_150, 9_519_653, 9_352_603].map(String))
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
/** Files read by hand once. A member passes unread only while it is byte for byte one of them. A new font fails until somebody reads it and adds it here. */
export const READ_BY_HAND: Record<string, string> = {
  '9af43e9995ec749e7a30eec4e5a87770d7e2027847084a07cca82060eff0c791': 'the list of web addresses inside okhttp',
  '6bc5276448e2f403daf408c5380d6824fc8d996d0c6c216916abc3710798bbe7': 'Nunito, on Android',
  '142bb221bdd022048681867ada4c1a1520a30d03e2539cf3e82fb08cb11e6fcd': 'the title letters, on Android',
}
const isKnown = (bytes: Buffer) => Object.hasOwn(READ_BY_HAND, sha256(bytes))
/** The starter that Gradle publishes, allowed only while it is byte for byte the file on services.gradle.org (9.9.1). */
export const GRADLE = { file: 'apps/android/gradle/wrapper/gradle-wrapper.jar', sha256: '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8' }
export const isGradle = (file: string, bytes: Buffer) => file === GRADLE.file && sha256(bytes) === GRADLE.sha256
/** Package versions, checksums and upload times only. They are written by pnpm and uv, and hold no text of ours. */
const SKIP = new Set(['pnpm-lock.yaml', 'data-build/uv.lock'])
/** The data build has to name the columns it reads. Its code may do that, and nothing else in the repo may. Ids and times fail there too. */
const NAMES_COLUMNS = /^data-build\/.*\.(py|sql)$/

/** Libraries bundled into the site carry their own large numbers. Only the exact numbers in these files are allowed, and only in built .js. */
const LIBRARIES = ['react-dom/cjs/react-dom-client.production.js', 'gsap/gsap-core.js', 'three/build/three.module.min.js', 'three/build/three.core.min.js']
const libraryNumbers = () => new Set(LIBRARIES.map((f) => join('web/node_modules', f)).filter((f) => existsSync(f))
  .flatMap((f) => readFileSync(f, 'utf8').match(/(?<!\d)\d{7}(?!\d)/g) ?? []))

/** Live rooms use rounds that are not public, so nothing we serve as a file may hold one. The second file waits for the server to use it. */
type LiveRounds = { habits: { id: string }[]; scenes: { scene: { id: string; players: Spot[] } }[] }
type Spot = { x: number; y: number }
const liveRounds = () => ['server/rounds/made-up.json', 'content/made-up/room-rounds.json'].map((f) => JSON.parse(readFileSync(f, 'utf8')) as LiveRounds)
export const roomRounds = (): string[] =>
  liveRounds().flatMap(({ habits, scenes }) => [...habits.map((h) => h.id), ...scenes.map((s) => s.scene.id)])

/** Where everybody stands in each live round. A round under another name still has these places. */
const roomPlaces = () => liveRounds().flatMap((f) => f.scenes).map(({ scene }) => scene.players.map(({ x, y }) => `${x},${y}`))
let places: string[][] | undefined
/** Any live round in this text, by its id or by where its players stand. With no ids there is nothing to look for. */
export function holdsLiveRound(text: string, ids: string[]): boolean {
  if (!ids.length) return false
  if (ids.some((id) => text.includes(id))) return true
  const found = new Set([...text.matchAll(/\bx\\?["']?\s*:\s*(-?[\d.]+)\s*,\s*\\?["']?y\\?["']?\s*:\s*(-?[\d.]+)/g)].map(([, x, y]) => `${Number(x)},${Number(y)}`))
  places ??= roomPlaces()
  return places.some((all) => all.every((place) => found.has(place)))
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const namePattern = (names: string[], flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}])(${names.map(escape).join('|')})(?![\\p{L}\\p{N}])`, flags)

/** A path can hold a name or an id too, so it is scanned as text and printed with those parts hidden. */
export function hide(file: string, names: string[] = []): string {
  let plain = file.replaceAll('\\', '/').replace(/\d{7,}/g, '***').replace(new RegExp(SECRET_KEY, 'g'), '***')
  if (!names.length) return plain
  // A name is also found with _ or / in place of its space, so it is hidden that way too.
  for (const found of [...plain.replace(/[_/]/g, ' ').matchAll(namePattern(names, 'giu'))].reverse())
    plain = `${plain.slice(0, found.index)}***${plain.slice(found.index + found[0].length)}`
  return plain.replace(namePattern(names, 'giu'), '***')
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

type Member = { name: string; rawName: Buffer; flags: number; method: number; crc: number; packed: number; size: number; at: number }

/** The members the central directory of a zip lists. It throws when the directory and the file do not agree. */
function membersOf(bytes: Buffer): Member[] {
  let end = bytes.length - 22
  while (end >= 0 && !(bytes.readUInt32LE(end) === 0x06054b50 && end + 22 + bytes.readUInt16LE(end + 20) === bytes.length)) end--
  if (end < 0) throw new Error('no end of the zip')
  const count = bytes.readUInt16LE(end + 10)
  let at = bytes.readUInt32LE(end + 16)
  // This also refuses zip64, and bytes put in front of the zip or between the directory and its end.
  if (at + bytes.readUInt32LE(end + 12) !== end) throw new Error('the directory is not where it says')
  const members: Member[] = []
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error('broken directory')
    const rawName = bytes.subarray(at + 46, at + 46 + bytes.readUInt16LE(at + 28))
    members.push({
      name: rawName.toString('utf8'), rawName, flags: bytes.readUInt16LE(at + 8), method: bytes.readUInt16LE(at + 10),
      crc: bytes.readUInt32LE(at + 16), packed: bytes.readUInt32LE(at + 20), size: bytes.readUInt32LE(at + 24), at: bytes.readUInt32LE(at + 42),
    })
    at += 46 + rawName.length + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32)
  }
  if (at !== end) throw new Error('the directory holds more than it counts')
  return members
}

/** A member's bytes, or the rule it breaks. */
function unpack(bytes: Buffer, { rawName, flags, method, crc, packed, size, at }: Member): Buffer | string {
  const unreadable = 'member that cannot be read'
  const mismatch = 'size that does not match'
  try {
    if (bytes.readUInt32LE(at) !== 0x04034b50) return unreadable
    if ((flags | bytes.readUInt16LE(at + 6)) & 0x41 || method === 99) return 'encrypted member'
    if (size > MEMBER_LIMIT) return 'member over 200 MB'
    const nameEnd = at + 30 + bytes.readUInt16LE(at + 26)
    if (!bytes.subarray(at + 30, nameEnd).equals(rawName) || (method !== 0 && method !== 8)) return unreadable
    const start = nameEnd + bytes.readUInt16LE(at + 28)
    if (start + packed > bytes.length) return mismatch
    const data = bytes.subarray(start, start + packed)
    const out = method === 8 ? inflateRawSync(data, { maxOutputLength: size + 1 }) : data
    if (out.length !== size) return mismatch
    return crc32(out) === crc ? out : unreadable
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' ? mismatch : unreadable
  }
}

/** A compiled plist puts no gap between its strings, so they are read from its table. Some are UTF-16BE. */
function plistStrings(bytes: Buffer): string[] {
  if (bytes.toString('latin1', 0, 8) !== 'bplist00') return []
  const number = (at: number, size: number) => {
    let n = 0
    for (let i = 0; i < size; i++) n = n * 256 + bytes.readUInt8(at + i)
    return n
  }
  const end = bytes.length - 32
  const width = bytes.readUInt8(end + 6)
  const count = number(end + 8, 8)
  const table = number(end + 24, 8)
  if (!width || table + count * width > end) throw new Error('broken plist')
  const strings: string[] = []
  for (let i = 0; i < count; i++) {
    let at = number(table + i * width, width)
    const marker = bytes.readUInt8(at++)
    const kind = marker >> 4
    if (kind !== 5 && kind !== 6) continue
    let length = marker & 15
    if (length === 15) {
      const size = 1 << (bytes.readUInt8(at++) & 15)
      length = number(at, size)
      at += size
    }
    if (kind === 6) length *= 2
    if (at + length > end) throw new Error('broken plist')
    const raw = bytes.subarray(at, at + length)
    strings.push(kind === 6 ? Buffer.from(raw).swap16().toString('utf16le') : raw.toString('latin1'))
  }
  return strings
}

/** Stretches of 6 printable characters or more. Found by their gaps, because one pattern for a long stretch runs out of stack. */
function* runsIn(text: string) {
  const gap = /[\p{C}\uFFFD]/gu
  let from = 0
  for (let found = gap.exec(text); found; found = gap.exec(text)) {
    if (found.index - from >= 6) yield text.slice(from, found.index)
    from = gap.lastIndex
  }
  if (text.length - from >= 6) yield text.slice(from)
}

/** The printable UTF-8 and UTF-16LE strings of 6 characters or more in a binary member, one block for each way of reading. */
function stringsIn(bytes: Buffer): string[] {
  const readings = [bytes.toString('utf8'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')]
  const blocks = readings.map((reading) => {
    const found: string[] = []
    for (const run of runsIn(reading.replaceAll('\t', ' '))) {
      found.push(run)
      // .dex and resources.arsc put the length before a string. It can look like a letter and hide a name, so read without it too.
      if (run.charCodeAt(0) === run.length - 1) found.push(run.slice(1))
      const rest = run.slice(2)
      if (run.charCodeAt(0) === rest.length && run.charCodeAt(1) === Buffer.byteLength(rest)) found.push(rest)
    }
    return found.join('\n')
  })
  return [...blocks, plistStrings(bytes).join('\n')]
}

const isZip = (bytes: Buffer) => bytes.length >= 4 && [0x04034b50, 0x06054b50].includes(bytes.readUInt32LE(0))

/** Scans a zip in memory: the name and content of every member, and of every zip inside it. `read` counts the members scanned. */
export function scanPacked(file: string, bytes: Buffer, names: string[] = [], rounds: string[] = [], allowed = new Set<string>(), depth = 0): { faults: Fault[]; read: number } {
  const faults: Fault[] = []
  let read = 0
  const fault = (place: string, rule: string, line = 0) => faults.push({ file: place, line, rule })
  const room = 'a live room round in a public file'
  let members: Member[]
  try { members = membersOf(bytes) } catch { fault(file, 'packed file that cannot be read'); return { faults, read } }
  for (const member of members) {
    const place = `${file}!${member.name}`
    // The rules see the member under "packed/", so a zip in data-build does not get the leave that only its code has.
    const as = `packed/${member.name}`
    const inName = [member.name, member.name.replace(/[_/\\]/g, ' ')].flatMap((name) => scanText(as, name, names))
    for (const rule of new Set(inName.map((f) => f.rule))) fault(place, `${rule} in the member name`)
    if (rounds.some((id) => member.name.includes(id))) fault(place, `${room} in the member name`)

    const content = unpack(bytes, member)
    if (typeof content === 'string') { fault(place, content); continue }
    if (member.name.endsWith('/') && !content.length) continue
    if (content.length && isKnown(content)) { read++; continue }
    const kind = extname(member.name).toLowerCase()
    if (ZIPS.has(kind) || isZip(content)) {
      if (depth === 2) { fault(place, 'zip inside a zip more than two deep'); continue }
      const inner = scanPacked(place, content, names, rounds, allowed, depth + 1)
      faults.push(...inner.faults)
      read += inner.read
      continue
    }
    if (PACKED.has(kind)) { fault(place, 'packed file this scan cannot open'); continue }
    try {
      const binary = content.includes(0)
      const blocks = binary ? stringsIn(content) : [content.toString('utf8')]
      const numbers = kind === '.js' ? allowed : PROGRAMS.has(kind) ? PROGRAM_NUMBERS : undefined
      const hits = blocks.flatMap((text) => scanText(as, text, names, numbers))
      // A line number means nothing in a binary member, so each rule is said once.
      if (binary) for (const rule of new Set(hits.map((f) => f.rule))) fault(place, rule)
      else for (const hit of hits) fault(place, hit.rule, hit.line)
      if (blocks.some((text) => holdsLiveRound(text, rounds))) fault(place, room)
      if (content.length) read++
    } catch {
      fault(place, 'member that cannot be read')
    }
  }
  if (!read) fault(file, 'packed file with zero members read')
  return { faults, read }
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* walk(path)
    else yield path
  }
}
const repoFiles = () => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(f))

export function privateNames(list?: string): string[] | string {
  if (!list || !existsSync(list)) return 'the names file is missing, so this check proves nothing'
  const from = relative(realpathSync('.'), realpathSync(list))
  if (from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from)) return 'the names file must stay outside this repo'
  const names = readFileSync(list, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  return names.length ? names : 'the names file is empty, so this check proves nothing'
}

function main(args: string[]): number {
  const say = (line: string) => console.log(line)
  const at = args.indexOf('--names')
  let names: string[] = []
  if (at >= 0) {
    const [, list] = args.splice(at, 2)
    const result = privateNames(list)
    if (typeof result === 'string') { say(result); return 1 }
    names = result
  }
  if (!args.length) { say('say what to scan: --repo, or a folder'); return 1 }

  const faults: Fault[] = []
  for (const root of args) {
    if (root !== '--repo' && !existsSync(root)) { say(`${root} does not exist, so this check proves nothing`); return 1 }
    let read = 0
    let unpacked = 0
    const secret = root === '--repo' ? [] : roomRounds()
    const allowed = root === '--repo' ? new Set<string>() : libraryNumbers()
    for (const file of root === '--repo' ? repoFiles() : walk(root)) {
      const inName = root === '--repo' ? file : relative(root, file)
      faults.push(...scanText(file, inName.replace(/[_/\\]/g, ' '), names).map((f) => ({ ...f, line: 0, rule: `${f.rule} in the file name` })))
      const kind = extname(file).toLowerCase()
      if (ZIPS.has(kind)) {
        const inside = scanPacked(file, readFileSync(file), names, secret, allowed)
        faults.push(...inside.faults)
        unpacked += inside.read
        read++
        continue
      }
      if (PACKED.has(kind) && !isGradle(file, readFileSync(file))) faults.push({ file, line: 0, rule: 'packed file this scan cannot open' })
      if (PACKED.has(kind) || BINARY.has(kind) || SKIP.has(file)) continue
      const text = readFileSync(file, 'utf8')
      if (!text.trim()) continue
      read++
      faults.push(...scanText(file, text, names, kind === '.js' ? allowed : undefined))
      if (holdsLiveRound(text, secret)) faults.push({ file, line: 0, rule: 'a live room round in a public file' })
    }
    if (!read) { say(`no files read in ${root}, so this check proves nothing`); return 1 }
    say(`${root === '--repo' ? 'repo' : root}: ${read} files read${unpacked ? `, ${unpacked} members of packed files read` : ''}${names.length ? `, ${names.length} names checked` : ''}`)
  }
  for (const f of faults) say(`${hide(f.file, names)}:${f.line} ${f.rule}`)
  say(faults.length ? `leak scan: ${faults.length} found` : 'leak scan ok')
  return faults.length ? 1 : 0
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/leak_scan.ts')) process.exitCode = main(process.argv.slice(2))
