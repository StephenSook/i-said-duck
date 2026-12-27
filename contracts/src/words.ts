// How a sentence is split into words. The room and every page use this file, so they cannot disagree.

/** The words that decide if two sentences say the same. No dictionary is used, so every computer gives the same answer. */
export const words = (sentence: string) => sentence.toLowerCase().replace(/[^\p{L}\p{N}\p{M}' ]/gu, ' ').split(/\s+/).filter(Boolean)
export const sameWords = (a: string, b: string) => words(a).join(' ') === words(b).join(' ')

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
const trim = (part: string) => part.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}\p{M}']+$/gu, '')

/** The buttons a player can tap. `label` keeps the punctuation, `key` is what is sent. An empty key is not a button. */
export function reasonParts(text: string) {
  return text.split(/(\s+)/).flatMap(part => {
    const pieces = NO_SPACES.test(part)
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(part), s => s.segment)
      : [part]
    return pieces.map(label => ({ label, key: trim(label) }))
  })
}

/** Is this one of the words a page may offer? Browsers cut Japanese, Chinese and Thai in different places, so there any piece of the sentence will do. */
export function offers(text: string, word: string): boolean {
  const key = word.toLowerCase()
  if (!key || /\s/.test(key) || trim(key) !== key) return false
  return text.split(/\s+/).some(part => (NO_SPACES.test(part) ? part.toLowerCase().includes(key) : trim(part) === key))
}
