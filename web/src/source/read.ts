import { checkedClips, clipStem } from './clips.ts'
import { mayShow } from './matchEnd.ts'
import type { Documents } from './fields.ts'
import { seasonOf } from './season.ts'

export const names: Record<keyof Documents, string> = {
  world: 'world', scenes: 'scenes', places: 'places', habits: 'habits', season: 'season/habits',
  answers: 'answers', weapons: 'weapons', tried: 'tried', maps: 'maps',
}

export const limit = 2_000_000
export async function read(url: URL, version: string, signal: AbortSignal, headers?: (h: Headers) => void): Promise<unknown> {
  // The judge link is a cookie of our own site. Without it the server closes the files.
  const response = await fetch(url, {
    signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  })
  if (response.status !== 200 || response.headers.get('X-Season-Version') !== version ||
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type') ?? '') ||
      Number(response.headers.get('Content-Length')) > limit || !response.body) throw new Error('Missing season file.')

  headers?.(response.headers)
  // Content-Length may be absent or describe compressed bytes.
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    bytes += chunk.value.byteLength
    if (bytes > limit) throw new Error('Season file too large.')
    text += decoder.decode(chunk.value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

export async function readSeason(address: string, stop: AbortController) {
  const base = new URL(address, location.origin)
  const version = base.pathname.split('/').at(-2)
  if (!version || !/^[\w-]{1,64}$/.test(version) || !base.pathname.endsWith('/solo/' + version + '/') ||
      base.username || base.password || base.search || base.hash ||
      (base.protocol !== 'https:' && base.origin !== location.origin)) throw new Error('Invalid season address.')

  if (!mayShow(false, Date.now())) throw new Error('Match rounds have ended.')
  try {
    let supportsClips = false
    const offered = (headers: Headers) => { supportsClips = headers.get('X-Season-Clips') === '1' }
    const entries = await Promise.all(Object.entries(names).map(async ([key, file]) =>
      [key, await read(new URL(file + '.json', base), version, stop.signal, key === 'season' ? offered : undefined)] as const))
    const season = seasonOf(Object.fromEntries(entries))
    const { data, clipIndex } = season
    if (!mayShow(data.madeUp, Date.now())) throw new Error('Match rounds have ended.')
    if (clipIndex && supportsClips) {
      season.loadClips = async signal => {
        if (!mayShow(data.madeUp, Date.now())) throw new Error('Match rounds have ended.')
        const file = await read(new URL(clipStem + '.json', base), version, signal)
        if (!mayShow(data.madeUp, Date.now())) throw new Error('Match rounds have ended.')
        return checkedClips(file, data, clipIndex)
      }
    }
    return season
  } finally {
    stop.abort()
  }
}
