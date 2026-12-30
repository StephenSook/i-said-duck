import type { Season } from './season.ts'
import { forgetMatching, keep, kept, keptKeys, sentenceSlot } from '../local/keep.ts'

export const MATCH_ENDS = Date.UTC(2027, 1, 3, 23)
export const mayShow = (madeUp: boolean, now: number) => madeUp || now < MATCH_ENDS

// Leaving a room drops its callback. The tab still has to clear stored drafts on time.
const watches = new WeakMap<Window, { listeners: Set<() => void>; check: () => void }>()

export function watchMatchEnd(finish?: () => void) {
  keep('duck-match', true)
  try { localStorage.setItem('duck-match', '1') } catch { /* private browsing */ }
  const page = globalThis.window
  const watch = (page && watches.get(page)) ?? startClock(page)
  if (finish) watch.listeners.add(finish)
  watch.check()
  return () => { if (finish) watch.listeners.delete(finish) }
}

function startClock(page: Window | undefined) {
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout>
  const doc = globalThis.document
  function stop() {
    clearTimeout(timer)
    page?.removeEventListener('pageshow', check)
    page?.removeEventListener('focus', check)
    doc?.removeEventListener('visibilitychange', check)
  }
  function check() {
    clearTimeout(timer)
    const now = Date.now()
    if (mayShow(false, now)) {
      timer = setTimeout(check, Math.min(60_000, MATCH_ENDS - now))
    } else {
      stop()
      if (page) watches.delete(page)
      try { for (const finish of listeners) finish() }
      finally { listeners.clear(); clearMatchData() }
    }
  }
  page?.addEventListener('pageshow', check)
  page?.addEventListener('focus', check)
  doc?.addEventListener('visibilitychange', check)
  const watch = { listeners, check }
  if (page) watches.set(page, watch)
  return watch
}

// Live draft names end in "sample" even in match rooms. Only the room's own floor identifies them.
export function clearRoom(id: string) {
  if (!/^[\w-]+$/.test(id)) return
  forgetMatching(new RegExp('^duck-(?:(?:draft|late|seen|words|line)-' + id + '-|visit-' + id + '-draft-|last-' + id + '$)'))
}

function clearRows(store: Storage, key: string) {
  const data = JSON.parse(store.getItem(key) ?? 'null')
  const rows: unknown[] = data?.rows ?? data
  if (!Array.isArray(rows)) return
  const keep = rows.filter(row => !row || typeof row !== 'object' || !('madeUp' in row) || row.madeUp !== false)
  if (keep.length !== rows.length) store.setItem(key, JSON.stringify(data.rows ? { rows: keep } : keep))
}

/** True in a browser that saw match rounds before, so it may still keep some. */
export function sawMatch() {
  try { return !!(localStorage.getItem('duck-match') ?? sessionStorage.getItem('duck-match')) } catch { return false }
}

export function clearMatchData() {
  keep('duck-match', null)
  forgetMatching(/^duck-(draft|table)-match-/)
  try { localStorage.removeItem('duck-match') } catch { /* private browsing */ }
  for (const key of keptKeys()) {
    const room = /^duck-floors-(?:room|saved)([\w-]+)$/.exec(key)
    if (room) clearRoom(room[1]!)
  }
  try {
    const solo = sessionStorage.getItem('duck-source')?.endsWith(',false]')
    for (const key of Object.keys(sessionStorage)) {
      if (solo && key.startsWith('duck-step-')) {
        const seal = kept<{ room?: { now?: { sealHash?: string } } }>(key)?.room?.now?.sealHash
        if (seal) clearRoom('alone-' + seal)
        keep(key, null)
      }
    }
    if (solo) forgetMatching(/^duck-steps?$/)
    if (kept<{ season?: string }>('duck-together')?.season?.endsWith(',false]')) keep('duck-together', null)
    forgetMatching(/^duck-(draft|late|seen|room)-.*,false\](?:-\d+)?$/)
    clearRows(sessionStorage, sentenceSlot)
  } catch { /* Tab storage may be off. */ }
  for (const key of [sentenceSlot, 'duck-coach-cards']) {
    try { clearRows(localStorage, key) } catch { /* Leave unreadable libraries alone. */ }
  }
  // A browser tells only the other tabs. A list on this page reads its rows again too, so it cannot save an old one back.
  globalThis.window?.dispatchEvent(new Event('storage'))
}

// These modules keep aliases to the first map, scene list and filter choices after React unmounts.
export function releaseSeason(season: Season) {
  if (season.data.madeUp) return
  function empty(value: unknown) {
    if (!value || typeof value !== 'object' || ('madeUp' in value && value.madeUp === true)) return
    // The validated files are JSON. Several module exports point into the same arrays.
    if (Array.isArray(value)) {
      for (const item of value) empty(item)
      value.length = 0
    } else {
      for (const [key, child] of Object.entries(value)) {
        empty(child)
        Reflect.deleteProperty(value, key)
      }
    }
  }
  empty(season)
}
