import type { Seat } from '@duck/contracts'
import { SEATS } from '../local/setup.ts'

export function SeatButton({ n, taken, current, preview, disabled, take }: {
  n: Seat; taken: boolean; current?: boolean; preview?: boolean; disabled?: boolean; take: (seat: Seat) => void
}) {
  return <button type="button" className="toggle px-2 data-[done=true]:line-through" aria-pressed={current} data-done={taken}
    disabled={taken || disabled} onClick={() => take(n)}>
    {taken ? `Seat ${n} taken` : current || preview ? `Seat ${n}` : `Take seat ${n}`}
  </button>
}

/** Five places round the table. The one still to answer is a gap marked "You". */
export function Seats({ locked, you, take }: { locked: Seat[]; you: Seat | null; take?: (seat: Seat) => void }) {
  if (take) return <div className="flex flex-wrap gap-2">
    {SEATS.map(n => <SeatButton key={n} n={n} taken={locked.includes(n)} current={n === you} take={take} />)}
  </div>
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
