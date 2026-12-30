// pnpm data:switch judges | everyone | made-up | status | delete-everything [--local]
// pnpm data:switch judge-link SITE [--new]    puts the judge link on the clipboard. It never prints the code. --new makes a new one, and every older link stops working.
// pnpm data:switch check judges|everyone|made-up SITE    fails when the live site is not in that state. It reads the site and prints status codes, sizes and whether the shape is right. Never what is in a file.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { clipStem } from '../web/src/source/clips.ts'
import { guestFloors } from '../web/src/source/guest.ts'
import { limit, names, readSeason } from '../web/src/source/read.ts'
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

/** `code` is the code of the judge link. With `judges`, everything must be closed without it and open with it. */
export async function checkSite(wanted: string, site: string, say: Tools['say'], get: typeof fetch = fetch, code: string | null = null): Promise<number> {
  const base = new URL(site).origin
  const pass = code ? { cookie: '__Host-judge=' + code } : undefined
  const read = async (path: string, headers?: Record<string, string>, method = 'GET') => {
    const reply = await get(base + path, { redirect: 'manual', method, ...(headers && { headers }) })
    return { status: reply.status, text: await reply.text(), kept: reply.headers.get('cache-control') !== 'no-store' }
  }
  const addressIn = (text: string) => text.match(/^\{"address":"(\/solo\/[\w-]{1,64}\/)"(?:,"judge":true)?\}$/)?.[1]
  /** Runs the site's own reader. It gets its files with these headers. */
  const reads = async <T>(job: () => Promise<T>, headers?: Record<string, string>): Promise<T | null> => {
    const before = { fetch: globalThis.fetch, location: globalThis.location }
    const asked = ((url: string | URL, init?: RequestInit) => get(new URL(url, base), { ...init, headers: { ...init?.headers as Record<string, string>, ...headers } })) as typeof fetch
    try {
      Object.assign(globalThis, { fetch: asked, location: { origin: base } })
      return await job()
    } catch { return null } finally { Object.assign(globalThis, before) }
  }
  const closed = (reply: { status: number; text: string }) => reply.status === 200 && reply.text === '{"address":null}'
  const files = [...Object.values(names), clipStem]

  const plain = await read('/solo/now')
  const front = pass ? await read('/solo/now', pass) : plain
  const address = addressIn(front.text)
  say('/solo/now ' + front.status + ' ' + Buffer.byteLength(front.text) + ' bytes, ' + (address ? 'match files on' : 'made-up files'))
  const locked = closed(plain)
  const state = address ? locked ? 'judges' : 'everyone' : closed(front) && locked ? 'made-up' : 'broken'
  if (state !== wanted) {
    say(`NOT ${wanted}. The site is ${state}.` + (wanted === 'judges' && !pass ? ' This Mac has no judge link yet.' : ''))
    return 1
  }
  if (!address) return 0
  if (Date.now() >= ENDS) {
    say('Match rounds have ended. The site should give no address.')
    return 1
  }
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
      const reply = await read('/api/rooms', headers, 'POST')
      const id = reply.status === 201 && (JSON.parse(reply.text) as { roomId?: string }).roomId
      if (!id || !CODE.test(id)) { wrong('A room did not open.'); return null }
      return { id, maps: addressIn((await read('/solo/now?room=' + id)).text) }
    }
    if ((await roomOf())?.maps) wrong('A room opened without the judge link has match rounds.')
    const room = await roomOf(pass)
    if (room && !room.maps) say('Rooms: made up, also with the judge link.')
    else if (room) {
      for (const name of files) {
        const { status } = await read(room.maps + name + '.json')
        if (status !== (['world', 'maps', 'places'].includes(name) ? 200 : 404)) wrong(`${name}.json answered ${status} for a phone in a judge's room.`)
      }
      if (!(await reads(() => guestFloors('room', room.id)))?.length) wrong("A phone in a judge's room cannot read its maps.")
    }
    if (good) say('Without the judge link: closed.')
  }
  const season = await reads(() => readSeason(address, new AbortController()), pass)
  for (const name of files) {
    const file = await read(address + name + '.json', pass)
    if (name === clipStem && !season?.clipIndex) {
      if (file.status !== 404) wrong('This season has replays that its round list does not name.')
      continue
    }
    say(name + '.json ' + file.status + ' ' + Buffer.byteLength(file.text) + ' bytes')
    if (file.status !== 200 || file.kept || Buffer.byteLength(file.text) > limit) good = false
  }
  // The site's own reader decides about the shape.
  const load = season?.loadClips
  if (season && (!load || await reads(() => load(AbortSignal.timeout(8000)), pass))) say('Shape: right')
  else wrong('Shape: wrong')
  for (const path of ['rooms.json', 'rooms/rooms.json', '', 'index.json']) {
    const reply = await read(address + path, pass)
    if (reply.status !== 404) wrong('A path that should be closed answered ' + reply.status + '.')
  }
  say(good ? 'All good.' : 'Not good. Run pnpm data:switch made-up.')
  return good ? 0 : 1
}

