import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { peek, peekHand, peekWire, says } from './drawn/coach.ts'
import { Drawing } from './Drawing.tsx'

/** Says it: one hand holds up the wire with five ends. Listens: a hand behind the ear. Changes the words: pen on the board. */
export type CoachPose = 'says' | 'listens' | 'rewrites'
const Nobody = (_: { pose: Exclude<CoachPose, 'says'> }): ReactNode => null
const more = () => import('./CoachMore.tsx')
// A drawing that does not come leaves an empty place. The words beside it still work.
const Other = lazy(() => more().then(m => ({ default: m.CoachMore as typeof Nobody }), () => ({ default: Nobody })))

/** On a laptop: the whole coach. (100, 261) in this drawing is the top right corner of the card. */
export function Coach({ pose = 'says' }: { pose?: CoachPose }) {
  // The first page only needs this pose. The others come right after it, so they are here when somebody presses.
  useEffect(() => { more().catch(() => {}) }, [])
  return pose === 'says' ? <Drawing box="0 0 620 1500" art={says} /> : <Suspense><Other pose={pose} /></Suspense>
}

/** On a phone: her head to the nose, over the top edge of the card. The edge is y = 214. */
export const CoachPeek = ({ wire = true }: { wire?: boolean }) => (
  <>
    <Drawing className="edge-body" box="-130 -36 650 250" art={wire ? peek + peekWire : peek} />
    <Drawing className="edge-hands" box="-130 -36 650 250" art={peekHand} />
  </>
)
