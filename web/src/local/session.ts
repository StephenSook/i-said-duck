import type { Draft, SessionClosed, SessionCreated, SessionOpened, Shown, View } from '@duck/contracts'
import { parseDraft, parseServerMsg } from '@duck/contracts/parse'
import { feelCounted } from './feel.ts'
import { savedHere } from '../ui/SaveSession.tsx'
import { keep } from './keep.ts'
import { SEATS } from './setup.ts'
import { forgetSession, savedSentences } from './library.ts'

export const sessionId = (value: unknown): value is string => typeof value === 'string' && value.length === 22 && /^[\w-]{22}$/.test(value)
export const savedLink = (id: string) => new URL('/saved#' + id, location.origin).href

export function restartVisit(id: string) {
  const slot = 'duck-visit-' + id
  for (const seat of SEATS) keep(slot + '-draft-' + seat, null)
  keep(slot, null)
}

const messages = {
  missing: 'This session is missing or was deleted.',
  server: 'There is no room server here.',
  offline: 'You are offline. Go online and lock your arrow again.',
  connection: 'Check your connection.',
  timeout: 'The room server took too long to answer.',
  reply: 'We could not read the room server reply.',
  drawing: 'The server could not use this drawing. Try another path.',
  refused: 'The room server could not do that. Try again.',
  cleanup: 'This browser could not erase the sentences. Try deleting this session again.',
}

export class SessionError extends Error {
  constructor(readonly kind: keyof typeof messages, said = messages[kind]) { super(said) }
}

function object(value: unknown, ...fields: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== fields.length ||
    !fields.every(field => Object.hasOwn(value, field))) throw new SessionError('reply')
  return value as Record<string, unknown>
}

const view = (data: unknown): View => {
  const parsed = parseServerMsg({ type: 'view', view: data })
  if (parsed.type !== 'view') throw new SessionError('reply')
  return parsed.view
}

/** The server's own words about a drawing, like in a live room. Anything that is not one of our refusals gets the general line. */
function whyNot(data: unknown): string | undefined {
  try {
    const said = parseServerMsg({ type: 'refused', ...object(data, 'field', 'why', 'fix') })
    if (said.type === 'refused') return said.why + ' ' + said.fix
  } catch { /* not ours */ }
}

function closed(data: unknown, id: string): SessionClosed {
  const reply = object(data, 'id', 'round')
  const drawing = view({ phase: 'drawing', round: reply.round, mine: null, myReason: null })
  if (reply.id !== id || drawing.phase !== 'drawing') throw new SessionError('reply')
  return { id, round: drawing.round }
}

export function opened(data: unknown, id: string): SessionOpened {
  const { visitorToken, session, mine } = object(data, 'visitorToken', 'session', 'mine')
  const { id: found, rounds, card, line, savedAt } = object(session, 'id', 'rounds', 'card', 'line', 'savedAt')
  if (found !== id || !sessionId(visitorToken) || typeof savedAt !== 'string' ||
    !Array.isArray(rounds) || !rounds.length) throw new SessionError('reply')
  const finished = view({ phase: 'finished', card, line, mine: null })
  if (finished.phase !== 'finished') throw new SessionError('reply')
  const shown = rounds.map((now: unknown): Shown => {
    const revealed = view({ phase: 'revealed', now, before: null, control: null })
    if (revealed.phase !== 'revealed' || revealed.now.answers.some(a => !a.path.length)) throw new SessionError('reply')
    return feelCounted(revealed.now)
  })
  const draft = parseDraft(mine, 'mine')
  if (!draft.path.length) throw new SessionError('reply')
  return { visitorToken, session: { id, rounds: shown, savedAt, card: finished.card, line: finished.line }, mine: draft }
}

async function request<T>(path: string, method: string, key: string | undefined, body: unknown, read: (data: unknown) => T): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new SessionError('timeout')); controller.abort() }, 5000)
  })
  const run = async () => {
    const headers = new Headers()
    if (key) headers.set('Authorization', 'Bearer ' + key)
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    const response = await fetch('/api/sessions' + path, {
      method, headers, signal: controller.signal, cache: 'no-store', redirect: 'error',
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }).catch(() => { throw new SessionError('connection') })
    if (method === 'DELETE' && response.status === 204) return read(null)
    if (!response.headers.get('content-type')?.includes('application/json')) throw new SessionError('server')
    if (response.status === 404) throw new SessionError('missing')
    if (path.endsWith('/lock') && response.status === 422) throw new SessionError('drawing', whyNot(await response.json().catch(() => null)))
    if (path.endsWith('/lock') && response.status === 400) throw new SessionError('drawing')
    if (!response.ok || method === 'DELETE') throw new SessionError('refused')
    try { return read(await response.json()) } catch { throw new SessionError('reply') }
  }
  try { return await Promise.race([run(), deadline]) } finally { clearTimeout(timer) }
}

// The coach can still delete from the open page if the browser refused to store the link.
const origins = new Map<string, string>()
const notices = new Map<string, (message: string) => void>()
export function watchCleanup(room: string, show: (message: string) => void) {
  notices.set(room, show)
  return () => { notices.delete(room) }
}

export const save = (roomId: string, key: string) => request<SessionCreated>('', 'POST', key, { roomId }, data => {
  const { id, deleteKey } = object(data, 'id', 'deleteKey')
  if (!sessionId(id) || !sessionId(deleteKey)) throw new SessionError('reply')
  origins.set(id, roomId)
  if (!savedSentences(roomId, id)) notices.get(roomId)?.('This browser could not update your sentence history.')
  return { id, deleteKey }
})

const at = (id: string) => {
  if (!sessionId(id)) throw new SessionError('missing')
  return '/' + id
}
export async function open(id: string, key?: string): Promise<SessionClosed | SessionOpened> {
  return request(at(id), 'GET', key, undefined, data =>
    key && data && typeof data === 'object' && 'session' in data ? opened(data, id) : closed(data, id))
}
export async function lock(id: string, draft: Draft): Promise<SessionOpened> {
  if (navigator.onLine === false) throw new SessionError('offline')
  return request(at(id) + '/lock', 'POST', undefined, { draft }, data => opened(data, id))
}
export async function remove(id: string, key: string): Promise<void> {
  const room = origins.get(id) ?? savedHere(id)
  let missing: SessionError | undefined
  try {
    await request(at(id), 'DELETE', key, undefined, data => {
      if (data !== null) throw new SessionError('reply')
    })
  } catch (error) {
    if (!(error instanceof SessionError && error.kind === 'missing')) throw error
    missing = error
  }
  if (!forgetSession(id, room)) {
    if (room) notices.get(room)?.(messages.cleanup)
    throw new SessionError('cleanup')
  }
  if (room) notices.get(room)?.('')
  origins.delete(id)
  if (missing) throw missing
}
