// The switch for match files, and the only code that reads them. Anything missing, wrong or broken means made-up files.
import { parseRounds } from '@duck/contracts/parse'
import { logFailure } from './log.ts'
import { forRooms, type Rounds } from './rounds.ts'

/** Judging ends on February 3, 2027 at 6:00 PM in New York, and so does the licence. No setting turns match files on after this. */
export const MATCH_ENDS = Date.UTC(2027, 1, 3, 23) // 11 PM in UTC. Months count from 0
/** The only files with an address. A test compares this list with the one the site reads. */
export const SOLO_FILES = ['world', 'scenes', 'places', 'habits', 'season/habits', 'answers', 'weapons', 'tried', 'maps']
const PATIENCE = 2000

async function setting(db: D1Database, name: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  // A database that hangs must not hold up a page.
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), PATIENCE) })
  try {
    return (await Promise.race([db.prepare('SELECT value FROM settings WHERE name = ?').bind(name).first<{ value: string }>(), late]))?.value ?? null
  } catch { return null } finally { clearTimeout(timer) }
}
/** Asked again every time and never remembered, so off means off at the next request. */
export async function matchOn(db: D1Database): Promise<boolean> {
  return Date.now() < MATCH_ENDS && (await setting(db, 'DATA_MODE')) === 'match' && Date.now() < MATCH_ENDS
}

async function read(db: D1Database, version: string, name: string): Promise<string | null> {
  const { results } = await db.prepare('SELECT body FROM match_files WHERE version = ? AND name = ? ORDER BY n').bind(version, name).all<{ body: string }>()
  return results.length ? results.map((r) => r.body).join('') : null
}

/** The rounds for a new live room, or null for the made-up ones. */
export async function matchRounds(db: D1Database): Promise<Rounds | null> {
  if (!(await matchOn(db))) return null
  try {
    const version = await setting(db, 'MATCH_VERSION')
    const text = version && await read(db, version, 'rooms')
    if (!text) return null
    const { habits, scenes } = parseRounds(JSON.parse(text))
    const rounds = forRooms({ habits, scenes })
    return rounds.habits.length ? rounds : null
  } catch (e) {
    logFailure('open a room, read its rounds', e)
    return null
  }
}

const empty = (status: number, more: Record<string, string> = {}) => new Response(null, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', ...more },
})
/** GET /solo/<version>/<file>.json. It never asks a room, so it works with the room server off. */
export async function soloFile(request: Request, db: D1Database, path: string): Promise<Response> {
  if (request.method !== 'GET') return empty(405, { allow: 'GET' })
  const [, version, name] = path.match(/^\/solo\/([\w-]{1,64})\/([a-z/]{1,20})\.json$/) ?? []
  if (!version || !name || !SOLO_FILES.includes(name) || !(await matchOn(db))) return empty(404)
  try {
    const text = await read(db, version, `solo/${name}`)
    if (text === null) return empty(404)
    const { headers } = empty(200, { 'content-type': 'application/json; charset=utf-8', 'x-season-version': version })
    return new Response(text, { headers })
  } catch (e) {
    logFailure('read a solo file', e)
    return empty(503)
  }
}

const APP = /<script type="module"[^>]*\ssrc="(\/assets\/index-[\w-]+\.js)"[^>]*><\/script>/g
const START = /\/assets\/season-start-[\w-]+\.js/g
/** Swaps the one script of the page for the one that loads the season first. Null when the page is not as we know it. */
export function withSeason(html: string, version: string): string | null {
  const apps = [...html.matchAll(APP)]
  const starts = [...new Set(html.match(START) ?? [])]
  if (apps.length !== 1 || starts.length !== 1 || !/^[\w-]{1,64}$/.test(version)) return null
  return html.replace(apps[0]![0], `<script type="module" src="${starts[0]}" data-source="/solo/${version}/" data-app="${apps[0]![1]}"></script>`)
}
/** Every page of the site. With the switch off, or with any fault, it is the built page, unchanged. */
export async function page(request: Request, db: D1Database, assets: Fetcher): Promise<Response> {
  const version = /^(GET|HEAD)$/.test(request.method) && await matchOn(db) ? await setting(db, 'MATCH_VERSION') : null
  if (!version) return assets.fetch(request)
  // Without these two, a browser could be told to keep a page it saved while the switch was off.
  const asked = new Headers(request.headers)
  asked.delete('if-none-match')
  asked.delete('if-modified-since')
  const reply = await assets.fetch(new Request(request, { headers: asked }))
  if (!reply.ok || !reply.headers.get('content-type')?.startsWith('text/html')) return reply
  const built = await reply.text()
  const headers = new Headers(reply.headers)
  for (const name of ['etag', 'last-modified', 'content-length']) headers.delete(name)
  headers.set('cache-control', 'no-store')
  return new Response(request.method === 'HEAD' ? null : withSeason(built, version) ?? built, { status: reply.status, headers })
}
