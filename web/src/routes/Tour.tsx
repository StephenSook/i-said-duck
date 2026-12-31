import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sample } from '../content.ts'
import { kept } from '../local/keep.ts'
import { isOpening } from '../local/snapshot.ts'
import { newRoom } from '../local/setup.ts'
import { hasOpenPractice, type Step } from '../local/useSteps.ts'
import { ExampleAnswers } from '../ui/SourceTag.tsx'
import { introduce } from '../ui/focus.ts'
import { useStill } from '../ui/motion.ts'
import { Round } from './Solo.tsx'
import './tour.css'

const content = { ...sample, madeUp: true, recorded: [] }
export const start = (_link: unknown, habitId?: string) => newRoom(content, { revealAfter: 0, habitId })

type Cue = { seconds: number; run: (page: HTMLElement) => boolean; line?: string }
function press(seconds: number, name: string, selector: string): Cue {
  return { seconds, run(page) {
    const buttons = [...page.querySelectorAll<HTMLButtonElement>(selector)].filter(b => b.textContent === name)
    const button = buttons[0]
    if (buttons.length !== 1 || !button || button.disabled || button.closest('[inert], [aria-disabled=true]')) return false
    if (!button.checkVisibility({ visibilityProperty: true })) return false
    button.click()
    return true
  } }
}

function show(selector: string, line?: string, seconds = 0): Cue {
  return { seconds, line, run(page) {
    const target = page.querySelector(selector)
    if (!target) return false
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
    return true
  } }
}

// Use the pad's keyboard path. Each lock must find the next seat before drawing again. An empty name stays where it is.
export const destinations = (second: boolean) => second ? ['', 'The corner', '', '', ''] : ['Middle gap', 'Top stairs', 'Back yard', 'Far shed', 'Home wall']
function drawings(second: boolean, line: string): Cue[] {
  return destinations(second).flatMap((name, i): Cue[] => [
    { seconds: 0, line: i === 0 ? line : undefined, run(page) {
      const pad = page.querySelector(`[aria-label="Seat ${i + 1} of 5"] .drawpad-wide`)
      const place = pad?.querySelector<HTMLSelectElement>('select[aria-label="No drawing? Choose a place"]')
      if (!name) {
        const stay = [...pad?.querySelectorAll('button') ?? []].find(b => b.textContent === 'Stay here')
        if (!stay || stay.disabled || !stay.checkVisibility() || stay.ariaPressed === 'true') return false
        stay.click()
        pad?.querySelector('svg.drawing')?.scrollIntoView({ block: 'center', behavior: 'instant' })
        return true
      }
      const drone = second && i === 1
      const ability = pad?.querySelector<HTMLSelectElement>('select[id$="-a"]')
      if (!place || place.disabled || !place.checkVisibility() || place.value || ![...place.options].some(o => o.value === name)) return false
      if (drone && (!ability || ability.disabled || ![...ability.options].some(o => o.value === 'Drone'))) return false
      place.value = name
      place.dispatchEvent(new Event('change', { bubbles: true }))
      if (drone && ability) {
        ability.value = 'Drone'
        ability.dispatchEvent(new Event('change', { bubbles: true }))
      }
      pad?.querySelector('svg.drawing')?.scrollIntoView({ block: 'center', behavior: 'instant' })
      return true
    } },
    press(2, 'Lock my arrow', `[aria-label="Seat ${i + 1} of 5"] button.lock`),
  ])
}

export const cues: Cue[] = [
  show('.sentence', 'The coach asks somebody to clear the alarm box.'),
  press(6, 'Draw what you would do', '.start-in button.main-button'),
  ...drawings(false, 'Each seat gets a different arrow for the same words.'),
  press(1, 'Skip', '.result-options button.toggle'),
  show('.reveal-map svg.map', 'Five arrows, five plans. Nobody clears the alarm box.'),
  press(7, 'Change the words', '.reveal-card button.main-button'),
  { seconds: 0, line: 'The new sentence gives seat 2 the job.', run(page) {
    const field = page.querySelector<HTMLTextAreaElement>('form .beside textarea')
    if (!field || field.disabled || field.readOnly || !field.checkVisibility()) return false
    // Use the native setter so React sees the edit on the input event.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Seat 2, clear the alarm box before we go in.')
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.scrollIntoView({ block: 'center', behavior: 'instant' })
    return true
  } },
  press(7, 'Try it on a similar round', '.retry button'),
  ...drawings(true, 'Five new answers to those words, on a similar round.'),
  press(1, 'Skip', '.result-options button.toggle'),
  show('.reveal-map svg.map', 'Seat 2 sends a drone. The other four wait.'),
  press(7, 'Put both side by side', '.reveal-card button.main-button'),
  show('section:has(.compare-words) svg.map', 'Side by side: now one seat has the job.'),
  show('section:last-child:has(.compare-words) svg.map', undefined, 4),
  press(5, 'Write the last line', '.result-options button.button'),
  show('form .beside input[id$="-skipIf"]', 'The last line says when to skip the check.'),
  press(7, 'Make the card', 'form .beside button.button'),
  show('.print .typed', 'The card puts the plan in one place.'),
]

