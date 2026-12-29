// pnpm data:switch judges | everyone | made-up | status | delete-everything [--local]
// pnpm data:switch judge-link SITE [--new]    puts the judge link on the clipboard. It never prints the code. --new makes a new one, and every older link stops working.
// pnpm data:switch check SITE    reads the live site and prints status codes, sizes and whether the shape is right. Never what is in a file.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { names, readSeason } from '../web/src/source/read.ts'
import { DELETE } from './delete_everything.ts'
import { ENDS } from './ends.ts'
import { database, set, type Database, type Place } from './match_db.ts'

/** Where the code of the judge link stays: the Keychain of this Mac. */
type Secret = { read(): string | null; write(code: string): void; copy(text: string): void }
export type Tools = { db: Database; say(line: string): void; secret: Secret }
/** What the setting DATA_MODE holds for each command. A build from before the lock knows only `match`, so for it `judges` means off. */
const MODES: Record<string, string> = { judges: 'judges', everyone: 'match', 'made-up': 'made-up' }
const CODE = /^[\w-]{22}$/

const ITEM = ['-s', 'isaidduck-judge-link', '-a', 'isaidduck']
export const keychain: Secret = {
  read() {
    try { return execFileSync('security', ['find-generic-password', ...ITEM, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null }
  },
  // Through the input, never through the command line, where other programs could read it.
  write(code) { execFileSync('security', ['-i'], { input: `add-generic-password -U ${ITEM.join(' ')} -w ${code}\n`, stdio: ['pipe', 'ignore', 'ignore'] }) },
  copy(text) { execFileSync('pbcopy', { input: text }) },
}

function status({ db, say }: Tools, place: Place) {
  const settings = new Map(db('SELECT name, value FROM settings', place).map(r => [r.name, r.value]))
  const mode = settings.get('DATA_MODE')
  const over = Date.now() >= ENDS
  const on = mode === 'match' ? 'match files for everyone' : mode === 'judges' ? 'match files for people with the judge link' : null
  say('Switch: ' + (!on ? 'made-up files' : over ? 'on, but judging is over, so made-up files' : on))
  say('Judge link: ' + (/^[0-9a-f]{64}$/.test(String(settings.get('JUDGE_LINK'))) ? 'made' : 'none, so it opens for nobody'))
  const files = db('SELECT version, count(DISTINCT name) AS files, sum(length(CAST(body AS BLOB))) AS size FROM match_files GROUP BY version', place)
  for (const { version, files: n, size } of files) say(`Version ${version}${version === settings.get('MATCH_VERSION') ? ', in use' : ''}: ${n} files, ${size} bytes`)
  if (!files.length) say('No match files are stored.')
  say('Saved sessions from match rooms: ' + db('SELECT count(*) AS n FROM sessions WHERE from_match = 1', place)[0]?.n)
}

/** `code` is the code of the judge link. Then everything must be closed without it, and open with it. */
export async function checkSite(site: string, say: Tools['say'], get: typeof fetch = fetch, code: string | null = null): Promise<number> {
  const base = new URL(site).origin
  const pass = code ? { cookie: '__Host-judge=' + code } : undefined
  const read = async (path: string, headers?: Record<string, string>, method = 'GET') => {
    const reply = await get(base + path, { redirect: 'manual', method, ...(headers && { headers }) })
    return { status: reply.status, text: await reply.text(), kept: reply.headers.get('cache-control') !== 'no-store' }
  }
  const addressIn = (text: string) => text.match(/^\{"address":"(\/solo\/[\w-]{1,64}\/)"\}$/)?.[1]
  const closed = (reply: { status: number; text: string }) => reply.status === 200 && reply.text === '{"address":null}'
  const files = Object.values(names)

  const plain = await read('/solo/now')
  const front = pass ? await read('/solo/now', pass) : plain
  const address = addressIn(front.text)
  say('/solo/now ' + front.status + ' ' + Buffer.byteLength(front.text) + ' bytes, ' + (address ? 'match files on' : 'made-up files'))
  if (!address) return closed(front) && closed(plain) ? 0 : 1
  const locked = closed(plain)
  let good = front.status === 200 && !front.kept
  const wrong = (line: string) => { say(line); good = false }
  if (!locked) say('Everyone sees match files, with or without the judge link.')
  else {
    for (const name of files) {
      const { status } = await read(address + name + '.json')
      if (status !== 404) wrong(`${name}.json answered ${status} without the judge link.`)
    }
    // A room that a stranger opens is made up, so it has no maps to give. A judge's room gives its maps to whoever was let in, and nothing else.
    const roomOf = async (headers?: Record<string, string>) => {
      const { roomId } = JSON.parse((await read('/api/rooms', headers, 'POST')).text) as { roomId: string }
      return addressIn((await read('/solo/now?room=' + roomId)).text)
    }
    if (await roomOf()) wrong('A room opened without the judge link has match rounds.')
    const maps = await roomOf(pass)
    if (!maps) say('Rooms: made up, also with the judge link.')
    else for (const name of files) {
      const { status } = await read(maps + name + '.json')
      if (status !== (['world', 'maps', 'places'].includes(name) ? 200 : 404)) wrong(`${name}.json answered ${status} for a phone in a judge's room.`)
    }
    if (good) say('Without the judge link: closed.')
  }
  for (const name of files) {
    const file = await read(address + name + '.json', pass)
    say(name + '.json ' + file.status + ' ' + Buffer.byteLength(file.text) + ' bytes')
    if (file.status !== 200 || file.kept) good = false
  }
  // The site's own reader decides about the shape.
  const before = { fetch: globalThis.fetch, location: globalThis.location }
  try {
    const asked = ((url: string | URL, init?: RequestInit) => get(url, { ...init, headers: { ...init?.headers as Record<string, string>, ...pass } })) as typeof fetch
    Object.assign(globalThis, { fetch: asked, location: { origin: base } })
    await readSeason(address, new AbortController())
    say('Shape: right')
  } catch { say('Shape: wrong'); good = false } finally { Object.assign(globalThis, before) }
  for (const path of ['rooms.json', 'rooms/rooms.json', '', 'index.json']) {
    const reply = await read(address + path, pass)
    if (reply.status !== 404) wrong('A path that should be closed answered ' + reply.status + '.')
  }
  say(good ? 'All good.' : 'Not good. Run pnpm data:switch made-up.')
  return good ? 0 : 1
}

/** The database gets the fingerprint alone, so nobody can read the link out of it. */
function judgeLink(site: string, fresh: boolean, { db, say, secret }: Tools, place: Place) {
  const { origin } = new URL(site)
  const old = fresh ? null : secret.read()
  const code = old && CODE.test(old) ? old : randomBytes(16).toString('base64url')
  if (code !== old) secret.write(code)
  if (secret.read() !== code) throw Error()
  db(set('JUDGE_LINK', createHash('sha256').update(code).digest('hex')), place)
  secret.copy(origin + '/solo/judge/' + code)
  say((code === old ? 'The same judge link' : 'A new judge link') + ' is on your clipboard. Paste it in the private testing notes and nowhere else.')
  if (code !== old) say('Every older judge link has stopped working.')
}

export async function matchSwitch(args: string[], tools: Tools): Promise<number> {
  const place: Place = args.includes('--local') ? '--local' : '--remote'
  const [what, site, ...more] = args.filter(a => a !== '--local')
  try {
    if (what === 'check' && site && !more.length) return await checkSite(site, tools.say, fetch, tools.secret.read())
    if (what === 'judge-link' && site && (!more.length || more.join() === '--new')) {
      judgeLink(site, more.length > 0, tools, place)
      return 0
    }
    if (site) throw Error()
    if (what && Object.hasOwn(MODES, what)) tools.db(set('DATA_MODE', MODES[what]!), place)
    else if (what === 'delete-everything') tools.db(DELETE, place)
    else if (what !== 'status') {
      tools.say('Use judges, everyone, made-up, status, delete-everything, judge-link SITE, or check SITE.')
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
  process.exitCode = await matchSwitch(process.argv.slice(2), { say: console.log, db: database, secret: keychain })
