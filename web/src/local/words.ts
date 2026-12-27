import { reasonParts, words } from '@duck/contracts/words'
export { reasonParts, sameWords, words } from '@duck/contracts/words'

/** The recorded sentence that shares the most words with what somebody typed, if any comes close. */
export function closest<T extends { wording: string }>(typed: string, recorded: T[]): T | null {
  const mine = new Set(words(typed))
  const score = (r: T) => {
    const theirs = new Set(words(r.wording))
    const shared = [...mine].filter((w) => theirs.has(w)).length
    return shared / Math.max(1, mine.size + theirs.size - shared)
  }
  const best = recorded.reduce<T | null>((b, r) => (b && score(b) >= score(r) ? b : r), null)
  return best && score(best) >= 0.4 ? best : null
}

/** The room takes every word the practice pages offer, so a live page offers the same ones. */
export const liveParts = reasonParts
