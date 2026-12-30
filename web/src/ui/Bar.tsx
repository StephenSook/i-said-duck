import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { unfinishedTable } from '../local/keep.ts'
import { unfinishedPass } from '../local/useSteps.ts'
import { isRoundLink } from '../source/pin.ts'
import { Duck } from '../art/Duck.tsx'
import { setPaused, usePaused } from './loops.ts'
import { useStill } from './motion.ts'
import { Title } from './Title.tsx'

const LINKS = [['/story', 'The story'], ['/habits', 'Habit map'], ['/together', 'Together'], ['/coach', 'Coach room'], ['/how', 'How it works']] as const

/** `bare` leaves out the links, for a page that somebody joined with a code. `loops` shows the pause button, on pages where something moves by itself. */
export function Bar({ bare, loops }: { bare: boolean; loops: boolean }) {
  const here = useLocation()
  const shared = isRoundLink(here)
  const navigate = useNavigate()
  const [choice, setChoice] = useState<{ to: string; pass?: ReturnType<typeof unfinishedPass> } | null>(null)
  function ask(event: MouseEvent<HTMLAnchorElement>) {
    const to = event.currentTarget.pathname
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (to !== '/together' && (to !== '/' || shared))) return
    const table = unfinishedTable()
    const pass = to === '/' && (!table || here.pathname === '/') ? unfinishedPass() : undefined
    if (!pass && !table) return
    event.preventDefault()
    setChoice({ to, pass })
  }
  function choose(action: string) {
    if (!choice) return
    setChoice(null)
    if (!action) return
    const resume = action === 'resume'
    if (resume && choice.pass) {
      const { step, habit } = choice.pass
      if (here.state?.step !== step) void navigate('/?habit=' + encodeURIComponent(habit), { state: { step } })
      return
    }
    if (resume && here.pathname === '/together' && !here.hash) return
    const to = resume ? '/together' : choice.to
    void navigate(to, { state: { resume, fresh: to === '/' } })
  }
  const paused = usePaused()
  const still = useStill()
  const logo = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    const update = () => logo.current?.toggleAttribute('data-small', scrollY > 0)
    update()
    addEventListener('scroll', update, { passive: true })
    return () => removeEventListener('scroll', update)
  }, [])
  return (
    <header className="bar">
      <Link to="/" state={{ fresh: !shared }} onClick={ask} ref={logo} className="logo" aria-label="I Said Duck, first page">
        <svg viewBox="-64 -122 140 140" aria-hidden="true"><Duck logo /></svg><span>I Said Duck</span>
      </Link>
      <div className="bar-end">
        {!bare && <><nav aria-label="Main" className="pill pill-wide">{LINKS.map(([to, name]) => <Link key={to} to={to} onClick={ask}>{name}</Link>)}</nav><Menu ask={ask} /></>}
        {loops && !still && (
          <button type="button" className="pill pill-round" aria-label={paused ? 'Play the small moves' : 'Pause the small moves'} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">{paused ? <path d="M5 3.500C5 2 6.500 1.500 7.500 2.200L16.500 8.500C17.500 9.200 17.500 10.800 16.500 11.500L7.500 17.800C6.500 18.500 5 18 5 16.500Z" /> : <><rect x="3" y="2" width="5" height="16" rx="2" /><rect x="12" y="2" width="5" height="16" rx="2" /></>}</svg>
          </button>
        )}
      </div>
      {choice && <dialog ref={node => { if (node && !node.open) node.showModal() }} onClose={e => choose(e.currentTarget.returnValue)} className="card m-auto" aria-label="Unfinished round">
        <p className="mt-0 font-bold">You have a round to finish.</p>
        <form method="dialog" className="flex flex-wrap gap-2">
          <button className="button" value="resume">Go on</button>
          <button className="toggle" value="restart">Start over</button>
        </form>
      </dialog>}
    </header>
  )
}

/** On a phone the links live in one white sheet that swings down from its corner. The browser keeps focus inside and gives it back. */
function Menu({ ask }: { ask: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDialogElement>(null)
  const open = () => {
    // A tap in Safari does not focus the button. Give the dialog a return target.
    trigger.current?.focus({ preventScroll: true })
    sheet.current!.showModal()
  }
  const close = () => sheet.current?.close()
  useEffect(() => {
    const wide = matchMedia('(min-width: 1024px)')
    const shut = () => { if (wide.matches) sheet.current?.close() }
    wide.addEventListener('change', shut)
    return () => wide.removeEventListener('change', shut)
  }, [])
  return (
    <>
      <button ref={trigger} type="button" className="pill pill-narrow" aria-haspopup="dialog" onClick={open}>Menu</button>
      <dialog ref={sheet} className="menu" aria-label="Menu" onClick={e => {
        if (e.target !== e.currentTarget) return
        const box = e.currentTarget.getBoundingClientRect()
        if (e.clientX < box.left || e.clientY > box.bottom) close()
      }}>
        <div className="menu-top"><button type="button" className="toggle" onClick={close}>Close</button></div>
        <nav aria-label="Main">{LINKS.map(([to, name]) => <Link key={to} to={to} onClick={e => { close(); ask(e) }}><Title as="span" lines={[name]} /></Link>)}</nav>
      </dialog>
    </>
  )
}
