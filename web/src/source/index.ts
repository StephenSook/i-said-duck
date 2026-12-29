import { seasonReady } from './now.ts'
import { bundled, isRoundLink, pin } from './pin.ts'
import type { Season } from './season.ts'

declare global {
  interface Window { duckSeason?: { address: string; season: Season } }
}

// Every page reads its rounds as it loads, so all of them wait here until the season is known.
if (typeof window !== 'undefined') await seasonReady()
const snapshot = typeof window === 'undefined' ? undefined : window.duckSeason
export const seasonId = snapshot ? pin(snapshot.address, snapshot.season.data.madeUp) : bundled
export const selected = snapshot?.season

// Reading a bundled result does not switch the season of the practice in this tab.
if (typeof window !== 'undefined' && !isRoundLink(window.location)) {
  // A saved step or reveal contains scenes. Never restore one against a different set.
  const key = 'duck-source'
  const current = seasonId
  try {
    if ((sessionStorage.getItem(key) ?? '') !== current) {
      for (const slot of Object.keys(sessionStorage)) {
        if (/^duck-(steps?$|step-)/.test(slot)) sessionStorage.removeItem(slot)
      }
      sessionStorage.setItem(key, current)
    }
  } catch { /* no session storage, so there is no saved room to restore */ }
  // Back from another site can bring an old page to life with files that were switched off since.
  if (snapshot) addEventListener('pageshow', e => { if (e.persisted) location.reload() })
}
