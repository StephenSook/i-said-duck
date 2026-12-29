import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Quiet } from '../art/Quiet.tsx'
import { peekRoom, type PeekState } from '../local/peekRoom.ts'
import { Picture } from '../reveal/Picture.tsx'
import { sample } from '../sample.ts'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'

export function Peek() {
  const [room, setRoom] = useState<PeekState>()
  const close = useRef<() => void>(undefined)
  const answers = useRef<HTMLUListElement>(null)
  useEffect(() => {
    function leave() {
      close.current?.()
      close.current = undefined
    }
    function back(e: PageTransitionEvent) {
      if (e.persisted) setRoom(undefined)
    }
    addEventListener('pagehide', leave)
    addEventListener('pageshow', back)
    return () => {
      leave()
      removeEventListener('pagehide', leave)
      removeEventListener('pageshow', back)
    }
  }, [])
  // The pressed button becomes its answer. Keep the keyboard there.
  useEffect(() => {
    if (room?.tried && document.activeElement === document.body) answers.current?.querySelector<HTMLElement>('[data-last] summary')?.focus()
  }, [room?.tried])

  function open() {
    if (close.current) return
    setRoom({ locked: [], tried: 0 })
    close.current = peekRoom(setRoom)
  }
  const { locked = [], tried, early, found, shown, error, tries, next, busy } = room ?? {}
  return (
    <Shell tone="paper" title="Try to peek">
      <div className="lost">
        <div className="grid min-w-0 content-start gap-6">
          <Title lines={['Try to peek']} />
          <p className="m-0 text-xl font-bold">A script plays the coach and draws five made-up arrows. You are in seat 5.{!shown && !error && ' Try to see the other four.'}</p>
          {!room ? <button className="button justify-self-start" onClick={open}>Open a practice room</button> : (
            <div className="card grid min-w-0 gap-4">
              {locked.length > 0 && <Seats locked={locked} you={5} />}
              <div role="status" className="grid gap-2">
                {locked.length > 0 && !shown && <strong>{locked.length} of 5 locked</strong>}
                {early !== undefined && !error && (
                  <p className="m-0 text-xl font-black">You tried {tried} {tried === 1 ? 'time' : 'times'}. You saw {early} other arrows.</p>
                )}
                {found === 5 && <p className="m-0 text-xl font-black text-deep-mint">The same check now finds all 5 arrows.</p>}
                {busy && !error && <span>{tries ? 'Asking the server.' : 'Opening the room.'}</span>}
              </div>
              {found !== undefined && found !== 5 && <p role="alert" className="fault m-0">The check found {found} of 5 arrows. The check is incomplete.</p>}
              {error && <>
                <p role="alert" className="fault m-0">{error}</p>
                <Link to="/" className="button justify-self-start">Try solo practice</Link>
              </>}
              {!!tries?.length && <ul ref={answers} className="m-0 grid list-none gap-3 p-0">
                {tries.filter(t => t.said || !shown).map(({ label, run, said, raw, last }) => (
                  <li key={label} data-last={last || undefined} className="grid min-w-0 gap-1">
                    {said ? <b>{label}</b> : <button type="button" className="button quiet justify-self-start" aria-disabled={busy} onClick={run}>{label}</button>}
                    {said && <details className="min-w-0">
                      <summary className="min-h-12 cursor-pointer py-3">{said} <span className="underline">See the reply</span></summary>
                      <pre className="typed m-0 max-h-64 overflow-auto whitespace-pre-wrap bg-paper p-3 text-sm" tabIndex={0}>{raw}</pre>
                    </details>}
                  </li>
                ))}
              </ul>}
              {next && <button type="button" className="button justify-self-start" aria-disabled={busy} onClick={next.run}>{next.label}</button>}
            </div>
          )}
        </div>
        {shown ? <div className="min-w-0"><Picture world={sample.world} shown={shown} mine={5} /></div> : <Quiet what={error ? 'unplugged' : 'seats'} />}
      </div>
    </Shell>
  )
}
