// The switch for match files, and the only code that reads them. Anything missing, wrong or broken means made-up files.
import { parseRounds } from '@duck/contracts/parse'
import type { Floor } from './floors.ts'
import { logFailure } from './log.ts'
import { forRooms, type Rounds } from './rounds.ts'

/** Judging ends on February 3, 2027 at 6:00 PM in New York, and so does the licence. No setting turns match files on after this. */
export const MATCH_ENDS = Date.UTC(2027, 1, 3, 23) // 11 PM in UTC. Months count from 0
/** The only files with an address. A test compares this list with the one the site reads. */
export const SOLO_FILES = ['world', 'scenes', 'places', 'habits', 'season/habits', 'answers', 'weapons', 'tried', 'maps']
const PATIENCE = 2000
const NAME = /^[\w-]{1,64}$/

/** `unknown` means that nobody answered: the database is down, slow or not set up. Only an open room may treat that as a pause. */
export type Said = { mode: 'on' | 'off' | 'unknown'; version: string | null }
/** Asked again every time and never remembered, so off means off at the next request. With a version, on also means that this version was checked and not deleted. */
export async function askSwitch(db: D1Database, wanted?: string): Promise<Said> {
  const off: Said = { mode: 'off', version: null }
  if (Date.now() >= MATCH_ENDS) return off
  let timer: ReturnType<typeof setTimeout> | undefined
  // A database that hangs must not hold up a page or a room.
  const late = new Promise<'late'>((done) => { timer = setTimeout(() => done('late'), PATIENCE) })
  try {
    const row = await Promise.race([late, db.prepare(`WITH said AS (SELECT (SELECT value FROM settings WHERE name = 'DATA_MODE') AS mode, coalesce(?1, (SELECT value FROM settings WHERE name = 'MATCH_VERSION')) AS version)
      SELECT mode, version, EXISTS (SELECT 1 FROM match_versions v WHERE v.version = said.version AND v.ready = 1) AS ready FROM said`)
      .bind(wanted ?? null).first<{ mode: string | null; version: string | null; ready: number }>()])
    if (row === 'late' || !row) return { mode: 'unknown', version: null }
    if (Date.now() >= MATCH_ENDS || row.mode !== 'match' || !row.ready || !row.version || !NAME.test(row.version)) return off
    return { mode: 'on', version: row.version }
  } catch { return { mode: 'unknown', version: null } } finally { clearTimeout(timer) }
}

async function read(db: D1Database, version: string, name: string): Promise<string | null> {
  const { results } = await db.prepare('SELECT body FROM match_files WHERE version = ? AND name = ? ORDER BY n').bind(version, name).all<{ body: string }>()
  return results.length ? results.map((r) => r.body).join('') : null
}

/** The rounds for a new live room, or null for the made-up ones. A fault gives made-up ones too. */
export async function matchRounds(db: D1Database): Promise<{ version: string; rounds: Rounds } | null> {
  const { mode, version } = await askSwitch(db)
  if (mode !== 'on' || !version) return null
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
/** Two kinds of address, and both work with the room server off.
 *  GET /solo/now says which season a page loads. Pages are plain files, so they ask this once when they open. `null` means the made-up one.
 *  GET /solo/<version>/<file>.json gives one of the nine files. */
export async function solo(request: Request, db: D1Database, path: string): Promise<Response> {
  if (request.method !== 'GET') return empty(405, { allow: 'GET' })
  if (path === '/solo/now') {
    const { version } = await askSwitch(db)
    return Response.json({ address: version && `/solo/${version}/` }, { headers: empty(200).headers })
  }
  const [, version, name] = path.match(/^\/solo\/([\w-]{1,64})\/([a-z/]{1,20})\.json$/) ?? []
  if (!version || !name || !SOLO_FILES.includes(name)) return empty(404)
  const { mode } = await askSwitch(db, version)
  if (mode !== 'on') return empty(mode === 'off' ? 404 : 503)
  try {
    const text = await read(db, version, `solo/${name}`)
    if (text === null) return empty(404)
    return new Response(text, { headers: empty(200, { 'content-type': 'application/json; charset=utf-8', 'x-season-version': version }).headers })
  } catch (e) {
    logFailure('read a solo file', e)
    return empty(503)
  }
}
