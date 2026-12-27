import { useId, useRef, useState, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import { useMotion, watch } from './Motion.tsx'
import { watchVisible } from '../ui/loops.ts'
import { useMedia } from '../story/wide.ts'
import { BounceButton } from './Controls.tsx'

function letters(text: string) {
  return text.split(' ').map((word, i) => <span key={i}>{i > 0 && ' '}<span className="inline-block">
    {Array.from(word, (letter, j) => <span className="glyph" key={j}>{letter}</span>)}
  </span></span>)
}

export function OpenTitle({ children, className = '' }: { children: string; className?: string }) {
  const title = useRef<HTMLHeadingElement>(null)
  const { director, still } = useMotion()
  useGSAP((_, safe) => {
    const node = title.current!
    if (still || className !== 'shout') {
      if (!still) enter()
      return
    }
    function enter() {
      director.play(gsap.from(node.querySelectorAll('.glyph'), {
        rotation: -62, yPercent: -55, opacity: 0, duration: .55, stagger: { amount: .35 }, ease: 'back.out(1.6)',
      }))
    }
    // Reserve the heading while the letters get their final metrics. A failed font still gets an entrance.
    gsap.set(node, { opacity: 0 })
    let pending = true
    const start = safe!(() => {
      if (!pending) return
      pending = false
      gsap.set(node, { opacity: 1 })
      enter()
    })
    const timer = window.setTimeout(start, 1200)
    void document.fonts.load('1em Title').then(start, start)
    return () => { pending = false; clearTimeout(timer) }
  }, { scope: title })
  return <h1 className={`opening ${className}`} ref={title} aria-label={children}>{letters(children)}</h1>
}

/** `line` is one sentence under the name. `face` is what is painted on the disc and turns with it. */
type Scene = { name: string; art: ReactNode; line?: string }
export function SceneWheel({ scenes, face, label = 'Scenes' }: { scenes: [Scene, Scene, Scene, Scene]; face?: ReactNode; label?: string }) {
  const [step, setStep] = useState(0)
  const index = (step % 4 + 4) % 4
  const disc = useRef<HTMLDivElement>(null)
  const from = useRef<number | null>(null)
  const { director, still } = useMotion()
  function turn(delta: number) {
    const next = step + delta
    setStep(next)
    const node = disc.current!
    const incoming = node.children[(index + delta + 4) % 4]!
    const outgoing = node.children[index]!
    const motion = gsap.timeline()
      .to(node, { rotation: -90 * next, duration: 1, ease: 'power3.inOut' })
      .fromTo(outgoing, { opacity: 1 }, { opacity: 0, duration: .4 }, 0)
      .fromTo(incoming, { opacity: 0 }, { opacity: 1, duration: .5 }, .5)
    if (still) motion.totalProgress(1)
    else director.play(motion)
  }
  return <section aria-label={label} className="wheel" tabIndex={0} onKeyDown={e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    turn(e.key === 'ArrowRight' ? 1 : -1)
  }}>
    <div className="port" onPointerDown={e => { from.current = e.isPrimary ? e.clientX : null }} onPointerUp={e => {
      const way = e.clientX - (from.current ?? e.clientX)
      from.current = null
      if (Math.abs(way) > 48) turn(way < 0 ? 1 : -1)
    }} onPointerCancel={() => { from.current = null }}>
      <div className="disc" ref={disc}>{scenes.map(({ name, art }, i) =>
        <div className="scene" key={name} inert={i !== index} style={{ transform: 'rotate(' + i * 90 + 'deg)' }}>{art}</div>)}{face}</div>
    </div>
    <div className="wheel-nav">
      <BounceButton onClick={() => turn(-1)}>Back</BounceButton>
      <span role="status" aria-atomic="true">{index + 1}. {scenes[index]!.name}{scenes[index]!.line && <span className="line"> {scenes[index]!.line}</span>}</span>
      <BounceButton onClick={() => turn(1)}>Next</BounceButton>
    </div>
  </section>
}

export function DoubleFrame({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)
  const { director } = useMotion()
  useGSAP(() => {
    const node = frame.current!
    let seen = false
    return watch(node, visible => {
      if (!visible || seen) return
      seen = true
      if (director.still) return
      director.play(gsap.from(node.children, { scale: .65, rotation: 0, duration: .8, ease: 'back.out(2)' }))
    })
  })
  return <div className="double-frame" ref={frame}><div/><div>{children}</div></div>
}

