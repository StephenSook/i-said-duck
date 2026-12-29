import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- this is React's own writer, not our room code
import { expect, it } from 'vitest'
import { SourceTag } from './SourceTag.tsx'
import { sourceWords, type Source } from './source.ts'

const TAGS: [Source, string][] = [
  [{ from: 'counted', madeUp: true }, 'Counted in made-up rounds'],
  [{ from: 'counted', madeUp: false }, 'Counted in matches'],
  [{ from: 'drawn' }, 'Drawn by us'],
  [{ from: 'answered', by: 'you' }, 'Answered by you'],
  [{ from: 'answered', by: 'one' }, 'Answers from one person'],
  [{ from: 'answered', by: 'seats' }, 'Answers from seats'],
  [{ from: 'answered', by: 'none' }, 'Nobody answered'],
]
/** Things the types forbid, as they could still arrive from a file or a server. */
const UNKNOWN = [{}, { from: 'heard' }, { from: 'counted' }, { from: 'counted', madeUp: 'yes' }, { from: 'counted', madeUp: null }, { from: 'answered' }, { from: 'answered', by: 'them' }] as unknown as Source[]

it.each(TAGS)('picks the tag for %o', (source, words) => expect(sourceWords(source)).toBe(words))
it.each(UNKNOWN)('throws and never guesses for %o', (source) => {
  expect(() => sourceWords(source)).toThrow('This fact has no known source.')
  expect(() => renderToStaticMarkup(<SourceTag {...source} />)).toThrow('This fact has no known source.')
})
it.each(TAGS)('shows the tag for %o as text that a screen reader reads', (source, words) => {
  expect(renderToStaticMarkup(<SourceTag {...source} />)).toBe(`<span class="source-tag">${words}</span>`)
})
