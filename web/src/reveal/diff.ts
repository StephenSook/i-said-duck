// What changed between two sentences, word by word. No AI, only counting.
import { words } from '../local/words.ts'

export type Piece = { text: string; is: 'same' | 'gone' | 'new' }

/** The longest run of shared words stays. Old words come before the new words that replace them. */
export function diffWords(before: string, after: string): Piece[] {
  const [a, b] = [before, after].map((s) => s.trim().split(/\s+/).filter(Boolean)) as [string[], string[]]
  const same = (i: number, j: number) => words(a[i]!).join() === words(b[j]!).join()
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    best[i]![j] = same(i, j) ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
  }
  const out: Piece[] = []
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) { out.push({ text: b[j]!, is: 'same' }); i++; j++ }
    else if (i < a.length && (j >= b.length || best[i + 1]![j]! >= best[i]![j + 1]!)) out.push({ text: a[i++]!, is: 'gone' })
    else out.push({ text: b[j++]!, is: 'new' })
  }
  return out
}

/** How many separate places changed. One lone word in common does not split a change in two. A sentence that keeps less than a third of its words is never one change. */
export function changes(pieces: Piece[]): number {
  const kept = pieces.filter((p) => p.is === 'same').length
  let count = 0
  let same = 2
  for (const p of pieces) {
    if (p.is === 'same') same++
    else { if (same > 1) count++; same = 0 }
  }
  const longest = kept + Math.max(...(['gone', 'new'] as const).map((is) => pieces.filter((p) => p.is === is).length))
  return count === 1 && kept * 3 < longest ? 2 : count
}

export function changeLine(pieces: Piece[]): string {
  const n = changes(pieces)
  if (n === 0) return 'Same words as before.'
  return n === 1 ? 'One thing changed.' : 'You changed more than one thing, so nobody can say which one did it.'
}
