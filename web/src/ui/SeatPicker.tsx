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

/** For five people who pass one screen. It has its own file, so a person who plays alone does not wait for it. */
export function SeatPicker({ locked, you, take }: { locked: Seat[]; you: Seat | null; take: (seat: Seat) => void }) {
  return <div className="flex flex-wrap gap-2">
    {SEATS.map(n => <SeatButton key={n} n={n} taken={locked.includes(n)} current={n === you} take={take} />)}
  </div>
}
