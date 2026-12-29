import type { RoomCreated } from '@duck/contracts'
import { roomKind } from './roomKind.ts'

function isTicket(body: unknown): body is RoomCreated {
  if (!body || typeof body !== 'object') return false
  const { roomId, coachToken, screenCode, seatCodes } = body as Partial<RoomCreated>
  const code = (value: unknown) => typeof value === 'string' && /^[\w-]{22}$/.test(value)
  return typeof roomId === 'string' && roomKind(roomId) === 'live' &&
    code(coachToken) && code(screenCode) && Array.isArray(seatCodes) &&
    seatCodes.length === 5 && seatCodes.every(code) &&
    new Set([coachToken, screenCode, ...seatCodes]).size === 7
}

/** Bound the wait for headers and for the body. A static host may serve HTML at this path. */
export async function requestLiveTicket(cancel: AbortSignal, madeUp = false): Promise<RoomCreated | null> {
  const request = new AbortController()
  const stop = () => request.abort()
  const timer = setTimeout(stop, 3000)
  cancel.addEventListener('abort', stop, { once: true })
  if (cancel.aborted) stop()
  try {
    const response = await fetch('/api/rooms' + (madeUp ? '?made-up' : ''), { method: 'POST', signal: request.signal })
    if (response.status !== 201) return null
    const body: unknown = await response.json()
    return isTicket(body) ? body : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    cancel.removeEventListener('abort', stop)
  }
}
