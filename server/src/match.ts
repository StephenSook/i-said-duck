// The switch and the lock for match files, and the only code that reads them. Anything missing, wrong or broken means made-up files.
import { createHash } from 'node:crypto'
import { parseRounds } from '@duck/contracts/parse'
import type { Floor } from './floors.ts'
import type { Env } from './index.ts'
import { logFailure } from './log.ts'
import { forRooms, type Rounds } from './rounds.ts'

/** Judging ends on February 3, 2027 at 6:00 PM in New York, and so does the licence. No setting turns match files on after this. */
export const MATCH_ENDS = Date.UTC(2027, 1, 3, 23) // 11 PM in UTC. Months count from 0
/** The only files with an address. A test compares this list with the one the site reads. */
export const SOLO_FILES = ['world', 'scenes', 'places', 'habits', 'season/habits', 'answers', 'weapons', 'tried', 'maps']
const PATIENCE = 2000
const NAME = /^[\w-]{1,64}$/

export const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex')
/** The judge link puts its code in this cookie. Scripts on the page cannot read it. */
const COOKIE = '__Host-judge'
export const passOf = (request: Request) => request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-judge=([\w-]{22})(?:;|$)/)?.[1] ?? null

/** `unknown` means that nobody answered: the database is down, slow or not set up. Only an open room may treat that as a pause.
 *  `lock` is the setting JUDGE_LINK: the fingerprint of the code in the judge link, or `everyone`. */
export type Said = { mode: 'on' | 'off' | 'unknown'; version: string | null; lock: string | null }
/** Only these two open the lock. No setting, or any other one, lets nobody in. */
const opens = (lock: string | null, pass: string | null) => lock === 'everyone' || (pass !== null && lock === fingerprint(pass))
/** Asked again every time and never remembered, so off means off at the next request. With a version, on also means that this version was checked and not deleted. */
export async function askSwitch(db: D1Database, wanted?: string): Promise<Said> {
  const off: Said = { mode: 'off', version: null, lock: null }
  if (Date.now() >= MATCH_ENDS) return off
  let timer: ReturnType<typeof setTimeout> | undefined
  // A database that hangs must not hold up a page or a room.
  const late = new Promise<'late'>((done) => { timer = setTimeout(() => done('late'), PATIENCE) })
  try {
    const row = await Promise.race([late, db.prepare(`WITH said AS (SELECT (SELECT value FROM settings WHERE name = 'DATA_MODE') AS mode, coalesce(?1, (SELECT value FROM settings WHERE name = 'MATCH_VERSION')) AS version)
      SELECT mode, version, (SELECT value FROM settings WHERE name = 'JUDGE_LINK') AS lock, EXISTS (SELECT 1 FROM match_versions v WHERE v.version = said.version AND v.ready = 1) AS ready FROM said`)
      .bind(wanted ?? null).first<{ mode: string | null; version: string | null; lock: string | null; ready: number }>()])
    if (row === 'late' || !row) return { mode: 'unknown', version: null, lock: null }
    if (Date.now() >= MATCH_ENDS || row.mode !== 'match' || !row.ready || !row.version || !NAME.test(row.version)) return off
    return { mode: 'on', version: row.version, lock: row.lock }
  } catch { return { mode: 'unknown', version: null, lock: null } } finally { clearTimeout(timer) }
}

async function read(db: D1Database, version: string, name: string): Promise<string | null> {
  const { results } = await db.prepare('SELECT body FROM match_files WHERE version = ? AND name = ? ORDER BY n').bind(version, name).all<{ body: string }>()
  return results.length ? results.map((r) => r.body).join('') : null
}

/** The rounds for a new live room, or null for the made-up ones. A coach without the judge link gets made-up ones, and so does everybody after a fault. */
export async function matchRounds(db: D1Database, pass: string | null): Promise<{ version: string; rounds: Rounds } | null> {
  const { mode, version, lock } = await askSwitch(db)
  if (mode !== 'on' || !version || !opens(lock, pass)) return null
  try {
    const text = await read(db, version, 'rooms')
    if (!text) return null
    const { habits, scenes } = parseRounds(JSON.parse(text))
    const rounds = forRooms({ habits, scenes })
    return rounds.habits.length ? { version, rounds } : null
  } catch (e) {
    logFailure('open a room, read its rounds', e)
    return null
  }
}

/** The maps of one upload, or null when nobody answers in time or the files are broken. Then the arrow is taken, because a player must never
 *  lose one to our own fault. The page has already kept it out of the walls. An upload never changes, so the answer can be kept. */
