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

// Keep punctuation on the button and in the sentence. Both use the same key for a reason.
export function reasonParts(text: string) {
  return text.split(/(\s+)/).flatMap(part => {
    const pieces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(part)
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(part), s => s.segment)
      : [part]
    return pieces.map(label => ({ label, key: label.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}\p{M}']+$/gu, '') }))
  })
}

/** The live room splits a sentence only this way (words in server/src/rules.ts), so a live page offers no other word. */
export const liveParts = (text: string) => (text.match(/[\p{L}\p{N}']+|\s+|[^\p{L}\p{N}'\s]+/gu) ?? [])
  .map(label => ({ label, key: /[\p{L}\p{N}']/u.test(label) ? label.toLowerCase() : '' }))
