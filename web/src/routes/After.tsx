// The screens after the last arrow. Steps.tsx asks for them once seat 1 can draw.
import { Link } from 'react-router'
import { sample } from '../content.ts'
import { Reveal } from '../reveal/Reveal.tsx'
import { before, world } from '../story/example.ts'
import { Shell } from '../ui/Shell.tsx'
import { RoundScenes } from '../ui/SourceTag.tsx'

export { CopyRound } from '../local/CopyRound.tsx'
export { RecordedResult } from '../local/RecordedResult.tsx'
export { Reword } from '../local/Reword.tsx'
export { CardView } from '../reveal/CardView.tsx'
export { Compare } from '../reveal/Compare.tsx'
export { Reveal }

export function Example() {
  return <Shell tone="night" title="Made-up example" loops>
    <RoundScenes.Provider value={sample.scenes}>
      <Reveal world={world} shown={before} group={<b>Made-up example. "{before.wording}"</b>}
        action={<Link className="button" to="/">Try it yourself</Link>} />
    </RoundScenes.Provider>
  </Shell>
}