/** The database gets the fingerprint alone, so nobody can read the link out of it.
 *  Without --new this never changes a link: it copies the one in use, or makes the very first one. So a code that leaked and was taken off the site by hand,
 *  on a computer without this Keychain, cannot come back from here. */
function judgeLink(site: string, fresh: boolean, { db, say, secret }: Tools, place: Place) {
  const { origin } = new URL(site)
  const print = (text: string) => createHash('sha256').update(text).digest('hex')
  const step = (what: string, job: () => void) => { try { job() } catch { say(what); throw Error() } }
  const copy = (code: string) => step('The link works, but it did not reach your clipboard. Run this again without --new.', () => secret.copy(origin + '/judges#' + code))
  const where = 'is on your clipboard. Paste it in the private testing notes and nowhere else.'
  if (!fresh) {
    const old = secret.read()
    const held = db("SELECT name, value FROM settings WHERE name = 'JUDGE_LINK'", place).find(r => r.name === 'JUDGE_LINK')?.value
    if (old && held === print(old)) {
      copy(old)
      say('The same judge link ' + where)
      return
    }
    if (old || held) {
      say('This Mac and the site do not hold the same judge link. Nothing was changed. Use --new to make one that works. It closes any link in use.')
      throw Error()
    }
  }
  const code = randomBytes(16).toString('base64url')
  // The Keychain first, because a link that nobody has cannot be copied again.
  step('The Keychain did not keep the new code. The site was not changed.', () => { secret.write(code); if (secret.read() !== code) throw Error() })
  step('The site did not confirm the new link. Run this again with --new.', () => { db(set('JUDGE_LINK', print(code)), place) })
  copy(code)
  say('A new judge link ' + where)
  say('Every older judge link has stopped working.')
}

export async function matchSwitch(args: string[], tools: Tools): Promise<number> {
  const place: Place = args.includes('--local') ? '--local' : '--remote'
  const [what, site, ...more] = args.filter(a => a !== '--local')
  try {
    if (what === 'check') {
      if (!site || !Object.hasOwn(MODES, site) || more.length !== 1) throw Error()
      return await checkSite(site, more[0]!, tools.say, fetch, tools.secret.read())
    }
    if (what === 'judge-link' && site && (!more.length || more.join() === '--new')) {
      judgeLink(site, more.length > 0, tools, place)
      return 0
    }
    if (site) throw Error()
    if (what && Object.hasOwn(MODES, what)) tools.db(set('DATA_MODE', MODES[what]!), place)
    else if (what === 'delete-everything') tools.db(DELETE, place)
    else if (what !== 'status') {
      tools.say('Use judges, everyone, made-up, status, delete-everything, judge-link SITE, or check judges SITE.')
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
