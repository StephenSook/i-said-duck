import type { Seat } from '@duck/contracts'
import { Leaning, PLAYERS, Player } from './Players.tsx'
import { POSES } from './Poses.tsx'

const POSE = { waits: 0, draws: 1, sees: 2 } as const
export type Doing = keyof typeof POSE
// These five stand for five seats. They are drawings, not the people who play.
const who = (seat: number) => PLAYERS[seat - 1]!

/** One of the five, from the waist up. */
export const Standing = ({ seat, doing }: { seat: Seat; doing: Doing }) => <svg viewBox="-20 -130 500 780" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><Player who={who(seat)} pose={POSES[who(seat)][POSE[doing]]} /></svg>

/** Only the head, for a small round picture beside a seat number. */
const HEADS = { scarf: [80, 0], beard: [80, 10], tall: [70, -100], curls: [70, -25], grey: [85, 30] } as const
export function Head({ seat }: { seat: Seat }) {
  const [x, y] = HEADS[who(seat)]
  return <span className="head"><svg viewBox={`${x} ${y} 300 300`} aria-hidden="true"><Player who={who(seat)} /></svg></span>
}

/** All five in a row. Somebody who is not here yet is only a shape. */
export function Five({ doing, here = [1, 2, 3, 4, 5] }: { doing: Doing; here?: readonly number[] }) {
  return <div className="five" aria-hidden="true">{([1, 2, 3, 4, 5] as Seat[]).map((seat) => <div key={seat} data-here={here.includes(seat)}><Standing seat={seat} doing={doing} /></div>)}</div>
}

/** Five pairs of hands hold the top edge of the card. The heads come up to look when `up` is true. */
export const Crowd = ({ up = true }: { up?: boolean | 'still' }) => (
  <div className="crowd" data-up={up} aria-hidden="true">{PLAYERS.map((w) => <div className="leaning" key={w}><Leaning who={w} /></div>)}</div>
)
