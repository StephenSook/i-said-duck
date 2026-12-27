import type { Seat } from '@duck/contracts'

/** Five places round the table. The one still to answer is a gap marked "You". */
export function Seats({ locked, you }: { locked: Seat[]; you: Seat | null }) {
  return (
    <ol className="seats" aria-label={`${locked.length} of 5 seats answered`}>
      {([1, 2, 3, 4, 5] as Seat[]).map((seat) => (
        <li key={seat} data-seat={seat === you ? 'you' : locked.includes(seat) ? 'locked' : 'empty'}>{seat === you ? 'You' : seat}</li>
      ))}
    </ol>
  )
}
