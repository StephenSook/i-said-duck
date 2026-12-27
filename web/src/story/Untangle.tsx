import { useRef, useState } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import { Scene } from '../art/Scene.tsx'
import { useMotion, watch } from '../motion/Motion.tsx'
import { usePaused } from '../ui/loops.ts'
import { Title } from '../ui/Title.tsx'
import { clamp, knot } from './knot.ts'
import { useMedia, useWide } from './wide.ts'

const TANGLE = 'The coach says one word. One wire leaves her, splits into five and gets into a knot. One player gets down, one looks up, one points away, one waits, and one has a rubber duck on the head.'
const STRAIGHT = 'The same coach and the same five players. Now five straight wires go from her to each of them, and the duck is off the head.'
const Before = () => <h2><Title as="span" lines={['One word.', 'Five plans.']} size="xl" /></h2>
const After = () => <h2><Title as="span" lines={['Say who.', 'Say when.']} size="xl" /></h2>

/** The tangle turns into five straight wires while the page scrolls, or on a press, and back again. */
export function Untangle() {
  const { still } = useMotion()
  const wide = useWide()
  const short = useMedia('(max-height: 319px)')
  if (!still && !short) return <Moving key={String(wide)} wide={wide} />
  return (
    <section className="part both" data-slope="up">
      <div><Before /><Scene name={wide ? 'joke-wide' : 'joke-tall'} label={TANGLE} className="joke-art" /></div>
      <div><After /><Scene name={wide ? 'straight-wires' : 'straight-wires-tall'} label={STRAIGHT} className="joke-art" /></div>
    </section>
  )
}

/** The first and the last bit of the way hold still, so both pictures can be looked at. */
const amount = (way: number) => clamp((way - 0.2) / 0.6)

function Moving({ wide }: { wide: boolean }) {
  const track = useRef<HTMLElement>(null)
  const away = useRef(() => {})
  const tangle = useRef<HTMLDivElement>(null)
  const straight = useRef<HTMLDivElement>(null)
  const sun = useRef<HTMLDivElement>(null)
  const set = useRef<ReturnType<typeof knot>>(null)
  const [better, setBetter] = useState(false)
  const { director } = useMotion()
  const paused = usePaused()
  const rest = useRef(paused)
  rest.current = paused

  useGSAP(() => {
    const [box, art, node] = [track.current!, tangle.current!, sun.current!]
    const part = (name: string) => [...art.querySelectorAll<SVGGElement>(`[data-part="${name}"]`)]
    const wires = [1, 2, 3, 4, 5].flatMap((n) => part(`wire-${n}`))

    // The first time it comes into view the wires run out, the players come up, and the duck comes down.
    const enter = gsap.timeline({ paused: true })
    for (const wire of wires) {
      const long = Math.ceil(wire.querySelector('path')!.getTotalLength()) + 2
      enter.fromTo(wire, { strokeDasharray: long, strokeDashoffset: long }, { strokeDashoffset: 0, duration: 0.6, ease: 'power1.inOut' }, 0)
    }
    // The short pieces on top of a crossing come last, or they would show where no wire is yet.
    enter.fromTo(part('wires-over'), { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.6)
      .set(wires, { clearProps: 'strokeDasharray,strokeDashoffset' })
      .from([1, 2, 3, 4, 5].flatMap((n) => part(`player-${n}`)), { y: 46, duration: 0.8, stagger: 0.06, ease: 'elastic.out(1.1,0.6)' }, 0.45)
      .from(part('duck'), { y: -300, duration: 0.8, ease: 'bounce.out' }, 0.6)
      .from(part('duck'), { opacity: 0, duration: 0.12 }, 0.6)
    const free = () => { art.removeAttribute('data-busy') }
    const settle = () => { if (enter.progress() < 1) enter.totalProgress(1); free() }

    // Keep the moved groups across development effect replays.
    const start = performance.now()
    const pose = set.current ??= knot(art, straight.current!, wide)
    pose(0)
    performance.measure('story-wire-setup', { start })
    let last = -1
    const update = () => {
      const { top, height } = box.getBoundingClientRect()
      const t = amount(-top / Math.max(1, height - innerHeight))
      if (t === last) return
      last = t
      if (t > 0) settle()
      pose(t)
      gsap.set(node, { scale: t * 6 })
      setBetter(t >= 0.5)
    }
    let seen = false
    const stop = watch(art, (visible) => {
      if (!visible) return removeEventListener('scroll', update)
      update()
      addEventListener('scroll', update, { passive: true })
      if (seen) return
      seen = true
      if (rest.current || last > 0) return settle()
      art.setAttribute('data-busy', '')
      director.play(enter, free)
    })
    addEventListener('resize', update)
    return () => { stop(); away.current(); removeEventListener('scroll', update); removeEventListener('resize', update) }
  }, { scope: track })

  const go = () => {
    const { top, height } = track.current!.getBoundingClientRect()
    const from = { y: scrollY }
    const goal = scrollY + top + (height - innerHeight) * (better ? 0.1 : 0.9)
    const way = gsap.to(from, { y: goal, duration: 1, ease: 'power3.inOut', paused: true, onUpdate: () => scrollTo({ top: from.y, behavior: 'instant' }) })
    // A hand on the wheel or the screen takes over at once.
    const drop = () => { way.kill(); done() }
    const done = () => { removeEventListener('wheel', drop); removeEventListener('touchmove', drop) }
    away.current = drop
    addEventListener('wheel', drop, { passive: true })
    addEventListener('touchmove', drop, { passive: true })
    director.play(way, done)
  }

  return (
    <section className="part knot" data-slope="up" ref={track}>
      <div className="knot-stage" data-better={better || undefined}>
        <div className="sunrise" ref={sun} />
        <div className="knot-head">
          <div className="knot-titles"><Before /><After /></div>
          <button type="button" className="button" onClick={go}>{better ? 'Tangle it again' : 'Say it better'}</button>
        </div>
        <div className="knot-art" role="img" aria-label={better ? STRAIGHT : TANGLE}>
          <Scene ref={straight} name={wide ? 'straight-wires' : 'straight-wires-tall'} />
          <Scene ref={tangle} name={wide ? 'joke-wide' : 'joke-tall'} />
        </div>
      </div>
    </section>
  )
}
