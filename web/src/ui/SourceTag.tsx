import { sourceWords, type Source } from './source.ts'

/** The small tag beside a fact. It is a quiet line and never a pill, because pills here are pressed. It is plain text, so a screen reader reads it with the rest. */
export function SourceTag(source: Source) {
  return <span className="source-tag">{sourceWords(source)}</span>
}
