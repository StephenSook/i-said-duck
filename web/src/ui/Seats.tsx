import type { Seat } from '@duck/contracts'
import { SEATS } from '../local/setup.ts'

/** Five places round the table. The one still to answer is a gap marked "You". */
export function Seats({ locked, you }: { locked: Seat[]; you: Seat | null }) {
  return (
    <ol className="seats" aria-label={`${locked.length} of 5 seats answered`}>
      {SEATS.map((seat) => (
        <li key={seat} data-seat={seat === you ? 'you' : locked.includes(seat) ? 'locked' : 'empty'}>
          <span aria-hidden="true">{seat === you ? 'You' : seat}</span>
          <span className="sr-only">Seat {seat} {seat === you ? 'is you' : locked.includes(seat) ? 'locked' : 'waiting'}</span>
        </li>
      ))}
    </ol>
  )
}