// Scrub a paused timeline directly. No polling or pin spacers, even between scroll events.
export function useScroll(kind: 'stack' | 'split' | 'drift' | 'hang', plain = false) {
  const ref = useRef<HTMLDivElement>(null)
  const { still } = useMotion()
  useGSAP(() => {
    if (still || plain) return
    const node = ref.current!
    const track = gsap.timeline({ paused: true, defaults: { ease: 'none' } })
    if (kind === 'stack') {
      const cards = Array.from(node.querySelectorAll('li'))
      cards.slice(0, -1).forEach((card, i) => {
        track.to(card, { xPercent: i % 2 ? -40 : 170, yPercent: i % 2 ? -330 : -95, rotation: i % 2 ? -35 : 35, duration: 1 })
      })
    } else if (kind === 'split') {
      track.to(node.querySelectorAll('.glyph'), {
        yPercent: i => [100, 52, 118, 35, 92][i]!,
        rotation: i => [-15, 8, -8, 6, 17][i]!,
        stagger: .12, duration: .4,
      })
    } else if (kind === 'hang') {
      // Five things on five lines. Each line gets longer by its own amount, and they swing apart so no letter covers another.
      node.querySelectorAll('.strand').forEach((strand, i) => {
        const longer = [1.55, 2.3, 1.2, 2.75, 1.85][i]!
        const at = [0.1, 0.35, 0, 0.5, 0.22][i]!
        track.to(strand, { rotation: [7, 3.5, -1, -4, -8][i]!, duration: .5 }, at)
          .to(strand.querySelector('.line'), { scaleY: longer, duration: .5 }, at)
          .to(strand.querySelector('.load'), { yPercent: (longer - 1) * 100, duration: .5 }, at)
      })
    } else {
      track.fromTo(node.children, { yPercent: -45 }, { yPercent: 45 })
    }
    const update = () => {
      const { top, height } = node.getBoundingClientRect()
      // On a tall phone the footer can stop the scroll before the word reaches the top.
      const bottomLimit = top + scrollY + innerHeight - document.documentElement.scrollHeight
      const end = Math.max(innerHeight * .1, bottomLimit)
      const start = Math.max(innerHeight * .65, end + innerHeight * .35)
      const fraction = kind === 'stack' ? -top / Math.max(1, height - innerHeight)
        : kind === 'split' || kind === 'hang' ? (start - top) / (start - end)
        : (innerHeight - top) / (innerHeight + height)
      track.progress(gsap.utils.clamp(0, 1, fraction))
    }
    const disconnect = watch(node, visible => {
      update()
      if (visible) window.addEventListener('scroll', update, { passive: true })
      else window.removeEventListener('scroll', update)
    })
    window.addEventListener('resize', update)
    return () => {
      disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, { dependencies: [still, kind, plain], revertOnUpdate: true })
  return { ref, still }
}

export function CardThrow({ cards }: { cards: [ReactNode, ReactNode, ReactNode, ReactNode?] }) {
  const short = useMedia('(max-height: 639px)')
  const { ref, still } = useScroll('stack', short)
  const end = useId()
  return <>
    {!still && <a className="skip-stack" href={'#' + end}>Skip cards</a>}
    <div ref={ref} className={still || short ? 'plain-list' : 'stack'}>
      <ol>{cards.map((card, i) => <li key={i} style={{ zIndex: 4 - i }}>{card}</li>)}</ol>
    </div>
    <div id={end} tabIndex={-1}/>
  </>
}

export function SplitWord() {
  const { ref } = useScroll('split')
  return <div ref={ref} className="split-word"><h2 aria-label="Split">{letters('SPLIT')}</h2></div>
}

export function Drift({ children }: { children: ReactNode }) {
  const { ref } = useScroll('drift')
  return <div ref={ref} className="drift" aria-hidden="true"><div>{children}</div></div>
}

export function PeekFooter({ figures, children }: { figures: ReactNode; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const { director, idle } = useMotion()
  useGSAP(() => {
    if (!idle) return
    const node = row.current!
    const loop = gsap.to(node.children, { yPercent: 26, duration: 2, stagger: .3, repeat: -1, yoyo: true, paused: true, ease: 'sine.inOut' })
    director.loops.add(loop)
    const disconnect = watchVisible(node, visible => {
      if (visible) loop.timeScale(director.slow ? .25 : 1).play()
      else loop.pause()
    })
    return () => { disconnect(); director.loops.delete(loop) }
  }, { dependencies: [idle], revertOnUpdate: true })
  return <footer className="peek"><div ref={row} aria-hidden="true">{figures}</div><strong>{children}</strong></footer>
}
