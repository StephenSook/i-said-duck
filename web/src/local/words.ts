import { MAX } from '@duck/contracts/parse'
import { reasonParts as split, words } from '@duck/contracts/words'
export { sameWords, words } from '@duck/contracts/words'

/** The recorded sentence that shares the most words with what somebody typed. Ties keep the file order. */
export function closest<T extends { wording: string }>(typed: string, recorded: T[]): T | null {
  const mine = new Set(words(typed))
  const score = (r: T) => {
    const theirs = new Set(words(r.wording))
    const shared = [...mine].filter((w) => theirs.has(w)).length
    return shared / Math.max(1, mine.size + theirs.size - shared)
  }
  const best = recorded.reduce<T | null>((b, r) => (b && score(b) >= score(r) ? b : r), null)
  return best && score(best) > 0 ? best : null
}

/** Keep every label for the reveal, even when the key cannot be sent. */
export const reasonParts = (text: string) => split(text).map(part =>
  part.key.length > MAX.short ? { ...part, key: '' } : part)
export const liveParts = reasonParts
