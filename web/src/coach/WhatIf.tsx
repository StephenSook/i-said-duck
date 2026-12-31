import { createContext, useContext, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import type { Point } from '@duck/contracts'
import type { LocalShown } from '../local/room.ts'
import { insideWall, inWorld, type World } from '../map/route.ts'
import { line } from '../map/MapView.tsx'
import { dates, GOALS, share } from '../ui/words.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { jobsAt, movedTo, otherSpot, smallestChange } from './changes.ts'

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
  // Where the coach puts it: a tap, or the middle of a place on the list.
  const [own, setOwn] = useState<{ at: Point; place: string } | null>(null)
  const canMove = active && shown.answers.length === 5 && shown.goals.length > 0
  const spot = useMemo(() => own ? movedTo(shown.notes.spot, own.at) : other?.spot, [own, other, shown])
  const results = useMemo(() => open && spot ? jobsAt(shown, spot) : null, [open, spot, shown])
  if (!fix && !canMove) return children
  const free = (p: Point) => inWorld(p, world) && !world.walls.some(wall => insideWall(p, wall))
  // The reader looks at one level only, so a place on another level would give a wrong answer.
  const places = world.places.filter(p => p.level === shown.notes.spotLevel && free(p.at))
  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse())
    if (free(at)) setOwn({ at: { x: at.x, y: at.y }, place: '' })
  }
  const seconds = Math.abs(fix?.delta ?? 0)
  const { w, h } = world.size
  return <div className="grid gap-2">
    <div className="relative">
      {children}
      {ready && open && <svg aria-hidden="true" data-try-spot="" className="absolute inset-0 h-full w-full cursor-crosshair" viewBox={`0 0 ${w} ${h}`} onClick={tap}>
        {spot && <path data-test-ring="" d={line(spot) + 'Z'} fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="1 0.6" />}
      </svg>}
      {ready && !open && fix && <span data-what-if="" className="pointer-events-none absolute right-1 bottom-1 rounded-xl border-2 border-dashed bg-paper px-2 py-1 text-sm leading-tight font-black">
        What if?<br />Seat {fix.answer.seat} at {fix.answer.leaveAt} s
      </span>}
    </div>
    <div className={`grid gap-2 ${ready ? '' : 'invisible'}`} inert={!ready}>
      {fix && !open && <p className="m-0 font-bold">If seat {fix.answer.seat} leaves {seconds} {seconds === 1 ? 'second' : 'seconds'} {fix.delta < 0 ? 'earlier' : 'later'}, the job is done.</p>}
      {canMove && <button type="button" className="toggle justify-self-start" aria-expanded={open} onClick={() => setOpen(!open)}>What if they move it?</button>}
      {canMove && open && <div className="grid gap-2 text-base">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Tap the map to test a spot.</span>
          <label className="flex flex-wrap items-center gap-2">Or pick a place
            <select className="pick" value={own ? own.place : 'other'} onChange={e => {
              const place = places.find(p => p.name === e.target.value)
              setOwn(place ? { at: place.at, place: place.name } : null)
            }}>
              <option value="other" disabled={!other}>{other ? 'Their other spot' : 'Pick a place'}</option>
              {own?.place === '' && <option value="">Your tap</option>}
              {places.map(p => <option key={p.name}>{p.name}</option>)}
            </select>
          </label>
        </div>
        {results && <div className="grid gap-1" role="status">
          <b>At {own ? 'your test spot' : 'their other spot'}: {results.filter(r => r === 'met').length} of {results.length} {results.length === 1 ? 'job' : 'jobs'} still done.</b>
          {shown.goals.map((g, i) => <span key={i}>{GOALS.find(item => item.goal.how === g.how)?.say}. <b>{results[i] === 'met' ? 'Done' : results[i] === 'missed' ? 'Open' : 'Too close to call'}.</b></span>)}
          {own ? <span>Your own test. We did not count anything there.</span> : other && <>
            <SourceTag from="counted" madeUp={shown.scene.madeUp} />
            <span>Dashed ring. {share(other.count)}, {dates(other.count)}.</span>
          </>}
          <span>Players did not know about this spot. We kept their arrows.</span>
        </div>}
      </div>}
    </div>
  </div>
}
