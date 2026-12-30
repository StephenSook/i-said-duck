// How many rooms one internet connection may open. Cloudflare counts for us, in each of its locations, and we keep nothing.
import { logFailure } from './log.ts'

/** Cloudflare's rate limit binding. Its numbers are in wrangler.jsonc. */
export type Limit = { limit(of: { key: string }): Promise<{ success: boolean }> }

/** An IPv4 address is counted whole. One computer can hold countless IPv6 addresses, so those are counted by their first half. */
export function caller(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address
  const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean))
  const gap = Array<string>(Math.max(0, 8 - head!.length - (tail?.length ?? 0))).fill('0')
  return [...head!, ...gap, ...(tail ?? [])].slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')
}

/** Only a clear "no" stops a room. With no address, no limit or no answer from it, the room opens. */
export async function mayOpen(limit: Limit | undefined, request: Request): Promise<boolean> {
  const address = request.headers.get('cf-connecting-ip')
  if (!limit || !address) return true
  try {
    return (await limit.limit({ key: caller(address) })).success
  } catch (e) {
    logFailure('room limit, ask', e)
    return true
  }
}
