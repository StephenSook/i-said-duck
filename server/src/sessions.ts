// Saved sessions. What is saved is always what the room itself kept. Nobody can send in arrows as a finished session.
// Until a visitor locks an answer they get the round and nothing else.
import { randomBytes } from 'node:crypto'
import type { Card, Draft, Fault, PublicScene, Round, SavedSession, SessionClosed, SessionCreated, SessionOpened, Shown } from '@duck/contracts'
import { roomEnd } from '@duck/contracts/lines'
import { MAX, ParseError, parseDraft } from '@duck/contracts/parse'
import type { Env } from './index.ts'
import { StepFailed, during, logFailure } from './log.ts'
import { behindWall, type Floor } from './floors.ts'
import { askFor, askSwitch, fingerprint, matchFloors, type Lent } from './match.ts'
import { json, refuse } from './reply.ts'
import { drawingFault, feelCounted, type RoomState } from './rules.ts'

/** What the room answers when it is asked to save. */
export type Saving = { made: SessionCreated } | { status: number; fault: Fault }
/** Past this many answers the oldest gives way, so nobody can fill the database through one link. */
export const MAX_VISITORS = 50

const ID = /^[\w-]{22}$/
const roundOnly = ({ id, scene, roundEndsAt, notes, wording, sealHash, sealedAt }: Shown): Round =>
  ({ id, scene, roundEndsAt, notes, wording, sealHash, sealedAt })

/** Only a room calls this, with its own state. Running it twice changes nothing.
 *  `version` is the version of the match files it played, or null, and `key` the fingerprint of the judge link it was opened with. False when this session was deleted, by its coach or with all match files.
 *  That is asked in the same step that writes, so a delete can never fall in between. */
