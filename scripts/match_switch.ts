// pnpm data:switch match | made-up | status | delete-everything [--local]
// pnpm data:switch check SITE    reads the live site and prints status codes, sizes and whether the shape is right. Never what is in a file.
import { pathToFileURL } from 'node:url'
import { names, readSeason } from '../web/src/source/read.ts'
import { ENDS } from './ends.ts'
import { database, set, type Database, type Place } from './match_db.ts'

type Tools = { db: Database; say(line: string): void }

/** Sessions go with their rounds and answers. A room whose version is not ready never opens again, also when the switch is turned on later, and empties itself within a day. */
const DELETE = [
  "DELETE FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION');",
  'UPDATE match_versions SET ready = 0;',
  'DELETE FROM match_files;',
  'DELETE FROM session_rounds WHERE session IN (SELECT id FROM sessions WHERE from_match = 1);',
  'DELETE FROM session_visitors WHERE session IN (SELECT id FROM sessions WHERE from_match = 1);',
  'DELETE FROM sessions WHERE from_match = 1;',
].join('\n')

function status({ db, say }: Tools, place: Place) {
  const settings = new Map(db('SELECT name, value FROM settings', place).map(r => [r.name, r.value]))
  const mode = settings.get('DATA_MODE')
  const over = Date.now() >= ENDS
  say('Switch: ' + (mode === 'match' ? over ? 'match, but judging is over, so made-up files' : 'match files' : 'made-up files'))
  const files = db('SELECT version, count(DISTINCT name) AS files, sum(length(CAST(body AS BLOB))) AS size FROM match_files GROUP BY version', place)
  for (const { version, files: n, size } of files) say(`Version ${version}${version === settings.get('MATCH_VERSION') ? ', in use' : ''}: ${n} files, ${size} bytes`)
  if (!files.length) say('No match files are stored.')
  say('Saved sessions from match rooms: ' + db('SELECT count(*) AS n FROM sessions WHERE from_match = 1', place)[0]?.n)
}

export async function checkSite(site: string, say: Tools['say'], get: typeof fetch = fetch): Promise<number> {
  const base = new URL(site).origin
  const read = async (path: string) => {
    const reply = await get(base + path, { redirect: 'manual' })
    return { status: reply.status, text: await reply.text(), kept: reply.headers.get('cache-control') !== 'no-store' }
  }
  const front = await read('/solo/now')
  const address = front.text.match(/^\{"address":"(\/solo\/[\w-]{1,64}\/)"\}$/)?.[1]
  say('/solo/now ' + front.status + ' ' + Buffer.byteLength(front.text) + ' bytes, ' + (address ? 'match files on' : 'made-up files'))
  if (!address) return front.status === 200 && front.text === '{"address":null}' ? 0 : 1
  let good = front.status === 200 && !front.kept
  for (const name of Object.values(names)) {
    const file = await read(address + name + '.json')
    say(name + '.json ' + file.status + ' ' + Buffer.byteLength(file.text) + ' bytes')
    if (file.status !== 200 || file.kept) good = false
  }
  // The site's own reader decides about the shape.
  const before = { fetch: globalThis.fetch, location: globalThis.location }
  try {
    Object.assign(globalThis, { fetch: get, location: { origin: base } })
    await readSeason(address, new AbortController())
    say('Shape: right')
  } catch { say('Shape: wrong'); good = false } finally { Object.assign(globalThis, before) }
  for (const path of ['rooms.json', 'rooms/rooms.json', '', 'index.json']) {
    const reply = await read(address + path)
    if (reply.status !== 404) { say('A path that should be closed answered ' + reply.status + '.'); good = false }
  }
  say(good ? 'All good.' : 'Not good. Run pnpm data:switch made-up.')
  return good ? 0 : 1
}

export async function matchSwitch(args: string[], tools: Tools): Promise<number> {
  const place: Place = args.includes('--local') ? '--local' : '--remote'
  const [what, site, ...more] = args.filter(a => a !== '--local')
  try {
    if (what === 'check' && site && !more.length) return await checkSite(site, tools.say)
    if (site) throw Error()
    if (what === 'match' || what === 'made-up') tools.db(set('DATA_MODE', what), place)
    else if (what === 'delete-everything') tools.db(DELETE, place)
    else if (what !== 'status') {
      tools.say('Use match, made-up, status, delete-everything, or check SITE.')
      return 1
    }
    status(tools, place)
    return 0
  } catch {
    tools.say(what === 'made-up' ? 'NOT switched off. Try again, or use the Cloudflare page as docs/MATCH-FILES.md says.' : 'That did not work. Nothing was printed, because it could hold match data.')
    return 1
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = await matchSwitch(process.argv.slice(2), { say: console.log, db: database })
