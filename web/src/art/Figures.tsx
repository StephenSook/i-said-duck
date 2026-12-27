import type { Seat } from '@duck/contracts'
import { DRAWS, HEAD, LEANS, OVER, SEES, WAITS } from './drawn/five.ts'
import { Drawing } from './Drawing.tsx'

const POSE = { waits: WAITS, draws: DRAWS, sees: SEES } as const
export type Doing = keyof typeof POSE
// These five stand for five seats. They are drawings, not the people who play.
const FIVE = ['scarf', 'beard', 'tall', 'curls', 'grey'] as const
const who = (seat: number) => FIVE[seat - 1]!

/** One of the five, from the waist up. */
export const Standing = ({ seat, doing }: { seat: Seat; doing: Doing }) => <Drawing box="-20 -130 500 780" preserveAspectRatio="xMidYMax meet" art={POSE[doing][who(seat)]} />

/** Only the head, for a small round picture beside a seat number. */
export const Head = ({ seat }: { seat: Seat }) => <span className="head"><Drawing box="0 0 300 300" art={HEAD[who(seat)]} /></span>

/** All five in a row. Somebody who is not here yet is only a shape. */
export function Five({ doing, here = [1, 2, 3, 4, 5] }: { doing: Doing; here?: readonly number[] }) {
  return <div className="five" aria-hidden="true">{([1, 2, 3, 4, 5] as Seat[]).map((seat) => <div key={seat} data-here={here.includes(seat)}><Standing seat={seat} doing={doing} /></div>)}</div>
}

/** Five pairs of hands hold the top edge of the card. The heads come up to look when `up` is true. */
export const Crowd = ({ up = true }: { up?: boolean | 'still' }) => (
  <div className="crowd" data-up={up} aria-hidden="true">{FIVE.map((w) => (
    <div className="leaning" key={w}>
      <Drawing className="lean" box="0 0 460 430" art={`<g data-part="rise">${LEANS[w]}</g>`} />
      <Drawing className="lean-hands" box="0 0 460 430" art={OVER[w]} />
    </div>
  ))}</div>
)
