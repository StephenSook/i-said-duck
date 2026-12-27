export const words = (sentence: string) => sentence.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
export const sameWords = (a: string, b: string) => words(a).join(' ') === words(b).join(' ')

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
