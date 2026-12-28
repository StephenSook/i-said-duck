import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Mark, Row } from '../reader/cases/format.ts'
import { compareMarks, markedReaderResult } from '../reader/cases/score.ts'
import { directory, files } from './seal_marks.ts'

function counts(marks: Mark[]) {
  const byAnswer = new Map<string, number>()
  for (const { seats, usedAbility, plans, unsure } of marks) {
    const answer = JSON.stringify([seats, usedAbility, plans, unsure])
    byAnswer.set(answer, (byAnswer.get(answer) ?? 0) + 1)
  }
  return byAnswer
}

export function guessLine(tuning: Mark[], sealed: Mark[]) {
  const shares = counts(tuning)
  const highest = Math.max(...shares.values())
  const common = [...shares.keys()].filter((answer) => shares.get(answer) === highest)
  const scores = counts(sealed)
  const matches = (answer: string) => scores.get(answer) ?? 0
  const same = Math.min(...common.map(matches))
  let pairs = 0
  for (const [answer, count] of shares) pairs += count * matches(answer)
  const tie = common.length > 1 ? ' There was a tie, so we used the lower score.' : ''
  return `Giving the most common practice answer every time gets ${same} of ${sealed.length}.${tie} Picking one at random gets ${pairs / tuning.length} of ${sealed.length} on average.`
}

export function guessRange(tuning: Mark[], sealed: Mark[]) {
  const scores = counts(sealed)
  const hits = [...counts(tuning).keys()].map(answer => scores.get(answer) ?? 0)
  return `Repeating one practice answer scored between ${Math.min(...hits)} and ${Math.max(...hits)} out of ${sealed.length}.`
}

export function readerReport() {
  const text = markedReaderResult()
  const tuning = readFileSync(join(directory, files[0]), 'utf8')
  compareMarks(tuning, true)
  const marks = (raw: string) => (JSON.parse(raw).rows as Row[]).map((row) => row.mark)
  const practice = marks(tuning)
  const sealed = marks(readFileSync(join(directory, files[1]), 'utf8'))
  return { text, guesses: guessLine(practice, sealed), range: guessRange(practice, sealed) }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { text, guesses, range } = readerReport()
  if (process.argv.includes('--write-range')) {
    writeFileSync(new URL('../web/src/routes/reader-range.json', import.meta.url), JSON.stringify({ madeUp: true, range }, null, 2) + '\n')
  }
  console.log(text)
  console.log(guesses)
  console.log(range)
}
