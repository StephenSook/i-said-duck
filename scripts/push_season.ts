// pnpm data:push --from FOLDER [--rooms FILE] [--names LIST] and one of --dry-run, --local (made-up files, this computer) or --send.
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { privateNames, roomRounds, scanText } from './leak_scan.ts'
import { database, quote, set, type Database } from './match_db.ts'
import { checkedRounds, textFaults } from './match_rounds.ts'
import { offMap } from './on_map.ts'
import { checkedSeason, insideRepo, Refusal } from './pack_season.ts'

type Commands = { db: Database; say(line: string): void }
/** One SQL statement may hold 100,000 bytes. A quote doubles, so a part stays under half of that. */
const PART = 45_000

/** Parts of at most PART bytes that never cut a character in two. */
export function partsOf(text: string): string[] {
  const parts: string[] = []
  let part = ''
  let size = 0
  for (const letter of text) {
    const bytes = Buffer.byteLength(letter)
    if (size + bytes > PART) { parts.push(part); part = ''; size = 0 }
    part += letter
    size += bytes
  }
  return [...parts, part]
}

function prepare(args: string[]) {
  const { values: { from, rooms, names, 'dry-run': dry, local, send } } = parseArgs({
    args, options: {
      from: { type: 'string' }, rooms: { type: 'string' }, names: { type: 'string' },
      'dry-run': { type: 'boolean' }, local: { type: 'boolean' }, send: { type: 'boolean' },
    },
  })
  if (!from || [dry, local, send].filter(Boolean).length !== 1)
    throw new Refusal('Use --from FOLDER and one of --dry-run, --local or --send.')

  const version = basename(resolve(from))
  const nested = join(from, 'season')
  if (!lstatSync(from).isDirectory() || !lstatSync(nested).isDirectory()) throw new Refusal('Choose a packed season folder.')
  const { files, madeUp, lines } = checkedSeason(from, version, dry)
  const paths = [...readdirSync(from).filter(name => name !== 'season'), ...readdirSync(nested).map(name => 'season/' + name)]
  if (paths.length !== files.size || paths.some(path => !files.has(path)))
    throw new Refusal('Use only the nine season files and optional season/clips.json.')
  if (!madeUp && insideRepo(realpathSync(from))) throw new Refusal('Keep match files outside the repo.')
  if (!madeUp && local) throw new Refusal('Only a made-up season can go into the database on this computer.')
  const list = madeUp && names === undefined ? [] : privateNames(names)
  if (typeof list === 'string') throw new Refusal('Use --names with a nonempty list outside the repo.')
  const known = roomRounds()
  // The folder name becomes part of a public address. Read it with its joins open too, the way the leak scan reads a file name.
  if ([version, version.replace(/[_-]/g, ' ')].some(name => scanText('version', name, list).length) || known.some(id => version.includes(id)))
    throw new Refusal('Choose a neutral version name.')

  const upload = new Map<string, string>()
  const solo = new Set<string>()
  const clean = (name: string, text: string) => {
    // The match flag itself is allowed here and nowhere else. Repo and app scans still forbid it.
    if (scanText(name, text, list).some(f => madeUp || f.rule !== 'answers not marked made up') || textFaults(JSON.parse(text)).length)
      throw new Refusal('Check ' + name + ' for private data.')
  }
  for (const [name, bytes] of files) {
    const raw = new TextDecoder().decode(bytes)
    // Check both the uploaded text and what a browser reads after decoding escapes.
    clean(name, raw)
    const text = JSON.stringify(JSON.parse(raw))
    clean(name, text)
    if (known.some(id => text.includes(id))) throw new Refusal('Check ' + name + ' for private data.')
    upload.set('solo/' + name.replace(/\.json$/, ''), text)
    if (/habits\.json$/.test(name)) for (const h of JSON.parse(raw).habits as { id: string }[]) solo.add(h.id)
    if (name === 'scenes.json') for (const s of JSON.parse(raw) as { scene: { id: string } }[]) solo.add(s.scene.id)
  }
  if (rooms) {
    if (!madeUp && insideRepo(realpathSync(join(rooms, '..')))) throw new Refusal('Keep match files outside the repo.')
    const { text } = checkedRounds(rooms, solo, madeUp)
    clean('rooms.json', text)
    upload.set('rooms', text)
  }
  const off = offMap(new Map([...upload].map(([name, text]) => [name.replace('solo/', '') + '.json', JSON.parse(text) as unknown])))
  if (off.length) throw new Refusal('A point is off its map, or its map is not in the season: ' + off.join(', ') + '.')
  return { upload, version, dry, lines, place: local ? '--local' as const : '--remote' as const }
}

export function pushSeason(args: string[], { db, say }: Commands) {
  let plan
  try { plan = prepare(args) } catch (error) {
    const message = error instanceof Refusal ? error.message : 'Check the season folder and command options.'
    for (const line of message.split('\n')) say(line)
    return 1
  }
  const { upload, version, dry, place } = plan
  for (const line of plan.lines) say(line)
  for (const [name, text] of upload) say(version + ' ' + name + ' ' + Buffer.byteLength(text) + ' bytes')
  if (!upload.has('rooms')) say('No rooms file. Live rooms will use made-up rounds with this version.')
  if (dry) { say('Dry run complete. Nothing was sent.'); return 0 }
  const v = quote(version)
  // No REPLACE: a version that exists stops the upload, so its files can never change under somebody.
  // delete-everything can run in the middle of this. It marks every version it finds, and from then on nothing more of this one is written.
  const open = `EXISTS (SELECT 1 FROM match_versions WHERE version = ${v} AND ready = 0)`
  const rows = [`INSERT INTO match_versions (version) VALUES (${v});`, ...[...upload].flatMap(([name, text]) => partsOf(text).map((part, n) =>
    `INSERT INTO match_files (version, name, n, body) SELECT ${v}, ${quote(name)}, ${n}, ${quote(part)} WHERE ${open};`))]
  try {
    if (Number(db(`SELECT count(*) AS n FROM match_versions WHERE version = ${v}`, place)[0]?.n) !== 0) {
      say('This version name was used before. Choose a new folder name.')
      return 1
    }
    db(rows.join('\n'), place)
    const there = new Map(db(`SELECT name, sum(length(CAST(body AS BLOB))) AS size FROM match_files WHERE version = ${v} GROUP BY name`, place).map(r => [r.name, r.size]))
    if (there.size !== upload.size || [...upload].some(([name, text]) => there.get(name) !== Buffer.byteLength(text))) throw Error()
    // Only now does the site use it. Until this line, everybody still gets the version from before.
    db(`UPDATE match_versions SET ready = 1 WHERE version = ${v} AND ready = 0;\n` + set('MATCH_VERSION', version, `EXISTS (SELECT 1 FROM match_versions WHERE version = ${v} AND ready = 1)`), place)
    if (db(`SELECT ready FROM match_versions WHERE version = ${v}`, place)[0]?.ready !== 1) throw Error()
  } catch {
    say('The upload stopped, and the site does not use it. Try again with a new folder name.')
    return 1
  }
  say('Sent and checked. Version ' + version + ' is in use when the switch is on.')
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = pushSeason(process.argv.slice(2), { say: console.log, db: database })