export async function matchFloors(db: D1Database, version: string): Promise<Floor[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('the database did not answer in time')), PATIENCE) })
  try {
    const [world, maps] = await Promise.race([late, Promise.all([read(db, version, 'solo/world'), read(db, version, 'solo/maps')])])
    if (!world || !maps) return null
    return [JSON.parse(world) as Floor, ...(JSON.parse(maps) as { maps: Floor[] }).maps]
      .map(({ name, madeUp, size, walls, places }) => ({ name, madeUp, size, walls, places: places.map(({ at }) => ({ at })) }))
  } catch (e) {
    logFailure('lock, read the walls', e)
    return null
  } finally { clearTimeout(timer) }
}

const empty = (status: number, more: Record<string, string> = {}) => new Response(null, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', ...more },
})
const move = (to: string, cookie?: string) => empty(303, { location: to, ...(cookie !== undefined && { 'set-cookie': cookie }) })
const cookie = (code: string, seconds: number) => `${COOKIE}=${code}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`

/** GET /solo/judge/<code> is the judge link. It keeps the code in a cookie until judging ends. GET /solo/judge/leave takes it away again. */
async function judge(db: D1Database, code: string): Promise<Response> {
  if (code === 'leave') return move('/', cookie('', 0))
  const { mode, lock } = await askSwitch(db)
  if (mode !== 'on' || !/^[\w-]{22}$/.test(code) || lock !== fingerprint(code)) return move('/judges?closed')
  return move('/', cookie(code, Math.floor((MATCH_ENDS - Date.now()) / 1000)))
}

/** Somebody who was let into a match room, or got the link of a saved match session, needs its map to draw on. The id is that link, and nobody can guess it.
 *  It opens the maps and nothing else: no habits, no counts, no rounds. */
async function guest(env: Env, kind: string, id: string): Promise<Said> {
  const none: Said = { mode: 'off', version: null, lock: null }
  try {
    if (kind === 'room') {
      const version = await env.ROOMS.getByName(id).matchVersion()
      return version ? await askSwitch(env.DB, version) : none
    }
    const row = await env.DB.prepare('SELECT from_match FROM sessions WHERE id = ?').bind(id).first<{ from_match: number }>()
    return row?.from_match === 1 ? await askSwitch(env.DB) : none
  } catch (e) {
    logFailure('find the maps of a room', e)
    return { ...none, mode: 'unknown' }
  }
}
const MAPS: Record<string, (file: string) => string> = {
  world: (file) => file,
  maps: (file) => { const { madeUp, maps } = JSON.parse(file) as { madeUp: boolean; maps: Floor[] }; return JSON.stringify({ madeUp, maps }) },
  places: (file) => JSON.stringify({ madeUp: (JSON.parse(file) as { madeUp: boolean }).madeUp, places: {} }),
}

/** Two kinds of address, and both work with the room server off, except for the maps of a live room.
 *  GET /solo/now says which season a page loads. Pages are plain files, so they ask this once when they open. `null` means the made-up one.
 *  With ?room=<id> or ?saved=<id> it says where the maps of that room or saved session are.
 *  GET /solo/<version>/<file>.json gives one of the nine files. */
export async function solo(request: Request, env: Env, { pathname: path, searchParams }: URL): Promise<Response> {
  if (request.method !== 'GET') return empty(405, { allow: 'GET' })
  const db = env.DB
  if (path.startsWith('/solo/judge/')) return judge(db, path.slice(12))
  if (path === '/solo/now') {
    const say = (address: string | null) => Response.json({ address }, { headers: empty(200).headers })
    for (const kind of ['room', 'saved']) {
      const id = searchParams.get(kind)
      if (id !== null) return say(/^[\w-]{22}$/.test(id) && (await guest(env, kind, id)).version ? `/solo/${kind}-${id}/` : null)
    }
    const { version, lock } = await askSwitch(db)
    return say(version && opens(lock, passOf(request)) ? `/solo/${version}/` : null)
  }
  const [, folder, name] = path.match(/^\/solo\/([\w-]{1,64})\/([a-z/]{1,20})\.json$/) ?? []
  if (!folder || !name || !SOLO_FILES.includes(name)) return empty(404)
  const [, kind, id] = folder.match(/^(room|saved)-([\w-]{22})$/) ?? []
  const cut = MAPS[name]
  if (kind && !cut) return empty(404)
  const { mode, version, lock } = kind ? await guest(env, kind, id!) : await askSwitch(db, folder)
  if (mode !== 'on' || !version) return empty(mode === 'unknown' ? 503 : 404)
  if (!kind && !opens(lock, passOf(request))) return empty(404)
  try {
    const text = await read(db, version, `solo/${name}`)
    if (text === null) return empty(404)
    return new Response(kind ? cut!(text) : text, { headers: empty(200, { 'content-type': 'application/json; charset=utf-8', 'x-season-version': folder }).headers })
  } catch (e) {
    logFailure('read a solo file', e)
    return empty(503)
  }
}