export async function keep(db: D1Database, state: RoomState, { id, deleteKey }: SessionCreated, { version, key }: Lent): Promise<boolean> {
  const last = state.shown.at(-1)!
  const card = state.card!
  const done = await db.batch([
    db.prepare('INSERT OR IGNORE INTO sessions (id, room, delete_key, round, card, line, saved_at, from_match, match_version, match_key) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE NOT EXISTS (SELECT 1 FROM deleting WHERE id = ?1) AND (?9 IS NULL OR EXISTS (SELECT 1 FROM match_versions WHERE version = ?9 AND ready = 1))')
      .bind(id, state.id, fingerprint(deleteKey), JSON.stringify(roundOnly(last)), JSON.stringify(card), roomEnd(card, last), new Date().toISOString(), Number(version !== null), version, key),
    ...state.shown.map((shown, n) => db.prepare('INSERT OR IGNORE INTO session_rounds (session, n, shown) SELECT id, ?, ? FROM sessions WHERE id = ?').bind(n, JSON.stringify(feelCounted(shown)), id)),
    db.prepare('SELECT 1 FROM sessions WHERE id = ?').bind(id),
  ])
  return done.at(-1)!.results.length > 0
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

/** A session from a match room opens only while the switch says on, and only while the judge link it was made with is the one in use. Its coach can still delete it. */
async function closed(db: D1Database, id: string): Promise<Response | null> {
  const row = await during('find where the session came from', () => db.prepare('SELECT from_match, match_version AS version, match_key AS key FROM sessions WHERE id = ?').bind(id).first<{ from_match: number } & Lent>())
  if (row?.from_match !== 1) return null
  const { mode } = await askFor(db, row)
  if (mode === 'on') return null
  if (mode === 'unknown') return refuse(503, 'session', 'Saved sessions are not answering.', 'Wait a minute and try again.')
  return refuse(404, 'id', 'This session used match files, and they are closed now.', 'Open a new room.')
}

async function save(request: Request, env: Env): Promise<Response> {
  const roomId = await bodyOf(request, 'roomId')
  if (typeof roomId !== 'string' || !ID.test(roomId)) throw new ParseError('roomId', 'is not a room')
  const said = await during('save, ask the room', async (): Promise<Saving> => await env.ROOMS.getByName(roomId).saveSession(keyOf(request) ?? ''))
  return 'made' in said ? json(said.made, 201) : json(said.fault, said.status)
}

async function opened(db: D1Database, id: string, visitorToken: string, mine: Draft): Promise<Response> {
  const [head, rounds] = await during('open, read the rounds', () => db.batch<{ card: string; saved_at: string; shown: string }>([
    db.prepare('SELECT card, saved_at FROM sessions WHERE id = ?').bind(id),
    db.prepare('SELECT shown FROM session_rounds WHERE session = ? ORDER BY n').bind(id),
  ]))
  const row = head!.results[0]
  if (!row) return missing()
  const shown = rounds!.results.map((r) => feelCounted(JSON.parse(r.shown) as Shown)) // an older build saved who was sure
  const card = JSON.parse(row.card) as Card
  const session: SavedSession = {
    // Worked out again here, because a session saved before December 28 can hold the plan where the skip line belongs.
    id, rounds: shown, card, line: roomEnd(card, shown.at(-1)!), savedAt: row.saved_at,
  }
  return json({ visitorToken, session, mine } satisfies SessionOpened)
}

async function read(request: Request, db: D1Database, id: string): Promise<Response> {
  const token = keyOf(request)
  const visitor = token && await during('read, find the visitor', () => db.prepare('SELECT draft FROM session_visitors WHERE token = ? AND session = ?').bind(fingerprint(token), id).first<{ draft: string }>())
  if (visitor) return opened(db, id, token, JSON.parse(visitor.draft) as Draft)
  const row = await during('read, find the round', () => db.prepare('SELECT round FROM sessions WHERE id = ?').bind(id).first<{ round: string }>())
  return row ? json({ id, round: JSON.parse(row.round) as Round } satisfies SessionClosed) : missing()
}

/** The maps of the upload that the session was played on, which a visitor's page loads. A page that could not get them may draw on another upload. So an arrow that
 *  hits a wall is held to the other uploads too, and taken when it is clear on any of them. That is rare, and no room waits for it. */
async function visitorFloors(db: D1Database, path: Draft['path'], scene: PublicScene, own: string | null): Promise<Floor[]> {
  const version = own ?? (await askSwitch(db)).version
  const floors = version ? await matchFloors(db, version) : null
  if (!floors || !behindWall(path, scene, floors)) return floors ?? []
  const older = await during('lock, find the other uploads', () => db.prepare('SELECT version FROM match_versions WHERE ready = 1 AND version <> ?').bind(version).all<{ version: string }>())
  for (const one of older.results) {
    const then = await matchFloors(db, one.version)
    if (!then || !behindWall(path, scene, then)) return then ?? []
  }
  return floors
}

async function lock(request: Request, db: D1Database, id: string): Promise<Response> {
  const row = await during('lock, find the round', () => db.prepare('SELECT round, from_match, match_version FROM sessions WHERE id = ?').bind(id).first<{ round: string; from_match: number; match_version: string | null }>())
  if (!row) return missing()
  const draft = parseDraft(await bodyOf(request, 'draft'), 'draft')
  const round = JSON.parse(row.round) as Round
  const fault = drawingFault(draft, round, round.scene.players.filter((p) => p.seat !== null), row.from_match === 1 ? await visitorFloors(db, draft.path, round.scene, row.match_version) : [])
  if (fault) return json(fault, 422)
  const token = randomBytes(16).toString('base64url')
  // Saved first, shown after. If the coach deletes it in between, nothing is written and nothing is shown.
  await during('lock, keep the answer', () => db.batch([
    db.prepare('INSERT INTO session_visitors (session, token, draft) SELECT id, ?, ? FROM sessions WHERE id = ?').bind(fingerprint(token), JSON.stringify(draft), id),
    db.prepare('DELETE FROM session_visitors WHERE session = ?1 AND n <= (SELECT n FROM session_visitors WHERE session = ?1 ORDER BY n DESC LIMIT 1 OFFSET ?2)').bind(id, MAX_VISITORS),
  ]))
  return opened(db, id, token, draft)
}

async function remove(request: Request, env: Env, id: string): Promise<Response> {
  // A session whose delete stopped half way is found too, so the same key finishes it.
  const row = await during('delete, find the session', () => env.DB.prepare('SELECT room, delete_key FROM sessions WHERE id = ?1 UNION ALL SELECT room, delete_key FROM deleting WHERE id = ?1')
    .bind(id).first<{ room: string; delete_key: string }>())
  if (!row) return missing()
  const key = keyOf(request)
  if (!key || fingerprint(key) !== row.delete_key) return refuse(403, 'authorization', 'Only the coach can delete this session.', "Use the coach's own page.")
  // The link closes first, in one step. The note in `deleting` stays until the room is empty, so any step can be done again.
  await during('delete, close the link', () => env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO deleting (id, room, delete_key) VALUES (?, ?, ?)').bind(id, row.room, row.delete_key),
    env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id), // its rounds and visitors go with it
  ]))
  await during('delete, empty the room', () => env.ROOMS.getByName(row.room).forgetSession(id))
  await during('delete, clear the note', () => env.DB.prepare('DELETE FROM deleting WHERE id = ?').bind(id).run())
  return new Response(null, { status: 204, headers: json(null).headers })
}

/** Everything under /api/sessions. */
export async function sessions(request: Request, env: Env, path: string): Promise<Response> {
  const { method } = request
  const [, id, tail] = path.match(/^\/api\/sessions(?:\/([\w-]{22})(\/lock)?)?$/) ?? []
  try {
    if (path === '/api/sessions') return method === 'POST' ? await save(request, env) : refuse(405, 'method', 'Only POST works here.', 'Use POST.')
    if (!id) return missing()
    const no = method === 'DELETE' ? null : await closed(env.DB, id)
    if (no) return no
    if (tail) return method === 'POST' ? await lock(request, env.DB, id) : refuse(405, 'method', 'Only POST works here.', 'Use POST.')
    if (method === 'GET') return await read(request, env.DB, id)
    if (method === 'DELETE') return await remove(request, env, id)
    return refuse(405, 'method', 'Only GET and DELETE work here.', 'Use GET or DELETE.')
  } catch (e) {
    if (e instanceof ParseError) return refuse(400, e.field, `This field ${e.why}.`, 'Reload the page and try again.')
    if (e instanceof StepFailed) logFailure(e.step, e.cause)
    else logFailure('saved sessions', e)
    return refuse(503, 'session', 'Saved sessions are not answering.', 'Wait a minute and try again.')
  }
}
