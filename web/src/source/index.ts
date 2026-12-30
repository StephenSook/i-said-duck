import { forgetMatching } from '../local/keep.ts'
import { seasonReady } from './now.ts'
import { bundled, isRoundLink, pin } from './pin.ts'
import type { Season } from './season.ts'

declare global {
  interface Window { duckSeason?: { address: string; season: Season; forget?: typeof forgetMatching } }
}

// Every page reads its rounds as it loads, so all of them wait here until the season is known.
// The season loader has its own copy. It cannot wait for itself.
const page = globalThis.window?.duckSource === undefined ? globalThis.window : undefined
if (page) {
  forgetMatching(/^duck-seen-.*-choices$/)
  await seasonReady()
}
const snapshot = page?.duckSeason
// The loader has a separate module cache. Give it access to the app's unsaved drafts.
if (snapshot) snapshot.forget = forgetMatching
export const seasonId = snapshot ? pin(snapshot.address, snapshot.season.data.madeUp) : bundled
export const selected = snapshot?.season

// Reading a bundled result does not switch the season of the practice in this tab.
if (page && !isRoundLink(page.location)) {
  // A saved step or reveal contains scenes. Never restore one against a different set.
  try {
    if (sessionStorage['duck-source'] !== seasonId) {
      forgetMatching(/^duck-(steps?$|step-)/)
      sessionStorage['duck-source'] = seasonId
    }
  } catch { /* no session storage */ }
}
