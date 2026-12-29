import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { LocalShown } from '../local/room.ts'
import type { World } from '../map/route.ts'
import { line } from '../map/MapView.tsx'
import { dates, GOALS, share } from '../ui/words.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { jobsAt, otherSpot, smallestChange } from './changes.ts'

// Only the shared laptop has a coach beside the big screen.
export const SharedCoach = createContext(false)

export function WhatIf({ shown, world, children, coach = true, ready = true }: {
  shown: LocalShown; world: World; children: ReactNode; coach?: boolean; ready?: boolean
}) {
  const shared = useContext(SharedCoach)
  const active = coach || shared
  const fix = useMemo(() => active ? smallestChange(shown) : null, [active, shown])
  const other = useMemo(() => active ? otherSpot(shown) : null, [active, shown])
  const [open, setOpen] = useState(false)
  const results = useMemo(() => open && other ? jobsAt(shown, other.spot) : null, [open, other, shown])
  if (!fix && !other) return children
  const seconds = Math.abs(fix?.delta ?? 0)
  const { w, h } = world.size
  return <div className="grid gap-2">
    <div className="relative">
      {children}
      {ready && open && other && <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`}>
        <path d={line(other.spot) + 'Z'} fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="1 0.6" />
      </svg>}
      {ready && !open && fix && <span data-what-if="" className="pointer-events-none absolute right-1 bottom-1 rounded-xl border-2 border-dashed bg-paper px-2 py-1 text-sm leading-tight font-black">
        What if?<br />Seat {fix.answer.seat} at {fix.answer.leaveAt} s
      </span>}
    </div>
    <div className={`grid gap-2 ${ready ? '' : 'invisible'}`} inert={!ready}>
      {fix && !open && <p className="m-0 font-bold">If seat {fix.answer.seat} leaves {seconds} {seconds === 1 ? 'second' : 'seconds'} {fix.delta < 0 ? 'earlier' : 'later'}, the job is done.</p>}
      {other && <button type="button" className="toggle justify-self-start" aria-expanded={open} onClick={() => setOpen(!open)}>What if they move it?</button>}
      {other && results && <div className="grid gap-1 text-base" role="status">
        <b>At their other spot: {results.filter(r => r === 'met').length} of {results.length} {results.length === 1 ? 'job' : 'jobs'} still done.</b>
        {shown.goals.map((g, i) => <span key={i}>{GOALS.find(item => item.goal.how === g.how)?.say}. <b>{results[i] === 'met' ? 'Done' : results[i] === 'missed' ? 'Open' : 'Too close to call'}.</b></span>)}
        <SourceTag from="counted" madeUp={shown.scene.madeUp} />
        <span>Dashed ring. {share(other.count)}, {dates(other.count)}.</span>
        <span>Players did not know about this spot. We kept their arrows.</span>
      </div>}
    </div>
  </div>
}
