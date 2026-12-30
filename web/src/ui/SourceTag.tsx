import { createContext, useContext } from 'react'
import { madeUp } from '../content.ts'
import { sourceWords, type Source } from './source.ts'

export const ExampleAnswers = createContext<false | 'watch' | 'try'>(false)
export const RoundScenes = createContext(madeUp.scenes)

export function PickedBecause({ sceneId }: { sceneId: string }) {
  const record = useContext(RoundScenes).find(r => r.scene.id === sceneId)
  // A made-up round already says so. Why we drew it helps nobody.
  const why = !record?.scene.madeUp && record?.pickedBecause
  return why ? <p className="m-0 text-sm">{why}</p> : null
}

/** The small tag beside a fact. It is a quiet line and never a pill, because pills here are pressed. It is plain text, so a screen reader reads it with the rest. */
export function SourceTag(source: Source) {
  const example = useContext(ExampleAnswers)
  return <span className="source-tag">{example && source.from === 'answered' ? 'Example answers' : sourceWords(source)}</span>
}
