import { MAX } from '@duck/contracts/parse'
import { reasonParts as split } from '@duck/contracts/words'
export { sameWords, words } from '@duck/contracts/words'
export { closest } from './recordings.ts'

/** Keep every label for the reveal, even when the key cannot be sent. */
export const reasonParts = (text: string) => split(text).map(part =>
  part.key.length > MAX.short ? { ...part, key: '' } : part)
export const liveParts = reasonParts