export function Tour() {
  const [step, go] = useState<Step>(() => ({ room: start(null), side: '' }))
  const [ask, setAsk] = useState(() => hasOpenPractice(room => isOpening(room) && !kept(`duck-words-${room.id}-start`)))
  const [ended, end] = useState<false | 'stop' | 'missing'>(false)
  const [index, move] = useState(0)
  const [paused, pause] = useState(false)
  const [next, skip] = useState(false)
  const still = useStill()
  const page = useRef<HTMLDivElement>(null)
  const scroll = useRef(0)
  const bar = useRef<HTMLElement>(null)
  // A button that goes away takes the keyboard's place with it, so the place moves on.
  const held = useRef(false)
  const done = index === cues.length
  const line = cues.slice(0, index).findLast(cue => cue.line)?.line
  const active = !ended && !ask && !done

  useEffect(() => {
    if (ended === 'stop') introduce(page.current!.querySelector<HTMLElement>('main')!, 'h1')
    else if (done && held.current) bar.current?.querySelector('a')?.focus()
  }, [ended, done])

  // Each new screen can shorten the scroll area. Only an extra scroll pauses playback.
  useLayoutEffect(() => {
    const root = page.current!
    if (!root.hasAttribute('data-tour')) root.scrollTop = 0
    scroll.current = root.scrollTop
  }, [step, index])

  useEffect(() => {
    if (!active) return
    const interrupt = (e: Event) => {
      if (bar.current?.contains(e.target as Node) || (e.type === 'click' && !e.isTrusted)) return
      if (e.type === 'scroll' && (e.target !== page.current || page.current?.scrollTop === scroll.current)) return
      pause(true)
      skip(false)
    }
    const events = ['pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown', 'click', 'visibilitychange']
    for (const event of events) document.addEventListener(event, interrupt, { capture: true, passive: true })
    return () => { for (const event of events) document.removeEventListener(event, interrupt, true) }
  }, [active])

  useEffect(() => {
    if (!active || (index && !next && (paused || still))) return
    const cue = cues[index]!
    const root = page.current!
    const delay = next ? 0 : cue.seconds * 1000
    let live = true
    const observer = new MutationObserver(attempt)
    function attempt() {
      if (!live || !cue.run(root)) return
      live = false
      scroll.current = root.scrollTop
      observer.disconnect()
      clearTimeout(deadline)
      held.current = !!bar.current?.contains(document.activeElement)
      move(index + 1)
      if (cue.line) skip(false)
    }
    // A slow connection needs time to bring the next screen.
    const deadline = window.setTimeout(() => {
      live = false
      end('missing')
    }, delay + 10_000)
    const begin = () => {
      observer.observe(root, { subtree: true, childList: true, attributes: true })
      // A lock releases the pad in a promise, even when Next skips the delay.
      queueMicrotask(attempt)
    }
    const timer = delay ? window.setTimeout(begin, delay) : undefined
    if (!delay) begin()
    return () => {
      live = false
      clearTimeout(timer)
      clearTimeout(deadline)
      observer.disconnect()
    }
  }, [active, index, next, paused, still])

  return <div className="tour">
    {ended !== 'stop' && <section ref={bar} className="tour-bar bg-pale-sky print:hidden" aria-label="Practice tour">
      <div>
        <b className="text-sm">Example answers on made-up rounds</b>
        {ended ? <p className="m-0" role="alert">The tour stopped. You can keep going here.</p>
          : <p className="m-0 font-black" role="status" aria-atomic="true">{ask ? 'You have a round open. Watch without changing it?' : line}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {ask ? <>
          <button className="button" onClick={() => setAsk(false)}>Start tour</button>
          <button className="toggle" onClick={() => history.back()}>Go back</button>
        </> : done ? <>
          <a className="button" href="/">Try it yourself</a>
          <a className="toggle" href="/coach">Open a coach room</a>
          <a className="toggle" href="/habits">See the habit map</a>
        </> : <>
          {!ended && !still && <button className="toggle" onClick={() => { pause(!paused); skip(false) }}>{paused ? 'Resume' : 'Pause'}</button>}
          {!ended && <button className="button" onClick={() => skip(true)}>Next</button>}
          <button className="toggle" onClick={() => end('stop')}>Stop and try it</button>
        </>}
      </div>
    </section>}
    <div ref={page} inert={ask} className="tour-round" data-tour={ended ? undefined : ''}>
      <ExampleAnswers value={ended ? 'try' : 'watch'}>
        <Round step={step} go={nextStep => go(nextStep)} link={null} start={start} tour={!ended} />
      </ExampleAnswers>
    </div>
  </div>
}
