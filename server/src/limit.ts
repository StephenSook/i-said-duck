// How many rooms may open in one day, so that nobody uses up the free limits for everybody else. Only opening is counted. Joining, playing and saving never come here.
// The sum behind both numbers is in docs/agent-tasks/2027-01-01-room-limit.md, and server/test/cost.test.ts holds them to what a room really writes.
import { DurableObject } from 'cloudflare:workers'
import { createHmac, randomBytes } from 'node:crypto'
import type { Env } from './index.ts'
import { logFailure } from './log.ts'

/** From one internet address in one day. A whole college can share one address. */
export const ADDRESS_ROOMS = 80
/** On the whole site in one day. The rooms stop here, so that solo, open rooms and saved sessions never meet Cloudflare's own limit. */
export const SITE_ROOMS = 330
const DAY = 24 * 60 * 60 * 1000
/** Cloudflare's free limits start again at midnight UTC, and so do we. */
const midnight = () => (Math.floor(Date.now() / DAY) + 1) * DAY
const PATIENCE = 2000

/** `address` and `site` say which of the two is full. */
export type Answer = 'open' | 'address' | 'site'
/** `from` has one hash for each address that opened a room today. Without `secret` a hash could be undone by trying every address. */
type Today = { ends: number; secret: string; rooms: number; from: Record<string, number> }

/** One object for the whole site. It holds one value, and deletes it at the end of the day. */
export class Counter extends DurableObject<Env> {
  open(address: string | null): Answer {
    const { kv } = this.ctx.storage
    const ends = midnight()
    const kept = kv.get<Today>('today')
    const today = kept?.ends === ends ? kept : { ends, secret: randomBytes(32).toString('base64url'), rooms: 0, from: {} }
    if (today.rooms >= SITE_ROOMS) return 'site'
    const who = address && createHmac('sha256', today.secret).update(address).digest('base64url')
    const before = who ? today.from[who] ?? 0 : 0
    if (before >= ADDRESS_ROOMS) return 'address'
    kv.put('today', { ...today, rooms: today.rooms + 1, from: who ? { ...today.from, [who]: before + 1 } : today.from })
    if (today !== kept) void this.ctx.storage.setAlarm(ends)
    return 'open'
  }

  /** A late alarm of yesterday must not empty today. */
  override async alarm() {
    const today = this.ctx.storage.kv.get<Today>('today')
    if (today && today.ends > Date.now()) return this.ctx.storage.setAlarm(today.ends)
    await this.ctx.storage.deleteAll()
  }
}

/** An IPv4 address is counted whole. One computer can hold countless IPv6 addresses, so those are counted by their first half. */
export function caller(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address
  const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean))
  const gap = Array<string>(Math.max(0, 8 - head!.length - (tail?.length ?? 0))).fill('0')
  return [...head!, ...gap, ...(tail ?? [])].slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')
}

/** Null when a room may open, or why not. Only a clear "no" stops a room: when the counter breaks or takes too long, the room opens. */
export async function full(env: Env, request: Request): Promise<{ why: string; wait: number } | null> {
  const address = request.headers.get('cf-connecting-ip')
  // A server on your own computer has no free limit. Cloudflare writes this header itself and never puts these in it.
  if (address === '127.0.0.1' || address === '::1') return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('the counter did not answer in time')), PATIENCE) })
  try {
    const answer = await Promise.race([late, env.COUNTER.getByName('rooms').open(address && caller(address))])
    const why = answer === 'site' ? 'Rooms are full for today.' : answer === 'address' ? 'This internet connection has opened all its rooms for today.' : null
    return why && { why, wait: Math.ceil((midnight() - Date.now()) / 1000) }
  } catch (e) {
    logFailure('count a new room', e)
    return null
  } finally { clearTimeout(timer) }
}
