// Saved sessions. What is saved is always what the room itself kept. Nobody can send in arrows as a finished session.
// Until a visitor locks an answer they get the round and nothing else.
import { createHash, randomBytes } from 'node:crypto'
import type { Card, Draft, Fault, Round, SavedSession, SessionClosed, SessionCreated, SessionOpened, Shown } from '@duck/contracts'
import { MAX, ParseError, parseDraft } from '@duck/contracts/parse'
import type { Env } from './index.ts'
import { json, refuse } from './reply.ts'
import { drawingFault, type RoomState } from './rules.ts'
import { finalLine } from './view.ts'

/** What the room answers when it is asked to save. */
export type Saving = { made: SessionCreated } | { status: number; fault: Fault }
/** Past this many answers the oldest gives way, so nobody can fill the database through one link. */
export const MAX_VISITORS = 50

const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex')
const ID = /^[\w-]{22}$/
const roundOnly = ({ id, scene, roundEndsAt, notes, wording, sealHash, sealedAt }: Shown): Round =>
  ({ id, scene, roundEndsAt, notes, wording, sealHash, sealedAt })

/** Only a room calls this, with its own state. Running it twice changes nothing. */
export async function keep(db: D1Database, state: RoomState, { id, deleteKey }: SessionCreated) {
  const last = state.shown.at(-1)!
  const card = state.card!
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO sessions (id, room, delete_key, round, card, line, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, state.id, fingerprint(deleteKey), JSON.stringify(roundOnly(last)), JSON.stringify(card), finalLine(card), new Date().toISOString()),
    ...state.shown.map((shown, n) => db.prepare('INSERT OR IGNORE INTO session_rounds (session, n, shown) VALUES (?, ?, ?)').bind(id, n, JSON.stringify(shown))),
  ])
}

const missing = () => refuse(404, 'id', 'There is no session at this address.', 'Ask the coach for a new link.')
/** Keys travel in this header, never in a link. */
const keyOf = (request: Request) => request.headers.get('authorization')?.match(/^Bearer ([\w-]{22})$/)?.[1] ?? null

/** Reads at most `MAX.bytes`, whatever the sender says the size is. */
async function bodyOf(request: Request, field: string): Promise<unknown> {
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of request.body ?? []) {
    size += part.byteLength
    if (size > MAX.bytes) throw new ParseError('message', 'is too big')
    parts.push(part)
  }
  let body: unknown
  try { body = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { throw new ParseError('message', 'is not one we can read') }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new ParseError('message', 'must be an object')
  for (const key of Object.keys(body)) if (key !== field) throw new ParseError(key.slice(0, MAX.short), 'is not a field of this message')
  return (body as Record<string, unknown>)[field]
}

async function save(request: Request, env: Env): Promise<Response> {
  const roomId = await bodyOf(request, 'roomId')
  if (typeof roomId !== 'string' || !ID.test(roomId)) throw new ParseError('roomId', 'is not a room')
  const said = await env.ROOMS.getByName(roomId).saveSession(keyOf(request) ?? '')
  return 'made' in said ? json(said.made, 201) : json(said.fault, said.status)
}

async function opened(db: D1Database, id: string, visitorToken: string, mine: Draft): Promise<Response> {
  const [head, rounds] = await db.batch<{ card: string; line: string; saved_at: string; shown: string }>([
    db.prepare('SELECT card, line, saved_at FROM sessions WHERE id = ?').bind(id),
    db.prepare('SELECT shown FROM session_rounds WHERE session = ? ORDER BY n').bind(id),
  ])
  const row = head!.results[0]
  if (!row) return missing()
  const session: SavedSession = {
    id, rounds: rounds!.results.map((r) => JSON.parse(r.shown) as Shown), card: JSON.parse(row.card) as Card, line: row.line, savedAt: row.saved_at,
  }
  return json({ visitorToken, session, mine } satisfies SessionOpened)
}

async function read(request: Request, db: D1Database, id: string): Promise<Response> {
  const token = keyOf(request)
  const visitor = token && await db.prepare('SELECT draft FROM session_visitors WHERE token = ? AND session = ?').bind(fingerprint(token), id).first<{ draft: string }>()
  if (visitor) return opened(db, id, token, JSON.parse(visitor.draft) as Draft)
  const row = await db.prepare('SELECT round FROM sessions WHERE id = ?').bind(id).first<{ round: string }>()
  return row ? json({ id, round: JSON.parse(row.round) as Round } satisfies SessionClosed) : missing()
}

async function lock(request: Request, db: D1Database, id: string): Promise<Response> {
  const row = await db.prepare('SELECT round FROM sessions WHERE id = ?').bind(id).first<{ round: string }>()
  if (!row) return missing()
  const draft = parseDraft(await bodyOf(request, 'draft'), 'draft')
  const round = JSON.parse(row.round) as Round
  const fault = drawingFault(draft, round, round.scene.players.filter((p) => p.seat !== null))
  if (fault) return json(fault, 422)
  const token = randomBytes(16).toString('base64url')
  // Saved first, shown after. If the coach deletes it in between, nothing is written and nothing is shown.
  await db.batch([
    db.prepare('INSERT INTO session_visitors (session, token, draft) SELECT id, ?, ? FROM sessions WHERE id = ?').bind(fingerprint(token), JSON.stringify(draft), id),
    db.prepare('DELETE FROM session_visitors WHERE session = ?1 AND n <= (SELECT n FROM session_visitors WHERE session = ?1 ORDER BY n DESC LIMIT 1 OFFSET ?2)').bind(id, MAX_VISITORS),
  ])
  return opened(db, id, token, draft)
}

async function remove(request: Request, env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT room, delete_key FROM sessions WHERE id = ?').bind(id).first<{ room: string; delete_key: string }>()
  if (!row) return missing()
  const key = keyOf(request)
  if (!key || fingerprint(key) !== row.delete_key) return refuse(403, 'authorization', 'Only the coach can delete this session.', "Use the coach's own page.")
  // The room first. If the second step fails, the key still works and the coach can press again.
  await env.ROOMS.getByName(row.room).forgetSession(id)
  await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run() // its rounds and visitors go with it
  return new Response(null, { status: 204, headers: json(null).headers })
}

/** Everything under /api/sessions. */
export async function sessions(request: Request, env: Env, path: string): Promise<Response> {
  const { method } = request
  const [, id, tail] = path.match(/^\/api\/sessions(?:\/([\w-]{22})(\/lock)?)?$/) ?? []
  try {
    if (path === '/api/sessions') return method === 'POST' ? await save(request, env) : refuse(405, 'method', 'Only POST works here.', 'Use POST.')
    if (!id) return missing()
    if (tail) return method === 'POST' ? await lock(request, env.DB, id) : refuse(405, 'method', 'Only POST works here.', 'Use POST.')
    if (method === 'GET') return await read(request, env.DB, id)
    if (method === 'DELETE') return await remove(request, env, id)
    return refuse(405, 'method', 'Only GET and DELETE work here.', 'Use GET or DELETE.')
  } catch (e) {
    if (e instanceof ParseError) return refuse(400, e.field, `This field ${e.why}.`, 'Reload the page and try again.')
    return refuse(503, 'session', 'Saved sessions are not answering.', 'Wait a minute and try again.')
  }
}
