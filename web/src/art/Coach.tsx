import { listens, peek, peekHand, peekWire, rewrites, says } from './drawn/coach.ts'
import { Drawing } from './Drawing.tsx'

/** Says it: one hand holds up the wire with five ends. Listens: a hand behind the ear. Changes the words: pen on the board. */
export type CoachPose = 'says' | 'listens' | 'rewrites'
const POSES = { says, listens, rewrites }

/** On a laptop: the whole coach. (100, 261) in this drawing is the top right corner of the card. */
export const Coach = ({ pose = 'says' }: { pose?: CoachPose }) => <Drawing box="0 0 620 1500" art={POSES[pose]} />

/** On a phone: her head to the nose, over the top edge of the card. The edge is y = 214. */
export const CoachPeek = ({ wire = true }: { wire?: boolean }) => (
  <>
    <Drawing className="edge-body" box="-130 -36 650 250" art={wire ? peek + peekWire : peek} />
    <Drawing className="edge-hands" box="-130 -36 650 250" art={peekHand} />
  </>
)
