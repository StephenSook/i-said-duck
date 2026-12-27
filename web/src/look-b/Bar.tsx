import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useStill } from '../ui/motion.ts'
import { Duck } from './art/Duck.tsx'
import { Title } from './Title.tsx'
import { MOVES, gsap, setPaused, useGSAP, usePaused } from './motion.ts'

const LINKS = [['/habits', 'Habit map'], ['/together', 'Together'], ['/how', 'How it works']] as const

export function Bar({ loops = true }: { loops?: boolean }) {
  const paused = usePaused()
  const still = useStill()
  return (
    <header className="lb-bar">
      <Link to="/look/b" className="lb-logo" aria-label="I Said Duck, first page">
        <svg viewBox="-64 -122 140 140" aria-hidden="true"><Duck logo /></svg>I Said Duck
      </Link>
      <div className="lb-bar-end">
        <nav aria-label="Main" className="lb-pill lb-wide">{LINKS.map(([to, name]) => <Link key={to} to={to}>{name}</Link>)}</nav>
        <Menu />
        {loops && !still && (
          <button type="button" className="lb-pill lb-round" aria-label={paused ? 'Play the small moves' : 'Pause the small moves'} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">{paused ? <path d="M5 3.500C5 2 6.500 1.500 7.500 2.200L16.500 8.500C17.500 9.200 17.500 10.800 16.500 11.500L7.500 17.800C6.500 18.500 5 18 5 16.500Z" /> : <><rect x="3" y="2" width="5" height="16" rx="2" /><rect x="12" y="2" width="5" height="16" rx="2" /></>}</svg>
          </button>
        )}
      </div>
    </header>
  )
}

/** On a phone the links live in one white sheet that swings down from its corner. The browser keeps focus inside and gives it back. */
function Menu() {
  const sheet = useRef<HTMLDialogElement>(null)
  const { contextSafe } = useGSAP({ scope: sheet })
  const byHand = useRef(false)
  const open = contextSafe(() => {
    sheet.current!.showModal()
    if (byHand.current && matchMedia(MOVES).matches) gsap.fromTo(sheet.current, { rotation: 90 }, { rotation: 0, duration: 0.5, ease: 'elastic.out(1,1)', overwrite: true })
    else gsap.set(sheet.current, { rotation: 0 })
  })
  const close = contextSafe(() => {
    if (!byHand.current || !matchMedia(MOVES).matches) return sheet.current?.close()
    gsap.to(sheet.current, { rotation: 90, duration: 0.2, ease: 'power2.in', overwrite: true, onComplete: () => sheet.current?.close() })
  })
  useEffect(() => {
    const wide = matchMedia('(min-width: 768px)')
    const shut = () => { if (wide.matches) sheet.current?.close() }
    wide.addEventListener('change', shut)
    return () => wide.removeEventListener('change', shut)
  }, [])
  return (
    <>
      <button type="button" className="lb-pill lb-narrow" aria-haspopup="dialog" onPointerDown={() => { byHand.current = true }} onKeyDown={() => { byHand.current = false }} onClick={open}>Menu</button>
      <dialog ref={sheet} className="lb-menu" aria-label="Menu" onPointerDown={(e) => { byHand.current = true; if (e.target === sheet.current && e.nativeEvent.offsetX < 0) close() }} onKeyDown={() => { byHand.current = false }}>
        <div className="lb-menu-top"><button type="button" className="lb-pill" onClick={close}>Close</button></div>
        <nav aria-label="Main">{LINKS.map(([to, name]) => <Link key={to} to={to}><Title as="span" cap="40px" lines={[name]} /></Link>)}</nav>
      </dialog>
    </>
  )
}
