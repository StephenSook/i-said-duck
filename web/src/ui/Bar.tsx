import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Duck } from '../art/Duck.tsx'
import { setPaused, usePaused } from './loops.ts'
import { useStill } from './motion.ts'
import { Title } from './Title.tsx'

const LINKS = [['/story', 'The story'], ['/habits', 'Habit map'], ['/together', 'Together'], ['/how', 'How it works']] as const

/** `bare` leaves out the links, for a page that somebody joined with a code. `loops` shows the pause button, on pages where something moves by itself. */
export function Bar({ bare, loops }: { bare: boolean; loops: boolean }) {
  const paused = usePaused()
  const still = useStill()
  return (
    <header className="bar">
      <Link to="/" state={{ fresh: true }} className="logo" aria-label="I Said Duck, first page">
        <svg viewBox="-64 -122 140 140" aria-hidden="true"><Duck logo /></svg>I Said Duck
      </Link>
      <div className="bar-end">
        {!bare && <><nav aria-label="Main" className="pill pill-wide">{LINKS.map(([to, name]) => <Link key={to} to={to}>{name}</Link>)}</nav><Menu /></>}
        {loops && !still && (
          <button type="button" className="pill pill-round" aria-label={paused ? 'Play the small moves' : 'Pause the small moves'} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">{paused ? <path d="M5 3.500C5 2 6.500 1.500 7.500 2.200L16.500 8.500C17.500 9.200 17.500 10.800 16.500 11.500L7.500 17.800C6.500 18.500 5 18 5 16.500Z" /> : <><rect x="3" y="2" width="5" height="16" rx="2" /><rect x="12" y="2" width="5" height="16" rx="2" /></>}</svg>
          </button>
        )}
      </div>
    </header>
  )
}

/** On a phone the links live in one white sheet that swings down from its corner. The browser keeps focus inside and gives it back. */
function Menu() {
  const trigger = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDialogElement>(null)
  const still = useStill()
  // Somebody who opens it with a key gets it at once. The swing answers a hand.
  const byHand = useRef(false)
  const swing = (from: number, to: number, time: number, easing: string) => sheet.current!.animate([{ rotate: `${from}deg` }, { rotate: `${to}deg` }], { duration: time, easing })
  const open = () => {
    // A tap in Safari does not focus the button. Give the dialog a return target.
    trigger.current?.focus({ preventScroll: true })
    sheet.current!.showModal()
    if (byHand.current && !still) swing(90, 0, 500, getComputedStyle(sheet.current!).getPropertyValue('--ease-swing'))
  }
  const close = () => {
    if (!byHand.current || still) return sheet.current?.close()
    swing(0, 90, 180, 'cubic-bezier(0.55, 0, 1, 0.45)').finished.then(() => sheet.current?.close(), () => sheet.current?.close())
  }
  useEffect(() => {
    const wide = matchMedia('(min-width: 768px)')
    const shut = () => { if (wide.matches) sheet.current?.close() }
    wide.addEventListener('change', shut)
    return () => wide.removeEventListener('change', shut)
  }, [])
  return (
    <>
      <button ref={trigger} type="button" className="pill pill-narrow" aria-haspopup="dialog" onPointerDown={() => { byHand.current = true }} onKeyDown={() => { byHand.current = false }} onClick={open}>Menu</button>
      <dialog ref={sheet} className="menu" aria-label="Menu" onPointerDown={(e) => { byHand.current = true; if (e.target === sheet.current && e.nativeEvent.offsetX < 0) close() }} onKeyDown={() => { byHand.current = false }}>
        <div className="menu-top"><button type="button" className="pill" onClick={close}>Close</button></div>
        <nav aria-label="Main">{LINKS.map(([to, name]) => <Link key={to} to={to} onClick={() => sheet.current?.close()}><Title as="span" lines={[name]} /></Link>)}</nav>
      </dialog>
    </>
  )
}
