import { sourceWords, type Source } from './source.ts'

/** The small tag beside a fact. It is plain text, so a screen reader reads it with the rest. */
export function SourceTag(source: Source) {
  return <span className="tag source-tag">{sourceWords(source)}</span>
}
