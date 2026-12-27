import type { Shown } from '@duck/contracts'
import type { World } from '../map/route.ts'
import { nameAt } from './plans.ts'
import { stopsAt } from './replay.ts'

/** Use only revealed answers. A group heading cannot describe individual times or holds. */
export function Paths({ shown, world }: { shown: Shown; world: World }) {
  return <ul className="sr-only" aria-label="Paths">
    {shown.answers.map(a => {
      const end = a.path.at(-1)!
      const arrival = shown.reading.arrivals.find(r => r.seat === a.seat)?.at
      const reason = shown.reasons.find(r => r.seat === a.seat)?.reason
      return <li key={a.seat}>
        Seat {a.seat} {a.hold ? 'stays put' : `leaves at ${a.leaveAt} seconds and reaches ${nameAt(end, world.places)} at ${stopsAt(a).toFixed(1)} seconds`}.
        {a.stamp && ` Uses ${a.stamp.ability} ${a.stamp.at === 0 ? 'at the start' : Math.round(a.stamp.at * 100) + '% along the path'}.`}
        {arrival != null && ` At the spot at ${arrival.toFixed(1)} seconds.`}
        {reason && ` Seat ${a.seat} ${reason.basis === 'chose-it' ? 'chose' : 'acted on'} "${reason.word}".`}
      </li>
    })}
  </ul>
}
