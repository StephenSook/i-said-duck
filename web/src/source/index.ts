import type { Season } from './season.ts'

declare global {
  interface Window { duckSeason?: { address: string; season: Season } }
}

const snapshot = typeof window === 'undefined' ? undefined : window.duckSeason
export const selected = snapshot?.season

if (typeof window !== 'undefined') {
  // A saved step or reveal contains scenes. Never restore one against a different set.
  const key = 'duck-source'
  const current = snapshot ? JSON.stringify([snapshot.address, snapshot.season.data.madeUp]) : ''
  try {
    if ((sessionStorage.getItem(key) ?? '') !== current) {
      for (const slot of Object.keys(sessionStorage)) {
        if (/^duck-(steps?$|step-|room-|seen-|coach-|key-|code-)/.test(slot)) sessionStorage.removeItem(slot)
      }
      if (current) sessionStorage.setItem(key, current)
      else sessionStorage.removeItem(key)
    }
  } catch { /* no session storage, so there is no saved room to restore */ }
  // Back from another site can bring an old page to life with files that were switched off since.
  if (snapshot) addEventListener('pageshow', e => { if (e.persisted) location.reload() })
}
