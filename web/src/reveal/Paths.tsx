import type { Shown } from '@duck/contracts'
import type { World } from '../map/route.ts'
import { nameAt } from './plans.ts'
import { hundredths, stopsAt } from './replay.ts'
import { feelLine } from './say.ts'

export function FeelLine({ shown }: { shown: Shown }) {
  const line = feelLine(shown)
  return line ? <span className="mt-1 block text-base">{line}</span> : null
}

const time = (seconds: number) => {
  const value = hundredths(seconds)
  return `${value} ${value === 1 ? 'second' : 'seconds'}`
}

/** Use only revealed answers. A group heading cannot describe individual times or holds. */
export function Paths({ shown, world }: { shown: Shown; world: World }) {
  const hasFeel = shown.reasons.some(r => r.reason.feel && shown.answers.some(a => a.seat === r.seat))
  return (
    <ul className="sr-only" aria-label="Paths">
      {shown.answers.map(a => {
        const end = a.path.at(-1)!
        const arrival = shown.reading.arrivals.find(r => r.seat === a.seat)?.at
        const reason = shown.reasons.find(r => r.seat === a.seat)?.reason
        return <li key={a.seat}>
          Seat {a.seat} {a.hold ? 'stays put' : `leaves at ${time(a.leaveAt)} and reaches ${nameAt(end, world.places)} at ${time(stopsAt(a))}`}.
          {a.stamp && ` Uses ${a.stamp.ability} ${a.stamp.at === 0 ? 'at the start' : Math.round(a.stamp.at * 100) + '% along the path'}.`}
          {arrival != null && ` At the spot at ${time(arrival)}.`}
          {reason && ` Seat ${a.seat} ${reason.basis === 'chose-it' ? 'chose' : 'acted on'} "${reason.word}".`}
          {hasFeel && (reason?.feel ? ` Seat ${a.seat} was ${reason.feel}.` : ` Seat ${a.seat} did not say if they were sure.`)}
        </li>
      })}
    </ul>
  )
}
